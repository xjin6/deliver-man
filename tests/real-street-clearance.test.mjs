import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';

const districts = new Map();
function setup(city) {
  if (!districts.has(city)) {
    const scene = new THREE.Scene();
    const district = createRealDistrict(scene, selectionFromHash('#city=' + city).data);
    const movement = createOpenGameRuntime(scene, {
      targets: district.collisionTargets,
      boxes: district.colliders,
    });
    districts.set(city, { district, movement });
  }
  return districts.get(city);
}
function walk(movement, from, to) {
  return movement.move(from, to.x - from.x, to.z - from.z, { radius: 0.31, height: 1.75 });
}
function visibleInstances(root, match) {
  const found = [],
    matrix = new THREE.Matrix4(),
    position = new THREE.Vector3(),
    rotation = new THREE.Quaternion(),
    scale = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!mesh.isInstancedMesh) return;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      matrix.decompose(position, rotation, scale);
      if (match(mesh.geometry, scale, position))
        found.push({ position: position.clone(), rotation: rotation.clone() });
    }
  });
  return found;
}

test('all seven Guangzhou storefronts stop a walking body at either column and leave the covered gap open', () => {
  const { district: d, movement } = setup('guangzhou');
  for (const place of d.locations) {
    const n = place.approach,
      w = place.type === 'restaurant' ? 6.6 : 5.7;
    const point = (out, side) => ({
      x: place.front.x + n.x * out + n.z * side,
      z: place.front.z + n.z * out - n.x * side,
    });
    for (const side of [-w * 0.48, w * 0.48]) {
      const base = point(1.48, side),
        from = point(2.68, side);
      assert.equal(d.freeAt(base.x, base.z, 0.25), false, place.id + ' column is hollow');
      assert.equal(d.clearSegment(from, base, 0.31), false);
      assert.equal(walk(movement, from, base).blocked, true);
    }
    const from = point(1.48, -w * 0.31),
      to = point(1.48, w * 0.31);
    assert.ok(d.clearSegment(from, to, 0.31), place.id + ' passage between columns is closed');
    assert.equal(walk(movement, from, to).blocked, false, place.id + ' cannot walk through the arcade');
    const threshold = point(0.34, 0),
      outside = point(1.65, 0);
    assert.equal(d.freeAt(threshold.x, threshold.z, 0.05), false, 'closed storefront door can be entered');
    assert.ok(d.freeAt(outside.x, outside.z, 0.31));
  }
});

for (const city of ['beijing', 'shanghai', 'guangzhou']) {
  test(city + ' registers the rendered planter boxes, including their outer edge at foot height', () => {
    const { district: d, movement } = setup(city);
    // Sample the rendered instances, independently of the collision proxies.
    const planters = visibleInstances(
      d.root,
      (g, s, p) =>
        g.type === 'BoxGeometry' &&
        Math.abs(s.x - 1.9) < 1e-4 &&
        Math.abs(s.z - 0.66) < 1e-4 &&
        Math.abs(p.y - 0.23) < 1e-4
    );
    assert.ok(planters.length > 5);
    let swept = 0;
    for (const { position, rotation } of planters) {
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
      const lip = position.clone().addScaledVector(normal, 0.3),
        from = position.clone().addScaledVector(normal, 1.3);
      assert.equal(d.freeAt(lip.x, lip.z, 0.035), false, 'outer edge of planter is walkable');
      if (!d.freeAt(from.x, from.z, 0.31)) continue;
      const move = walk(movement, { x: from.x, z: from.z }, lip);
      assert.ok(move.blocked);
      assert.ok(Math.hypot(move.x - lip.x, move.z - lip.z) > 0.22);
      swept++;
    }
    assert.ok(swept >= 3);
  });
}

