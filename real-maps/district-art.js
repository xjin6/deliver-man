import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distance, footprintOf, projectSegment } from './navigation.js';
import { leavesTexture } from './district-surfaces.js';
import { districtMaterials } from '../streetscape/surfaces.js';
import { planInfill } from '../streetscape/infill.js';
import { createStreetscape } from '../streetscape/index.js';
import { neighborhoodLandmark } from './neighborhood-landmarks.js';
import { createShamianLandmark } from './shamian-landmark/index.js';

const rand = (i, s = 1) => {
  const n = Math.sin(i * 42.734 + s * 19.72) * 15973.456;
  return n - Math.floor(n);
};
const val = (p, d) => p.x * d.x + p.z * d.z;
const signedArea = (ring) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p.x * q.z - q.x * p.z;
  }, 0) / 2;
function geometry(positions, uv = []) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
function polygonTriangles(rings) {
  const paths = rings.map((r) => r.map((p) => new THREE.Vector2(p.x, p.z)));
  return THREE.ShapeUtils.triangulateShape(paths[0], paths.slice(1));
}
function clipHalf(poly, d, axis, side) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      da = (val(a, d) - axis) * side,
      db = (val(b, d) - axis) * side;
    if (da >= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return out;
}
function makeBody(poly, city) {
  const rings = poly.rings,
    outer = rings[0],
    height = poly.feature.height;
  const longest = outer.reduce(
    (best, p, i) => {
      const q = outer[(i + 1) % outer.length],
        len = distance(p, q);
      return len > best.len ? { p, q, len } : best;
    },
    { len: 0 }
  );
  const normal = {
    x: -(longest.q.z - longest.p.z) / longest.len,
    z: (longest.q.x - longest.p.x) / longest.len,
  };
  const coords = outer.map((p) => val(p, normal)),
    lo = Math.min(...coords),
    hi = Math.max(...coords),
    mid = (lo + hi) / 2,
    half = Math.max(0.4, (hi - lo) / 2);
  const pitched = city === 'shanghai' && height < 24 && half < 13 && longest.len > 8;
  const rise = pitched ? Math.min(2.3, half * 0.29) : 0;
  const roofY = (p) => height - rise * Math.min(1, Math.abs(val(p, normal) - mid) / half);
  const walls = [],
    wallUV = [],
    roofs = [],
    roofUV = [];
  for (const [index, ring] of rings.entries()) {
    const orientation = Math.sign(signedArea(ring)) * (index ? -1 : 1);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        len = distance(a, b);
      if (len < 0.02) continue;
      const bays = Math.max(0.25, Math.round(len / 3.3) * 0.5),
        ay = roofY(a),
        by = roofY(b);
      const vert = [
        [a, 0, 0],
        [a, ay, 0],
        [b, 0, bays],
        [b, by, bays],
      ];
      for (const ix of orientation > 0 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1]) {
        const [p, y, u] = vert[ix];
        walls.push(p.x, y, p.z);
        wallUV.push(u, (y * (Math.max(1, Math.round(height / 3.1)) * 0.5)) / height);
      }
    }
  }
  const pts = rings.flat();
  for (const ids of polygonTriangles(rings)) {
    const face = ids.map((i) => pts[i]);
    for (const piece of pitched
      ? [clipHalf(face, normal, mid, 1), clipHalf(face, normal, mid, -1)]
      : [face]) {
      for (let j = 1; j + 1 < piece.length; j++) {
        const tri = [piece[0], piece[j], piece[j + 1]],
          area = signedArea(tri);
        if (Math.abs(area) < 1e-8) continue;
        if (area > 0) tri.reverse();
        for (const p of tri) {
          roofs.push(p.x, roofY(p), p.z);
          roofUV.push(p.x * 0.12, p.z * 0.12);
        }
      }
    }
  }
  return {
    wall: geometry(walls, wallUV),
    roof: geometry(roofs, roofUV),
    solid: geometry(walls.concat(roofs)),
    pitched,
  };
}

