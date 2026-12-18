import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, Scene, Vector3 } from 'three';
import { createCity } from '../city3d.js';
import { createCrowd } from '../crowd-collision.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { createPhysicsWorld, PHYSICS_DT } from '../physics/world.js';

const close = (a, b, epsilon = 0.003) => assert.ok(Math.abs(a - b) < epsilon, a + ' ≠ ' + b);
async function fixture(t, options) {
  const p = await createPhysicsWorld(options);
  t.after(p.dispose);
  return p;
}
function crate(p, x, y, z) {
  const { world, RAPIER: R } = p;
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setCcdEnabled(true));
  const colliders = [-0.1, 0.1].map((dx) =>
    world.createCollider(R.ColliderDesc.cuboid(0.1, 0.2, 0.2).setTranslation(dx, 0, 0).setMass(1), body),
  );
  const unregister = p.registerProp({ body, colliders, id: 'crate' });
  return { body, unregister };
}

test('embedded WASM starts offline and a falling compound body comes to rest', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('network unavailable');
  });
  const p = await fixture(t);
  assert.equal(fetch.mock.callCount(), 0);
  close(p.world.timestep, PHYSICS_DT, 1e-8);
  const { body, unregister } = crate(p, 0, 2, 0);
  const hits = [];
  for (let i = 0; i < 240; i++) hits.push(...p.step());
  close(body.translation().y, 0.2);
  assert.ok(hits.length >= 1 && hits[0].impulse > 1);
  assert.ok(hits.every((hit) => Number.isFinite(hit.x + hit.y + hit.z + hit.impulse)));
  assert.equal(p.stats().sleepingBodies, 1);
  assert.equal(p.stats().activeBodies, 0);
  unregister();
  p.world.removeRigidBody(body);
  assert.equal(p.stats().props, 0);
  assert.equal(p.world.colliders.len(), p.stats().staticTargets);
});

test('CCD resolves a 22 m/s impact against a 15 mm barrier and reports the momentum change', async (t) => {
  const p = await fixture(t, { boxes: [{ minX: 0, maxX: 0.015, minZ: -2, maxZ: 2 }] });
  const { world, RAPIER: R } = p;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(-0.22, 0.58, 0).setCcdEnabled(true).setLinvel(22, 0, 0),
  );
  const ball = world.createCollider(R.ColliderDesc.ball(0.045).setRestitution(0.5).setMass(1), body);
  p.registerProp({ id: 'ball', body, colliders: [ball] });
  const hits = p.step();
  assert.ok(body.translation().x < 0 && body.linvel().x < 0);
  assert.equal(hits.length, 1);
  close(hits[0].impulse, (22 - body.linvel().x) * body.mass());
});

test('early queries sweep transformed walls, slide, clear awnings and stop at water and map edges', async (t) => {
  const root = new Group();
  root.position.set(3, 0, 0);
  root.rotation.y = Math.PI / 2;
  const mesh = new Mesh(new BoxGeometry(1, 1, 1));
  mesh.scale.set(12, 3, 0.1);
  mesh.position.y = 1.5;
  root.add(mesh);
  const p = await fixture(t, {
    targets: [root],
    boxes: [{ minX: 1, maxX: 1.4, minZ: -2, maxZ: 2, minY: 2, height: 0.2 }],
    water: [
      {
        rings: [
          [
            [-4, -3],
            [-4, 3],
            [-2, 3],
            [-2, -3],
          ],
        ],
      },
    ],
    bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  });
  const from = { x: 0, z: 0 };
  const hit = p.queryPath(from, { x: 9, z: 3 });
  assert.ok(hit.blocked && hit.normal.x < -0.99);
  close(hit.x, 2.95 - 0.32, 0.01);
  close(hit.z, 3, 0.01);
  assert.equal(p.queryPath(hit, from).blocked, false, 'can back away from contact');
  const camera = new Vector3(4, 2.1, 0);
  assert.equal(p.queryCamera(new Vector3(0, 2.1, 0), camera), camera);
  close(camera.x, 0.87);
  close(p.queryPath(from, { x: -8, z: 0 }).x, -1.665);
  close(p.queryPath(from, { x: 0, z: -30 }).z, -9.68);
});

test('service volumes use the courier centre and are current before the first tick and after a reset', async (t) => {
  const p = await fixture(t, { sensors: [{ id: 'r1', x: 3, z: 0, radius: 6.2 }] });
  const crowd = createCrowd();
  const player = { x: 3, z: 6.3, heading: 0 };
  crowd.setPlayer(player, false);
  p.reset(crowd.snapshot());
  assert.equal(p.inRange('r1'), false, 'front wheel is inside, rider is outside');
  player.z = 6.19;
  assert.ok(p.inRange('r1', 'player', player));
  crowd.setPlayer(player, false);
  p.step(crowd.snapshot());
  assert.ok(p.inRange('r1'));
  assert.equal(p.queryPath(player, { x: 3, z: -8 }).blocked, false);
  p.reset(crowd.snapshot());
  assert.ok(p.inRange('r1'));
  assert.equal(p.stats().steps, 0);
  p.step([]);
  assert.equal(p.inRange('r1'), false);
});

