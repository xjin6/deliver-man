import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCrowd } from '../crowd-collision.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';
import { createPlayerMovement, keepLensOutsidePeople } from '../player-movement.js';
import { createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createTrafficClearance } from '../traffic-clearance.js';

function fixture(boxes = [], extra = () => true) {
  const runtime = createOpenGameRuntime(new THREE.Scene(), { boxes }),
    crowd = createCrowd();
  const free = (x, z, r) =>
    extra(x, z, r) &&
    !boxes.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
  return { runtime, crowd, movement: createPlayerMovement(runtime, crowd, free) };
}
test('the scooter rear and front cannot rotate or reverse through a wall outside the former centre disc', () => {
  const { movement } = fixture([
    { minX: 0.8, maxX: 0.86, minZ: -2, maxZ: 2 },
    { minX: -2, maxX: 2, minZ: 1.75, maxZ: 1.81 },
  ]);
  const pose = { x: 0, z: 0, heading: 0 };
  const turned = movement.ride(pose, 0, 0, Math.PI / 2);
  assert.ok(turned.blocked && turned.heading > 0 && 0.61 * Math.sin(turned.heading) + 0.42 <= 0.808);
  const reverse = movement.ride(pose, 0, 3, 0);
  assert.ok(reverse.blocked && reverse.z > 0.6 && reverse.z + 0.61 + 0.42 <= 1.761);
});
test('dismount chooses the unoccupied side or keeps the rider seated when both sides are enclosed', () => {
  const { movement, crowd } = fixture(),
    bike = { x: 0, z: 0, heading: 0 };
  crowd.set('player', bike, { kind: 'bike' });
  crowd.set('neighbour', { x: 1.03, z: 0 });
  const clear = movement.dismountPoint(bike);
  assert.ok(clear && clear.x < 0 && Math.hypot(clear.x - 1.03, clear.z) > 0.64);
  const enclosed = fixture([], (x, z, r) => Math.abs(x) + r < 0.6 && Math.abs(z) + r < 1.2);
  assert.equal(enclosed.movement.dismountPoint(bike), null);
});
test('a person cannot mount through a barrier or through a pedestrian, and can mount from a clear side', () => {
  const bike = { x: 0, z: 0, heading: 0 },
    player = { x: 1.7, z: 0, heading: 0 };
  const blocked = fixture([{ minX: 0.76, maxX: 0.8, minZ: -2, maxZ: 2 }]);
  assert.equal(blocked.movement.canRemount(player, bike), false);
  const { movement, crowd } = fixture();
  crowd.setPlayer(player, true, bike);
  crowd.set('pedestrian', { x: 0.85, z: 0 });
  assert.equal(movement.canRemount(player, bike), false);
  crowd.remove('pedestrian');
  assert.equal(movement.canRemount(player, bike), true);
});
test('a moving bus yields with the front of its body and resumes only when the pedestrian clears', () => {
  const crowd = createCrowd(),
    mesh = new THREE.Group();
  mesh.userData.vehicle = { length: 7, width: 2.32 };
  const bus = { mesh, speed: 5 };
  const guard = createTrafficClearance(crowd, [bus]);
  guard.register();
  crowd.setPlayer({ x: 0, z: 4.7, heading: 0 }, true, null);
  assert.equal(guard.accept(bus, { x: 0, z: 2 }, 0, 5), false);
  assert.equal(crowd.snapshot().find((e) => e.id === 'traffic-0').z, 0);
  crowd.setPlayer({ x: 4, z: 4.7, heading: 0 }, true, null);
  assert.equal(guard.accept(bus, { x: 0, z: 2 }, 0, 5), true);
});
test('street furniture, fountain rim and the lookout posts block the body but keep the covered passage open', () => {
  const scene = new THREE.Scene(),
    city = createCity(scene),
    coast = createWaterfront(scene);
  const { movement } = fixture([...city.colliders, ...coast.colliders]);
  function blocked(from, to) {
    const r = movement.walk(from, to.x - from.x, to.z - from.z);
    return Math.hypot(r.x - to.x, r.z - to.z) > 0.03;
  }
  assert.ok(city.colliders.some((b) => b.prop === 'tree') && city.colliders.some((b) => b.prop === 'bench'));
  assert.ok(blocked({ x: -30, z: 21 }, { x: -30, z: 30 }), 'cannot walk across the fountain');
  assert.ok(blocked({ x: 204.3, z: 96 }, { x: 204.3, z: 99 }), 'wooden post blocks a walking character');
  assert.equal(
    blocked({ x: 206.7, z: 96 }, { x: 206.7, z: 100 }),
    false,
    'the lane between the posts stays usable',
  );
});
test('a spectator can cross the shot but the near plane does not settle inside their head', () => {
  const origin = new THREE.Vector3(0, 1.55, 0),
    lens = new THREE.Vector3(0, 1.55, 3);
  const body = { id: 'pedestrian-7', kind: 'person', radius: 0.32, x: 0, z: 3.1 };
  keepLensOutsidePeople(origin, lens, [body]);
  assert.ok(lens.z > 2.5 && lens.z < 2.66);
  lens.set(0, 1.55, 5);
  keepLensOutsidePeople(origin, lens, [body]);
  assert.equal(lens.z, 5);
});
