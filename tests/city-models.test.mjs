import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CITY, createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createVehicle } from '../vehicles.js';
import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';

// Real Three geometry is constructed in Node; modules use their no-DOM texture fallback.
const cityScene = new THREE.Scene();
const city = createCity(cityScene);
const coastScene = new THREE.Scene();
const coast = createWaterfront(coastScene);

function freeAt(colliders, x, z, radius = 0.77) {
  return !colliders.some(box => x > box.minX - radius && x < box.maxX + radius
    && z > box.minZ - radius && z < box.maxZ + radius);
}
function nearestRoad(value) {
  return CITY.roads.reduce((nearest, road) => Math.abs(value - road) < Math.abs(value - nearest) ? road : nearest);
}
function projectToRoad(point) {
  const x = nearestRoad(point.x), z = nearestRoad(point.z);
  return Math.abs(point.x - x) < Math.abs(point.z - z) ? { x, z: point.z } : { x: point.x, z };
}
function countMeshes(root) {
  let count = 0;
  root.traverse(object => { if (object.isMesh) count++; });
  return count;
}
function finiteArray(values, label) {
  for (let i = 0; i < values.length; i++) assert.ok(Number.isFinite(values[i]), `${label}[${i}] is not finite`);
}
function finiteModel(root) {
  const checked = new Set();
  root.updateMatrixWorld(true);
  root.traverse(object => {
    finiteArray(object.position.toArray(), `${object.name} position`);
    finiteArray(object.quaternion.toArray(), `${object.name} quaternion`);
    finiteArray(object.scale.toArray(), `${object.name} scale`);
    finiteArray(object.matrixWorld.elements, `${object.name} world matrix`);
    if (object.isInstancedMesh) finiteArray(object.instanceMatrix.array, `${object.name} instance matrices`);
    if (!object.geometry || checked.has(object.geometry)) return;
    checked.add(object.geometry);
    for (const [name, attribute] of Object.entries(object.geometry.attributes)) finiteArray(attribute.array, `${object.name} ${name}`);
    if (object.geometry.index) {
      const limit = object.geometry.attributes.position.count;
      for (const index of object.geometry.index.array) assert.ok(index >= 0 && index < limit, `${object.name} has an invalid vertex index`);
    }
  });
}

