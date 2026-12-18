import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const specs = {
  sedan: { width: 1.82, length: 4.2, height: 1.49, radius: 0.315, tireWidth: 0.20, axle: 1.30, belt: 0.89, color: '#7495aa' },
  suv: { width: 1.96, length: 4.50, height: 1.80, radius: 0.37, tireWidth: 0.23, axle: 1.38, belt: 1.05, color: '#526f61' },
  taxi: { width: 1.82, length: 4.2, height: 1.49, radius: 0.315, tireWidth: 0.20, axle: 1.30, belt: 0.89, color: '#eab741' },
  van: { width: 1.94, length: 4.75, height: 2.13, radius: 0.355, tireWidth: 0.22, axle: 1.48, belt: 1.00, color: '#e0e5de' },
  bus: { width: 2.32, length: 7.0, height: 2.82, radius: 0.43, tireWidth: 0.245, axle: 2.19, belt: 1.18, color: '#4d8b81' },
};
const staticCache = new Map();
const wheelCache = new Map();
const materialCache = new Map();
const geometryCache = new Map();
const labelCache = new Map();
const transform = new THREE.Matrix4();
const rotationQuaternion = new THREE.Quaternion();

function cachedGeometry(key, create) {
  if (!geometryCache.has(key)) geometryCache.set(key, create());
  return geometryCache.get(key);
}
function material(key, color, properties = {}) {
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshPhysicalMaterial({
    color, roughness: 0.48, metalness: 0.1, ...properties,
  }));
  return materialCache.get(key);
}
const materials = {
  trim: material('trim', '#172229', { roughness: 0.76, metalness: 0.12, side: THREE.DoubleSide }),
  rubber: material('rubber', '#151b20', { roughness: 0.94, metalness: 0 }),
  alloy: material('alloy', '#a8b8bf', { roughness: 0.28, metalness: 0.86 }),
  glass: material('glass', '#244553', { roughness: 0.10, metalness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.77, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
  headlamp: material('headlamp', '#e5f1ed', { emissive: '#b9d3d5', emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.12 }),
  tail: material('tail', '#b5312c', { emissive: '#b32016', emissiveIntensity: 0.45, roughness: 0.24 }),
  amber: material('amber', '#eaa444', { emissive: '#d68127', emissiveIntensity: 0.15, roughness: 0.26 }),
  contrast: material('contrast', '#e5e7dd', { roughness: 0.42, clearcoat: 0.35 }),
};

function roundedBox(width, height, depth, radius = 0.025) {
  const key = `rounded:${width}:${height}:${depth}:${radius}`;
  return cachedGeometry(key, () => {
    const r = Math.min(radius, width / 4, height / 4, depth / 4);
    const x = width / 2 - r, y = height / 2 - r;
    const shape = new THREE.Shape();
    shape.moveTo(-x, -height / 2);
    shape.lineTo(x, -height / 2);
    shape.quadraticCurveTo(width / 2, -height / 2, width / 2, -y);
    shape.lineTo(width / 2, y);
    shape.quadraticCurveTo(width / 2, height / 2, x, height / 2);
    shape.lineTo(-x, height / 2);
    shape.quadraticCurveTo(-width / 2, height / 2, -width / 2, y);
    shape.lineTo(-width / 2, -y);
    shape.quadraticCurveTo(-width / 2, -height / 2, -x, -height / 2);
    const bevel = Math.min(r * 0.35, depth / 5);
    const result = new THREE.ExtrudeGeometry(shape, {
      depth: depth - bevel * 2, steps: 1, curveSegments: 3,
      bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2,
    });
    result.translate(0, 0, -(depth - bevel * 2) / 2);
    return result;
  });
}

// Cross-section lofts put shoulders, a gently crowned hood and angled cabin into
// the body geometry itself. They are not overlapping rectangular body blocks.
function loftGeometry(sections, cabin = false) {
  const positions = [], uvs = [], indices = [];
  const count = 10;
  for (let station = 0; station < sections.length; station++) {
    const { z, w, top, bottom, roofWidth = w * 0.93 } = sections[station];
    const shoulder = Math.max(bottom + 0.035, top - (cabin ? 0.13 : 0.11));
    const edge = Math.max(bottom + 0.04, top - 0.035);
    const points = [
      [-w * 0.89, bottom], [-w, bottom + 0.055],
      [cabin ? -roofWidth * 1.035 : -w, shoulder], [-roofWidth, edge], [-roofWidth * 0.81, top],
      [roofWidth * 0.81, top], [roofWidth, edge],
      [cabin ? roofWidth * 1.035 : w, shoulder], [w, bottom + 0.055], [w * 0.89, bottom],
    ];
    for (let i = 0; i < points.length; i++) {
      positions.push(points[i][0], points[i][1], z);
      uvs.push(i / (count - 1), station / (sections.length - 1));
    }
  }
  for (let section = 0; section < sections.length - 1; section++) {
    for (let edge = 0; edge < count; edge++) {
      const next = (edge + 1) % count;
      const a = section * count + edge, b = section * count + next;
      const c = (section + 1) * count + next, d = (section + 1) * count + edge;
      indices.push(a, d, b, b, d, c);
    }
  }
  for (let i = 1; i < count - 1; i++) {
    indices.push(0, i, i + 1);
    const start = (sections.length - 1) * count;
    indices.push(start, start + i + 1, start + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function quadGeometry(points) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}
function makeCollector() {
  const parts = new Map();
  function add(key, source, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
    let geometry = source.clone();
    rotationQuaternion.setFromEuler(new THREE.Euler(...rotation));
    transform.compose(new THREE.Vector3(...position), rotationQuaternion, new THREE.Vector3(...scale));
    geometry.applyMatrix4(transform);
    if (geometry.index) { const indexed = geometry; geometry = geometry.toNonIndexed(); indexed.dispose(); }
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(geometry);
  }
  function box(key, size, position, rotation = [0, 0, 0], radius = 0.025) {
    add(key, roundedBox(...size, radius), position, rotation);
  }
  function rod(key, from, to, radius = 0.01) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const delta = b.clone().sub(a), length = delta.length();
    const geometry = cachedGeometry(`rod:${radius}:${length.toFixed(6)}`, () => new THREE.CylinderGeometry(radius, radius, length, 6));
    const midpoint = a.add(b).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    const angles = new THREE.Euler().setFromQuaternion(quaternion);
    add(key, geometry, midpoint.toArray(), [angles.x, angles.y, angles.z]);
  }
  function glass(points) {
    const geometry = quadGeometry(points);
    add('glass', geometry);
    // Dark upholstery behind the pane preserves tinted-glass contrast.
    const backing = points.map(([x, y, z]) => [x - Math.sign(x) * 0.004, y - 0.002, z - Math.sign(z) * 0.004]);
    add('trim', quadGeometry(backing));
    geometry.dispose();
  }
  function label(size, position, row, rotation = [0, 0, 0]) {
    const geometry = new THREE.PlaneGeometry(...size);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + (1 - uv.getY(i))) / 4);
    add('label', geometry, position, rotation);
    geometry.dispose();
  }
  function finish() {
    return [...parts].map(([key, geometries]) => {
      const geometry = mergeGeometries(geometries, false);
      for (const part of geometries) part.dispose();
      geometry.computeBoundingSphere();
      return { key, geometry };
    });
  }
  return { add, box, rod, glass, label, finish };
}

function buildBody(variant) {
  const spec = specs[variant], p = makeCollector();
  const half = spec.width / 2, end = spec.length / 2, belt = spec.belt;
  const bus = variant === 'bus', van = variant === 'van', tall = variant === 'suv';
  p.add('paint', loftGeometry([
    { z: -end, w: half * 0.92, bottom: 0.37, top: belt * 0.88 },
    { z: -end * 0.88, w: half, bottom: 0.32, top: belt },
    { z: -spec.axle, w: half, bottom: 0.32, top: belt + 0.035 },
    { z: 0, w: half, bottom: 0.32, top: belt },
    { z: spec.axle, w: half * 0.99, bottom: 0.33, top: belt - (van ? 0.10 : 0.02) },
    { z: end * 0.88, w: half * 0.97, bottom: 0.35, top: belt * 0.91 },
    { z: end, w: half * 0.87, bottom: 0.38, top: belt * 0.79 },
  ]));

  if (bus) {
    p.add('paint', loftGeometry([
      { z: -end + 0.04, w: half * 0.91, roofWidth: half * 0.87, bottom: belt * 0.88, top: 2.69 },
      { z: -end + 0.23, w: half * 0.97, roofWidth: half * 0.94, bottom: belt * 0.94, top: spec.height },
      { z: end - 0.28, w: half * 0.97, roofWidth: half * 0.94, bottom: belt * 0.94, top: spec.height },
      { z: end - 0.05, w: half * 0.90, roofWidth: half * 0.85, bottom: belt * 0.87, top: 1.18 },
    ], true));
    p.glass([[-0.97, 1.27, end - 0.035], [0.97, 1.27, end - 0.035], [0.96, 2.43, end - 0.188], [-0.96, 2.43, end - 0.188]]);
    p.label([1.69, 0.205], [0, 2.59, end - 0.23], 0, [-0.15, 0, 0]);
    p.box('trim', [1.89, 0.235, 0.025], [0, 2.59, end - 0.253], [-0.15, 0, 0]);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const z = -2.82 + i * 0.83;
        const x = side * half * 0.986;
        p.glass([[x, 1.60, z - 0.32], [x, 1.60, z + 0.32], [x * 0.990, 2.54, z + 0.32], [x * 0.990, 2.54, z - 0.32]]);
        p.rod('trim', [x, 1.56, z - 0.355], [x * 0.986, 2.59, z - 0.355], 0.021);
      }
      p.box('contrast', [0.017, 0.21, 6.0], [side * half * 0.99, 1.36, -0.1]);
      p.box('trim', [0.023, 0.09, 6.42], [side * half * 0.993, 0.54, 0]);
      p.label([1.80, 0.45], [side * (half + 0.016), 0.93, -0.80], 2, [0, side * Math.PI / 2, 0]);
    }
    // Double passenger doors and the driver's front quarter are distinct.
    const doorX = half * 0.99 + 0.012;
    for (const z of [1.30, 1.82]) {
      p.glass([[doorX, 0.65, z - 0.23], [doorX, 0.65, z + 0.23], [doorX, 2.43, z + 0.23], [doorX, 2.43, z - 0.23]]);
      p.rod('trim', [doorX + 0.003, 0.60, z - 0.25], [doorX + 0.003, 2.48, z - 0.25], 0.018);
    }
    p.box('contrast', [1.85, 0.16, 0.033], [0, 0.99, end + 0.018]);
    for (let i = 0; i < 7; i++) p.box('trim', [1.07, 0.018, 0.022], [0, 0.62 + i * 0.039, -end - 0.008]);
    p.box('trim', [0.70, 0.08, 1.12], [0, 2.83, -0.54]);
  } else if (van) {
    p.add('paint', loftGeometry([
      { z: -end + 0.055, w: half * 0.92, roofWidth: half * 0.88, bottom: belt * 0.94, top: 2.03 },
      { z: -end + 0.20, w: half * 0.98, roofWidth: half * 0.94, bottom: belt, top: spec.height },
      { z: 0.80, w: half * 0.98, roofWidth: half * 0.92, bottom: belt, top: spec.height },
      { z: 1.00, w: half * 0.95, roofWidth: half * 0.90, bottom: belt, top: 2.03 },
      { z: 1.79, w: half * 0.91, roofWidth: half * 0.87, bottom: belt * 0.96, top: 1.055 },
    ], true));
    p.glass([[-0.79, 1.08, 1.783], [0.79, 1.08, 1.783], [0.78, 1.945, 1.092], [-0.78, 1.945, 1.092]]);
    for (const side of [-1, 1]) {
      p.glass([[side * 0.968, 1.10, 0.34], [side * 0.914, 1.10, 1.65], [side * 0.906, 1.94, 0.99], [side * 0.949, 1.96, 0.34]]);
      p.rod('trim', [side * 0.955, 0.57, 0.28], [side * 0.955, 1.97, 0.28], 0.009);
      p.rod('trim', [side * 0.970, 0.58, -0.76], [side * 0.970, 1.96, -0.76], 0.007);
      p.box('trim', [0.022, 0.066, 0.165], [side * 0.976, 1.10, -0.83]);
      p.box('trim', [0.020, 0.105, 3.54], [side * half, 0.61, -0.26]);
      p.label([1.51, 0.51], [side * (half * 0.991), 1.52, -1.0], 2, [0, side * Math.PI / 2, 0]);
    }
    p.rod('trim', [0, 0.58, -end - 0.011], [0, 1.98, -end - 0.011], 0.010);
    p.label([1.17, 0.40], [0, 1.53, -end - 0.016], 2, [0, Math.PI, 0]);
    for (const side of [-1, 1]) p.box('trim', [0.075, 0.18, 0.016], [side * 0.16, 1.08, -end - 0.022]);
  } else {
    const roof = spec.height, bottom = belt + 0.015;
    const rear = tall ? -1.73 : -1.29, roofRear = tall ? -1.26 : -0.70;
    const roofFront = tall ? 0.49 : 0.30, front = tall ? 1.00 : 0.92;
    const lowerWidth = half * (tall ? 0.94 : 0.94), roofWidth = half * (tall ? 0.87 : 0.77);
    p.add('paint', loftGeometry([
      { z: rear, w: lowerWidth * 0.93, roofWidth: roofWidth * 0.93, bottom, top: bottom + 0.048 },
      { z: roofRear, w: lowerWidth, roofWidth, bottom, top: roof - 0.06 },
      { z: -0.20, w: lowerWidth, roofWidth, bottom, top: roof },
      { z: roofFront, w: lowerWidth, roofWidth, bottom, top: roof - 0.03 },
      { z: front, w: lowerWidth * 0.94, roofWidth: roofWidth * 0.94, bottom, top: bottom + 0.065 },
    ], true));
    p.glass([[-lowerWidth * 0.91, bottom + 0.075, front + 0.010], [lowerWidth * 0.91, bottom + 0.075, front + 0.010], [roofWidth * 0.94, roof - 0.12, roofFront + 0.135], [-roofWidth * 0.94, roof - 0.12, roofFront + 0.135]]);
    p.glass([[lowerWidth * 0.91, bottom + 0.064, rear - 0.005], [-lowerWidth * 0.91, bottom + 0.064, rear - 0.005], [-roofWidth * 0.94, roof - 0.14, roofRear - 0.095], [roofWidth * 0.94, roof - 0.14, roofRear - 0.095]]);
    for (const side of [-1, 1]) {
      const lowX = side * lowerWidth * 0.998, topX = side * roofWidth * 1.045;
      p.glass([[lowX, bottom + 0.085, -0.17], [lowX * 0.94, bottom + 0.08, front - 0.13], [topX, roof - 0.135, roofFront + 0.015], [topX, roof - 0.13, -0.17]]);
      p.glass([[lowX * 0.95, bottom + 0.083, rear + 0.17], [lowX, bottom + 0.085, -0.255], [topX, roof - 0.13, -0.255], [topX, roof - 0.13, roofRear + 0.025]]);
      p.rod('trim', [lowX + side * 0.006, bottom + 0.05, -0.21], [topX + side * 0.006, roof - 0.09, -0.21], 0.019);
      p.rod('alloy', [lowX, bottom + 0.065, rear + 0.15], [lowX, bottom + 0.065, front - 0.11], 0.008);
      for (const z of [-0.22, front - 0.12]) p.rod('trim', [side * (half + 0.008), 0.49, z], [side * (half + 0.008), belt - 0.065, z], 0.006);
      for (const z of [-0.83, 0.25]) p.box('alloy', [0.020, 0.035, 0.128], [side * (half + 0.01), belt - 0.12, z]);
      p.box('trim', [0.026, 0.058, 2.66], [side * (half + 0.009), 0.416, 0], [0, 0, 0], 0.012);
      if (tall) {
        p.rod('alloy', [side * 0.69, roof + 0.034, -1.11], [side * 0.69, roof + 0.034, 0.43], 0.023);
        p.box('trim', [0.02, 0.10, 3.58], [side * half, 0.48, -0.05]);
      }
    }
    if (variant === 'taxi') {
      p.box('trim', [0.46, 0.035, 0.30], [0, roof + 0.026, -0.19]);
      p.box('headlamp', [0.43, 0.155, 0.23], [0, roof + 0.113, -0.19], [0, 0, 0], 0.05);
      p.label([0.37, 0.093], [0, roof + 0.111, -0.065], 0);
      p.label([0.37, 0.093], [0, roof + 0.111, -0.315], 0, [0, Math.PI, 0]);
      for (const side of [-1, 1]) p.label([0.46, 0.16], [side * (half + 0.02), 0.71, -0.04], 3, [0, side * Math.PI / 2, 0]);
    }
  }

  // Wheel wells sit just outside the body skin, with painted rolled arch lips.
  for (const side of [-1, 1]) for (const z of [-spec.axle, spec.axle]) {
    const archRadius = spec.radius + 0.060;
    const well = cachedGeometry(`well:${archRadius}`, () => new THREE.CircleGeometry(archRadius, 24, 0, Math.PI));
    p.add('trim', well, [side * (half + 0.006), spec.radius, z], [0, side * Math.PI / 2, 0]);
    const arch = cachedGeometry(`arch:${archRadius}`, () => new THREE.TorusGeometry(archRadius, 0.021, 6, 24, Math.PI));
    p.add(bus || tall ? 'trim' : 'paint', arch, [side * (half + 0.016), spec.radius, z], [0, side * Math.PI / 2, 0]);
  }

  const lampY = bus ? 0.82 : van ? 0.78 : tall ? 0.86 : 0.716;
  p.box('trim', [spec.width * 0.61, bus ? 0.15 : 0.205, 0.032], [0, bus ? 0.65 : lampY - 0.10, end + 0.014]);
  for (let i = 0; i < 4; i++) p.box('alloy', [spec.width * 0.47, 0.011, 0.013], [0, lampY - 0.17 + i * 0.039, end + 0.035]);
  for (const side of [-1, 1]) {
    p.box('headlamp', [bus ? 0.26 : 0.32, 0.092, 0.043], [side * half * 0.66, lampY, end - 0.002], [0, side * -0.16, 0], 0.034);
    p.box('trim', [bus ? 0.30 : 0.35, 0.112, 0.032], [side * half * 0.66, lampY, end - 0.016], [0, side * -0.16, 0], 0.032);
    p.box('amber', [0.077, 0.038, 0.029], [side * half * 0.845, lampY - 0.019, end - 0.03]);
    p.box('tail', [van || bus ? 0.088 : 0.34, van || bus ? 0.34 : 0.083, 0.040], [side * half * 0.72, van || bus ? 1.02 : lampY, -end - 0.006], [0, side * 0.13, 0], 0.022);
    p.box('amber', [0.076, 0.032, 0.022], [side * (half + 0.012), 0.81, spec.axle * 0.72]);
    const mirrorY = bus ? 2.06 : van ? 1.52 : tall ? 1.27 : 1.085;
    const mirrorZ = bus ? 2.80 : van ? 1.22 : 0.72;
    p.rod('trim', [side * (half - 0.04), mirrorY - 0.04, mirrorZ], [side * (half + 0.066), mirrorY, mirrorZ + 0.023], 0.022);
    p.box('paint', [0.137, bus ? 0.25 : 0.105, bus ? 0.125 : 0.155], [side * (half + 0.083), mirrorY, mirrorZ + 0.013], [0, side * -0.14, 0], 0.041);
    p.box('alloy', [0.096, bus ? 0.19 : 0.073, 0.008], [side * (half + 0.085), mirrorY, mirrorZ - 0.072], [0, side * -0.14, 0], 0.014);
  }
  p.box('front-bumper', [spec.width * 0.86, 0.105, 0.075], [0, 0.38, end + 0.007]);
  p.box('rear-bumper', [spec.width * 0.86, 0.105, 0.075], [0, 0.39, -end - 0.007]);
  p.label([0.39, 0.113], [0, 0.49, end + 0.037], 1);
  p.label([0.39, 0.113], [0, bus || van ? 0.69 : 0.59, -end - 0.034], 1, [0, Math.PI, 0]);
  const windshieldBase = bus ? [1.27, end - 0.023] : van ? [1.09, 1.79] : [belt + 0.080, 0.93];
  for (const side of [-1, 1]) p.rod('trim', [side * 0.20, windshieldBase[0] + 0.02, windshieldBase[1]], [side * 0.61, windshieldBase[0] + 0.12, windshieldBase[1] - 0.03], 0.012);
  p.box('alloy', [0.095, 0.044, 0.016], [0, lampY + 0.064, end + 0.031]);
  return p.finish();
}