for (const kind of ['person', 'bike', 'vehicle']) {
  test(kind + ' transfers momentum to a sleeping prop and reports one impact per pair', async (t) => {
    const p = await fixture(t);
    const { body } = crate(p, 0, 0.2, -3);
    const crowd = createCrowd();
    for (let i = 0; i < 120; i++) p.step();
    assert.ok(body.isSleeping());
    const hits = [];
    for (let i = 0; i < 70; i++) {
      crowd.set('actor', { x: 0, z: -0.075 * i, heading: 0 }, { kind });
      const impacts = p.step(crowd.snapshot()).filter((e) => [e.a, e.b].includes('actor'));
      assert.ok(impacts.length <= 1);
      if (impacts.length) hits.push(i);
    }
    assert.ok(hits.length > 0);
    assert.ok(hits.every((tick, i) => !i || tick - hits[i - 1] >= 12));
    assert.ok(body.translation().z < -4);
  });
}

test('teleports, repeated mount transitions and restarts do not launch props or leak proxies', async (t) => {
  const p = await fixture(t);
  const { body } = crate(p, 0, 0.2, 0);
  const crowd = createCrowd();
  const bike = { x: 0, z: 5, heading: 0 };
  for (let i = 0; i < 180; i++) {
    bike.z *= -1;
    const walking = !!(i % 2);
    crowd.setPlayer(walking ? { ...bike, x: 1 } : bike, walking, bike);
    if (i % 12 === 0) p.reset(crowd.snapshot());
    p.step(crowd.snapshot());
    assert.equal(p.world.bodies.len(), walking ? 3 : 2);
    assert.equal(p.world.colliders.len(), p.stats().staticTargets + (walking ? 4 : 3));
  }
  crowd.setPlayer(bike, false);
  p.step(crowd.snapshot());
  bike.z *= -1;
  crowd.setPlayer(bike, false);
  p.step(crowd.snapshot());
  assert.ok(Math.abs(body.translation().z) < 0.01);
  assert.equal(p.stats().contacts, 0);
  p.reset();
  assert.equal(p.stats().actors, 0);
  p.dispose(); // also called by t.after
});

test('parking uses the complete oriented scooter and the current pose of loose objects, even between ticks', async (t) => {
  const p = await fixture(t);
  const { body, unregister } = crate(p, 0, 0.2, 0);
  assert.equal(p.clearOfProps(0, 0), false);
  assert.equal(p.clearOfProps(0.54, 0), true);
  assert.equal(p.clearOfProps(0, 1, 0.42, 1.08, 0, 0.61), false);
  assert.equal(p.clearOfProps(0, 1, 0.42, 1.08, Math.PI / 2, 0.61), true);
  assert.equal(p.queryPath({ x: -2, z: 0 }, { x: 2, z: 0 }).blocked, false, 'normal movement can push props');
  p.step();
  body.setTranslation({ x: 5, y: 0.2, z: 5 }, true);
  assert.equal(p.clearOfProps(0, 0), true);
  assert.equal(p.clearOfProps(5, 5), false);
  assert.equal(p.stats().steps, 1, 'checking an alternate parking spot must not advance time');
  unregister();
  assert.equal(p.clearOfProps(5, 5), true);
});

test('a short scooter recovery after a glancing hit clears old contacts without stopping the struck object', async (t) => {
  const p = await fixture(t);
  const { body } = crate(p, 0, 0.2, 0);
  const crowd = createCrowd();
  const bike = { x: 0.2, z: 1.81, heading: 0 };
  crowd.setPlayer(bike, false);
  for (let i = 0; i < 120; i++) p.step(crowd.snapshot());
  const playerHit = (h) => h.a === 'player' || h.b === 'player';
  let hit = false;
  for (let i = 0; !hit && i < 8; i++) {
    bike.z -= 0.12;
    crowd.setPlayer(bike, false);
    hit = p.step(crowd.snapshot()).some(playerHit);
  }
  assert.ok(hit && body.linvel().z < -1);
  const previous = body.translation().z;
  bike.z += 0.32;
  assert.ok(p.clearOfProps(bike.x, bike.z, 0.42, 1.08, 0, 0.61));
  p.teleport('player', bike);
  crowd.setPlayer(bike, false);
  assert.equal(p.step(crowd.snapshot()).some(playerHit), false);
  assert.ok(body.translation().z < previous);
  assert.equal(p.world.bodies.len(), 2);
  p.world.forEachRigidBody((b) => {
    if (b.isKinematic()) {
      close(b.translation().z, bike.z);
      close(b.linvel().z, 0);
    }
  });
});

test('Qinghe sidewalks change the support surface without blocking a horizontal sweep', async (t) => {
  const city = createCity(new Scene());
  const p = await fixture(t, { city });
  close(p.floorAt(0, 0), 0.021);
  close(p.floorAt(7.6, 10), 0.15);
  close(p.floorAt(8.4, 10), 0.162);
  assert.ok(!p.queryPath({ x: 6, z: 10 }, { x: 8.4, z: 10 }).blocked);
});

for (const map of [
  'beijing',
  'beijing&buildings=cmab',
  'beijing&buildings=globfp',
  'shanghai',
  'guangzhou',
]) {
  test(map + ' uses visible handoff paving and all mapped delivery routes stay open', async (t) => {
    const city = createRealDistrict(new Scene(), selectionFromHash('#city=' + map).data);
    const p = await fixture(t, { city, sensors: city.locations });
    for (const from of city.locations) {
      close(p.floorAt(from.x, from.z), 0.063);
      for (const to of city.locations) {
        if (from === to) continue;
        const path = city.route(from, to);
        assert.ok(path.length > 1);
        for (let i = 1; i < path.length; i++) {
          const move = p.queryPath(path[i - 1], path[i], 0.42, 1.76);
          assert.equal(move.blocked, false, from.id + ' → ' + to.id + ' segment ' + i);
        }
      }
    }
  });
}
