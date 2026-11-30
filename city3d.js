import * as THREE from 'three';
import { createVehicle } from './vehicles.js';

export const CITY = Object.freeze({ min: -220, max: 220, roadHalf: 7.5, roads: [-180, -120, -60, 0, 60, 120, 180] });
const WALL_COLORS = [0xc9c0af, 0xb8b2a2, 0xcabda8, 0xb8b1a8, 0xaebbb5, 0xd2c5ad, 0xb8c0bd];
const rng = (a, b, c = 0) => { const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); };
const standard = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: .88, metalness: .04, ...options });

function sharedTexture(kind) {
  if (typeof document === 'undefined') {
    const texture = new THREE.DataTexture(new Uint8Array([190, 190, 182, 255]), 1, 1);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.needsUpdate = true;
    return texture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (kind === 'asphalt') {
    ctx.fillStyle = '#737b7c'; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 12500; i++) {
      const shade = 85 + Math.floor(rng(i, 7) * 55);
      ctx.fillStyle = `rgba(${shade},${shade + 3},${shade + 4},.20)`;
      ctx.fillRect(rng(i, 2) * 512, rng(i, 3) * 512, 1 + rng(i, 4) * 2, 1 + rng(i, 5) * 2);
    }
    ctx.strokeStyle = 'rgba(44,50,51,.22)'; ctx.lineWidth = 1.2;
    for (let line = 0; line < 7; line++) {
      ctx.beginPath(); const start = rng(line, 12) * 512; ctx.moveTo(start, rng(line, 13) * 512);
      for (let part = 1; part < 6; part++) ctx.lineTo(start + part * 11 + rng(line, part) * 23, 80 * line + part * 13);
      ctx.stroke();
    }
  } else if (kind === 'paving') {
    ctx.fillStyle = '#c8c4b7'; ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 16; row++) for (let col = -1; col < 16; col++) {
      const shade = 193 + Math.floor(rng(row, col) * 23);
      ctx.fillStyle = `rgb(${shade + 6},${shade + 4},${shade - 5})`;
      ctx.fillRect(col * 34 + (row % 2) * 17, row * 34, 32, 32);
    }
  } else if (kind === 'brick') {
    ctx.fillStyle = '#79766c'; ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 31; row++) for (let col = -1; col < 13; col++) {
      const shade = Math.floor(rng(row, col) * 21);
      ctx.fillStyle = `rgb(${139 + shade},${107 + shade},${87 + shade})`;
      ctx.fillRect(col * 44 + (row % 2) * 22, row * 17, 41, 14);
    }
  } else if (kind === 'glass') {
    const gradient = ctx.createLinearGradient(0, 0, 140, 512);
    gradient.addColorStop(0, '#bacdd0'); gradient.addColorStop(.3, '#849da5'); gradient.addColorStop(.6, '#adbabd'); gradient.addColorStop(1, '#526f78');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(233,235,221,.13)';
    for (let i = 0; i < 8; i++) ctx.fillRect(i * 69, 35 + rng(i, 4) * 130, 32 + rng(i, 2) * 22, 250 + rng(i, 3) * 200);
    ctx.fillStyle = 'rgba(35,55,62,.09)';
    for (let i = 0; i < 8; i++) ctx.fillRect(0, 28 + i * 67, 512, 5);
  } else {
    ctx.fillStyle = '#bbb4a6'; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rng(i, 6) > .5 ? 'rgba(255,255,243,.06)' : 'rgba(70,65,58,.04)';
      ctx.fillRect(rng(i, 2) * 512, rng(i, 3) * 512, 2, 2);
    }
    ctx.strokeStyle = 'rgba(94,88,76,.12)'; ctx.lineWidth = 1;
    for (let row = 1; row < 8; row++) { ctx.beginPath(); ctx.moveTo(0, row * 64); ctx.lineTo(512, row * 64); ctx.stroke(); }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeBatches(scene) {
  const roofShape = new THREE.Shape(); roofShape.moveTo(-.5, -.5); roofShape.lineTo(.5, -.5); roofShape.lineTo(0, .5); roofShape.closePath();
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 1, bevelEnabled: false }); roof.translate(0, 0, -.5);
  const leaf = new THREE.BufferGeometry();
  const positions = [], indices = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5, spread = Math.sin(t * Math.PI) * .27;
    positions.push(-spread, .12 * Math.sin(t * Math.PI) - t * t * .25, t, spread, .12 * Math.sin(t * Math.PI) - t * t * .25, t);
    if (i < 5) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); leaf.setIndex(indices); leaf.computeVertexNormals();
  const geometries = { box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(1, 1, 1, 8), round: new THREE.CylinderGeometry(1, 1, 1, 20), crown: new THREE.IcosahedronGeometry(1, 1), roof, leaf };
  const groups = new Map(), dummy = new THREE.Object3D();
  const add = (kind, mat, x, y, z, sx, sy, sz, rotation = 0, shadow = true) => {
    const key = `${kind}:${mat.uuid}:${shadow}`;
    if (!groups.has(key)) groups.set(key, { kind, mat, shadow, transforms: [] });
    dummy.position.set(x, y, z);
    if (typeof rotation === 'number') dummy.rotation.set(0, rotation, 0);
    else dummy.rotation.set(rotation.x || 0, rotation.y || 0, rotation.z || 0);
    dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); groups.get(key).transforms.push(dummy.matrix.clone());
  };
  const result = Object.fromEntries(Object.keys(geometries).map(kind => [kind, (...args) => add(kind, ...args)]));
  result.finish = () => {
    const meshes = [];
    for (const batch of groups.values()) {
      const mesh = new THREE.InstancedMesh(geometries[batch.kind], batch.mat, batch.transforms.length);
      batch.transforms.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.castShadow = batch.shadow; mesh.receiveShadow = true; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); scene.add(mesh); meshes.push(mesh);
    }
    return meshes;
  };
  return result;
}