function wheelGeometry(radius, width) {
  const key = radius + ':' + width;
  if (wheelCache.has(key)) return wheelCache.get(key);
  const profile = [
    [0.70, -0.43], [0.76, -0.50], [0.93, -0.46], [0.99, -0.31],
    [1.0, -0.15], [0.989, -0.12], [1.0, -0.08], [1.0, 0.08],
    [0.989, 0.12], [1.0, 0.15], [0.99, 0.31], [0.93, 0.46], [0.76, 0.50], [0.70, 0.43], [0.70, -0.43],
  ].map(([r, depth]) => new THREE.Vector2(r * radius, depth * width));
  const tire = new THREE.LatheGeometry(profile, 32);
  tire.rotateZ(Math.PI / 2);
  const alloy = makeCollector();
  for (const side of [-1, 1]) {
    const offset = side * width * 0.46;
    alloy.add('alloy', new THREE.TorusGeometry(radius * 0.70, radius * 0.045, 8, 24), [offset, 0, 0], [0, Math.PI / 2, 0]);
    alloy.add('alloy', new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 0.08, 16), [offset, 0, 0], [0, 0, Math.PI / 2]);
    const spoke = cachedGeometry(`spoke:${radius}:${width}`, () => new THREE.BoxGeometry(width * 0.055, radius * 0.54, radius * 0.065));
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      alloy.add('alloy', spoke, [offset, Math.cos(angle) * radius * 0.40, Math.sin(angle) * radius * 0.40], [angle, 0, 0]);
    }
  }
  const rim = alloy.finish()[0].geometry;
  const result = { tire, rim };
  wheelCache.set(key, result);
  return result;
}

