import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createScooterPhysics, scooterMass } from '../physics/scooter.js';
import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';

function simulate(speed = 0, hz = 60) {
  const bike = createScooterPhysics();
  const state = { x: 0, z: 0, speed, heading: 0, steer: 0 };
  function advance(frames, command) {
    for (let i = 0; i < frames; i++) {
      const next = bike.step(1 / hz, { ...state, ...command });
      Object.assign(state, next);
      state.x += next.dx;
      state.z += next.dz;
    }
    return state;
  }
  return { ...bike, advance, state };
}

test('rider weight loads the wheel springs and changes response independently of orders',()=>{
  assert.equal(scooterMass(0,70),158);
  assert.equal(scooterMass(0,80)-scooterMass(0,55),25);
  const heavy=createScooterPhysics(),light=createScooterPhysics();
  for(let i=0;i<100;i++) {
    heavy.step(1/60,{riderKg:115});light.step(1/60,{riderKg:50});
  }
  assert.ok(heavy.pose.rearTravel>light.pose.rearTravel+.015);
  assert.ok(heavy.pose.frontTravel>light.pose.frontTravel+.01);
  const launch=riderKg=>simulate().advance(60,{riderKg,desiredSpeed:16}).speed;
  assert.ok(launch(110)<launch(55));
  assert.equal(launch(NaN),launch(70));
});

test('motor torque, drag, rain and loaded mass change acceleration and stopping distance', () => {
  const accelerate = (load) => simulate().advance(60, { desiredSpeed: 23, load }).speed;
  assert.ok(scooterMass(2) > scooterMass(0));
  assert.ok(accelerate(2) < accelerate(0));
  assert.equal(simulate().advance(360, { desiredSpeed: 23 }).speed, 23);
  function stoppingDistance(options) {
    const state = simulate(16.5).advance(360, { desiredSpeed: 0, ...options });
    assert.equal(state.speed, 0);
    return -state.z;
  }
  const dry = stoppingDistance({ brake: true });
  const wet = stoppingDistance({ brake: true, grip: 0.83 });
  assert.ok(dry > 10 && dry < 12);
  assert.ok(wet > 1.3 * dry);
  assert.ok(stoppingDistance({ brake: true, grip: 0.83, load: 2 }) > wet);
  assert.ok(stoppingDistance({ brake: false }) > 2 * dry);
});

test('wet turns run wide and a tyre at the limit sheds speed without steering the wrong way', () => {
  function turn(grip) {
    const bike = simulate(16.5);
    for (let i = 0; i < 60; i++) {
      bike.advance(1, { steering: 1, desiredSpeed: 16.5, grip });
      assert.ok(bike.state.dx <= 0);
    }
    return bike;
  }
  const dry = turn(1),
    wet = turn(0.83);
  assert.ok(dry.state.heading > wet.state.heading && dry.state.x < wet.state.x);
  assert.ok(wet.pose.slip > dry.pose.slip && dry.pose.slip > 0.05);
  assert.ok(wet.pose.lean > 0 && wet.state.speed < 16.5);
  dry.advance(90, { steering: 0, desiredSpeed: 16.5 });
  assert.ok(Math.abs(dry.pose.lean) < 0.001 && Math.abs(dry.pose.slip) < 0.001);
  const reverse = simulate(-4).advance(30, { steering: 1, desiredSpeed: -4 });
  assert.ok(reverse.heading < 0 && reverse.z > 0);
});

test('parked wheels hold position, while navigation can still reorient at a junction', () => {
  const bike = simulate();
  bike.advance(60, { steering: 1, brake: true });
  assert.equal(bike.state.heading, 0);
  assert.equal(bike.pose.lean, 0);
  assert.ok(bike.pose.wheelSteer > 0);
  bike.advance(120, { steering: 1, cruise: true });
  assert.ok(bike.state.heading > 1.5);
  assert.equal(Math.hypot(bike.state.x, bike.state.z), 0);
  assert.equal(bike.pose.slip, 0);
});

test('braking loads the fork and the suspension rebounds after stopping', () => {
  const bike = simulate(10);
  bike.advance(10, { brake: true });
  assert.ok(bike.pose.pitch < -0.04 && bike.pose.braking > 0.95);
  assert.ok(bike.pose.frontTravel > 0.04 && bike.pose.rearTravel < -0.02);
  bike.advance(52, { brake: true });
  assert.ok(bike.pose.pitch > 0);
  bike.advance(90, {});
  assert.equal(bike.state.speed, 0);
  assert.ok(Math.abs(bike.pose.pitch) < 0.0001 && bike.pose.braking < 0.0001);
});

