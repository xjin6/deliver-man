import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';

test('a fast move slides along a thin wall, camera retracts, distant buildings are excluded', () => {
  const scene = new THREE.Scene();
  const wall = { minX: 0, maxX: 0.1, minZ: -10, maxZ: 10, height: 3 };
  const far = Array.from({ length: 60 }, (_, i) =>
    ({ minX: 100 + i * 5, maxX: 104 + i * 5, minZ: -4, maxZ: 4, height: 8 }));
  const kit = createOpenGameRuntime(scene, { boxes: [wall, ...far] });
  const step = kit.move({ x: -2, z: 0 }, 7, 2);
  assert.ok(step.blocked);
  assert.ok(step.x < -0.3 && step.x > -0.34);
  assert.ok(Math.abs(step.z - 2) < 0.001);
  const camera = new THREE.Vector3(2, 1, 1);
  kit.clipCamera(new THREE.Vector3(-3, 1, 1), camera);
  assert.ok(camera.x < -0.12 && camera.x > -0.15);
  assert.equal(kit.stats().maxCandidates, 1);
  kit.dispose();
});

test('the actual Beijing GLB uses each building footprint, including its rotated walls', async () => {
  const bytes = await readFile(new URL('../prototypes/beijing-jinsong/data/osm.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const buildings = gltf.scene.getObjectByName('buildings').children;
  const scene = new THREE.Scene();
  scene.add(gltf.scene);
  const kit = createOpenGameRuntime(scene, { targets: buildings });
  // Select an outward-facing vertical wall on an actual building; a horizontal
  // approach ending behind the wall must stop at a character radius outside.
  const building = buildings[0], attr = building.geometry.getAttribute('position');
  const index = building.geometry.index;
  const vertex = i => new THREE.Vector3().fromBufferAttribute(attr, index ? index.getX(i) : i).applyMatrix4(building.matrixWorld);
  let checked = false;
  for (let i = 0; i + 2 < (index?.count ?? attr.count); i += 3) {
    const triangle = new THREE.Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
    const normal = triangle.getNormal(new THREE.Vector3());
    if (Math.abs(normal.y) > 0.01 || Math.min(Math.abs(normal.x), Math.abs(normal.z)) < 0.02) continue;
    const centre = triangle.getMidpoint(new THREE.Vector3());
    const from = centre.clone().addScaledVector(normal, 1);
    const move = kit.move(from, -normal.x * 2, -normal.z * 2, { radius: 0.26, height: 0.8 });
    const outside = (move.x - centre.x) * normal.x + (move.z - centre.z) * normal.z;
    assert.ok(move.blocked && outside >= 0.25, 'player crossed an oblique building wall');
    assert.ok(kit.stats().maxCandidates < buildings.length);
    checked = true; break;
  }
  assert.ok(checked, 'fixture should contain at least one oblique wall');
  kit.dispose();
});

test('wheel spray, collision feedback, pause and map reset preserve the base camera and clear effects', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54);
  camera.position.set(1, 2, 3);
  const kit = createOpenGameRuntime(scene);
  const player = { x: 0, z: 1, heading: 0, speed: 9, steer: 0.8 };
  for (let i = 0; i < 10; i++) kit.tick(1 / 60, { player, camera, mounted: true, rain: 0 });
  for (let i = 0; i < 10; i++) kit.tick(1 / 60, { player, camera, mounted: true, rain: 0.8 });
  kit.impact('clash', player);
  kit.impact('scrape', player); kit.impact('scrape', player);
  assert.equal(kit.stats().effects.grit, 2);
  assert.ok(kit.stats().effects.dust && kit.stats().effects.spray);
  const pulse = kit.tick(1 / 60, { player, camera });
  kit.afterCamera(camera, pulse);
  assert.ok(camera.fov > 54);
  kit.beforeCamera(camera);
  assert.deepEqual(camera.position.toArray(), [1, 2, 3]);
  assert.equal(camera.fov, 54);
  kit.setPaused(true);
  const paused = kit.stats();
  kit.impact('clash', player);
  assert.equal(kit.tick(0.1, { player, camera, mounted: true, rain: 1 }).fovKick, 0);
  assert.deepEqual(kit.stats(), paused);
  kit.reset();
  assert.equal(kit.stats().activeParticles, 0);
  assert.deepEqual(kit.stats().effects, {});
  kit.dispose();
  assert.equal(scene.children.length, 0);
});
