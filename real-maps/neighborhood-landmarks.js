import * as THREE from 'three';
import { distance, projectSegment } from './navigation.js';

const designs = {
  beijing: { name: 'Neighborhood Repair Shed', id: 'repair-shed', width: 8.7, depth: 3.85 },
  shanghai: { name: 'Laundry Courtyard', id: 'neighborhood-court', width: 9.6, depth: 4.15 },
  guangzhou: { name: 'Banyan Arcade', id: 'banyan-loggia', width: 11.2, depth: 4.6 },
};
function choosePlot(design, locations, network, index) {
  const first = locations[0],
    plotWidths = [design.width, design.width * 0.78],
    options = [];
  for (const width of plotWidths)
    for (const e of network.edges) {
      const center = { x: (e.u.x + e.v.x) * 0.5, z: (e.u.z + e.v.z) * 0.5 };
      const range = distance(first, center);
      if (range < 0.05 || range > 100) continue;
      const tx = (e.v.x - e.u.x) / e.length,
        tz = (e.v.z - e.u.z) / e.length;
      for (const sign of [-1, 1])
        for (const setback of [1.7, 4.7, 8.2]) {
          const nx = -tz * sign,
            nz = tx * sign;
          const span = (e.road.width || 5) * 0.5 + design.depth * 0.5 + setback;
          const plot = {
            x: center.x - nx * span,
            z: center.z - nz * span,
            nx,
            nz,
            width,
            depth: design.depth,
          };
          const at = (x, z) => ({ x: plot.x + nz * x + nx * z, z: plot.z - nx * x + nz * z });
          if (
            locations.some(
              (p) =>
                distance(plot, p) < width * 0.5 + 8 ||
                distance(plot, projectSegment(plot, p, p.roadPoint)) < width * 0.5 + 2.8
            )
          )
            continue;
          const corners = [
            at(-width * 0.55, -design.depth * 0.58),
            at(-width * 0.55, design.depth * 0.58),
            at(width * 0.55, design.depth * 0.58),
            at(width * 0.55, -design.depth * 0.58),
          ];
          if (
            !corners.every(
              (p, i) => index.clearSegment(p, corners[(i + 1) % 4], 0.5) && index.clearSegment(plot, p, 0.5)
            )
          )
            continue;
          if (!index.clearSegment(at(0, design.depth * 0.55), center, 0.72)) continue;
          const insideStreet = corners.some((p) => {
            const road = network.nearestRoad(p);
            return road.distance < (road.road.width || 4) * 0.5 + 0.55;
          });
          if (insideStreet) continue;
          const inFront = (plot.x - first.x) * first.approach.x + (plot.z - first.z) * first.approach.z;
          const score =
            Math.abs(range - 15) * 0.6 +
            Math.max(0, 4 - inFront) * 2 +
            setback * 0.7 +
            (width < design.width ? 8 : 0);
          options.push({ score, plot, streetPoint: center });
        }
    }
  return options.sort((a, b) => a.score - b.score)[0];
}
function roofMesh(width, depth, color) {
  const vertices = [],
    triangle = (a, b, c) => vertices.push(...a, ...b, ...c);
  const n = Math.ceil(width / 0.13);
  for (let i = 0; i < n; i++) {
    const a = width * (i / n - 0.5),
      b = width * ((i + 1) / n - 0.5),
      ridge = i % 2 ? 0.025 : 0,
      ridge2 = i % 2 ? 0 : 0.025;
    const y = 2.94,
      fr = depth * 0.5,
      back = -depth * 0.5;
    const v1 = [a, y + ridge + 0.14, back],
      v2 = [b, y + ridge2 + 0.14, back],
      v3 = [b, y + ridge2 - 0.1, fr],
      v4 = [a, y + ridge - 0.1, fr];
    triangle(v1, v4, v2);
    triangle(v2, v4, v3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.65, metalness: 0.27 })
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function addBicycle(local, x, z, scale, frame) {
  const tube = (a, b, r, color) =>
    local.tube(
      a.map((v, i) => [x, 0, z][i] + v * scale),
      b.map((v, i) => [x, 0, z][i] + v * scale),
      r * scale,
      color
    );
  const saddle = '#393b35',
    rim = '#b7beb8',
    rubber = '#343a38';
  for (const ax of [-0.54, 0.56]) {
    local.form('wheel', rubber, x + ax * scale, 0.36 * scale, z, scale, scale, scale);
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10;
      tube([ax, 0.36, 0], [ax + 0.298 * Math.cos(angle), 0.36 + 0.298 * Math.sin(angle), 0], 0.004, rim);
    }
  }
  for (const [a, b] of [
    [
      [-0.54, 0.36, 0],
      [-0.04, 0.36, 0],
    ],
    [
      [-0.04, 0.36, 0],
      [-0.21, 0.84, 0],
    ],
    [
      [-0.21, 0.84, 0],
      [-0.54, 0.36, 0],
    ],
    [
      [-0.04, 0.36, 0],
      [0.39, 0.77, 0],
    ],
    [
      [-0.21, 0.78, 0],
      [0.39, 0.82, 0],
    ],
    [
      [0.39, 0.82, 0],
      [0.56, 0.36, 0],
    ],
  ])
    tube(a, b, 0.023, frame);
  tube([-0.2, 0.75, 0], [-0.24, 0.94, 0], 0.022, rim);
  tube([0.39, 0.77, 0], [0.35, 1.02, 0], 0.026, rim);
  tube([0.35, 1.02, -0.2], [0.35, 1.02, 0.2], 0.021, rubber);
  local.form('box', saddle, x - 0.24 * scale, 0.96 * scale, z, 0.23 * scale, 0.061 * scale, 0.14 * scale);
  tube([-0.09, 0.35, -0.1], [0.035, 0.35, 0.11], 0.026, rubber);
  local.solid('parked-cycle', x, 0.5 * scale, z, 1.76 * scale, 0.92 * scale, 0.17 * scale);
  local.solid('handlebar', x + 0.35 * scale, 1.02 * scale, z, 0.08 * scale, 0.06 * scale, 0.42 * scale);
}
function repairShed(local, width, depth) {
  const paint = '#58786a',
    steel = '#56645e',
    wood = '#a98d69';
  local.object(roofMesh(width + 0.48, depth + 0.34, '#80928a'));
  for (const x of [-width * 0.46, 0, width * 0.46])
    for (const z of [-depth * 0.43, depth * 0.42]) {
      local.tube([x, 0.03, z], [x, 2.88, z], 0.05, steel);
      local.solid('post', x, 1.455, z, 0.1, 2.85, 0.1);
      local.tube([x, 2.31, z], [x + (x > 0 ? -0.44 : 0.44), 2.85, z], 0.031, steel);
    }
  for (const z of [-depth * 0.43, depth * 0.42]) local.box(0, 2.75, z, width, 0.15, 0.11, paint);
  local.box(0, 1.25, -depth * 0.44, width - 0.13, 2.38, 0.085, '#728573');
  local.solid('back-panel', 0, 1.25, -depth * 0.44, width - 0.13, 2.38, 0.085);
  local.solid('roof', 0, 2.91, 0, width + 0.48, 0.19, depth + 0.34, false);
  for (let i = 0; i < Math.floor(width / 0.26); i++) {
    const x = -width * 0.47 + i * 0.26;
    local.box(x, 1.21, -depth * 0.44 + 0.058, 0.035, 2.31, 0.04, '#869283');
  }
  local.sign(
    'BICYCLE REPAIRS',
    'Patches · Air · Brakes',
    '#425e50',
    0,
    2.56,
    depth * 0.44,
    Math.min(3.5, width * 0.58),
    0.56
  );
  const workX = -width * 0.31;
  local.box(workX, 0.91, -0.44, 1.62, 0.12, 0.76, wood);
  local.box(workX, 0.28, -0.45, 1.6, 0.09, 0.75, '#657268');
  for (const x of [-0.68, 0.68])
    for (const z of [-0.72, -0.16]) local.tube([workX + x, 0, z], [workX + x, 0.94, z], 0.037, steel);
  local.solid('workbench', workX, 0.48, -0.44, 1.62, 0.96, 0.76);
  local.box(workX - 0.38, 1.047, -0.42, 0.49, 0.15, 0.22, '#815b47');
  local.box(workX + 0.6, 1.085, -0.4, 0.17, 0.22, 0.22, '#60777c');
  local.sign('TOOLS', '', '#85745b', workX, 1.62, -depth * 0.41, 1.4, 0.3);
  for (let i = 0; i < 4; i++) {
    const x = workX - 0.5 + i * 0.24;
    local.tube([x, 1.37, -depth * 0.39], [x + 0.07, 1.67, -depth * 0.39], 0.016, '#b3b0a1');
  }
  addBicycle(local, width * 0.03, -0.31, 1, '#365859');
  addBicycle(local, width * 0.29, -0.53, 0.96, '#8f634e');
  addBicycle(local, width * 0.24, 0.42, 1.03, '#595241');
  local.tube([workX + 0.95, 0.04, 0.62], [workX + 0.95, 0.76, 0.62], 0.027, '#444a44');
  local.box(workX + 0.95, 0.79, 0.62, 0.34, 0.06, 0.052, '#575d50');
  local.box(workX + 0.95, 0.05, 0.62, 0.25, 0.07, 0.17, '#48524a');
  local.solid('cycle-pump', workX + 0.95, 0.43, 0.62, 0.08, 0.79, 0.07);
  local.form('wheel', '#393e39', workX + 0.33, 2.12, -depth * 0.39, 1.4, 1.4, 1.4);
}
function noticeBoard() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 440;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#b9aa89';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#385c55';
  g.fillRect(8, 8, 752, 88);
  g.font = '640 49px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#f0e2c2';
  g.fillText('NEIGHBORHOOD NOTICES', 384, 70, 715);
  const notices = [
    ['Repair Day', '#e3c991'],
    ['Book Club', '#c9ddcd'],
    ['Flower Market', '#e9c3aa'],
  ];
  notices.forEach(([title, bg], i) => {
    const x = 21 + i * 250;
    g.fillStyle = bg;
    g.fillRect(x, 115, 223, 295);
    g.fillStyle = '#556666';
    g.fillRect(x + 11, 131, 201, 7);
    g.font = '600 27px system-ui, sans-serif';
    g.fillText(title, x + 111, 180, 193);
    for (let j = 0; j < 6; j++) {
      g.fillStyle = j % 3 ? '#7b8276' : '#939684';
      g.fillRect(x + 19, 209 + j * 19, 172 - ((j * 13 + i * 19) % 58), 4);
    }
    g.fillStyle = '#866659';
    g.beginPath();
    g.arc(x + 180, 362, 14, 0, Math.PI * 2);
    g.strokeStyle = '#866659';
    g.lineWidth = 2;
    g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 1.45),
    new THREE.MeshStandardMaterial({ map: t, roughness: 0.87 })
  );
}
function laundry(local, width, depth) {
  const metal = '#88938b',
    right = width * 0.46,
    left = -width * 0.02,
    z0 = -0.7,
    z1 = 0.61,
    y = 2.28;
  local.box(-width * 0.3, 1.48, -0.52, 2.7, 1.65, 0.12, '#586e60');
  local.solid('noticeboard', -width * 0.3, 1.48, -0.52, 2.7, 1.65, 0.12);
  const sign = noticeBoard();
  if (sign) {
    sign.position.set(-width * 0.3, 1.51, -0.445);
    local.object(sign);
  }
  for (const x of [-width * 0.3 - 1.11, -width * 0.3 + 1.11]) {
    local.tube([x, 0, -0.52], [x, 2.45, -0.52], 0.065, '#52695c');
    local.solid('board-post', x, 1.225, -0.52, 0.13, 2.45, 0.13);
  }
  local.box(-width * 0.3, 2.39, -0.45, 2.97, 0.13, 0.69, '#7c8470');
  local.sign('Laundry Courtyard', '', '#3c5965', -width * 0.3, 0.49, -0.41, 1.68, 0.32);
  for (const x of [left, right]) {
    local.tube([x, 0.03, 0], [x, y, 0], 0.044, metal);
    local.tube([x, y, z0 - 0.12], [x, y, z1 + 0.12], 0.039, metal);
    local.solid('laundry-post', x, (y + 0.03) / 2, 0, 0.088, y - 0.03, 0.088);
  }
  const swatches = ['#b47761', '#92a9ad', '#d5cbad', '#71918b', '#b0b4a7', '#b3acbe'];
  for (const [row, z] of [z0, z1].entries()) {
    const mid = (left + right) / 2;
    local.tube([left, y, z], [mid, y - 0.13, z], 0.011, '#65776e');
    local.tube([mid, y - 0.13, z], [right, y, z], 0.011, '#65776e');
    for (let i = 0; i < 3; i++) {
      const t = (i + 0.52) / 3,
        x = left + (right - left) * t,
        top = y - 0.13 * (1 - Math.abs(t * 2 - 1));
      const kind = (row * 3 + i) % 3;
      const outline =
        kind === 0
          ? [
              [-0.27, 0],
              [-0.47, -0.15],
              [-0.37, -0.34],
              [-0.24, -0.26],
              [-0.25, -0.73],
              [0.25, -0.73],
              [0.24, -0.26],
              [0.37, -0.34],
              [0.47, -0.15],
              [0.27, 0],
            ]
          : kind === 1
            ? [
                [-0.28, 0],
                [0.28, 0],
                [0.27, -0.88],
                [0.06, -0.88],
                [0, -0.38],
                [-0.06, -0.88],
                [-0.27, -0.88],
              ]
            : [
                [-0.4, 0],
                [0.4, 0],
                [0.39, -0.88],
                [-0.4, -0.92],
              ];
      const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
      const geometry = new THREE.ShapeGeometry(shape),
        attr = geometry.attributes.position;
      for (let j = 0; j < attr.count; j++)
        attr.setZ(j, Math.sin(attr.getX(j) * 10 + i) * 0.047 + Math.abs(attr.getY(j)) * 0.072);
      geometry.computeVertexNormals();
      const cloth = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: swatches[row * 3 + i], side: THREE.DoubleSide, roughness: 1 })
      );
      cloth.position.set(x, top - 0.036, z);
      cloth.rotation.z = (i - 1) * 0.025;
      cloth.castShadow = true;
      local.object(cloth);
      for (const pin of [-0.15, 0.15]) local.box(x + pin, top - 0.017, z, 0.026, 0.076, 0.027, '#ad8b59');
    }
  }
}
function loggia(local, width, depth) {
  const span = width / 4,
    posts = [-width / 2, -width / 4, 0, width / 4, width / 2];
  for (const x of posts)
    for (const side of [-0.36, 0.4]) {
      const z = depth * side;
      local.box(x, 0.13, z, 0.58, 0.26, 0.56, '#acaa92');
      local.box(x, 0.33, z, 0.46, 0.15, 0.43, '#e1d9bf');
      local.tube([x, 0.4, z], [x, 2.64, z], 0.139, '#dcd5b8');
      local.box(x, 2.73, z, 0.42, 0.18, 0.42, '#e1d9c1');
      local.solid('column-plinth', x, 0.13, z, 0.58, 0.26, 0.56);
      local.solid('column-shaft', x, 1.52, z, 0.278, 2.24, 0.278);
    }
  for (let i = 0; i < 4; i++)
    for (const side of [-0.36, 0.4]) {
      const w = span * 0.5,
        h = 3.48,
        lo = 2.72,
        shape = new THREE.Shape();
      shape.moveTo(-w, lo);
      shape.quadraticCurveTo(-w + 0.12, h - 0.18, 0, h - 0.17);
      shape.quadraticCurveTo(w - 0.12, h - 0.18, w, lo);
      shape.lineTo(w, h);
      shape.lineTo(-w, h);
      shape.closePath();
      const arch = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false, curveSegments: 9 }),
        new THREE.MeshStandardMaterial({ color: '#ded2b1', roughness: 0.88 })
      );
      arch.position.set(posts[i] + span * 0.5, 0, depth * side);
      arch.castShadow = true;
      local.object(arch);
    }
  local.box(0, 3.54, 0, width + 0.51, 0.19, depth * 0.93, '#c7c4a9');
  local.box(0, 3.67, 0, width + 0.64, 0.09, depth + 0.23, '#839084');
  local.solid('roof', 0, 3.57, 0, width + 0.64, 0.23, depth + 0.23, false);
  local.sign('Banyan Arcade', 'SHAMIAN · PUBLIC SEATING', '#3d5c50', 0, 3.35, depth * 0.4 + 0.23, 2.86, 0.5);
  for (const x of [-width * 0.28, width * 0.26]) {
    for (let slat = 0; slat < 4; slat++)
      local.box(x, 0.52, -0.65 + slat * 0.11, 1.71, 0.075, 0.088, '#997552');
    for (let k = 0; k < 3; k++) local.box(x, 0.7 + k * 0.12, -0.7, 1.71, 0.09, 0.07, '#997552');
    for (const i of [-0.64, 0.64]) {
      local.tube([x + i, 0.025, -0.55], [x + i, 0.58, -0.55], 0.042, '#43594c');
      local.tube([x + i, 0.025, -0.22], [x + i, 0.58, -0.22], 0.042, '#43594c');
    }
    local.solid('bench-seat', x, 0.3, -0.492, 1.71, 0.52, 0.42);
    local.solid('bench-back', x, 0.8, -0.7, 1.71, 0.36, 0.07);
  }
}