function labels(variant) {
  if (labelCache.has(variant)) return labelCache.get(variant);
  let map = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const c = canvas.getContext('2d');
    if (c) {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#15272e'; c.fillRect(0, 0, 512, 128);
      c.fillStyle = '#fff0a8';
      c.font = '700 65px "PingFang SC", "Microsoft YaHei", sans-serif';
      c.fillText(variant === 'bus' ? 'QINGHE LOOP' : 'TAXI', 256, 66, 474);
      c.fillStyle = '#295986'; c.fillRect(0, 128, 512, 128);
      c.fillStyle = '#edf5f1'; c.font = '700 62px sans-serif'; c.fillText('QH A·0368', 256, 192);
      c.fillStyle = '#eaece0'; c.fillRect(0, 256, 512, 128);
      c.fillStyle = '#36796d'; c.font = '800 68px "PingFang SC", "Microsoft YaHei", sans-serif';
      c.fillText(variant === 'bus' ? 'QINGHE TRANSIT' : 'QINGHE EXPRESS', 256, 313, 474);
      c.font = '600 21px sans-serif'; c.fillText(variant === 'bus' ? 'QINGHE CITY TRANSIT' : 'QINGHE EXPRESS', 256, 357);
      c.fillStyle = '#e9b442'; c.fillRect(0, 384, 512, 128);
      c.fillStyle = '#253338'; c.font = '800 65px sans-serif'; c.fillText('TAXI', 256, 453);
      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
    }
  }
  const result = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : '#e5ebdf', map, roughness: 0.59, metalness: 0.04, side: THREE.DoubleSide });
  labelCache.set(variant, result);
  return result;
}