test('seven original delivery locations remain reachable from the road with rider clearance', () => {
  assert.equal(city.locations.length, 7);
  assert.deepEqual(city.locations.map(place => place.id).sort(), ['c1', 'c2', 'c3', 'c4', 'r1', 'r2', 'r3']);
  assert.equal(city.locations.filter(place => place.type === 'restaurant').length, 3);
  const firstShop = city.locations.find(place => place.id === 'r1');
  assert.ok(freeAt(city.colliders, firstShop.x - 5.1, firstShop.z), 'opening rider position is obstructed');
  for (const place of city.locations) {
    const road = projectToRoad(place);
    const steps = Math.max(1, Math.ceil(Math.hypot(road.x - place.x, road.z - place.z) / 0.2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      assert.ok(freeAt(city.colliders, place.x + (road.x - place.x) * t, place.z + (road.z - place.z) * t), `${place.id} path to its nearest road is blocked at sample ${i}`);
    }
  }
});

test('the city contains five architectural types and high-rises with finite height bounds', () => {
  const styles = new Set(city.colliders.map(box => box.kind).filter(Boolean));
  for (const kind of ['old', 'residential', 'deco', 'glass', 'warehouse']) assert.ok(styles.has(kind), `missing ${kind} buildings`);
  const buildings = city.colliders.filter(box => box.kind);
  assert.ok(buildings.some(box => box.height > 55), 'the business district needs a recognisable high-rise');
  for (const box of buildings) {
    finiteArray([box.minX, box.maxX, box.minZ, box.maxZ, box.height], 'building bounds');
    assert.ok(box.minX < box.maxX && box.minZ < box.maxZ && box.height > 0);
    assert.ok(box.maxX <= 188, 'city buildings must leave the east waterfront clear');
  }
});

test('the waterfront has a continuous riding lane, reachable landmarks, and a closed sea edge', () => {
  const obstacles = [...city.colliders, ...coast.colliders];
  for (let z = -217; z <= 217; z += 1) {
    assert.ok(freeAt(obstacles, 200, z), `waterfront riding lane blocked at z=${z}`);
    assert.equal(freeAt(coast.colliders, 212, z), false, `gap in the sea wall at z=${z}`);
  }
  for (const landmark of coast.landmarks) assert.ok(freeAt(obstacles, landmark.x, landmark.z), `${landmark.name} cannot be reached`);
  const water = coastScene.getObjectByName('east-bay-water');
  water.geometry.computeBoundingBox();
  const bounds = water.geometry.boundingBox.clone().translate(water.position);
  assert.ok(Math.abs(bounds.min.x - 212) < 0.001 && Math.abs(bounds.max.x - 800) < 0.001);
  assert.ok(Math.abs(bounds.min.z + 750) < 0.001 && Math.abs(bounds.max.z - 750) < 0.001);
  assert.ok(countMeshes(coastScene) < 100, 'coast scenery must stay within its rendering budget');
});

test('all five vehicles animate safely, retain the caller-controlled transform, and stay below 20 meshes', () => {
  for (const variant of ['sedan', 'suv', 'taxi', 'van', 'bus']) {
    const model = createVehicle({ variant });
    model.group.position.set(17, 0.2, -38);
    model.group.rotation.set(0.02, 1.13, -0.01);
    const position = model.group.position.toArray(), quaternion = model.group.quaternion.toArray();
    const wheels = model.group.children.filter(child => child.name.endsWith('-wheel'));
    assert.equal(wheels.length, 4);
    assert.ok(countMeshes(model.group) <= 20, `${variant} exceeds the per-vehicle budget`);
    for (const [speed, dt] of [[0, 0], [12, 1 / 60], [-5, 0.04], [23, 0.1], [NaN, 0.04], [4, NaN]]) model.update(speed, dt);
    assert.deepEqual(model.group.position.toArray(), position);
    assert.deepEqual(model.group.quaternion.toArray(), quaternion);
    assert.equal(model.group.userData.vehicle.variant, variant);
    assert.equal(model.group.userData.vehicle.forward, '+Z');
    assert.notEqual(wheels[0].rotation.x, 0, `${variant} wheel animation did not advance`);
    finiteModel(model.group);
  }
});

test('batching the rider preserves its shape and animated hierarchy', () => {
  const rider = createRider();
  rider.group.position.set(-12, 0, 7); rider.group.rotation.y = 0.7;
  const before = new THREE.Box3().setFromObject(rider.group, true);
  const stats = batchRider(rider.group);
  const after = new THREE.Box3().setFromObject(rider.group, true);
  assert.ok(before.min.distanceTo(after.min) < 0.00001 && before.max.distanceTo(after.max) < 0.00001, 'batching changed the rider bounds');
  assert.ok(stats.after < stats.before / 2, 'static details did not consolidate');
  const direction = rider.group.quaternion.toArray();
  for (const [speed, steer, time] of [[10, 0.6, 1], [-4, -1, 1.04], [NaN, NaN, NaN], [0, 0, 2]]) rider.update(speed, steer, time);
  assert.deepEqual(rider.group.quaternion.toArray(), direction, 'rider animation must not overwrite driver heading');
  finiteModel(rider.group);
});

test('city and waterfront updates retain finite model and collision data', () => {
  for (const [time, dt, settings] of [[0, 0, {}], [12, 0.04, { night: false, rain: 0 }], [185, 0.04, { night: true, rain: 1 }]]) {
    city.update(time, dt);
    coast.update(time, dt, settings);
  }
  finiteModel(cityScene); finiteModel(coastScene);
  for (const bounds of [...city.colliders, ...coast.colliders]) finiteArray([bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ], 'collision bounds');
});