export function neighborhoodLandmark(root, batch, sign, city, places, network, index, register) {
  const design = designs[city],
    chosen = choosePlot(design, places, network, index);
  if (!chosen) return { landmarks: [], reserved: [], planting: [] };
  const p = chosen.plot,
    yaw = Math.atan2(p.nx, p.nz),
    reserved = [];
  const group = new THREE.Group();
  group.name = design.name;
  group.position.set(p.x, 0.075, p.z);
  group.rotation.y = yaw;
  root.add(group);
  const at = (x, y, z) => ({ x: p.x + p.nz * x + p.nx * z, y: y + 0.075, z: p.z - p.nx * x + p.nz * z });
  const local = {
    form(kind, color, x, y, z, w, h, d, turn = 0) {
      const q = at(x, y, z);
      batch.push(kind, color, q.x, q.y, q.z, w, h, d, yaw + turn);
    },
    box(x, y, z, w, h, d, c) {
      this.form('box', c, x, y, z, w, h, d);
    },
    tube(a, b, r, color) {
      const start = at(...a),
        end = at(...b),
        v = new THREE.Vector3(end.x - start.x, end.y - start.y, end.z - start.z),
        l = v.length();
      if (l < 1e-4) return;
      v.multiplyScalar(1 / l);
      batch.push(
        'pipe',
        color,
        (start.x + end.x) / 2,
        (start.y + end.y) / 2,
        (start.z + end.z) / 2,
        r,
        l,
        r,
        Math.atan2(v.z, -v.x),
        Math.acos(THREE.MathUtils.clamp(v.y, -1, 1))
      );
    },
    object(mesh) {
      group.add(mesh);
    },
    sign(title, sub, c, x, y, z, w, h) {
      const q = at(x, y, z);
      sign(root, title, sub, c, q.x, q.y, q.z, yaw, w, h);
    },
    solid(type, x, y, z, w, h, d, ground = true) {
      const q = at(x, y, z);
      register(design.id + '/' + type, q.x, q.y, q.z, w, h, d, yaw, ground);
      if (ground) reserved.push(q);
    },
  };
  local.box(0, -0.018, 0, p.width + 0.65, 0.08, p.depth + 0.46, city === 'guangzhou' ? '#bab6a1' : '#a79e8a');
  ({ beijing: repairShed, shanghai: laundry, guangzhou: loggia })[city](local, p.width, p.depth);
  const front = at(0, 0, p.depth * 0.58 + 0.7);
  const planting = [];
  for (const [x, z] of [
    [-p.width * 0.5 - 2, 0.35],
    [p.width * 0.5 + 2, -0.55],
    [-p.width * 0.37, -p.depth * 0.5 - 2],
    [p.width * 0.34, -p.depth * 0.5 - 2.7],
  ]) {
    const v = at(x, 0, z),
      nearest = network.nearestRoad(v);
    if (
      index.freeAt(v.x, v.z, 1.35) &&
      nearest.distance > (nearest.road.width || 5) * 0.5 + 1.15 &&
      places.every((l) => distance(v, l) > 7 && distance(v, projectSegment(v, l, l.roadPoint)) > 2.65)
    )
      planting.push(v);
  }
  return {
    reserved,
    planting,
    landmarks: [
      {
        id: design.id,
        type: 'landmark',
        label: design.name,
        name: design.name,
        x: front.x,
        z: front.z,
        gameLandmark: true,
      },
    ],
  };
}
