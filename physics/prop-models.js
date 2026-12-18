import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Dimensions in metres. The body frame is at half height, while Rapier derives
// the actual centre of mass from the distribution of the individual parts.
export const propTypes = {
  cone: { height: 0.72, mass: 1.85, friction: 0.82, restitution: 0.24, damping: 0.82, roughness: 0.47 },
  parcel: { height: 0.36, mass: 4.6, friction: 0.56, restitution: 0.08, damping: 0.65, roughness: 0.88 },
  stool: { height: 0.43, mass: 1.12, friction: 0.67, restitution: 0.31, damping: 0.54, roughness: 0.37 },
};

const up = new THREE.Vector3(0, 1, 0);
const legs = [-1, 1].flatMap((x) =>
  [-1, 1].map((z) => ({
    x: x * 0.156,
    z: z * 0.156,
    rotation: new THREE.Quaternion().setFromUnitVectors(
      up,
      new THREE.Vector3(-x * 0.036, 0.37, -z * 0.036).normalize(),
    ),
  })),
);

export function propColliders(R, kind) {
  const C = R.ColliderDesc,
    mass = propTypes[kind].mass;
  if (kind === 'parcel') return [C.cuboid(0.27, 0.18, 0.195).setMass(mass)];
  if (kind === 'stool') {
    // The open spaces under the seat matter when a stool lands on its side.
    return [
      C.cuboid(0.186, 0.03, 0.186)
        .setTranslation(0, 0.185, 0)
        .setMass(mass * 0.48),
      ...legs.map(({ x, z, rotation }) =>
        C.cuboid(0.025, 0.184, 0.025)
          .setRotation(rotation)
          .setTranslation(x, -0.029, z)
          .setMass(mass * 0.13),
      ),
    ];
  }
  // A separate weighted rubber foot makes the cone rock on a glancing blow.
  const vertices = [];
  for (const [y, radius] of [
    [-0.31, 0.166],
    [0.36, 0.05],
  ]) {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      vertices.push(radius * Math.sin(a), y, radius * Math.cos(a));
    }
  }
  return [
    C.cuboid(0.21, 0.025, 0.21)
      .setTranslation(0, -0.335, 0)
      .setMass(mass * 0.51),
    C.convexHull(new Float32Array(vertices)).setMass(mass * 0.49),
  ];
}

// Bake detail into vertex colours so that each kind costs one draw call,
// including tape, labels, reflective bands, moulding and rubber feet.
export function propGeometry(kind) {
  const parts = [];
  function part(geometry, tint, x, y, z, rotation) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (rotation) g.applyQuaternion(rotation);
    g.translate(x, y - propTypes[kind].height / 2, z);
    const rgb = new THREE.Color(tint);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  }
  function box(color, x, y, z, w, h, d, radius = 0, rotation) {
    part(
      radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d),
      color,
      x,
      y,
      z,
      rotation,
    );
  }
  if (kind === 'cone') {
    const rubber = 0x333a40,
      orange = 0xf65c24,
      silver = 0xfff3d5;
    box(rubber, 0, 0.025, 0, 0.42, 0.05, 0.42, 0.014);
    for (const x of [-0.168, 0.168])
      for (const z of [-0.168, 0.168])
        part(new THREE.CylinderGeometry(0.013, 0.015, 0.005, 10), 0x555d60, x, 0.051, z);
    const radius = (y) => 0.166 - (y - 0.05) * 0.18;
    const heights = [0.05, 0.283, 0.367, 0.453, 0.565, 0.698];
    for (let i = 1; i < heights.length; i++) {
      const a = heights[i - 1],
        b = heights[i];
      part(
        new THREE.CylinderGeometry(radius(b), radius(a), b - a, 24, 1, true),
        i % 2 ? orange : silver,
        0,
        (a + b) / 2,
        0,
      );
    }
    part(new THREE.CylinderGeometry(0.166, 0.18, 0.026, 24), 0xd04e1d, 0, 0.063, 0);
    part(new THREE.CylinderGeometry(0.053, 0.053, 0.022, 24), orange, 0, 0.709, 0);
    part(new THREE.CylinderGeometry(0.034, 0.034, 0.003, 24), 0x562619, 0, 0.719, 0);
  } else if (kind === 'parcel') {
    const tape = 0xd69b50,
      ink = 0x503c2b,
      paper = 0xf1ead7;
    box(0xbc8652, 0, 0.18, 0, 0.54, 0.36, 0.39, 0.009);
    box(tape, 0, 0.18, 0, 0.543, 0.363, 0.061);
    box(ink, 0, 0.362, 0, 0.526, 0.002, 0.0025);
    for (const sign of [-1, 1]) {
      box(tape, sign * 0.196, 0.18, 0, 0.041, 0.365, 0.393);
      box(paper, -0.063, 0.206, sign * 0.196, 0.162, 0.097, 0.003);
      for (let i = 0; i < 17; i++)
        box(ink, -0.131 + i * 0.008, 0.218, sign * 0.198, i % 3 ? 0.002 : 0.005, 0.05, 0.002);
      box(ink, -0.081, 0.18, sign * 0.198, 0.098, 0.009, 0.002);
      for (const x of [0.079, 0.126]) {
        box(ink, x, 0.206, sign * 0.196, 0.009, 0.061, 0.003);
        for (const wing of [-1, 1])
          box(
            ink,
            x + wing * 0.008,
            0.231,
            sign * 0.196,
            0.009,
            0.027,
            0.003,
            0,
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), wing * 0.73),
          );
      }
    }
    box(paper, -0.065, 0.362, 0.099, 0.17, 0.003, 0.096);
    box(ink, -0.089, 0.364, 0.081, 0.083, 0.002, 0.015);
    box(ink, -0.068, 0.364, 0.11, 0.124, 0.002, 0.006);
  } else {
    const red = 0xcb402e,
      rim = 0xf26041,
      inset = 0x972e25;
    box(red, 0, 0.395, 0, 0.37, 0.05, 0.37, 0.012);
    box(rim, 0, 0.417, 0, 0.379, 0.026, 0.379, 0.012);
    for (const { x, z, rotation } of legs) {
      box(red, x, 0.186, z, 0.049, 0.373, 0.049, 0.006, rotation);
      box(inset, x * 1.11, 0.012, z * 1.11, 0.052, 0.024, 0.052);
    }
    for (const side of [-1, 1]) {
      box(red, side * 0.163, 0.124, 0, 0.019, 0.042, 0.323, 0.005);
      box(red, 0, 0.124, side * 0.163, 0.323, 0.042, 0.019, 0.005);
      for (let i = -2; i <= 2; i++) box(red, i * 0.044, 0.43, side * 0.084, 0.022, 0.002, 0.101);
    }
    box(inset, 0, 0.43, 0, 0.108, 0.003, 0.018, 0.0015);
  }
  const result = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return result;
}
