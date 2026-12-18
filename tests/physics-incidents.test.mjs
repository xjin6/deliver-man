import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { createCrowd } from '../crowd-collision.js';
import { createPlayerMovement } from '../player-movement.js';
import { createTrafficClearance } from '../traffic-clearance.js';
import { createVehicle } from '../vehicles.js';
import { batchRider } from '../render-quality.js';
import { createRider } from '../rider3d.js';
import { createDriving } from '../physics/driving.js';
import { createIncidents } from '../physics/incidents.js';
import { createPhysicsWorld, PHYSICS_DT as dt } from '../physics/world.js';

async function ride(t, { car = false, rain = 0 } = {}) {
  const scene = new Scene(), rider = createRider(), physics = await createPhysicsWorld();
  batchRider(rider.group);
  scene.add(rider.group);
  const crowd = createCrowd(), city = { traffic: [] };
  if (car) {
    const mesh = createVehicle().group;
    mesh.position.z = -21;
    scene.add(mesh);
    city.traffic.push({mesh, speed:0});
    createTrafficClearance(crowd, city.traffic).register();
  }
  const state = {x:0, z:0, speed:0, steer:0, heading:0, time:0, cruise:false};
  const street = { actors:[], beginFall:()=>null };
  const runtime = {
    move: (p, dx, dz, o) => physics.queryPath(p, {x:p.x+dx, z:p.z+dz}, o.radius, o.height),
  };
  const movement = createPlayerMovement(runtime, crowd, () => true, physics.clearOfProps);
  const incidents = createIncidents({scene, physics, crowd, rider, city, street, runtime,
    rows:[], feedback:{impact(){}}});
  const driving = createDriving({
    movement, groundAt:physics.floorAt, roadDistance:()=>0, street,
    life:{signalAt:()=>null, weather:{grip:1-.17*rain}},
    onImpact:incidents.collide,
  });
  const controls = {keys:new Set(['w']), touches:new Map(), load:1};
  function tick() {
    state.time += dt;
    crowd.beginFrame();
    if (!incidents.active) {
      crowd.setPlayer(state, false);
      driving.update(state, dt, controls);
      rider.update(state.speed, state.steer, state.time, driving.pose);
      if (!incidents.applyRide(state, dt, driving.pose, rain, controls.load))
        crowd.setPlayer(state, false);
    }
    const contacts = physics.step(crowd.snapshot().filter(incidents.hasKinematicProxy));
    assert.ok(contacts.every(h => h.a !== h.b));
    incidents.afterStep(contacts, dt, state);
    incidents.render(.5, state.time);
  }
  t.after(() => { incidents.dispose(); physics.dispose(); });
  return {tick, controls, physics, state, city, crowd, movement, incidents};
}

test('manual traffic impact finds the struck vehicle through the full wheelbase sweep', async t => {
  const {tick, incidents, state, city, crowd, physics, movement} = await ride(t, {car:true});
  for (let i=0; i<240 && !incidents.active; i++) tick();
  const {crash, damage} = incidents.stats();
  assert.equal(crash.last?.reason, 'traffic');
  assert.equal(crash.count, 1);
  assert.equal(damage.affectedVehicles, 2);
  assert.ok(damage.parts.some(p => p.kind === 'bumper'));
  assert.equal(city.traffic[0].mesh.getObjectByName('sedan-front-bumper').visible, false);
  assert.equal(physics.stats().actors, 1, 'only the car proxy should remain');
  assert.equal(crowd.snapshot().length, 3, 'crowd must still avoid the rider and scooter');
  for (let i=0; i<240; i++) tick();
  assert.equal(incidents.ready, true);
  assert.ok(Number.isFinite(state.x+state.z));
  assert.equal(incidents.recover({safeParking:()=>null}), null);
  assert.equal(incidents.active, true, 'failed placement keeps the whole rig intact');
  const safe = incidents.recover(movement);
  assert.ok(safe && movement.fitsBike(safe));
  assert.equal(physics.world.impulseJoints.len(), 0);
  assert.ok(incidents.stats().damage.detached >= 3);
  incidents.reset();
  assert.equal(physics.stats().props, 0);
  assert.equal(city.traffic[0].mesh.getObjectByName('sedan-front-bumper').visible, true);
});

test('sustained wet steering slides first and dents the scooter only after physical contact', async t => {
  const {tick, incidents, controls, state} = await ride(t, {rain:1});
  for (let i=0; i<240 && state.speed<14; i++) tick();
  controls.keys.add('d');
  for (let i=0; i<100 && !incidents.active; i++) tick();
  const sliding = incidents.stats();
  assert.equal(sliding.crash.last?.reason, 'skid');
  assert.equal(sliding.damage.detached, 0);
  assert.equal(sliding.damage.bikeDent, 0);
  for (let i=0; i<120; i++) tick();
  const fallen = incidents.stats();
  assert.ok(fallen.crash.maxTilt > 1.1);
  assert.ok(fallen.damage.bikeDent > 0 || fallen.damage.detached > 0);
});

test('a dry turn and short wet steering corrections retain normal control', async t => {
  for (const rain of [0,1]) {
    const {tick, incidents, controls, state} = await ride(t, {rain});
    for (let i=0; i<240 && state.speed<14; i++) tick();
    controls.keys.add('d');
    for (let i=0; i<120; i++) {
      if (rain && i===18) controls.keys.delete('d');
      tick();
    }
    assert.equal(incidents.active, false);
    assert.equal(incidents.stats().damage.maxDent, 0);
  }
});