/** Four independently rolling wheels, +Z forward, ground origin midway between axles. */
export function createVehicle({ variant = 'sedan', color } = {}) {
  if (!specs[variant]) variant = 'sedan';
  const spec = specs[variant];
  const colorValue = new THREE.Color(color ?? spec.color);
  const paint = material('paint:' + colorValue.getHexString(), colorValue, {
    roughness: 0.29, metalness: 0.52, clearcoat: 0.78, clearcoatRoughness: 0.20,
  });
  if (!staticCache.has(variant)) staticCache.set(variant, buildBody(variant));
  const group = new THREE.Group();
  group.name = 'vehicle-' + variant;
  for (const part of staticCache.get(variant)) {
    const bumper = part.key.endsWith('-bumper');
    const mat = bumper ? materials.trim : part.key === 'paint' ? paint : part.key === 'label' ? labels(variant) : materials[part.key];
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.name = variant + '-' + part.key;
    if (bumper) mesh.userData.breakaway = 'bumper';
    // Lamps, plates and trim must follow the surrounding dent, or they
    // float in front of a crushed bonnet. Wheels have their own frames.
    mesh.userData.crumple = part.key !== 'glass';
    mesh.castShadow = ['paint', 'trim', 'contrast'].includes(part.key);
    mesh.receiveShadow = part.key !== 'glass';
    group.add(mesh);
  }
  const wheelParts = wheelGeometry(spec.radius, spec.tireWidth);
  const wheels = [];
  for (const side of [-1, 1]) for (const z of [-spec.axle, spec.axle]) {
    const wheel = new THREE.Group();
    wheel.name = `${z > 0 ? 'front' : 'rear'}-${side > 0 ? 'right' : 'left'}-wheel`;
    wheel.position.set(side * (spec.width / 2 - spec.tireWidth * 0.35), spec.radius, z);
    for (const [geometry, mat] of [[wheelParts.tire, materials.rubber], [wheelParts.rim, materials.alloy]]) {
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      wheel.add(mesh);
    }
    group.add(wheel); wheels.push(wheel);
  }
  let wheelAngle = 0;
  function update(speed = 0, dt = 0, steer = 0) {
    if (!Number.isFinite(speed) || !Number.isFinite(dt)) return;
    wheelAngle = (wheelAngle + speed * Math.max(0, dt) / spec.radius) % (Math.PI * 2);
    for (const wheel of wheels) {
      const angle = wheel.position.z > 0 && Number.isFinite(steer) ? steer : 0;
      wheel.rotation.set(wheelAngle, angle, 0, 'YXZ');
    }
  }
  function resetWheels() { wheelAngle=0; update(); }
  group.userData.vehicle = { variant, width: spec.width, length: spec.length, height: spec.height, radius: spec.radius, forward: '+Z', sharedGeometry: true };
  return { group, update, resetWheels };
}
