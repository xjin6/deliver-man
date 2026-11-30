import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { distance, footprintOf, makeFootprintIndex, makeStreetNetwork } from '../real-maps/navigation.js';

for (const map of [
  'beijing',
  'beijing&buildings=cmab',
  'beijing&buildings=globfp',
  'shanghai',
  'guangzhou',
]) {
  test(map + ' joins every handoff to the actual road network with clearance for a scooter', () => {
    const data = selectionFromHash('#city=' + map).data;
    const district = createRealDistrict(new THREE.Scene(), data);
    for (const a of district.locations)
      for (const b of district.locations) {
        if (a.id === b.id) continue;
        const path = district.route(a, b);
        assert.ok(path.length >= 3, a.id + ' → ' + b.id + ' has no street route');
        assert.ok(distance(path[0], a) < 0.04 && distance(path.at(-1), b) < 0.04);
        for (let i = 1; i < path.length; i++) {
          const from = path[i - 1],
            to = path[i];
          assert.ok(
            district.clearSegment(from, to, 0.77),
            a.id + ' → ' + b.id + ' crosses a footprint or fixture'
          );
          if (i > 1 && i < path.length - 1) {
            const midpoint = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
            assert.ok(district.nearestRoad(midpoint).distance < 0.1, 'navigation left its mapped street');
          }
        }
      }
    assert.ok(district.freeAt(district.spawn.x, district.spawn.z, 0.75));
    assert.ok(distance(district.spawn, district.locations[0]) < 5);
    const local = district.landmarks.find((l) => l.gameLandmark);
    assert.ok(
      local && distance(local, district.spawn) < 48,
      'first shift needs an identifiable nearby landmark'
    );
    assert.ok(district.freeAt(local.x, local.z, 0.34), 'landmark should face accessible pavement');
    assert.ok(district.traffic.length > 0, 'public vehicle streets need moving traffic');
    const firstRoute = district.route(
      district.spawn,
      district.locations.find((p) => p.id === 'c1')
    );
    const waiting = district.couriers[0];
    for (const q of [
      waiting,
      { x: waiting.bikeX, z: waiting.bikeZ },
      ...waiting.route.map(([x, z]) => ({ x, z })),
    ]) {
      for (let i = 1; i < firstRoute.length; i++) {
        const a = firstRoute[i - 1],
          b = firstRoute[i],
          dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        assert.ok(
          distance(q, { x: a.x + t * dx, z: a.z + t * dz }) > 2.65,
          'waiting courier obstructs automatic delivery'
        );
      }
    }
    if (data.id === 'guangzhou') {
      const church = district.root.getObjectByName('Shamian Christ Church');
      assert.equal(
        church?.userData.osmId,
        'way/509641361',
        'the authored building must replace its OSM shell'
      );
      assert.ok(district.collisionTargets.some((m) => m.userData.entityId === 'way/509641361:0'));
      assert.ok(district.locations.every((p) => p.buildingId !== 'way/509641361:0'));
    }
  });
}

test('footprint collision preserves the passage through a concave building and an interior courtyard', () => {
  const polygon = footprintOf({
    id: 'L-shape',
    rings: [
      [
        [0, 0],
        [12, 0],
        [12, 6],
        [6, 6],
        [6, 12],
        [0, 12],
      ],
      [
        [2, 2],
        [4, 2],
        [4, 4],
        [2, 4],
      ],
    ],
  });
  const idx = makeFootprintIndex([polygon], { minX: -20, minZ: -20, maxX: 20, maxZ: 20 });
  assert.ok(
    idx.clearSegment({ x: 7, z: 7 }, { x: 11, z: 11 }, 0.6),
    'concave entrance closed by bounding box'
  );
  assert.ok(idx.freeAt(3, 3, 0.6), 'enclosed courtyard treated as solid mesh');
  assert.equal(
    idx.clearSegment({ x: 3, z: 3 }, { x: 8, z: 8 }, 0.3),
    false,
    'crossed wall around the courtyard'
  );
});

test('riding directions take the public detour around pedestrian-only and private shortcuts', () => {
  const index = makeFootprintIndex([], { minX: -50, maxX: 70, minZ: -30, maxZ: 70 });
  const a = [0, 0], b = [40, 0];
  for (const restriction of [{ bicycle: 'no' }, { bicycle: 'dismount' }, { access: 'private' }, { access: 'no' }]) {
    const graph = makeStreetNetwork([
      { id: 'cut', kind: 'footway', points: [a, b], ...restriction },
      { id: 'public', kind: 'residential', points: [a, [0, 20], [40, 20], b] },
    ], index);
    const route = graph.route({ x: 0, z: 0 }, { x: 40, z: 0 });
    const metres = route.slice(1).reduce((sum, p, i) => sum + distance(p, route[i]), 0);
    assert.ok(Math.abs(metres - 80) < 0.1);
    assert.ok(graph.edges.every(e => e.road.id === 'public'));
    assert.ok(index.freeAt(20, 0, .3), 'bicycle access must not create physical walls for a pedestrian');
  }
});
