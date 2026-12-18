import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulationClock } from '../physics/clock.js';
import { createPhysicsWorld, PHYSICS_DT } from '../physics/world.js';
import { createDriving } from '../physics/driving.js';
import { createContactFeedback } from '../physics/feedback.js';
import { createPlayerMovement } from '../player-movement.js';
import { createCrowd } from '../crowd-collision.js';

test('render cadence does not change a rigid-body drop, and a long stall cannot queue seconds of catch-up', async (t) => {
  const p = await createPhysicsWorld();
  t.after(p.dispose);
  const R = p.RAPIER,
    clock = createSimulationClock(PHYSICS_DT);
  const body = p.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(2, 5, 0));
  const collider = p.world.createCollider(R.ColliderDesc.ball(0.18), body);
  p.registerProp({ id: 'drop', body, colliders: [collider] });
  const samples = [];
  for (const hz of [30, 60, 120]) {
    p.reset();
    clock.reset();
    body.setTranslation({ x: 2, y: 5, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < hz / 2; i++) clock.advance(1 / hz, () => p.step());
    assert.equal(p.stats().steps, 30);
    samples.push(body.translation().y);
  }
  assert.ok(samples[0] < 4 && Math.max(...samples) - Math.min(...samples) < 1e-5);
  const blend = clock.advance(6, () => p.step());
  assert.equal(p.stats().steps, 35);
  assert.ok(blend >= 0 && blend < 1);
  clock.advance(0, () => assert.fail('stale backlog after stall'));
});

test('loose parcels prevent materializing on top of a prop but do not become navigation walls', async (t) => {
  const p = await createPhysicsWorld();
  t.after(p.dispose);
  const R = p.RAPIER;
  const body = p.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(1.03, 0.2, 0));
  const collider = p.world.createCollider(R.ColliderDesc.cuboid(0.28, 0.2, 0.2), body);
  p.registerProp({ id: 'package', body, colliders: [collider] });
  p.step();
  const crowd = createCrowd(),
    scooter = { x: 0, z: 0, heading: 0 };
  const motion = createPlayerMovement(
    { move: (a, x, z, o) => p.queryPath(a, { x: a.x + x, z: a.z + z }, o.radius, o.height) },
    crowd,
    () => true,
    p.clearOfProps,
  );
  assert.ok(motion.dismountPoint(scooter).x < 0);
  assert.ok(motion.walk({ x: 0.52, z: 0 }, 0.64, 0).x > 1.03);
  assert.equal(motion.fitsBike({ x: 1.04, z: 0, heading: 0 }), false);
});

test('a measured prop impulse affects speed and suspension only for direct contact, with no speed reversal', () => {
  const drive = createDriving({}),
    impulses = [];
  const feedback = createContactFeedback({
    runtime: { impact: (...args) => impulses.push(args) },
    driving: drive,
    audio: () => null,
  });
  const state = { speed: 8, heading: 0, x: 0, z: 0, time: 1 };
  const props = { items: [{ id: 'prop-0', kind: 'parcel' }] };
  const event = { a: 'prop-0', b: 'traffic-2', x: 1, y: 0.3, z: -0.2, impulse: 31.6 };
  feedback.process([event], state, props, true, 0);
  assert.equal(state.speed, 8);
  assert.equal(impulses.length, 0);
  feedback.process([{ ...event, b: 'player' }], state, props, true, 0);
  assert.ok(Math.abs(state.speed - 7.8) < 1e-6);
  assert.ok(drive.pose.impact > 0);
  assert.equal(impulses.length, 1);
  state.speed = -0.45;
  feedback.process([{ ...event, b: 'player', impulse: 9000 }], state, props, true, 2);
  assert.ok(state.speed < 0 && state.speed > -0.45);
  feedback.reset();
  assert.equal(feedback.stats().propHits, 0);
});

test('Qinghe cruise turns out of the first shop, gives way and completes the gate approach', () => {
  const crowd = createCrowd();
  const courier = { x: 8.5, z: 16.3 };
  const destination = { x: 11.89, z: -99 };
  // The rider remounts facing the shop. Accelerating along this old yaw
  // used to trigger a near miss with the waiting courier and cancel cruise.
  const state = { x: 7.025, z: 20.399, heading: -.986, speed: 0, steer: 0, time: 8,
    cruise: true, autopath: [{ x: 0, z: -87 }, destination] };
  const crossing = { x: 7.025 * 87 / 107.399, z: 0 };
  crowd.set('courier', courier);
  crowd.set('crossing', crossing);
  const movement = createPlayerMovement({
    move: (p, dx, dz) => ({ x: p.x + dx, z: p.z + dz }),
  }, crowd, () => true);
  const driving = createDriving({
    movement, roadDistance: () => 0, lineClear: () => true,
    life: { signalAt: () => null, weather: {} },
    street: { actors: [courier] }, onImpact() {},
  });
  const controls = { keys: new Set(), touches: new Map(), destination, load: 1 };
  let stopped = 0;
  for (let i=0; i<1800 && state.cruise; i++) {
    state.time += PHYSICS_DT;
    crowd.beginFrame();
    crowd.setPlayer(state,false);
    driving.update(state,PHYSICS_DT,controls);
    const gap = Math.hypot(state.x-courier.x,state.z-courier.z);
    if (gap < 4.8) assert.ok(state.speed < 3, 'near-miss threshold reached beside the courier');
    if (stopped < 12) {
      assert.ok(state.z > 1.33, 'passed through the person crossing the route');
      if (state.z < 1.4 && state.speed === 0 && ++stopped === 12) crowd.remove('crossing');
    }
  }
  assert.equal(stopped,12);
  assert.equal(state.cruise,false);
  assert.equal(state.speed,0);
  assert.ok(Math.hypot(state.x-destination.x,state.z-destination.z)<4.55);
});