test('Beijing repair shed blocks the visible wheels of all three parked bicycles', () => {
  const { district: d } = setup('beijing');
  const wheels = visibleInstances(d.root, (g, s, p) => g.type === 'TorusGeometry' && p.y < 0.6);
  assert.equal(wheels.length, 6);
  for (const { position } of wheels)
    assert.equal(d.freeAt(position.x, position.z, 0.05), false, 'bicycle wheel can be entered');
});

test('the Shanghai drying-rack posts stop a torso and leave the gap between posts open', () => {
  const { district: d, movement } = setup('shanghai');
  const posts = visibleInstances(
    d.root,
    (g, s) => g.type === 'CylinderGeometry' && Math.abs(s.x - 0.044) < 1e-4 && s.y > 2
  );
  assert.equal(posts.length, 2);
  const [a, b] = posts.map((p) => p.position),
    mid = a.clone().lerp(b, 0.5);
  const normal = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize();
  for (const p of [a, b]) {
    assert.equal(d.freeAt(p.x, p.z, 0.12), false);
    const from = p.clone().addScaledVector(normal, 0.8);
    assert.ok(walk(movement, { x: from.x, z: from.z }, p).blocked);
  }
  const front = mid.clone().addScaledVector(normal, 0.53),
    back = mid.clone().addScaledVector(normal, -0.53);
  assert.ok(d.clearSegment(front, back, 0.31));
  assert.equal(walk(movement, { x: front.x, z: front.z }, back).blocked, false);
});

test('Guangzhou loggia bench seats block their full rendered length while the central aisle remains clear', () => {
  const { district: d } = setup('guangzhou');
  const slats = visibleInstances(
    d.root,
    (g, s, p) =>
      g.type === 'BoxGeometry' && Math.abs(s.x - 1.71) < 1e-4 && Math.abs(s.z - 0.088) < 1e-4 && p.y < 0.7
  );
  assert.equal(slats.length, 8);
  for (const { position, rotation } of slats) {
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
    for (const side of [-0.805, 0.805]) {
      const tip = position.clone().addScaledVector(axis, side);
      assert.equal(d.freeAt(tip.x, tip.z, 0.025), false, 'a character can enter a seat end');
    }
  }
  const group = d.root.getObjectByName('Banyan Arcade'),
    a = group.localToWorld(new THREE.Vector3(-2, 0, 0.4)),
    b = group.localToWorld(new THREE.Vector3(2, 0, 0.4));
  assert.ok(d.clearSegment(a, b, 0.31), 'the bench colliders spill into the aisle in front');
});

test('pedestrians can enter the three visible Shamian Church porch arches but not the masonry or nave', () => {
  const { district: d, movement } = setup('guangzhou');
  const model = d.root.getObjectByName('Shamian Christ Church');
  const ring = model.userData.horizontalControls.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const mid = (a, b) => a.clone().lerp(b, 0.5);
  const centre = mid(mid(ring[3], ring[4]), mid(ring[2], ring[5]));
  for (const [a, b] of [
    [2, 3],
    [3, 4],
    [4, 5],
  ]) {
    const doorway = mid(ring[a], ring[b]),
      out = doorway.clone().sub(centre).normalize();
    const before = doorway.clone().addScaledVector(out, 1.3);
    assert.ok(d.clearSegment(before, centre, 0.31), 'open porch has an invisible wall');
    const entered = walk(movement, before, centre);
    assert.equal(entered.blocked, false);
    assert.ok(Math.hypot(entered.x - centre.x, entered.z - centre.z) < 0.01);
    const jamb = ring[a].clone().lerp(ring[b], 0.08);
    assert.equal(d.freeAt(jamb.x, jamb.z, 0.16), false);
    assert.ok(walk(movement, jamb.clone().addScaledVector(out, 1.32), jamb).blocked);
  }
  const nave = mid(mid(ring[0], ring[7]), mid(ring[1], ring[6]));
  assert.equal(d.clearSegment(centre, nave, 0.31), false);
  assert.ok(walk(movement, centre, nave).blocked);
});