function streetStrip(points, width, lift) {
  const p = points
    .map(([x, z]) => new THREE.Vector2(x, z))
    .filter((v, i, a) => !i || v.distanceTo(a[i - 1]) > 0.015);
  const vertices = [],
    uv = [],
    indices = [];
  if (p.length < 2) return null;
  let length = 0;
  for (let i = 0; i < p.length; i++) {
    const prev = p[i ? i - 1 : i],
      next = p[i + 1 < p.length ? i + 1 : i],
      direction = next.clone().sub(prev).normalize();
    const n = direction.clone().rotateAround(new THREE.Vector2(), Math.PI / 2);
    const before = (i ? p[i].clone().sub(prev) : next.clone().sub(p[i])).normalize();
    const scale = (width * 0.5) / Math.max(0.7, direction.dot(before));
    if (i) length += p[i].distanceTo(prev);
    for (const side of [-1, 1]) {
      vertices.push(p[i].x + side * n.x * scale, lift, p[i].y + side * n.y * scale);
      uv.push(side * width * 0.12, length * 0.2);
    }
    if (i) {
      const j = i * 2;
      indices.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function fillAreas(root, features, material, y) {
  const arr = [];
  for (const feature of features || []) {
    const rings = feature.rings.map((r) => r.map((p) => ({ x: p[0], z: p[1] }))).filter((r) => r.length >= 3);
    for (const ring of rings) if (ring.length > 1 && distance(ring[0], ring.at(-1)) < 0.015) ring.pop();
    if (!rings.length) continue;
    const points = rings.flat();
    for (const tri of polygonTriangles(rings)) {
      const p = tri.map((i) => points[i]);
      if (signedArea(p) > 0) p.reverse();
      p.forEach((v) => arr.push(v.x, y, v.z));
    }
  }
  if (arr.length) {
    const mesh = new THREE.Mesh(geometry(arr), material);
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
}
// A facade fixture has one oriented box for the physical sweep and the same
// four ground corners for pedestrian clearance. A world AABB closes diagonal
// passages at storefronts, especially on the turn into a narrow porch.
function fixtureVolumes(targets, footprints) {
  const shape = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  return (id, x, y, z, width, height, depth, yaw, ground = true) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.userData.entityId = id;
    mesh.name = id;
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    mesh.rotation.y = yaw;
    mesh.updateMatrixWorld(true);
    targets.push(mesh);
    if (!ground) return;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([i, j]) => [
      x + (i * c * width) / 2 + (j * s * depth) / 2,
      z - (i * s * width) / 2 + (j * c * depth) / 2,
    ]);
    footprints.push(footprintOf({ id, rings: [corners] }));
  };
}
function churchCollider(authored, feature, material, register) {
  const plan = authored.userData.horizontalControls;
  const nave = footprintOf({ ...feature, rings: [[plan[0], plan[1], plan[6], plan[7]]] });
  const body = makeBody(nave, 'guangzhou');
  body.wall.dispose();
  body.roof.dispose();
  const boundary = new THREE.Group();
  boundary.userData.entityId = feature.id;
  boundary.name = 'Building ' + feature.id;
  boundary.add(new THREE.Mesh(body.solid, material));
  // The mapped outline includes a roofed projection. The authored model has
  // an open arch in each of its three outer walls. Use those real surfaces for
  // the camera/body sweep, including the underside of the tower.
  const shell = authored.clone(false);
  for (const part of authored.children) {
    if (!part.isMesh || !part.name.startsWith('shamian-church-')) continue;
    const position = part.geometry.getAttribute('position');
    const indices = part.geometry.index,
      count = indices?.count ?? position.count,
      faces = [];
    for (let i = 0; i < count; i += 3) {
      const a = indices ? indices.getX(i) : i,
        b = indices ? indices.getX(i + 1) : i + 1,
        c = indices ? indices.getX(i + 2) : i + 2;
      // The porch has a 1.8 cm threshold. A horizontal kinematic sweep from
      // street level should not interpret its tiny lip as a vertical wall.
      if (Math.max(position.getY(a), position.getY(b), position.getY(c)) > 0.12) faces.push(a, b, c);
    }
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', position);
    surface.setIndex(faces);
    shell.add(new THREE.Mesh(surface, material));
  }
  boundary.add(shell);
  const wallThickness = 0.28;
  for (const [a, b, opening] of [
    [2, 3, 0.62],
    [3, 4, 0.63],
    [4, 5, 0.62],
  ]) {
    const [ax, az] = plan[a],
      [bx, bz] = plan[b];
    const length = Math.hypot(bx - ax, bz - az),
      solidFraction = (1 - opening) / 2;
    for (const t of [solidFraction / 2, 1 - solidFraction / 2]) {
      register(
        feature.id + '/arch-pier',
        ax + (bx - ax) * t,
        0.95,
        az + (bz - az) * t,
        length * solidFraction,
        1.9,
        wallThickness,
        Math.atan2(az - bz, bx - ax)
      );
    }
  }
  return { boundary, nave };
}
function batchedDetails(root) {
  const matrix = new THREE.Object3D(),
    batches = new Map();
  const forms = {
    box: new THREE.BoxGeometry(1, 1, 1),
    wheel: new THREE.TorusGeometry(0.31, 0.018, 6, 24),
    leaf: new THREE.PlaneGeometry(1, 1),
    shrub: new THREE.IcosahedronGeometry(1, 1),
    pipe: new THREE.CylinderGeometry(1, 1, 1, 8),
  };
  const opaque = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.055 }),
    panes = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25 });
  const canopy = new THREE.MeshLambertMaterial({
    map: leavesTexture(),
    side: THREE.DoubleSide,
    alphaTest: 0.39,
    emissive: '#293826',
    emissiveIntensity: 0.3,
  });
  const push = (kind, color, x, y, z, w, h, d, yaw = 0, tilt = 0, glass = false) => {
    const key = kind + '_' + glass;
    if (!batches.has(key))
      batches.set(key, {
        kind,
        transforms: [],
        colors: [],
        material: kind === 'leaf' ? canopy : glass ? panes : opaque,
      });
    matrix.position.set(x, y, z);
    matrix.rotation.set(0, yaw, tilt, 'YXZ');
    matrix.scale.set(w, h, d);
    matrix.updateMatrix();
    const group = batches.get(key);
    group.transforms.push(matrix.matrix.clone());
    group.colors.push(color);
  };
  return {
    push,
    finish() {
      const color = new THREE.Color();
      for (const b of batches.values()) {
        const mesh = new THREE.InstancedMesh(forms[b.kind], b.material, b.transforms.length);
        b.transforms.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, color.set(b.colors[i]));
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        root.add(mesh);
      }
    },
  };
}
function placeSign(root, text, sub, color, x, y, z, yaw, w, h) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.fillStyle = color;
  c.fillRect(0, 0, 768, 192);
  c.strokeStyle = '#e7d8b27f';
  c.lineWidth = 2;
  c.strokeRect(9, 9, 750, 174);
  c.fillStyle = '#ffedd2';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '650 72px system-ui, sans-serif';
  const titleSize = Math.min(72, Math.floor(72 * 714 / Math.max(1, c.measureText(text).width)));
  c.font = '650 ' + titleSize + 'px system-ui, sans-serif';
  c.fillText(text, 384, sub ? 77 : 99, 714);
  if (sub) {
    c.fillStyle = '#ead8b9';
    c.font = '500 26px system-ui, sans-serif';
    c.fillText(sub, 384, 145, 700);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.68,
    emissiveMap: texture,
    emissive: 0xffffff,
    emissiveIntensity: 0.16,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.receiveShadow = true;
  root.add(mesh);
}
function storefront(root, batch, place, city, index, register) {
  const n = place.approach,
    yaw = Math.atan2(n.x, n.z);
  const color =
    place.type === 'restaurant'
      ? ['#733d34', '#43685f', '#826147'][index % 3]
      : city === 'guangzhou'
        ? '#3e5b4b'
        : '#576e63';
  const at = (out, side) => ({
    x: place.front.x + n.x * out + n.z * side,
    z: place.front.z + n.z * out - n.x * side,
  });
  function box(out, side, y, w, h, d, tint, glass = false, fixture = '') {
    const p = at(out, side);
    batch.push('box', tint, p.x, y, p.z, w, h, d, yaw, 0, glass);
    if (fixture) register(place.id + '/' + fixture, p.x, y, p.z, w, h, d, yaw, y - h / 2 < 2);
  }
  const wide = place.type === 'restaurant' ? 6.6 : 5.7;
  if (place.fallback) {
    box(-0.48, 0, 1.56, wide, 3.12, 0.96, '#a79a85', false, 'kiosk');
    box(-0.42, 0, 3.36, wide + 0.35, 0.22, 1.42, '#79796e');
  }
  box(0.1, 0, 1.7, wide, 3.38, 0.22, '#ac9783', false, 'frontage');
  for (const s of [-1, 1]) {
    box(0.25, s * (wide * 0.32), 1.46, wide * 0.31, 2.5, 0.11, '#354e4f', true, 'display-window');
    box(0.32, s * (wide * 0.32), 2.15, wide * 0.31, 0.07, 0.07, '#b3aa95');
    box(0.32, s * (wide * 0.32), 1.45, 0.055, 2.43, 0.07, '#c7c1aa');
    box(0.22, s * (wide * 0.5 - 0.08), 1.7, 0.15, 3.3, 0.26, city === 'guangzhou' ? '#e7d7b4' : '#8c7967');
  }
  box(0.31, 0, 1.21, 0.97, 2.43, 0.085, '#433c35', false, 'closed-door');
  box(0.37, 0.08, 1.54, 0.56, 1.23, 0.035, '#809a96', true);
  box(0.42, -0.33, 1.12, 0.06, 0.32, 0.045, '#d7c3a0');
  // The sign and its frame are attached together in serviceFront.
  if (place.type === 'restaurant') {
    box(0.88, 0, 2.78, wide + 0.2, 0.13, 1.6, color, false, 'awning');
    for (let i = 0; i < 16; i++) {
      const stripe = ((i - 7.5) * (wide + 0.16)) / 16;
      box(0.9, stripe, 2.852, (wide + 0.16) / 16 - 0.011, 0.03, 1.57, i % 2 ? color : '#d2b88b');
      box(1.65, stripe, 2.66, (wide + 0.16) / 16 - 0.012, 0.24, 0.055, i % 2 ? color : '#d2b88b');
    }
    for (const s of [-1, 1]) box(0.7, s * (wide * 0.44), 2.65, 0.048, 0.048, 1.57, '#6f685c');
  } else {
    box(
      0.46,
      0,
      2.86,
      wide + 0.38,
      0.21,
      1.1,
      city === 'shanghai' ? '#a5654f' : '#9b9b80',
      false,
      'door-canopy'
    );
  }
  if (city === 'guangzhou') {
    const stone = '#ded3af',
      shade = '#aaa991';
    for (const side of [-1, 1]) {
      box(1.48, side * (wide * 0.48), 0.17, 0.54, 0.34, 0.54, shade, false, 'porch-base');
      box(1.48, side * (wide * 0.48), 1.46, 0.27, 2.46, 0.27, stone, false, 'porch-column');
      box(1.48, side * (wide * 0.48), 2.72, 0.47, 0.21, 0.46, stone);
      box(0.81, side * (wide * 0.48), 2.94, 0.39, 0.19, 1.65, stone);
    }
    // A plaster arch faces the street; its opening leaves the handoff unobstructed.
    const width = wide * 0.48,
      lower = 2.7,
      upper = 3.64;
    const shape = new THREE.Shape();
    shape.moveTo(-width, lower);
    shape.quadraticCurveTo(-width + 0.2, upper - 0.25, 0, upper - 0.23);
    shape.quadraticCurveTo(width - 0.2, upper - 0.25, width, lower);
    shape.lineTo(width, upper);
    shape.lineTo(-width, upper);
    shape.closePath();
    const archMat = new THREE.MeshStandardMaterial({ color: stone, roughness: 0.89 });
    const arch = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false, curveSegments: 9 }),
      archMat
    );
    const p = at(1.4, 0);
    arch.position.set(p.x, 0, p.z);
    arch.rotation.y = yaw;
    arch.castShadow = true;
    root.add(arch);
    box(1.56, 0, 3.7, wide + 0.48, 0.19, 0.39, '#dacdb0');
  }
}

