import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Scene } from 'three';
import { createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createCrowd } from '../crowd-collision.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createTrafficClearance } from '../traffic-clearance.js';
import { createWorldLife } from '../world-life.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';
import { createPlayerMovement } from '../player-movement.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { createDestruction } from '../physics/destruction.js';
import { createDriving } from '../physics/driving.js';
import { createStreetProps } from '../physics/props.js';
import { createPhysicsWorld, PHYSICS_DT } from '../physics/world.js';

async function districtFixture(t, name) {
  const scene = new Scene(), crowd = createCrowd();
  const data = selectionFromHash('#city=' + name).data;
  const district = data && createRealDistrict(scene, data);
  const city = district || createCity(scene);
  const life = createWorldLife(scene, { locations: city.locations, traffic: city.traffic, district, crowd });
  const coast = district ? [] : createWaterfront(scene).colliders;
  const colliders = [...city.colliders, ...coast, ...life.closures, ...life.solidProps];
  const street = createEncounterWorld(scene, { locations: city.locations, colliders, district, crowd });
  const boxes = [...colliders, ...street.colliders];
  createTrafficClearance(crowd, city.traffic).register();
  const physics = await createPhysicsWorld({ city, boxes });
  const freeAt = (x, z, r) =>
    (!district || district.freeAt(x, z, r)) &&
    !boxes.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
  const streetProps = createStreetProps({ scene, city, physics, crowd, freeAt });
  const runtime = createOpenGameRuntime(scene, { physics });
  const destruction = createDestruction({ scene, city, physics, crowd, freeAt, streetProps, runtime });
  const step = () => {
    const contacts = physics.step(crowd.snapshot());
    streetProps.afterStep(contacts);
    destruction.afterStep(contacts, PHYSICS_DT);
    destruction.render(0.5);
    return contacts;
  };
  t.after(() => {
    destruction.dispose();
    streetProps.dispose();
    runtime.dispose();
    physics.dispose();
  });
  return { scene, city, physics, crowd, freeAt, runtime, destruction, step, life, street };
}

for (const name of ['qinghe', 'beijing', 'beijing&buildings=cmab', 'beijing&buildings=globfp', 'shanghai', 'guangzhou']) {
  test(name + ' places all three structure types clear of doors, actors and delivery routes', async (t) => {
    const { city, scene, destruction: d, step, freeAt } = await districtFixture(t, name);
    assert.equal(d.stats().rows, 12);
    const { panels } = d.snapshot();
    assert.ok(panels.length >= 36);
    assert.deepEqual(new Set(panels.map((p) => p.kind)), new Set(['shed', 'fence', 'hoarding']));
    assert.ok(scene.getObjectByName('breakable-street-structures').isInstancedMesh);
    for (const p of panels) assert.ok(freeAt(p.x, p.z, 0.5));
    for (const stop of city.locations) {
      assert.ok(d.clearSegment(stop, stop.roadPoint ?? stop, 1.6));
      if (city.real) {
        for (const destination of city.locations) {
          if (stop === destination) continue;
          const route = city.route(stop, destination);
          assert.ok(route.length >= 2);
          for (let i = 1; i < route.length; i++) assert.ok(d.clearSegment(route[i - 1], route[i], 0.77));
        }
      }
    }
    for (const { a, b } of city.walkerPaths ?? []) assert.ok(d.clearSegment(a, b, 0.6));
    for (let i = 0; i < 20; i++) assert.deepEqual(step(), []);
    assert.equal(d.stats().active, 0);
    assert.equal(d.stats().broken, 0);
  });
}

test('normal waterfront throttle breaks adjacent bays and opens a passage while the central lane stays clear', async (t) => {
  const { physics, crowd, freeAt, runtime, destruction: d, step, life, street } = await districtFixture(t, 'qinghe');
  const player = { x: 196, z: 96, speed: 0, heading: 0, steer: 0, time: 0 };
  const a = { x: 196, z: 86 }, b = { x: 196, z: 79 };
  const clear = (x, z, r) => freeAt(x, z, r) && d.clearSegment({ x, z }, { x, z }, r);
  const driving = createDriving({
    movement: createPlayerMovement(runtime, crowd, clear, physics.clearOfProps),
    groundAt: physics.floorAt, realMap: false, roadDistance: () => 16, life, street,
    lineClear: () => true,
    onImpact(state, lost, kind, contact) {
      assert.equal(kind, 'wall');
      assert.ok(d.impact(state, lost, contact.normal));
    },
  });
  driving.reset(player);
  crowd.setPlayer(player, false);
  step();
  assert.ok(d.clearSegment({ x: 200, z: -210 }, { x: 200, z: 210 }, 0.9));
  assert.ok(physics.queryPath(a, b).blocked);
  const keys = new Set(['w']), touches = new Map();
  let peakLinks = 0;
  for (let i = 0; i < 204; i++) {
    player.time += PHYSICS_DT;
    driving.update(player, PHYSICS_DT, { keys, touches, load: 0 });
    crowd.setPlayer(player, false);
    step();
    peakLinks = Math.max(peakLinks, physics.world.impulseJoints.len());
  }
  assert.ok(peakLinks > 0 && d.stats().cascades >= 2);
  assert.ok(d.stats().debris >= 21);
  assert.ok(d.clearSegment(a, b, 0.42) && !physics.queryPath(a, b).blocked);
  assert.ok(player.z < 82.5);
  assert.ok(d.snapshot().debris.some((p) => p.kind === 'roof' && p.y < 1.5));
  for (let i = 0; i < 500; i++) step();
  assert.equal(d.stats().active, 0);
  assert.ok(d.snapshot().debris.every((p) => p.y > physics.floorY - 0.01));
  d.reset();
  physics.reset();
  step();
  assert.ok(physics.queryPath(a, b).blocked);
  assert.equal(d.stats().debris, 0);
});