test('the two suspension contacts encounter a kerb one wheelbase apart', () => {
  const bike = simulate(6);
  const groundAt = (_, z) => (z < -1.5 ? 0.162 : 0.02);
  let front, rear;
  for (let i = 0; i < 90; i++) {
    bike.advance(1, { desiredSpeed: 6, groundAt });
    if (bike.pose.frontTravel > 0.05) front ??= i;
    if (bike.pose.rearTravel > 0.05) rear ??= i;
  }
  assert.ok(Math.abs((6 * (rear - front)) / 60 - 1.38) < 0.1);
  assert.ok(Math.abs(bike.pose.heave - 0.162) < 0.0001 && Math.abs(bike.pose.pitch) < 0.0001);
});

test('impact feedback scales with lost speed, decays at rest, and never moves a blocked root', () => {
  const bike = simulate();
  bike.impact(2);
  const gentle = bike.pose.impact;
  bike.impact(12, 0.7);
  assert.ok(bike.pose.impact > gentle * 4);
  bike.advance(3, {});
  assert.ok(bike.pose.lean < 0 && bike.pose.frontTravel > 0.01);
  bike.advance(120, {});
  assert.equal(Math.hypot(bike.state.x, bike.state.z), 0);
  assert.ok(Object.values(bike.pose).every((v) => Math.abs(v) < 0.0001));
  bike.impact(20);
  bike.reset();
  assert.ok(Object.values(bike.pose).every((v) => v === 0));
});

test('vehicle integration agrees across render rates and tolerates invalid sensor samples', () => {
  const results = [30, 60, 120].map((hz) => {
    const bike = simulate(9, hz);
    bike.advance(hz, { desiredSpeed: 15, steering: -0.65, grip: 0.9, load: 1 });
    return [bike.state.x, bike.state.z, bike.state.heading, bike.state.speed, bike.pose.lean];
  });
  for (const row of results) row.forEach((v, i) => assert.ok(Math.abs(v - results[0][i]) < 1e-7));
  const bike = createScooterPhysics();
  const next = bike.step(0.05, { speed: NaN, steer: NaN, heading: NaN, groundAt: () => NaN });
  assert.ok([...Object.values(next), ...Object.values(bike.pose)].every(Number.isFinite));
});

test('batched scooter plants wheels, keeps hands on the turning grips and deploys the stand when parked', () => {
  const rider = createRider(),
    root = rider.group;
  root.position.set(21, 0, -13);
  root.rotation.y = 0.8;
  batchRider(root);
  const bars = root.getObjectByName('scooter-handlebars');
  const wheel = root.getObjectByName('front-wheel');
  const rear = root.getObjectByName('rear-wheel');
  const stand = root.getObjectByName('scooter-stand');
  const bike = simulate(2);
  const groundAt = (_, z) => (z < -0.5 ? 0.162 : 0.02);
  bike.advance(1, { desiredSpeed: 2, groundAt });
  rider.update(2, 0, 0, bike.pose);
  root.updateMatrixWorld(true);
  const height = (object) => object.getWorldPosition(new THREE.Vector3()).y - 0.289;
  assert.ok(Math.abs(height(wheel) - 0.162) < 0.001 && Math.abs(height(rear) - 0.02) < 0.001);
  for (const sign of [1, -1]) {
    rider.update(4, sign, 1, { wheelSteer: 0.47 * sign, lean: 0.24 * sign, acceleration: 7 });
    root.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const knuckle = root.getObjectByName('finger3-1.' + side).getWorldPosition(new THREE.Vector3());
      const hand = bars.worldToLocal(knuckle);
      assert.ok(Math.abs(Math.abs(hand.x) - 0.3) < 0.025 && Math.hypot(hand.y, hand.z) < 0.045);
    }
  }
  assert.ok(stand.rotation.x < -1);
  rider.setMounted(false);
  assert.equal(stand.rotation.x, 0);
  assert.equal(root.getObjectByName('character-player').visible, false);
  assert.deepEqual(root.position.toArray(), [21, 0, -13]);
  assert.equal(root.rotation.y, 0.8);
});