function facadeAccessories(poly, id, batch, network, index, site, city, register) {
  const ring = poly.rings[0],
    floors = Math.max(1, Math.round(poly.feature.height / 3.1)),
    floorH = poly.feature.height / floors;
  const orient = Math.sign(signedArea(ring));
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length],
      length = distance(p, q);
    if (length < 6.9) continue;
    const tx = (q.x - p.x) / length,
      tz = (q.z - p.z) / length,
      nx = tz * orient,
      nz = -tx * orient;
    const center = { x: (p.x + q.x) / 2 + nx * 1.1, z: (p.z + q.z) / 2 + nz * 1.1 };
    const near = network.nearestRoad(center);
    if (!near || near.distance > 26 || !index.freeAt(center.x, center.z, 0.35)) continue;
    const yaw = Math.atan2(nx, nz),
      bays = Math.max(2, Math.round(length / 3.3));
    const box = (along, out, y, w, h, d, color, glass = false, fixture = '') => {
      const x = p.x + tx * along + out * nx;
      const z = p.z + tz * along + out * nz;
      batch.push('box', color, x, y, z, w, h, d, yaw, 0, glass);
      if (fixture) register(poly.feature.id + '/' + fixture, x, y, z, w, h, d, yaw, y - h / 2 < 2);
    };
    if (city === 'shanghai')
      box(length * 0.5, 0.17, poly.feature.height - 1.6, length, 0.155, 0.38, '#9b715c');
    else
      box(
        length * 0.5,
        0.09,
        poly.feature.height - 0.16,
        length,
        0.23,
        0.27,
        city === 'guangzhou' ? '#d8ceb4' : '#999987'
      );
    box(length * 0.5, 0.035, 0.28, length, 0.55, 0.09, city === 'beijing' ? '#928b79' : '#aaa78e');
    if (
      length > 11 &&
      near.distance > 3.1 &&
      (i + id) % 2 === 0 &&
      (!site || distance(site.front, center) > 6)
    ) {
      const step = length / bays,
        door = (Math.floor(bays * 0.48) + 0.5) * step;
      box(door, 0.09, 1.17, 1.34, 2.34, 0.13, '#6e7466');
      box(door, 0.18, 1.12, 1.2, 2.22, 0.11, city === 'beijing' ? '#4c655b' : '#6a6658', false, 'door');
      box(door, 0.25, 1.65, 0.85, 0.77, 0.04, '#7c8e8a', true);
      box(door, 0.28, 1.66, 0.045, 0.78, 0.045, '#cad0bb');
      box(door - 0.42, 0.29, 1.02, 0.06, 0.33, 0.045, '#b3bbaa');
      box(
        door,
        0.46,
        2.44,
        2.04,
        0.14,
        1.05,
        city === 'shanghai' ? '#a16c53' : '#8c8e7c',
        false,
        'door-canopy'
      );
      box(door + 0.96, 0.13, 1.91, 0.37, 0.22, 0.07, city === 'shanghai' ? '#35557a' : '#436e67');
      if (near.distance > 4.5) {
        const plant = Math.max(0.6, door - 2.1);
        box(plant, 0.42, 0.23, 1.9, 0.46, 0.66, '#938c78', false, 'planter');
        for (let l = 0; l < 4; l++) {
          const along = plant + (l - 1.5) * 0.43;
          batch.push(
            'shrub',
            ['#627653', '#748459', '#788963', '#687e59'][l],
            p.x + tx * along + nx * 0.4,
            0.54,
            p.z + tz * along + nz * 0.4,
            0.38,
            0.31 + rand(id, l) * 0.16,
            0.33,
            yaw + l * 0.31
          );
        }
      }
    }
    for (let k = 0; k < bays; k++) {
      const step = length / bays,
        along = (k + 0.5) * step;
      const floorCount = Math.min(floors, 6);
      for (let f = 1; f < floorCount; f++) {
        // Keep the cornice line and the shop sign clear of protruding slabs.
        if ((f===1&&site) || (city==='shanghai'&&f===floors-1)) continue;
        const base = f * floorH,
          seed = id * 51 + i * 13 + k * 7 + f;

        if ((k + id) % 4 !== 0 || (f % 2 && id % 3 === 0)) continue;
        const w = Math.min(1.82, step * 0.73);
        box(along, 0.37, base + 0.63, w + 0.19, 0.13, 0.86, '#aaa796');
        box(along, 0.72, base + 1.06, w, 0.72, 0.07, '#8e9c99', true);
        for (const side of [-1, 1])
          box(along + side * w * 0.47, 0.39, base + 1.06, 0.07, 0.72, 0.66, '#788d8c', true);
        box(along, 0.73, base + 1.46, w + 0.1, 0.07, 0.09, '#c7c4ac');
        for (const s of [-1, 0, 1]) box(along + s * w * 0.47, 0.76, base + 1.06, 0.04, 0.77, 0.04, '#b6b5a2');
      }
    }
    if (i % 2 === 0) {
      box(0.35, 0.082, poly.feature.height * 0.49, 0.089, poly.feature.height * 0.95, 0.091, '#998f7d');
      for (let f = 1; f < floors; f += 2) box(0.35, 0.089, f * floorH, 0.15, 0.055, 0.14, '#5d655e');
    }
  }
}
function streetTree(batch, x, z, seed, region) {
  const scale = 0.86 + rand(seed, 2) * 0.54;
  const trunk = region === 'guangzhou' ? '#665b48' : '#736454';
  batch.push('pipe', trunk, x, 1.95 * scale, z, 0.145 * scale, 3.9 * scale, 0.145 * scale);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + rand(seed, 3) * 2.1,
      r = (0.49 + rand(seed + i, 7) * 0.4) * scale;
    batch.push(
      'pipe',
      trunk,
      x + Math.cos(a) * r * 0.5,
      3.3 * scale,
      z + Math.sin(a) * r * 0.5,
      0.089,
      Math.hypot(r, 1.08 * scale),
      0.089,
      Math.PI - a,
      Math.atan2(r, 1.08 * scale)
    );
    const leaf = ['#728f66', '#879e68', '#749679', '#8aa76d'][Math.floor(rand(seed + i, 4) * 4)];
    for (let k = 0; k < 3; k++) {
      batch.push(
        'leaf',
        leaf,
        x + Math.cos(a) * r,
        (4.11 + rand(seed + i, 6) * 0.5) * scale,
        z + Math.sin(a) * r,
        (region === 'guangzhou' ? 4.15 : 3.58) * scale,
        3.38 * scale,
        1,
        a + (k * Math.PI) / 3 + rand(seed, k) * 0.19,
        (rand(seed + i, k) - 0.5) * 0.37
      );
    }
    if (region === 'guangzhou' && i < 2)
      batch.push(
        'pipe',
        '#7a7156',
        x + Math.cos(a) * r * 0.95,
        2.4 * scale,
        z + Math.sin(a) * r * 0.95,
        0.023,
        2.3 * scale,
        0.023,
        a
      );
  }
  for (let k = 0; k < 3; k++)
    batch.push(
      'leaf',
      region === 'guangzhou' ? '#7c9e76' : '#90a863',
      x,
      5.04 * scale,
      z,
      3.55 * scale,
      2.9 * scale,
      1,
      (k * Math.PI) / 3 + rand(seed, 11)
    );
}
function roadDecor(root, batches, data, locations, network, index) {
  const marks = new Set(),
    signs = new Set(),
    treeSites = [],
    lampSites = [];
  const coords = (p) =>
    locations.every((l) => distance(l, p) > 12) &&
    treeSites.every((t) => distance(t, p) > 7.1) &&
    lampSites.every((t) => distance(t, p) > 3.2);
  for (const [ri, road] of data.roads.entries()) {
    const isMotor = !/footway|path|steps|pedestrian|cycleway/.test(road.kind),
      major = (road.width || 5) >= 6;
    const p = road.points;
    let walked = rand(ri + 5, 3) * 19;
    for (let i = 1; i < p.length; i++) {
      const [x, z] = p[i - 1],
        [x1, z1] = p[i];
      const length = Math.hypot(x1 - x, z1 - z);
      if (length < 0.1) continue;
      const dx = (x1 - x) / length,
        dz = (z1 - z) / length,
        nx = -dz,
        nz = dx;
      const yaw = Math.atan2(dx, dz),
        width = road.width || 5;
      if (isMotor && major) {
        for (let l = 5; l < length - 3; l += 11.5) {
          const xx = x + dx * l,
            zz = z + dz * l,
            k = Math.round(xx) + ',' + Math.round(zz);
          if (marks.has(k)) continue;
          marks.add(k);
          batches.push('box', '#c6bd92', xx, 0.055, zz, 0.12, 0.011, 3.6, yaw);
        }
      }
      for (let l = walked; l < length; l += 23) {
        if (!isMotor && !major && ri % 4 !== 0) continue;
        const side = (ri + i + Math.round(l)) % 2 ? 1 : -1;
        const xx = x + dx * l + nx * side * (width * 0.5 + 2.55),
          zz = z + dz * l + nz * side * (width * 0.5 + 2.55),
          pos = { x: xx, z: zz };
        const near = network.nearestRoad(pos);
        if (
          !coords(pos) ||
          !index.freeAt(xx, zz, 1.38) ||
          !near ||
          near.distance < Math.max(2.65, (near.road.width || 5) * 0.49 + 0.62)
        )
          continue;
        if ((ri + i + Math.floor(l)) % 4 !== 0) {
          streetTree(batches, xx, zz, ri * 571 + i * 31 + l, data.id);
          treeSites.push(pos);
          batches.push('box', '#8f8b77', xx, 0.09, zz, 0.92, 0.07, 0.94, yaw);
        } else {
          lampSites.push(pos);
          batches.push('pipe', '#555e5b', xx, 2.68, zz, 0.072, 5.36, 0.072);
          batches.push(
            'box',
            '#555e5b',
            xx - nx * side * 0.32,
            5.31,
            zz - nz * side * 0.32,
            0.085,
            0.075,
            0.74,
            yaw + Math.PI / 2
          );
          batches.push(
            'box',
            '#d0ccb4',
            xx - nx * side * 0.61,
            5.29,
            zz - nz * side * 0.61,
            0.22,
            0.11,
            0.44,
            yaw + Math.PI / 2
          );
          if (road.name && !signs.has(road.name)) {
            signs.add(road.name);
            placeSign(
              root,
              road.name,
              '',
              data.id === 'shanghai' ? '#30547b' : '#2f594b',
              xx,
              2.83,
              zz,
              yaw,
              2.35,
              0.58
            );
          }
        }
      }
      walked = (walked - length) % 23;
      if (walked < 0) walked += 23;
    }
  }
  return [...treeSites.map((p) => ({ ...p, r: 0.24 })), ...lampSites.map((p) => ({ ...p, r: 0.095 }))];
}