async function fixture(t, count = 1) {
  const scene = new Scene(), physics = await createPhysicsWorld();
  const rows = Array.from({ length: count }, (_, i) =>
    ({ x: 0, floor: 0, z: i * 20, kind: 'shed', heading: 0, count: 5 }));
  const d = createDestruction({ scene, physics, rows });
  t.after(() => { d.dispose(); physics.dispose(); });
  function step() {
    const contacts = physics.step();
    d.afterStep(contacts);
    return contacts;
  }
  step();
  return { d, scene, physics, step };
}

test('minor contact stays intact, a local break leaves its neighbours, and a heavy moving body tears out the row', async (t) => {
  const { d, physics, step } = await fixture(t);
  const { world, RAPIER: R } = physics;
  const rider = { x: 0, z: 1.18, heading: 0 };
  assert.equal(d.impact(rider, 3), false);
  assert.equal(d.impact(rider, 9, { x: 1, z: 0 }), false);
  assert.ok(d.impact(rider, 4.25));
  assert.equal(world.impulseJoints.len(), 2);
  for (let i = 0; i < 100; i++) step();
  assert.equal(d.stats().broken, 1);
  assert.equal(world.impulseJoints.len(), 0);
  assert.equal(physics.queryPath({ x: 0, z: 2 }, { x: 0, z: -2 }).blocked, false);
  assert.equal(physics.queryPath({ x: 1.7, z: 2 }, { x: 1.7, z: -2 }).blocked, true);
  d.reset();
  physics.reset();
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
    .setTranslation(0, 0.8, 5).setLinvel(0, 0, -16).setCcdEnabled(true));
  const collider = world.createCollider(R.ColliderDesc.ball(0.4).setMass(50).setCollisionGroups((8 << 16) | 15), body);
  const untag = physics.tagCollider(collider, 'tumbling-bike');
  const events = [];
  for (let i = 0; i < 110; i++) events.push(...step());
  assert.ok(events.some(({ a, b, impulse }) => [a, b].includes('tumbling-bike') && [a, b].includes('panel-2') && impulse > 100));
  assert.equal(d.stats().broken, 5);
  assert.equal(d.stats().debris, 35);
  untag();
  world.removeRigidBody(body);
});

test('simultaneous collapses have a hard debris budget, and reset and disposal release all moving bodies and joints', async (t) => {
  const { d, scene, physics, step } = await fixture(t, 5);
  const { world } = physics;
  const mesh = scene.getObjectByName('breakable-street-structures');
  const home = new Matrix4(), moved = new Matrix4();
  mesh.getMatrixAt(0, home);
  const count = world.colliders.len();
  for (let i = 0; i < 5; i++) d.impact({ x: 0, z: 20 * i + 1.2 }, 15);
  for (let i = 0; i < 100; i++) {
    step();
    d.render(0.5);
    assert.ok(d.stats().debris <= d.stats().limit);
  }
  assert.ok(d.stats().discarded > 0);
  assert.equal(physics.stats().props, d.stats().debris);
  mesh.getMatrixAt(0, moved);
  assert.ok(!home.equals(moved));
  d.reset();
  mesh.getMatrixAt(0, moved);
  assert.ok(home.equals(moved));
  assert.equal(world.colliders.len(), count);
  assert.equal(physics.stats().props, 0);
  assert.equal(world.impulseJoints.len(), 0);
  assert.equal(d.stats().broken, 0);
  assert.ok(d.impact({ x: 0, z: 1.2 }, 15));
  assert.ok(world.impulseJoints.len() > 0);
  d.dispose();
  assert.equal(world.impulseJoints.len(), 0);
  assert.equal(world.bodies.len(), 0);
  assert.equal(world.colliders.len(), physics.stats().staticTargets);
  assert.equal(scene.getObjectByName('breakable-street-structures'), undefined);
});