function makeSign(scene, text, x, y, z, rotation, width, background, subtitle = '') {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 144;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = '#d8cdb7'; ctx.lineWidth = 2; ctx.strokeRect(9, 9, 494, 126);
  ctx.fillStyle = '#ede5d2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 57px "PingFang SC","Microsoft YaHei",sans-serif'; ctx.fillText(text, 256, subtitle ? 58 : 74, 474);
  if (subtitle) { ctx.font = '17px sans-serif'; ctx.fillText(subtitle, 256, 111, 474); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: .14, roughness: .65 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 144 / 512), mat); mesh.position.set(x, y, z); mesh.rotation.y = rotation; scene.add(mesh);
}

// Service points keep their previous coordinates, preserving routes and saves.
const DESTINATIONS = [
  { id: 'r1', name: 'Alley Noodles', type: 'restaurant', label: 'Noodles', color: '#ed9a57', blockX: 0, blockZ: 0, lotX: 0, lotZ: 0, face: 'west', sign: '#604638', subtitle: 'HANDMADE NOODLES' },
  { id: 'r2', name: 'Fruit Tea Shop', type: 'restaurant', label: 'Tea', color: '#74ceb4', blockX: -60, blockZ: 60, lotX: 0, lotZ: 0, face: 'west', sign: '#3e665d', subtitle: 'FRESH FRUIT TEA' },
  { id: 'r3', name: 'Corner Bakery', type: 'restaurant', label: 'Bakery', color: '#f4cb73', blockX: 120, blockZ: -120, lotX: 0, lotZ: 0, face: 'west', sign: '#7b6246', subtitle: 'BAKERY & COFFEE' },
  { id: 'c1', name: 'Wutong Residence', type: 'customer', label: 'Wutong Residence', color: '#a0c97c', blockX: 0, blockZ: -120, lotX: 0, lotZ: 0, face: 'west', sign: '#587359', subtitle: 'WUTONG RESIDENCE' },
  { id: 'c2', name: 'Riverside Apartments', type: 'customer', label: 'Riverside', color: '#e8aa81', blockX: 60, blockZ: 60, lotX: 1, lotZ: 0, face: 'north', sign: '#716457', subtitle: 'RIVERSIDE APARTMENTS' },
  { id: 'c3', name: 'Starlight Tower', type: 'customer', label: 'Starlight', color: '#adacdd', blockX: -120, blockZ: -180, lotX: 0, lotZ: 0, face: 'west', sign: '#646578', subtitle: 'STARLIGHT HOTEL' },
  { id: 'c4', name: 'South Garden', type: 'customer', label: 'South Garden', color: '#debda4', blockX: 120, blockZ: 120, lotX: 1, lotZ: 0, face: 'north', sign: '#756451', subtitle: 'SOUTH GARDEN' },
];