export function createDistrictArt(root, data, polygons, locations, network, index, activity) {
  const street=createStreetscape(root,data.id,data.width,data.depth);
  const surfaces = districtMaterials(data.id),
    collisionTargets = [],
    buildingFootprints = [],
    fixtureFootprints = [],
    batches = batchedDetails(root);
  const register = fixtureVolumes(collisionTargets, fixtureFootprints);
  const bodyParts = [[], [], []],
    tops = [];
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(data.width + 35, data.depth + 35), surfaces.ground);
  ground.geometry.attributes.uv.array.forEach((v, i, a) => {
    a[i] = v * (i % 2 ? data.depth : data.width) * 0.25;
  });
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.065;
  ground.receiveShadow = true;
  root.add(ground);
  const far = new THREE.Mesh(
    new THREE.CircleGeometry(1600, 72),
    new THREE.MeshStandardMaterial({ color: '#919c8a', roughness: 1 })
  );
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.09;
  root.add(far);
  const parks = fillAreas(root, data.parks, surfaces.green, -0.031);
  fillAreas(root, data.water, surfaces.water, -0.019);
  const collisionMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  for (const [i, poly] of polygons.entries()) {
    if (data.id === 'guangzhou') {
      const authored = createShamianLandmark(poly);
      if (authored) {
        root.add(authored);
        const { boundary, nave } = churchCollider(authored, poly.feature, collisionMaterial, register);
        buildingFootprints.push(nave);
        collisionTargets.push(boundary);
        continue;
      }
    }
    const body = makeBody(poly, data.id),
      mesh = new THREE.Mesh(body.solid, collisionMaterial);
    mesh.userData.entityId = poly.feature.id;
    mesh.name = 'Building ' + poly.feature.id;
    buildingFootprints.push(poly);
    collisionTargets.push(mesh);
    bodyParts[i % 3].push(body.wall);
    tops.push(body.roof);
    const site=locations.find((l) => l.buildingId === poly.feature.id);
    street.polygon(poly,i,site,network,index);
    facadeAccessories(
      poly,
      i,
      batches,
      network,
      index,
      site,
      data.id,
      register
    );
  }
  function combine(parts, material, name) {
    if (!parts.length) return;
    const merged = mergeGeometries(parts, false),
      mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = name.includes('Building');
    root.add(mesh);
    for (const g of parts) g.dispose();
    return mesh;
  }
  const roads = [],
    pavers = [];
  for (const rd of data.roads) {
    if (rd.kind === 'construction' || rd.kind === 'proposed' || rd.tunnel === 'yes') continue;
    const width = rd.width || 5,
      foot = /footway|path|steps|pedestrian|cycleway/.test(rd.kind);
    const outer = streetStrip(rd.points, width + (foot ? 0 : 3.1), foot ? 0.037 : 0.023);
    if (outer) pavers.push(outer);
    if (!foot) {
      for (let k=1;k<rd.points.length;k++) {
        const [[x,z],[bx,bz]]=[rd.points[k-1],rd.points[k]];
        street.road({x,z},{x:bx,z:bz},width);
      }
      const r = streetStrip(rd.points, width, 0.048);
      if (r) roads.push(r);
    }
  }
  const groundTargets = [
    parks,
    combine(pavers, surfaces.paving, 'Sidewalk paving'),
    combine(roads, surfaces.road, 'Asphalt road'),
  ].filter(Boolean);
  for (const [i, place] of locations.entries()) {
    const a = place.roadPoint,
      b = place,
      cc = streetStrip(
        [
          [a.x, a.z],
          [b.x, b.z],
          [place.front.x, place.front.z],
        ],
        3.6,
        0.063
      );
    if (cc) {
      const m = new THREE.Mesh(cc, surfaces.paving);
      m.name = 'Handoff path';
      m.receiveShadow = true;
      root.add(m);
      groundTargets.push(m);
    }
    storefront(root, batches, place, data.id, i, register);
  }
  const landmark = neighborhoodLandmark(
    root,
    batches,
    placeSign,
    data.id,
    locations,
    network,
    index,
    register
  );
  const streetSolids = roadDecor(root, batches, data, [...locations, ...landmark.landmarks], network, index);
  const focalPlanting = [...landmark.planting];
  // Real mapped public greens get small groups of street trees. Keep the
  // trunks and planting beds off both the road graph and doorstep approaches.
  for (const [k, park] of (data.parks || []).entries()) {
    const ring = park.rings[0];
    if (!ring?.length) continue;
    for (let i = 0; i < ring.length - 1; i += Math.max(1, Math.floor(ring.length / 8))) {
      const p = { x: ring[i][0], z: ring[i][1] },
        nearest = network.nearestRoad(p);
      if (
        nearest.distance < Math.max(3, nearest.road.width * 0.5 + 1) ||
        !index.freeAt(p.x, p.z, 1.2) ||
        locations.some((l) => distance(l, p) < 9 || distance(p, projectSegment(p, l, l.roadPoint)) < 2.8) ||
        focalPlanting.some((v) => distance(v, p) < 6) ||
        landmark.reserved.some((v) => distance(v, p) < 4)
      )
        continue;
      focalPlanting.push({ ...p, seed: k + 3 });
    }
  }
  for (const [i, p] of focalPlanting.entries()) {
    streetTree(batches, p.x, p.z, 47 + i * 151, data.id);
    streetSolids.push({ ...p, r: 0.24 });
    batches.push('box', '#95927f', p.x, 0.11, p.z, 1.34, 0.11, 1.16);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI * 0.5 + rand(i, k);
      batches.push(
        'shrub',
        k % 2 ? '#7f9566' : '#687c58',
        p.x + 0.41 * Math.cos(a),
        0.28,
        p.z + 0.36 * Math.sin(a),
        0.31,
        0.27,
        0.25,
        a
      );
    }
  }
  const {lots,trees}=planInfill({data,network,activity,locations,landmark,polygons,fixtures:fixtureFootprints,solids:streetSolids});
  for(const [i,{poly,p,n,width,depth,height,seed}] of lots.entries()){
    const body=makeBody(poly,'infill');
    const mesh=new THREE.Mesh(body.solid,collisionMaterial);
    mesh.userData.entityId=poly.feature.id;
    mesh.name=poly.feature.id;
    collisionTargets.push(mesh);
    fixtureFootprints.push(poly);
    bodyParts[(i+1)%3].push(body.wall);
    tops.push(body.roof);
    const yaw=Math.atan2(n.x,n.z);
    batches.push('box','#bdb3a3',p.x,height+.08,p.z,width+.33,.22,depth+.33,yaw);
    batches.push('box','#787970',p.x,height+.69,p.z,width*.36,1.15,depth*.41,yaw);
    if(seed%2) batches.push('pipe','#626962',p.x+1,height+1.74,p.z,.055,3.48,.055);
    street.polygon(poly,i+161,null,network,index);
  }
  for(const {x,z,seed,n} of trees) {
    const yaw=Math.atan2(n.x,n.z);
    streetTree(batches,x,z,seed,data.id);
    streetSolids.push({x,z,r:.25,height:5.7});
    batches.push('box','#71695b',x,.016,z,1.32,.128,1.31,yaw);
    for(const sign of [-1,1]){
      batches.push('box','#9d9d84',x+sign*.61*n.x,.084,z+sign*.61*n.z,1.34,.106,.124,yaw);
      batches.push('box','#9d9d84',x+sign*.61*n.z,.084,z-sign*.61*n.x,.124,.106,1.16,yaw);
    }
  }
  bodyParts.forEach((g, i) => combine(g, surfaces.walls[i], 'Building facade'));
  combine(tops, surfaces.roof, 'Building roof');
  batches.finish();
  return {
    street,
    collisionTargets,
    groundTargets,
    floorY: ground.position.y,
    buildingFootprints,
    fixtureFootprints,
    streetSolids,
    landmarks: landmark.landmarks,
  };
}
