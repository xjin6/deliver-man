import * as THREE from 'three';
import { REAR_AXLE } from './scooter.js';

// A ring of short, ground-aligned strips. No per-frame mesh or decal creation.
const capacity = 160;
const duration = 10;
export function createTyreTracks(scene, physics, layer) {
  const geometry = new THREE.BufferGeometry();
  const vertices = new THREE.BufferAttribute(new Float32Array(capacity * 4 * 3), 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 4 * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  const index = [];
  for (let i = 0; i < capacity; i++) {
    const a = i * 4;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('color', colors);
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetUnits: -2,
    polygonOffsetFactor: -1,
  });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.name = 'rear-tyre-scuffs';
  scene.add(mesh);
  const born = new Float64Array(capacity),
    intensity = new Float32Array(capacity);
  let last = null,
    cursor = 0,
    visible = 0;

  function paint(slot, value) {
    for (let j = 0; j < 4; j++) colors.setXYZW(slot * 4 + j, 0.03, 0.025, 0.02, value);
    colors.needsUpdate = true;
  }
  function reset() {
    last = null;
    cursor = visible = 0;
    mesh.visible = false;
    intensity.fill(0);
    colors.array.fill(0);
    colors.needsUpdate = true;
  }
  function step(player, pose, wet, mounted) {
    const now = player.time;
    if (visible) {
      for (let i = 0; i < capacity; i++) {
        if (!intensity[i]) continue;
        const fade = (duration - now + born[i]) / 3;
        if (fade >= 1) continue;
        paint(i, Math.max(0, fade * intensity[i]));
        if (fade <= 0) {
          intensity[i] = 0;
          visible--;
        }
      }
    }
    mesh.visible = visible > 0;
    const braking = pose.braking * Math.max(0, (-pose.acceleration - 6) / 7);
    const slide = Math.max(0, (Math.abs(pose.slip) - 0.06) / 0.13);
    const strength = Math.min(1, Math.max(braking, slide)) * (1 - wet);
    if (!mounted || Math.abs(player.speed) < 3 || strength < 0.12) {
      last = null;
      return;
    }
    const c = Math.cos(player.heading),
      s = Math.sin(player.heading);
    const x = player.x - s * REAR_AXLE,
      z = player.z - c * REAR_AXLE,
      y = physics.floorAt(x, z) + 0.018;
    const next = { x, y, z, c, s };
    if (last) {
      const distance = Math.hypot(x - last.x, z - last.z);
      if (distance < 0.13) return;
      if (distance < 0.8 && Math.abs(last.y - y) < 0.045) {
        const i = cursor * 4;
        for (const [j, p] of [
          [0, last],
          [2, next],
        ]) {
          vertices.setXYZ(i + j, p.x - 0.053 * p.c, p.y, p.z + 0.053 * p.s);
          vertices.setXYZ(i + j + 1, p.x + 0.053 * p.c, p.y, p.z - 0.053 * p.s);
        }
        vertices.needsUpdate = true;
        if (!intensity[cursor]) visible++;
        intensity[cursor] = 0.34 * strength;
        born[cursor] = now;
        paint(cursor, intensity[cursor]);
        mesh.visible = true;
        cursor = (cursor + 1) % capacity;
      }
    }
    last = next;
  }
  return {
    step,
    reset,
    get count() {
      return visible;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
