import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Scene } from 'three';
import { createCity } from '../city3d.js';
import { createCrowd } from '../crowd-collision.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createTrafficClearance } from '../traffic-clearance.js';
import { createWaterfront } from '../waterfront.js';
import { createWorldLife } from '../world-life.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';
import { createPlayerMovement } from '../player-movement.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { distance, projectSegment } from '../real-maps/navigation.js';
import { createPhysicsWorld, PHYSICS_DT } from '../physics/world.js';
import { createStreetProps } from '../physics/props.js';
import { createDriving } from '../physics/driving.js';

async function fixture(t, label = 'qinghe') {
  const scene = new Scene(),
    crowd = createCrowd();
  const data = selectionFromHash('#city=' + label).data;
  const district = data && createRealDistrict(scene, data);
  const city = district || createCity(scene);
  const waterfront = district ? null : createWaterfront(scene);
  const life = createWorldLife(scene, { district, crowd });
  const colliders = [
    ...city.colliders,
    ...(waterfront?.colliders ?? []),
    ...life.closures,
    ...life.solidProps,
  ];
  const street = createEncounterWorld(scene, { locations: city.locations, colliders, district, crowd });
  const boxes = [...colliders, ...street.colliders];
  createTrafficClearance(crowd, city.traffic).register();
  const freeAt = (x, z, r) =>
    (!district || district.freeAt(x, z, r)) &&
    !boxes.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
  const physics = await createPhysicsWorld({ city, boxes });
  const props = createStreetProps({ scene, city, physics, crowd, freeAt });
  t.after(() => {
    props.dispose();
    physics.dispose();
  });
  function step(snapshot = []) {
    const impacts = physics.step(snapshot);
    props.afterStep(impacts);
    return impacts;
  }
  return { scene, city, crowd, physics, props, freeAt, step, life, street };
}

for (const map of [
  'qinghe',
  'beijing',
  'beijing&buildings=cmab',
  'beijing&buildings=globfp',
  'shanghai',
  'guangzhou',
]) {
  test(map + ' has stable, clear street props at both starts and across the neighbourhood', async (t) => {
    const { scene, city, crowd, props, freeAt, physics, step } = await fixture(t, map);
    const initial = props.snapshot(),
      actors = crowd.snapshot();
    const first = city.locations.find((p) => p.id === 'r1');
    const starts = [city.spawn ?? { x: first.x - 5.1, z: first.z }, city.exploreSpawn ?? { x: 196, z: 96 }];
    assert.ok(initial.length >= 20);
    assert.deepEqual(new Set(initial.map((p) => p.kind)), new Set(['stool', 'parcel', 'cone']));
    assert.equal(scene.getObjectByName('dynamic-street-props').children.length, 4);
    for (const [i, origin] of starts.entries()) {
      assert.ok(distance(initial[i], origin) < 6.5);
      assert.ok(crowd.staticClear(origin, initial[i], 0.32));
    }
    for (const [i, p] of initial.entries()) {
      assert.ok(freeAt(p.x, p.z, 0.5));
      assert.ok(Math.abs(p.y - p.height / 2 - physics.floorAt(p.x, p.z)) < 0.001);
      assert.ok(actors.every((a) => distance(a, p) > a.radius + a.halfSegment + 0.4));
      assert.ok(initial.slice(i + 1).every((q) => distance(p, q) > 0.9));
      for (const site of city.locations) {
        assert.ok(distance(site, p) > 2);
        if (site.roadPoint) assert.ok(distance(p, projectSegment(p, site, site.roadPoint)) > 1.6);
      }
    }
    for (let i = 0; i < 150; i++) step(actors);
    assert.equal(physics.stats().contacts, 0, 'no artificial impacts on the first physics tick');
    assert.equal(props.stats().sleeping, initial.length);
    assert.ok(props.snapshot().every((p, i) => distance(p, initial[i]) < 0.005));
  });
}