export function createCity(scene) {
  const batches = makeBatches(scene), colliders = [], locations = [], traffic = [];
  const asphalt = sharedTexture('asphalt'); asphalt.repeat.set(2, 42);
  const asphaltH = asphalt.clone(); asphaltH.repeat.set(42, 2); asphaltH.needsUpdate = true;
  const paving = sharedTexture('paving'); paving.repeat.set(3, 3);
  const brick = sharedTexture('brick'); brick.repeat.set(3, 2);
  const plaster = sharedTexture('plaster'); plaster.repeat.set(2, 2);
  const glass = sharedTexture('glass');
  const mats = {
    road: standard(0x9da2a2, { map: asphalt }), roadH: standard(0x9da2a2, { map: asphaltH }),
    curb: standard(0xaead9f), pavement: standard(0xe0dccd, { map: paving }),
    grass: standard(0x78876b), parkGrass: standard(0x829676), path: standard(0xbfb49b),
    lane: standard(0xd5c79e), white: standard(0xd6d6c7),
    walls: WALL_COLORS.map(color => standard(color, { map: plaster })),
    brick: standard(0xc8b5a6, { map: brick }), darkBrick: standard(0x9b9182, { map: brick }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xaabfc1, map: glass, roughness: .18, metalness: .6, clearcoat: .65, clearcoatRoughness: .3, envMapIntensity: .8 }),
    glassDark: new THREE.MeshPhysicalMaterial({ color: 0x809ca4, map: glass, roughness: .22, metalness: .52, clearcoat: .55 }),
    roof: standard(0x85887f), tiles: standard(0x8d7764), darkTiles: standard(0x6b7677), roofLight: standard(0xbab5a6),
    window: standard(0x6f8586, { metalness: .3, roughness: .36 }), windowDark: standard(0x4d6166, { metalness: .25, roughness: .36 }),
    windowWarm: standard(0xbfa77c, { emissive: 0xa58c5b, emissiveIntensity: .15 }),
    trim: standard(0x535e5c), rail: standard(0x777f7a, { metalness: .45 }), balcony: standard(0xaaa99c),
    planter: standard(0x8b7864), wood: standard(0x7a6753), trunk: standard(0x665c4b),
    leaves: [0x3c5c49, 0x4d6954, 0x667854, 0x718164].map(color => standard(color)),
    palm: standard(0x4a6c51, { side: THREE.DoubleSide }),
    awnings: [0xa36c54, 0x526f65, 0xad936b, 0x83746c].map(color => standard(color)),
    lamp: standard(0x394846, { metalness: .32 }), bulb: standard(0xdbc796, { emissive: 0xffdf9c, emissiveIntensity: .45 }),
    metal: standard(0x87918d, { metalness: .55, roughness: .6 }), fadedBlue: standard(0x73838a), cloth: standard(0xc7c4b6),
    shutter: standard(0x8c9390, { metalness: .4 }), water: standard(0x729a9c, { metalness: .12, roughness: .26 }),
    skyline: [0x8d9b9b, 0x9aa5a0, 0xa3aaa1].map(color => standard(color)),
  };
  // The land ends at x=212. The waterfront owns x>188 and the sea beyond.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(912, 1400), mats.grass);
  ground.rotation.x = -Math.PI / 2; ground.position.x = -244; ground.receiveShadow = true; scene.add(ground);

  const boxCollider = (cx, cz, width, depth) => { const c = { minX: cx - width / 2, maxX: cx + width / 2, minZ: cz - depth / 2, maxZ: cz + depth / 2 }; colliders.push(c); return c; };
  function streetSolid(prop,x,z,width,depth,height) {
    Object.assign(boxCollider(x,z,width,depth),{prop,height});
  }
  const tree = (x, z, scale = 1, seed = 0, palm = false) => {
    if (x > 188) return;
    streetSolid('tree',x,z,(palm ? .34 : .38)*scale,(palm ? .34 : .38)*scale,(palm ? 7.4 : 3.8)*scale);
    if (palm) {
      batches.cylinder(mats.trunk, x, 3.7 * scale, z, .17 * scale, 7.4 * scale, .17 * scale);
      for (let frond = 0; frond < 8; frond++) batches.leaf(mats.palm, x, 7.45 * scale, z, 2.8 * scale, 2.2 * scale, (3.1 + frond % 2 * .7) * scale, frond * Math.PI / 4);
      batches.crown(mats.leaves[0], x, 7.25 * scale, z, .5 * scale, .45 * scale, .5 * scale);
    } else {
      const foliage = mats.leaves[Math.floor(rng(x, z, seed) * 4)];
      batches.cylinder(mats.trunk, x, 1.9 * scale, z, .19 * scale, 3.8 * scale, .19 * scale);
      for (let layer = 0; layer < 3; layer++) {
        const radius = (1.85 - layer * .42) * scale;
        batches.crown(foliage, x + Math.sin(seed + layer) * .4 * scale, (3.15 + layer * 1.05) * scale, z + Math.cos(seed + layer) * .3 * scale, radius, .92 * scale, radius * .88);
      }
    }
  };
  const bench = (x, z, rotation = 0) => {
    const sin = Math.sin(rotation), cos = Math.cos(rotation);
    streetSolid('bench',x-.07*sin,z-.07*cos,Math.abs(cos)*2.2+Math.abs(sin)*.64,
      Math.abs(sin)*2.2+Math.abs(cos)*.64,1.3);
    for (let slat = 0; slat < 3; slat++) batches.box(mats.wood, x + sin * (slat - 1) * .15, .63, z + cos * (slat - 1) * .15, 2.2, .09, .12, rotation);
    batches.box(mats.wood, x - sin * .32, 1.04, z - cos * .32, 2.2, .5, .09, rotation);
    for (const side of [-.8, .8]) batches.box(mats.trim, x + cos * side, .38, z - sin * side, .09, .55, .48, rotation);
  };
  const streetFurniture = (x, z, seed) => {
    if (x > 188) return;
    streetSolid('bin',x,z,.70,.65,1.28);
    batches.box(mats.trim, x, .67, z, .65, 1.03, .6);
    batches.box(mats.metal, x, 1.22, z, .7, .12, .65);
    batches.box(mats.windowDark, x, 1, z - .31, .34, .12, .015, 0, false);
    if (seed % 3 === 0) {
      for (let rack = 0; rack < 3; rack++) {
        const rx = x + 1.25 + rack * .65;
        streetSolid('cycle-rack',rx,z,.07,.48,1);
        batches.cylinder(mats.rail, rx, .54, z + .2, .035, .8, .035);
        batches.cylinder(mats.rail, rx, .54, z - .2, .035, .8, .035);
        batches.box(mats.rail, rx, .96, z, .07, .07, .47);
      }
    }
    if (seed % 5 === 0) {
      streetSolid('notice-board',x-2.6,z,.43,1.3,2.7);
      batches.box(mats.metal, x - 2.6, 1.38, z, .32, 2.55, 1.3);
      batches.box(mats.awnings[seed % 4], x - 2.79, 1.55, z, .035, 1.8, 1.04, 0, false);
      batches.box(mats.bulb, x - 2.82, 1.68, z, .016, .08, .9, 0, false);
      batches.box(mats.white, x - 2.83, 1.26, z, .017, .09, .7, 0, false);
    }
  };

  for (const coordinate of CITY.roads) {
    batches.box(mats.road, coordinate, .006, 0, 15, .01, 440, 0, false);
    batches.box(mats.roadH, -16, .013, coordinate, 408, .01, 15, 0, false);
  }
  for (const x of CITY.roads.slice(0, -1)) for (const z of CITY.roads.slice(0, -1)) {
    batches.box(mats.curb, x + 30, .075, z + 30, 45, .15, 45);
    batches.box(mats.pavement, x + 30, .156, z + 30, 44.1, .012, 44.1, 0, false);
  }
  batches.box(mats.pavement, -192, .08, 0, 8, .16, 440, 0, false);
  for (const z of [-192, 192]) batches.box(mats.pavement, -16, .08, z, 408, .16, 8, 0, false);
  for (const road of CITY.roads) for (let segment = -180; segment < 180; segment += 60) for (let mark = 12; mark < 51; mark += 8) {
    batches.box(mats.lane, road, .031, segment + mark, .14, .006, 3.4, 0, false);
    batches.box(mats.lane, segment + mark, .032, road, 3.4, .006, .14, 0, false);
  }
  for (const x of CITY.roads) for (const z of CITY.roads) {
    for (let stripe = -5; stripe <= 5; stripe += 2) for (const side of [-1, 1]) {
      batches.box(mats.white, x + stripe, .037, z + side * 9.7, 1.05, .005, 2.8, 0, false);
      if (x + side * 9.7 < 188) batches.box(mats.white, x + side * 9.7, .038, z + stripe, 2.8, .005, 1.05, 0, false);
    }
    for (const side of [-1, 1]) {
      const lx = x + side * 9.4, lz = z + side * 11.7;
      if (lx > 188) continue;
      streetSolid('lamp',lx,lz,.16,.16,6.3);
      batches.cylinder(mats.lamp, lx, 3.15, lz, .075, 6.3, .075);
      batches.box(mats.lamp, lx, 6.16, lz - side * .9, .11, .1, 1.8);
      batches.box(mats.bulb, lx, 6.07, lz - side * 1.65, .45, .075, .68, 0, false);
    }
    batches.round(mats.metal, x - 3.3, .034, z + 2.4, .48, .01, .48, 0, false);
  }

  function facadeWindows(cx, cz, width, depth, height, seed, style) {
    const minX = cx - width / 2, maxX = cx + width / 2, minZ = cz - depth / 2, maxZ = cz + depth / 2;
    if (style === 'glass') {
      const stories = Math.floor(height / 3.5);
      for (let floor = 1; floor < stories; floor++) {
        const y = .16 + floor * 3.5;
        batches.box(mats.metal, cx, y, minZ - .02, width, .12, .07, 0, false);
        batches.box(mats.metal, cx, y, maxZ + .02, width, .12, .07, 0, false);
        batches.box(mats.metal, minX - .02, y, cz, .07, .12, depth, 0, false);
        batches.box(mats.metal, maxX + .02, y, cz, .07, .12, depth, 0, false);
      }
      for (let column = 1; column < Math.floor(width / 2.8); column++) {
        const x = minX + column * width / Math.floor(width / 2.8);
        batches.box(mats.metal, x, height / 2, minZ - .03, .07, height, .07, 0, false);
        batches.box(mats.metal, x, height / 2, maxZ + .03, .07, height, .07, 0, false);
      }
      for (let column = 1; column < Math.floor(depth / 2.8); column++) {
        const z = minZ + column * depth / Math.floor(depth / 2.8);
        batches.box(mats.metal, minX - .03, height / 2, z, .07, height, .07, 0, false);
        batches.box(mats.metal, maxX + .03, height / 2, z, .07, height, .07, 0, false);
      }
      return;
    }
    const stories = Math.max(2, Math.floor(height / 3.4));
    const colsX = Math.max(2, Math.floor(width / 3.8)), colsZ = Math.max(2, Math.floor(depth / 3.8));
    for (let floor = style === 'warehouse' ? 1 : 0; floor < stories; floor++) {
      const y = 1.95 + floor * 3.4; if (y + .85 > height) continue;
      const paneHeight = style === 'deco' ? 1.9 : style === 'warehouse' ? 1 : 1.55;
      for (let column = 0; column < colsX; column++) {
        const x = minX + (column + .5) * width / colsX;
        const wm = rng(seed, floor, column) > .88 ? mats.windowWarm : mats.window;
        for (const z of [minZ - .045, maxZ + .045]) {
          batches.box(wm, x, y, z, style === 'warehouse' ? 2 : 1.35, paneHeight, .07, 0, false);
          batches.box(mats.roofLight, x, y - paneHeight / 2 - .1, z, 1.6, .14, .19, 0, false);
          if (style === 'deco') batches.box(mats.roofLight, x - .77, y, z, .15, 2.4, .15, 0, false);
        }
      }
      for (let column = 0; column < colsZ; column++) {
        const z = minZ + (column + .5) * depth / colsZ;
        const wm = rng(seed + 2, floor, column) > .9 ? mats.windowWarm : mats.windowDark;
        batches.box(wm, minX - .045, y, z, .07, paneHeight, 1.4, 0, false);
        batches.box(wm, maxX + .045, y, z, .07, paneHeight, 1.4, 0, false);
      }
      if (floor > 0 && floor < 4 && (style === 'old' || style === 'residential') && seed % 2 === 0) {
        batches.box(mats.balcony, cx, y - .92, maxZ + .42, 4.8, .14, 1);
        batches.box(mats.rail, cx, y - .23, maxZ + .87, 4.8, .05, .06);
        for (let bar = -2.2; bar < 2.4; bar += .55) batches.box(mats.rail, cx + bar, y - .56, maxZ + .87, .04, .7, .04);
        batches.box(mats.planter, cx + 1.4, y - .64, maxZ + .48, .9, .36, .32);
        batches.crown(mats.leaves[1], cx + 1.4, y - .3, maxZ + .48, .55, .27, .26);
        if (seed % 4 === 0 && floor === 1) {
          batches.box(mats.rail, cx, y + .6, maxZ + .54, 4.1, .035, .035, 0, false);
          for (let cloth = 0; cloth < 4; cloth++) batches.box(cloth % 2 ? mats.cloth : mats.fadedBlue, cx - 1.45 + cloth * .93, y + .23, maxZ + .57, .6, .72, .025, 0, false);
        }
      }
      if (style === 'old' && floor > 0 && floor < 3) {
        batches.box(mats.metal, minX - .38, y - .5, cz + 2, .65, .58, .86);
        batches.box(mats.trim, minX - .72, y - .49, cz + 2, .014, .44, .63, 0, false);
      }
    }
  }

  function addBuilding(cx, cz, width, depth, height, palette, seed, style = 'old', destination = null) {
    const bounds = boxCollider(cx, cz, width, depth);
    bounds.kind = style;
    bounds.height = height + (style === 'deco' ? 5.3 : style === 'glass' ? 1.75 : style === 'residential' ? 3.35 : style === 'warehouse' ? 2.8 : 3);
    const { minX, maxX, minZ, maxZ } = bounds;
    const wallMat = style === 'glass' ? (seed % 2 ? mats.glass : mats.glassDark) : style === 'warehouse' ? mats.darkBrick : style === 'residential' && seed % 3 === 0 ? mats.brick : mats.walls[palette % mats.walls.length];
    batches.box(wallMat, cx, height / 2 + .16, cz, width, height, depth);
    facadeWindows(cx, cz, width, depth, height, seed, style);
    if (style === 'residential' || style === 'warehouse') {
      const roofHeight = style === 'warehouse' ? 2.6 : 2.2;
      batches.roof(style === 'warehouse' ? mats.darkTiles : mats.tiles, cx, height + .15 + roofHeight / 2, cz, width + .5, roofHeight, depth + .5);
      batches.box(mats.roofLight, cx, height + .09, cz, width + .6, .22, depth + .6);
      if (style === 'residential') batches.box(mats.darkBrick, cx - width * .26, height + 2.1, cz + depth * .19, .7, 2.4, .7);
    } else if (style === 'deco') {
      batches.box(mats.roofLight, cx, height + .27, cz, width + .5, .5, depth + .5);
      for (let tier = 0; tier < 3; tier++) batches.box(mats.walls[palette % 7], cx, height + .6 + tier * .72, cz, width - 2 - tier * 2.4, .85, depth - 2 - tier * 2.4);
      batches.round(mats.roofLight, minX + 3, height - 1, minZ + 3, 3, 2.4, 3);
      for (let fin = -1; fin <= 1; fin++) batches.box(mats.roofLight, cx + fin * 2, height / 2, minZ - .08, .35, height, .24);
      batches.box(mats.trim, cx, height + 3.4, cz, .2, 3.7, .2);
    } else if (style === 'glass') {
      batches.box(mats.metal, cx, height + .31, cz, width + .15, .4, depth + .15);
      batches.box(mats.glassDark, cx + 1.1, height + 1.05, cz - 1.1, width * .5, 1.3, depth * .48);
      batches.box(mats.metal, maxX - .6, height / 2, maxZ - .3, .5, height, .5);
    } else {
      batches.box(mats.roofLight, cx, height + .34, cz, width + .35, .42, depth + .35);
      batches.box(mats.roof, cx, height + .62, cz, width - 1.2, .2, depth - 1.2);
      for (const x of [minX + .12, maxX - .12]) batches.box(mats.roofLight, x, height + .83, cz, .22, .75, depth);
      for (const z of [minZ + .12, maxZ - .12]) batches.box(mats.roofLight, cx, height + .83, z, width, .75, .22);
      batches.box(mats.metal, cx + width * .18, height + 1.1, cz + depth * .18, 1.9, .85, 1.6);
      if (seed % 5 === 0) { batches.round(mats.metal, cx - width * .22, height + 1.7, cz - depth * .2, .8, 2.4, .8); }
    }
    const face = destination?.face || (style === 'warehouse' || style === 'residential' || seed % 2 ? 'north' : 'west');
    const west = face === 'west', doorX = west ? minX - .07 : cx, doorZ = west ? cz : minZ - .07;
    batches.box(mats.trim, doorX, 1.55, doorZ, west ? .16 : 2.1, 2.8, west ? 2.1 : .16);
    batches.box(mats.windowDark, west ? doorX - .09 : doorX, 1.52, west ? doorZ : doorZ - .09, west ? .07 : 1.8, 2.5, west ? 1.8 : .07, 0, false);
    batches.box(mats.metal, west ? doorX - .16 : doorX + .63, 1.4, west ? doorZ + .63 : doorZ - .16, west ? .04 : .06, .4, west ? .06 : .04, 0, false);
    if (style === 'warehouse') {
      batches.box(mats.shutter, cx + 4, 2.1, minZ - .06, 5.8, 3.8, .1);
      for (let slat = 0; slat < 12; slat++) batches.box(mats.metal, cx + 4, .4 + slat * .3, minZ - .12, 5.8, .055, .015, 0, false);
      batches.box(mats.awnings[2], cx + 4, 4.08, minZ - .29, 6.4, .2, .6);
    }
    if (style === 'old' || destination?.type === 'restaurant') {
      const ax = west ? minX - .63 : cx, az = west ? cz : minZ - .63;
      const awningLength = (west ? depth : width) * .83;
      batches.box(mats.awnings[destination?.id === 'r2' ? 1 : destination?.id === 'r3' ? 2 : seed % 4], ax, 3.18, az, west ? 1.35 : awningLength, .16, west ? awningLength : 1.35);
      for (let stripe = -awningLength / 2 + .35; stripe < awningLength / 2; stripe += 1.2) batches.box(mats.cloth, west ? ax : cx + stripe, 3.275, west ? cz + stripe : az, west ? 1.35 : .28, .012, west ? .28 : 1.35, 0, false);
      // Ground-floor glass and a neighbouring roll-up shutter give each old shop a street-facing layer.
      for (const offset of [-4.5, 4.5]) {
        const fx = west ? minX - .08 : cx + offset, fz = west ? cz + offset : minZ - .08;
        batches.box(mats.window, fx, 1.68, fz, west ? .08 : 2.5, 2.15, west ? 2.5 : .08, 0, false);
        batches.box(mats.roofLight, fx, .56, fz, west ? .18 : 2.7, .19, west ? 2.7 : .18, 0, false);
      }
      if (!destination && seed % 4 === 0) {
        const fx = west ? minX - .11 : cx + 4.5, fz = west ? cz + 4.5 : minZ - .11;
        batches.box(mats.shutter, fx, 1.66, fz, west ? .08 : 2.4, 2.1, west ? 2.4 : .08, 0, false);
        for (let slat = 0; slat < 8; slat++) batches.box(mats.metal, west ? fx - .055 : fx, .76 + slat * .25, west ? fz : fz - .055, west ? .018 : 2.4, .035, west ? 2.4 : .018, 0, false);
      }
      if (!destination && seed % 13 === 0) makeSign(scene, ['Town Grocery', 'Rong Hardware', 'Corner Cafe', 'South Wind Books'][seed % 4], west ? minX - .12 : cx, 3.96, west ? cz : minZ - .12, west ? -Math.PI / 2 : Math.PI, 6.7, ['#52645c', '#6f5d4c', '#536165', '#706c59'][seed % 4]);
    }
    if (destination) {
      const serviceX = west ? minX - 1.6 : cx, serviceZ = west ? cz : minZ - 1.6;
      locations.push({ id: destination.id, name: destination.name, type: destination.type, x: serviceX, z: serviceZ, label: destination.label, color: destination.color });
      const signWidth = destination.type === 'restaurant' ? 8.7 : 7.2;
      makeSign(scene, destination.name, west ? minX - .16 : cx, destination.type === 'restaurant' ? 4.25 : 3.68, west ? cz : minZ - .16, west ? -Math.PI / 2 : Math.PI, signWidth, destination.sign, destination.subtitle);
      batches.box(mats.path, serviceX, .185, serviceZ, west ? 2.9 : 3.5, .05, west ? 3.5 : 2.9, 0, false);
      for (const side of [-1, 1]) {
        const px = west ? serviceX + .5 : serviceX + side * 2.6, pz = west ? serviceZ + side * 2.6 : serviceZ + .5;
        streetSolid('planter',px,pz,.70,.70,1.4);
        batches.box(mats.planter, px, .55, pz, .65, .78, .65);
        batches.crown(mats.leaves[2], px, 1.1, pz, .48, .42, .48);
      }
    }
  }

  function modernBlock(bx, bz, seed) {
    const cx = bx + 30, cz = bz + 30;
    const bounds = boxCollider(cx, cz, 35, 34);
    bounds.kind = 'glass';
    bounds.height = 6.1;
    batches.box(mats.walls[6], cx, 2.9, cz, 35, 5.5, 34);
    batches.box(mats.glassDark, cx, 2.15, cz - 17.05, 33, 3.3, .1, 0, false);
    batches.box(mats.glassDark, cx - 17.55, 2.15, cz, .1, 3.3, 32, 0, false);
    batches.box(mats.roofLight, cx, 5.74, cz, 36, .35, 35);
    const towerParts = [
      { x: cx - 8, z: cz - 4, w: 12, d: 22, h: 34 + rng(seed, 41) * 27 },
      { x: cx + 7, z: cz + 6, w: 13, d: 16, h: 24 + rng(seed, 43) * 28 },
    ];
    for (let index = 0; index < towerParts.length; index++) {
      const tower = towerParts[index], top = tower.h + 5.9;
      const towerBounds = boxCollider(tower.x, tower.z, tower.w, tower.d);
      towerBounds.kind = 'glass'; towerBounds.height = top + 6.6;
      batches.box(index ? mats.glassDark : mats.glass, tower.x, 5.9 + tower.h / 2, tower.z, tower.w, tower.h, tower.d);
      for (let floor = 0; floor < tower.h / 3.5; floor++) {
        const y = 6.3 + floor * 3.5;
        batches.box(mats.metal, tower.x, y, tower.z, tower.w + .09, .11, tower.d + .09, 0, false);
      }
      for (let column = -tower.w / 2 + 2.4; column < tower.w / 2; column += 2.6) {
        batches.box(mats.metal, tower.x + column, 5.9 + tower.h / 2, tower.z - tower.d / 2 - .04, .07, tower.h, .07, 0, false);
        batches.box(mats.metal, tower.x + column, 5.9 + tower.h / 2, tower.z + tower.d / 2 + .04, .07, tower.h, .07, 0, false);
      }
      for (let column = -tower.d / 2 + 2.2; column < tower.d / 2; column += 2.6) {
        batches.box(mats.metal, tower.x - tower.w / 2 - .04, 5.9 + tower.h / 2, tower.z + column, .07, tower.h, .07, 0, false);
        batches.box(mats.metal, tower.x + tower.w / 2 + .04, 5.9 + tower.h / 2, tower.z + column, .07, tower.h, .07, 0, false);
      }
      batches.box(mats.metal, tower.x, top + .35, tower.z, tower.w + .3, .65, tower.d + .3);
      batches.box(mats.glassDark, tower.x, top + 1.5, tower.z, tower.w * .55, 2.3, tower.d * .55);
      batches.box(mats.metal, tower.x + 2, top + 4.1, tower.z, .1, 5, .1, 0, false);
    }
    for (let column = -14; column < 16; column += 4) { batches.box(mats.walls[6], cx + column, 2.4, cz - 17.2, .25, 4.5, .3); }
    tree(bx + 10.8, bz + 42, .9, seed, true); tree(bx + 43, bz + 10.8, .9, seed + 1, true);
  }

  function parkBlock(bx, bz, pocket = false) {
    const cx = bx + 30, cz = bz + 30;
    batches.box(mats.parkGrass, cx, .18, cz, 39, .05, 39, 0, false);
    batches.box(mats.path, cx, .219, cz, 39, .045, 2.3, 0, false); batches.box(mats.path, cx, .22, cz, 2.3, .045, 39, 0, false);
    for (let index = 0; index < 12; index++) {
      const angle = index / 12 * Math.PI * 2, x = cx + Math.cos(angle) * 16, z = cz + Math.sin(angle) * 16;
      if (pocket && x < 30 && z < 30) continue;
      tree(x, z, .85 + rng(x, z) * .35, index, index % 5 === 0);
    }
    for (const side of [-1, 1]) bench(cx + side * 9, cz + 5, side < 0 ? Math.PI / 2 : -Math.PI / 2);
    if (!pocket) {
      // Short chords preserve the rounded corner clearances along the path.
      const rim=5.1, bands=14, dz=2*rim/bands;
      for (let band=0;band<bands;band++) {
        const offset=-rim+(band+.5)*dz, inner=Math.max(0,Math.abs(offset)-dz/2);
        streetSolid('fountain-rim',cx,cz+offset,2*Math.sqrt(rim*rim-inner*inner),dz,.84);
      }
      batches.round(mats.roofLight, cx, .49, cz, 5.1, .6, 5.1);
      batches.round(mats.water, cx, .81, cz, 4.55, .06, 4.55, 0, false);
      batches.round(mats.roofLight, cx, 1.3, cz, .65, 1.55, .65);
      batches.round(mats.water, cx, 2.14, cz, 1.5, .07, 1.5, 0, false);
    }
  }

  for (let blockI = 0; blockI < 6; blockI++) for (let blockJ = 0; blockJ < 6; blockJ++) {
    const bx = CITY.roads[blockI], bz = CITY.roads[blockJ], seedBlock = blockI * 43 + blockJ * 17;
    const destinations = DESTINATIONS.filter(spec => spec.blockX === bx && spec.blockZ === bz);
    const fullPark = bx === -60 && bz === 0, pocket = bx === 0 && bz === 0;
    if (fullPark || pocket) parkBlock(bx, bz, pocket);
    if (fullPark) continue;
    if (bx >= 60 && bz < 0 && !destinations.length) { modernBlock(bx, bz, seedBlock); continue; }
    if (bz >= 60 && bx <= -120 && !destinations.length) {
      addBuilding(bx + 30, bz + 21, 34, 17, 7.5 + rng(seedBlock, 51) * 3, 1, seedBlock, 'warehouse');
      batches.box(mats.pavement, bx + 30, .17, bz + 41, 35, .02, 17, 0, false);
      for (let bay = 0; bay < 4; bay++) batches.box(mats.white, bx + 16 + bay * 8, .2, bz + 43, .13, .012, 12, 0, false);
      for (let crate = 0; crate < 5; crate++) batches.box(mats.wood, bx + 13 + crate * 1.35, .8, bz + 33, 1.1, 1.3, 1.1);
      tree(bx + 10.5, bz + 43, .9, seedBlock);
      streetFurniture(bx + 46.8, bz + 12.5, seedBlock);
      continue;
    }
    for (let lotX = 0; lotX < 2; lotX++) for (let lotZ = 0; lotZ < 2; lotZ++) {
      const destination = destinations.find(spec => spec.lotX === lotX && spec.lotZ === lotZ);
      if (pocket && !destination) continue;
      // The original deterministic footprints are retained for task buildings.
      const seed = blockI * 43 + blockJ * 17 + lotX * 11 + lotZ * 7;
      const cx = bx + (lotX ? 40 : 21), cz = bz + (lotZ ? 40 : 21);
      const width = 15 + rng(seed, 1) * 1.5, depth = 15 + rng(seed, 2) * 1.5;
      let style = bz < 0 ? (bx < 0 ? 'deco' : bx >= 60 ? 'glass' : 'residential') : bz >= 60 ? 'residential' : 'old';
      if (destination?.type === 'restaurant') style = 'old';
      let height = style === 'deco' ? 12 + Math.floor(rng(seed, 3) * 4) * 3.5 : style === 'glass' ? 20 + rng(seed, 3) * 25 : style === 'residential' ? 7 + Math.floor(rng(seed, 3) * 3) * 3.4 : 7.5 + Math.floor(rng(seed, 3) * 3) * 3.4;
      if (destination?.type === 'restaurant') height = 7.2;
      if (destination?.id === 'c3') { height = 34; style = 'deco'; }
      if (destination?.id === 'c4') height = 7.5;
      addBuilding(cx, cz, width, depth, height, seed % 7, seed, style, destination);
    }
    if (!pocket) {
      tree(bx + 10.4, bz + 43, .82, blockI, bx >= 60 && bz <= 0);
      tree(bx + 43, bz + 10.4, .78, blockJ, bx >= 60 && bz <= 0);
      streetFurniture(bx + 10.3, bz + 31, seedBlock);
    }
  }

  // West and north/south outer streets retain frontage. East is entirely the promenade.
  for (let index = 0; index < 6; index++) {
    const coordinate = -150 + index * 60;
    addBuilding(-207, coordinate, 18, 29, 10 + rng(index, 5) * 11, index % 7, index + 51, coordinate < 0 ? 'deco' : 'warehouse');
    tree(-192.7, coordinate + 17, .92, index);
    for (const side of [-1, 1]) {
      addBuilding(coordinate, side * 207, 29, 18, 9 + rng(index, 7) * 15, (index + 2) % 7, index + 97, side < 0 ? 'deco' : 'residential');
      tree(coordinate + 17, side * 192.7, .95, index + 1);
    }
  }
  // A restrained northern/western skyline leaves the east-facing sea open.
  for (let index = 0; index < 26; index++) {
    const x = -360 + index * 20, z = -305 - rng(index, 9) * 70;
    const height = 28 + rng(index, 11) * 62;
    batches.box(mats.skyline[index % 3], x, height / 2, z, 15 + rng(index, 17) * 13, height, 18 + rng(index, 18) * 17, 0, false);
    if (index < 16) batches.box(mats.skyline[(index + 1) % 3], -310 - rng(index, 13) * 70, height * .35, -260 + index * 28, 21, height * .7, 21, 0, false);
  }
  batches.finish();
  locations.sort((a, b) => DESTINATIONS.findIndex(item => item.id === a.id) - DESTINATIONS.findIndex(item => item.id === b.id));

  const makeLoop = (radius, variants, speedBase) => {
    const path = [new THREE.Vector3(-radius, 0, -radius), new THREE.Vector3(radius, 0, -radius), new THREE.Vector3(radius, 0, radius), new THREE.Vector3(-radius, 0, radius)];
    const colors = [0x9eada7, 0xb5a783, 0x697b82, 0xa17f6c, 0xc4c5b6];
    variants.forEach((variant, index) => {
      const model = createVehicle({ variant, color: colors[index % colors.length] }); scene.add(model.group);
      traffic.push({ mesh: model.group, model, path, speed: speedBase + index % 3, phase: index / variants.length, loopLength: radius * 8 });
    });
  };
  makeLoop(177, ['sedan', 'suv', 'taxi', 'van', 'bus'], 9);
  makeLoop(117, ['sedan', 'taxi', 'van', 'suv'], 8);
  makeLoop(57, ['taxi', 'sedan', 'suv'], 6);
  const nextCarPosition = new THREE.Vector3();
  const update = (time = 0, dt = 0, player = null, trafficGuard = null) => {
    const delta = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, .1));
    for (const car of traffic) {
      const speed = THREE.MathUtils.damp(car.actual ?? car.speed,car.speed,2.4,delta);
      const nextPhase = (car.phase + delta * speed / car.loopLength) % 1;
      const position = nextPhase * car.path.length, segment = Math.floor(position) % car.path.length, fraction = position - Math.floor(position);
      const start = car.path[segment], end = car.path[(segment + 1) % car.path.length];
      nextCarPosition.lerpVectors(start, end, fraction);
      const heading = Math.atan2(end.x - start.x,end.z - start.z);
      const turn = Math.atan2(Math.sin(heading-car.mesh.rotation.y),Math.cos(heading-car.mesh.rotation.y));
      const yaw = delta ? car.mesh.rotation.y + turn*(1-Math.exp(-7*delta)) : heading;
      if (trafficGuard && !trafficGuard.accept(car,nextCarPosition,yaw,speed)) { car.actual=0; car.model.update(0,delta); continue; }
      car.phase=nextPhase; car.actual=speed;
      car.mesh.position.copy(nextCarPosition); car.mesh.rotation.y=yaw;
      car.model.update(speed, delta);
    }
  };
  update(0, 0);
  const districts = [
    { id: 'old-town', name: 'Qinghe Old Town', x: -30, z: 30, minX: -180, maxX: 60, minZ: 0, maxZ: 60, color: '#aa9680' },
    { id: 'deco', name: 'Starlight Hotel Quarter', x: -90, z: -90, minX: -180, maxX: 0, minZ: -180, maxZ: 0, color: '#c0b8a5' },
    { id: 'business', name: 'Seafront Business District', x: 120, z: -100, minX: 60, maxX: 180, minZ: -180, maxZ: 0, color: '#8ca7ad' },
    { id: 'south', name: 'Southside Neighborhood', x: 60, z: 120, minX: 0, maxX: 180, minZ: 60, maxZ: 180, color: '#9c8370' },
    { id: 'warehouse', name: 'Southside Warehouses', x: -125, z: 120, minX: -180, maxX: 0, minZ: 60, maxZ: 180, color: '#938473' },
  ];
  const districtAt = (x, z) => x >= 188 ? 'Silver Bay Waterfront' : districts.find(district => x >= district.minX && x <= district.maxX && z >= district.minZ && z <= district.maxZ)?.name || 'Qinghe Old Town';
  return { colliders, locations, traffic, districts, districtAt, update };
}
