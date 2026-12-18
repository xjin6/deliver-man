import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';
import { createVehicle } from '../vehicles.js';
import { createPhysicsWorld } from '../physics/world.js';
import { createVehicleDamage } from '../physics/damage.js';

async function setup(t, count = 2) {
  const scene = new Scene(), rider = createRider();
  batchRider(rider.group);
  scene.add(rider.group);
  const traffic = Array.from({length: count}, (_, i) => {
    const mesh = createVehicle().group;
    mesh.position.set(i * 5, 0, -3.15);
    scene.add(mesh);
    return { mesh };
  });
  const physics = await createPhysicsWorld();
  const damage = createVehicleDamage({scene, physics, rider, traffic});
  t.after(() => { damage.dispose(); physics.dispose(); });
  return {scene, rider, physics, damage, cars: traffic.map(o => o.mesh)};
}

test('plastic dents accumulate only on the struck bodywork and reset to the shared mesh', async t => {
  const {rider, damage, cars:[car, pristine]} = await setup(t);
  const paint = car.getObjectByName('sedan-paint');
  const twin = pristine.getObjectByName('sedan-paint');
  const original = paint.geometry, initial = original.attributes.position.array.slice();
  assert.equal(twin.geometry, original);
  damage.impact({}, 1.5, {hitId:'traffic-0'});
  assert.equal(paint.geometry, original);
  assert.equal(damage.stats().affectedVehicles, 0);
  damage.impact({}, 4, {hitId:'traffic-0'});
  const light = damage.stats();
  assert.ok(light.bikeDent > 0 && light.affectedVehicles === 2);
  assert.equal(light.detached, 0);
  assert.notEqual(paint.geometry, original);
  const positions = paint.geometry.attributes.position;
  const rest = positions.array.slice();
  for (let i=0; i<5; i++) damage.impact({}, 15, {hitId:'traffic-0'});
  const heavy = damage.stats();
  assert.ok(heavy.bikeDent > light.bikeDent && heavy.bikeDent <= .122001);
  assert.ok(heavy.maxDent > light.maxDent && heavy.maxDent <= .330001);
  assert.equal(heavy.detached, 3);
  assert.equal(twin.geometry, original);
  assert.deepEqual(original.attributes.position.array, initial);
  assert.notDeepEqual(positions.array, rest);
  // A head-on dent should never move the opposite end of the same car.
  for (let i=0; i<rest.length; i+=3)
    if (rest[i+2] < 0) assert.deepEqual(positions.array.subarray(i,i+3), rest.subarray(i,i+3));
  rider.setMounted(false);
  rider.setMounted(true);
  assert.equal(rider.group.getObjectByName('right-mirror').visible, false);
  damage.reset();
  assert.equal(paint.geometry, original);
  assert.equal(rider.group.getObjectByName('right-mirror').visible, true);
  assert.equal(damage.stats().maxDent, 0);
});

test('mirror, guard and near bumper detach once, fall under gravity and leave no bodies after reset', async t => {
  const {scene, physics, rider, damage, cars:[car]} = await setup(t);
  const before = physics.world.bodies.len();
  damage.impact({}, 13, {side:.3, hitId:'traffic-0'});
  const start = damage.stats().parts;
  assert.deepEqual(start.map(p => p.kind).sort(), ['bumper', 'mirror', 'mudguard']);
  assert.equal(car.getObjectByName('sedan-front-bumper').visible, false);
  assert.equal(car.getObjectByName('sedan-rear-bumper').visible, true);
  assert.equal(rider.group.getObjectByName('left-mirror').visible, false);
  assert.equal(rider.group.getObjectByName('front-mudguard').visible, false);
  assert.equal(physics.world.bodies.len(), before + 3);
  for (let i=0; i<240; i++) damage.afterStep(physics.step());
  damage.render(1);
  damage.stats().parts.forEach((part,i) => {
    const node = scene.getObjectByName('detached-' + part.kind);
    assert.ok(node.position.y > 0 && node.position.y < .2);
    assert.ok(node.position.distanceTo(new Vector3().copy(start[i])) > .25);
    assert.ok(node.position.distanceTo(part) < 1e-5 && node.quaternion.w !== 1);
  });
  damage.reset();
  assert.equal(physics.world.bodies.len(), before);
  assert.equal(physics.stats().props, 0);
  assert.equal(car.getObjectByName('sedan-front-bumper').visible, true);
  assert.equal(scene.getObjectByName('detached-bumper'), undefined);
});

test('a rolling scooter can strike another car after ejection, including a rotated side panel', async t => {
  const {cars:[car], damage} = await setup(t);
  car.rotation.y = Math.PI / 2;
  const strike = local => {
    const p = car.localToWorld(local);
    damage.afterStep([{a:'traffic-0', b:'wreck-bike', impulse:220, x:p.x, y:p.y, z:p.z}]);
  };
  strike(new Vector3(.92,.73,0));
  assert.equal(damage.stats().affectedVehicles, 1);
  assert.equal(damage.stats().detached, 0);
  assert.equal(damage.stats().bikeDent, 0);
  strike(new Vector3(0,.5,-2.1));
  assert.equal(car.getObjectByName('sedan-rear-bumper').visible, false);
  assert.equal(car.getObjectByName('sedan-front-bumper').visible, true);
});

test('debris budget recycles only loose parts and restart restores every vehicle', async t => {
  const {physics, cars, damage} = await setup(t, 26);
  for (const [i,car] of cars.entries()) {
    const p = car.localToWorld(new Vector3(0,.4,2.1));
    damage.afterStep([{a:'wreck-bike', b:'traffic-'+i, impulse:200, ...p}]);
  }
  assert.equal(damage.stats().detached, 26);
  assert.equal(damage.stats().liveParts, 24);
  assert.equal(physics.stats().props, 24);
  assert.ok(cars.every(car => !car.getObjectByName('sedan-front-bumper').visible));
  damage.reset();
  assert.ok(cars.every(car => car.getObjectByName('sedan-front-bumper').visible));
  assert.equal(physics.stats().props, 0);
});