test('walking forward on the promenade topples the cone, and restart clears motion and interpolation', async (t) => {
  const { props, physics, step, scene } = await fixture(t);
  const walker = { id: 'player', kind: 'person', x: 197.03, z: 96, radius: 0.32 };
  const cone = props.items[1],
    matrix = new Matrix4();
  for (let i = 0; i < 100; i++) step([walker]);
  assert.ok(cone.body.isSleeping());
  const impacts = [];
  for (let i = 0; i < 290; i++) {
    walker.z -= 1.65 * PHYSICS_DT;
    impacts.push(...step([walker]));
    props.render(0.5);
    cone.mesh.getMatrixAt(cone.slot, matrix);
    assert.ok(Math.abs(matrix.elements[14] - (cone.previous.p.z + cone.current.p.z) / 2) < 0.001);
  }
  assert.ok(impacts.some((e) => [e.a, e.b].includes('player') && e.impulse > 1));
  assert.ok(distance(cone.home, cone.body.translation()) > 1);
  assert.ok(Math.hypot(cone.current.q.x, cone.current.q.z) > 0.6);
  props.reset();
  physics.reset();
  props.render(0);
  cone.mesh.getMatrixAt(cone.slot, matrix);
  assert.ok(Math.abs(matrix.elements[14] - cone.home.z) < 0.001);
  assert.ok(props.snapshot().every((p) => p.speed === 0 && distance(p, p.home) < 0.001));
  props.dispose();
  assert.equal(scene.getObjectByName('dynamic-street-props'), undefined);
  assert.equal(physics.world.bodies.len(), 0);
  assert.equal(physics.world.colliders.len(), physics.stats().staticTargets);
});

test('a scooter tips the cone instead of pinning it upright against the front wheel', async (t) => {
  const { scene, city, crowd, props, physics, life, street, step, freeAt } = await fixture(t);
  const runtime = createOpenGameRuntime(scene, { physics });
  t.after(runtime.dispose);
  const driving = createDriving({
    movement: createPlayerMovement(runtime, crowd, freeAt),
    groundAt: physics.floorAt,
    realMap: false,
    roadDistance: (p) => Math.abs(p.x),
    life,
    street,
    lineClear: () => true,
    onImpact() {},
  });
  const cone = props.items[0],
    shop = city.locations.find((s) => s.id === 'r1');
  const throttle = new Set(['w']),
    brake = new Set([' ']),
    touches = new Map();
  for (const [offset, heading] of [
    [0, 0],
    [0.24, 0],
    [0.24, 0.1],
  ]) {
    const player = { x: shop.x - 5.1 + offset, z: shop.z, heading, speed: 0, steer: 0, time: 0 };
    driving.reset(player);
    props.reset();
    crowd.setPlayer(player, false);
    physics.reset(crowd.snapshot());
    // Reproduce opening the phone at shift start, accelerating from rest for
    // 1.65 s, then braking. A large impact alone does not prove a cone tipped.
    for (let i = 0; i < 120; i++) step(crowd.snapshot());
    assert.ok(cone.body.isSleeping());
    let firstContact,
      peakTilt = 0;
    for (let i = 0; i < 420; i++) {
      player.time += PHYSICS_DT;
      driving.update(player, PHYSICS_DT, { keys: i < 99 ? throttle : brake, touches, load: 0 });
      crowd.setPlayer(player, false);
      for (const event of step(crowd.snapshot())) {
        if (![event.a, event.b].includes('player') || ![event.a, event.b].includes(cone.id)) continue;
        firstContact ??= i;
        driving.propContact(player, event.impulse, event.x - player.x, 0);
      }
      if (i - firstContact < 45) {
        const q = cone.body.rotation();
        peakTilt = Math.max(peakTilt, Math.hypot(q.x, q.z));
      }
    }
    assert.ok(
      firstContact < 99 && peakTilt > 0.65,
      'no prompt tilt at offset ' + offset + ', heading ' + heading,
    );
    assert.ok(cone.body.isSleeping() && cone.body.translation().y < cone.home.y);
  }
});

test('a falling stool tumbles and rebounds more than a sliding parcel, then both sleep', async (t) => {
  const { props, step } = await fixture(t);
  const rebounds = {};
  for (const kind of ['parcel', 'stool']) {
    props.reset();
    const { body, home } = props.items.find((p) => p.kind === kind);
    body.setTranslation({ ...home, y: home.y + 1.2 }, true);
    body.setLinvel({ x: -1.47, y: 0, z: 0.14 }, true);
    if (kind === 'stool') body.setAngvel({ x: 3, y: 2, z: 4 }, true);
    let descent = 0,
      rebound = 0;
    for (let i = 0; i < 300; i++) {
      step();
      const vy = body.linvel().y;
      descent = Math.min(descent, vy);
      rebound = Math.max(rebound, vy);
    }
    assert.ok(descent < -3 && body.isSleeping());
    assert.ok(distance(body.translation(), home) > 0.4);
    rebounds[kind] = rebound;
  }
  assert.ok(rebounds.stool > rebounds.parcel + 0.3);
  const escaped = props.items[0];
  escaped.body.setTranslation({ x: 500, y: -12, z: 0 }, true);
  step();
  assert.equal(props.stats().recoveries, 1);
  assert.ok(distance(escaped.body.translation(), escaped.home) < 0.001);
});
