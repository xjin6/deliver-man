import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CITY, createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createEncounterWorld } from '../encounter-world.js';

const city = createCity(new THREE.Scene());
const coast = createWaterfront(new THREE.Scene());
function setup() {
  const scene = new THREE.Scene();
  const street = createEncounterWorld(scene, { locations: city.locations, colliders: [...city.colliders, ...coast.colliders] });
  return { scene, street };
}
const closestRoad = value => CITY.roads.reduce((a, b) => Math.abs(a - value) < Math.abs(b - value) ? a : b);
const free = (point, boxes, radius) => boxes.every(b => point.x <= b.minX - radius || point.x >= b.maxX + radius
  || point.z <= b.minZ - radius || point.z >= b.maxZ + radius);

// The original navigation tests know only about city geometry. Check the new
// furniture against the actual delivery approaches and the central coastal lane.
test('all seven service doors and both starting points remain accessible with encounter props', () => {
  const { street } = setup();
  for (const p of city.locations) {
    const x = closestRoad(p.x), z = closestRoad(p.z);
    const xRoad = Math.abs(x - p.x) < Math.abs(z - p.z);
    const road = xRoad ? { x, z: p.z } : { x: p.x, z };
    for (let i = 0; i <= 50; i++) {
      const point = { x: road.x + (p.x - road.x) * i / 50, z: road.z + (p.z - road.z) * i / 50 };
      assert.ok(free(point, street.colliders, .77), p.id + ' must remain reachable by scooter');
    }
    const staff = street.nearest(p, 4, actor => actor.locationId === p.id);
    assert.equal(staff?.role, p.type === 'restaurant' ? 'clerk' : 'guard');
  }
  const opening = city.locations[0];
  assert.equal(street.nearest({ x: opening.x - 5.1, z: opening.z }, 5)?.id, 'clerk-r1');
  assert.equal(street.nearest({ x: 196, z: 96 }, 5)?.id, 'rider-bay');
  assert.equal(street.nearest({ x: opening.x + 19, z: opening.z }, 30, a => a.id === 'clerk-r1'), null, 'cannot talk through the building');
  for (let z = -217; z <= 217; z++) assert.ok(free({ x: 200, z }, street.colliders, .77));
});

test('the courier rides, stops to collect at the tea shop, walks back and resumes the same route', () => {
  const { scene, street } = setup();
  const actor = street.get('rider-loop');
  const origin = { x: actor.x, z: actor.z };
  const observer = { x: -57, z: 82, speed: 0 };
  const transitions = [];
  let lastMounted = true, furthestOnFoot = -Infinity, collected = false;
  for (let frame = 0; frame < 760; frame++) {
    street.update(frame / 30, 1 / 30, observer);
    if (actor.mounted !== lastMounted) transitions.push(actor.mounted);
    lastMounted = actor.mounted;
    if (actor.mounted) assert.equal(street.nearest(actor, 1, npc => npc.id === actor.id), null);
    else {
      furthestOnFoot = Math.max(furthestOnFoot, actor.x);
      collected ||= actor.carrying && scene.getObjectByName('tea-shop-takeout-bag').visible;
    }
  }
  assert.deepEqual(transitions, [false, true]);
  assert.ok(furthestOnFoot > origin.x + 3, 'walk from the curb to the actual restaurant');
  assert.ok(collected, 'carry a takeaway from the shop to the parked vehicle');
  assert.equal(actor.carrying, false, 'stow the order before riding off');
  assert.ok(scene.getObjectByName('rider-loop-scooter').visible);
  assert.ok(!scene.getObjectByName('rider-loop').visible, 'standing model is hidden once the rider is back on the scooter');
  const stopped = street.flagDown(actor, .1);
  assert.equal(stopped?.id, actor.id);
  assert.equal(stopped.mounted, false);
  assert.equal(street.flagDown(actor), null);
  assert.equal(street.nearest(actor, 1, a => a.id === actor.id).id, actor.id);
  street.reset();
  assert.deepEqual([actor.x, actor.z, actor.mounted], [origin.x, origin.z, true]);
});
