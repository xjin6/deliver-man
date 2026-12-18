import * as THREE from 'three';

// Each element has one collision box and a centre of mass. Painted stripes,
// bolts and pressed ribs remain attached when the underlying board breaks.
const timber = 0xa0744a, grain = 0x7e5637, zinc = 0x91a0a0;
const dark = 0x323e45, ivory = 0xfff3d2, amber = 0xffb232, red = 0xcd5026;

export function buildPanel(kind, index) {
  const parts = [];
  let current;
  function detail(color, x, y, z, w, h, d, tilt = 0) {
    const matrix = new THREE.Matrix4().makeRotationZ(tilt);
    matrix.scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z);
    current.details.push({ color, matrix });
  }
  function part(name, color, x, y, z, w, h, d, mass) {
    current = { name, x, y, z, w, h, d, mass, details: [] };
    parts.push(current);
    detail(color, 0, 0, 0, w, h, d);
  }
  function rail(y, reflective) {
    part('rail', reflective ? amber : timber, 0, y, 0.12, 1.67, 0.225, 0.087, 2.3);
    for (const side of [-1, 1]) {
      if (reflective) {
        for (let i = -3; i <= 3; i++)
          detail(index % 2 ? dark : red, i * 0.21, 0, side * 0.046, 0.085, 0.203, 0.006, -0.49);
      } else {
        detail(grain, 0, -0.064, side * 0.045, 1.66, 0.013, 0.005);
      }
      detail(dark, side * 0.745, 0, 0.047, 0.045, 0.045, 0.01);
    }
  }
  const shed = kind === 'shed', fence = kind === 'fence';
  const height = shed ? 2.32 : fence ? 1.13 : 2.05;
  for (const side of [-1, 1]) {
    part('upright', fence ? zinc : grain, side * 0.746, height / 2, 0, 0.13, height, 0.14, height * 2.5);
    detail(dark, 0, -height / 2 + 0.09, 0, 0.141, 0.18, 0.148);
    detail(fence ? red : timber, 0, height / 2 - 0.055, 0, 0.14, 0.094, 0.148);
  }
  if (shed) {
    rail(0.22, false);
    rail(0.53, false);
    rail(0.84, true);
    part('lintel', grain, 0, 2.174, 0.12, 1.676, 0.232, 0.09, 3.2);
    detail(ivory, 0, 0.068, 0.05, 1.67, 0.042, 0.012);
    part('roof', index % 2 ? 0x39726f : 0x376766, 0, 2.389, 0.12, 1.672, 0.12, 1.39, 6.8);
    for (let i = -3; i <= 3; i++) detail(0x648c82, i * 0.242, 0.07, 0, 0.034, 0.035, 1.39);
    for (const side of [-1, 1]) detail(0xe2cfab, 0, -0.035, side * 0.696, 1.676, 0.15, 0.033);
  } else if (fence) {
    rail(0.34, false);
    rail(0.908, true);
  } else {
    for (const side of [-1, 1]) {
      part('sheet', index % 2 ? 0x3e787d : 0x46717a, side * 0.421, 1.03, 0.116, 0.828, 1.96, 0.08, 4.2);
      for (let i = -2; i <= 2; i++) detail(0x668789, i * 0.151, 0, 0.049, 0.038, 1.95, 0.033);
      detail(ivory, 0, 0.52, 0.069, 0.826, 0.115, 0.012);
      detail(amber, 0, -0.78, 0.069, 0.826, 0.065, 0.012);
    }
    part('cap', zinc, 0, 2.121, 0.055, 1.678, 0.124, 0.265, 2.6);
  }
  return parts;
}

// A single batch for the whole district. Static boards and moving fragments
// share their instance slots, so fracturing a row does not create more draws.
export function createPanelBatch(scene, panels) {
  const details = panels.flatMap((p) => p.parts.flatMap((part) => part.details));
  const material = new THREE.MeshStandardMaterial({ roughness: 0.76 });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, details.length);
  mesh.name = 'breakable-street-structures';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  details.forEach((item, index) => {
    item.slot = index;
    mesh.setColorAt(index, new THREE.Color(item.color));
  });
  const matrix = new THREE.Matrix4(), transform = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function place(part, position, rotation) {
    if (position) transform.makeRotationFromQuaternion(rotation).setPosition(position.x, position.y, position.z);
    for (const detail of part.details) {
      mesh.setMatrixAt(detail.slot, position ? matrix.multiplyMatrices(transform, detail.matrix) : zero);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    material.dispose();
    mesh.dispose();
  }
  return { place, dispose };
}
