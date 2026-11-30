import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRider } from './rider3d.js';

// The furniture and parked mopeds never articulate. Bake their paint into the
// vertices and draw each fixture in a handful of opaque material passes.
const surfaces = {
  paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .76 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .64 }),
  lens: new THREE.MeshBasicMaterial({ vertexColors: true }),
};
const shapes = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 18),
  cup: new THREE.CylinderGeometry(1, .77, 1, 18),
  loop: new THREE.TorusGeometry(1, .13, 6, 24),
};
const color = new THREE.Color();
const piece = new THREE.Object3D();

function fixture(name, design) {
  const batches = new Map();
  function bake(source, matrix, tint, finish) {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    geometry.applyMatrix4(matrix);
    for (const key of Object.keys(geometry.attributes)) {
      if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
    }
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    color.set(tint);
    const rgb = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (!batches.has(finish)) batches.set(finish, []);
    batches.get(finish).push(geometry);
  }
  function shape(kind, tint, x, y, z, width, height, depth, finish = 'paint', rotateX = 0, rotateY = 0, rotateZ = 0) {
    piece.position.set(x, y, z);
    piece.scale.set(width, height, depth);
    piece.rotation.set(rotateX, rotateY, rotateZ);
    piece.updateMatrix();
    bake(shapes[kind], piece.matrix, tint, finish);
  }
  design(shape, bake);
  const group = new THREE.Group();
  group.name = name;
  for (const [finish, pieces] of batches) {
    const geometry = mergeGeometries(pieces);
    for (const geometryPart of pieces) geometryPart.dispose();
    const mesh = new THREE.Mesh(geometry, surfaces[finish]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

const signTextures = new Map();
function placard(text, background, width, height, x, y, z) {
  if (typeof document === 'undefined') return null;
  const key = text + background;
  if (!signTextures.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 144;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 144);
    ctx.fillStyle = '#fff3d6'; ctx.fillRect(17, 15, 7, 114);
    ctx.font = '650 84px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 271, 76, 434);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    signTextures.set(key, new THREE.MeshStandardMaterial({ map, roughness: .67 }));
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height), signTextures.get(key));
  sign.position.set(x, y, z); sign.rotation.y = Math.PI;
  return sign;
}

function paperBag(shape, x, z, floor, tint, printedBand) {
  shape('box', tint, x, floor + .12, z, .18, .24, .12);
  shape('box', '#b08b65', x, floor + .216, z, .183, .016, .123);
  shape('box', printedBand, x, floor + .094, z - .061, .128, .039, .004);
  for (const side of [-.034, .034]) {
    shape('loop', '#8e6849', x, floor + .246, z + side, .044, .049, .025);
  }
}

function paperCup(shape, x, z, floor, tint) {
  shape('cup', tint, x, floor + .08, z, .053, .16, .053);
  shape('cylinder', '#f4e4cc', x, floor + .168, z, .058, .012, .058);
  shape('cylinder', '#eed9b7', x + .008, floor + .219, z - .01, .004, .1, .004, 'paint', 0, 0, -.14);
}

export function createTakeoutBag() {
  return fixture('tea-shop-takeout-bag', shape => paperBag(shape, 0, 0, -.292, '#ead3ad', '#42776b'));
}

export function createPickupShelf(placeId) {
  const tea = placeId === 'r2', bakery = placeId === 'r3';
  const accent = tea ? '#3d7067' : bakery ? '#855e42' : '#9d4f32';
  const group = fixture('takeaway-shelf', shape => {
    for (const x of [-.64, .64]) for (const z of [-.24, .24]) {
      shape('box', '#474c46', x, .475, z, .047, .9, .047, 'metal');
      shape('cylinder', '#272b29', x, .047, z, .044, .085, .044);
    }
    for (const y of [.27, .88]) {
      shape('box', '#9c805e', 0, y, 0, 1.4, .061, .62);
      shape('box', '#92714f', 0, y - .044, -.293, 1.4, .052, .043);
      shape('box', '#c4a981', 0, y + .001, -.312, 1.38, .025, .014);
    }
    shape('box', accent, 0, .742, -.268, 1.24, .18, .024);
    paperBag(shape, -.42, -.055, .917, '#cfac7e', accent);
    if (tea) {
      shape('box', '#b49874', .25, .931, -.02, .38, .033, .22);
      for (const x of [.15, .34]) paperCup(shape, x, -.02, .947, '#a7b49b');
    } else {
      paperBag(shape, .28, .038, .917, bakery ? '#eee1c8' : '#dec193', accent);
      paperCup(shape, .07, -.15, .913, '#cca677');
    }
    for (let i = 0; i < 4; i++) shape('box', i % 2 ? '#c1a17f' : '#d7bd99', -.25, .32 + i * .028, 0, .42, .025, .27);
  });
  const sign = placard('COURIER PICKUP', accent, .69, .16, 0, .745, -.284);
  if (sign) group.add(sign);
  return group;
}

export function createGateDesk() {
  const desk = fixture('security-checkpoint', shape => {
    shape('box', '#344948', 0, .074, 0, .98, .145, .51);
    shape('box', '#65766e', 0, .52, .015, .86, .86, .43, 'metal');
    shape('box', '#344c49', 0, .81, -.206, .84, .19, .026);
    shape('box', '#b3b7a3', 0, .987, -.017, 1.06, .076, .6, 'metal');
    for (let i = 0; i < 7; i++) shape('box', '#3c514e', .22, .29 + i * .034, -.207, .27, .012, .014);
    shape('box', '#d2c19e', -.26, 1.034, -.048, .248, .019, .19);
    shape('box', '#ece7d3', -.26, 1.045, -.048, .226, .007, .177);
    shape('box', '#526166', .22, 1.071, 0, .083, .11, .069, 'metal');
    shape('box', '#23373b', .22, 1.174, 0, .166, .216, .071, 'paint', -.27);
    shape('box', '#8ebcae', .22, 1.198, -.042, .124, .103, .01, 'lens', -.27);
    // Two short delineator posts mark the side entrance without spanning the door.
    for (const x of [.77, 1.48]) {
      shape('box', '#566661', x, .032, .095, .23, .064, .23, 'metal');
      shape('cylinder', '#a8b4ae', x, .39, .095, .072, .72, .072, 'metal');
      shape('cylinder', '#d5a862', x, .646, .095, .074, .089, .074);
      shape('cylinder', '#4b5b58', x, .756, .095, .077, .035, .077, 'metal');
    }
  });
  const sign = placard('VISITOR CHECK-IN', '#344c49', .58, .151, -.045, .81, -.224);
  if (sign) desk.add(sign);
  return desk;
}

let parkedTemplate;
export function createParkedScooter() {
  if (!parkedTemplate) {
    const { group: vehicle } = createRider({ parked: true });
    vehicle.updateMatrixWorld(true);
    parkedTemplate = fixture('parked-delivery-scooter', (shape, bake) => {
      vehicle.traverse(child => {
        if (!child.isMesh) return;
        const material = child.material;
        const finish = material.metalness > .45 ? 'metal' : material.isMeshBasicMaterial ? 'lens' : 'paint';
        bake(child.geometry, child.matrixWorld, material.color, finish);
      });
    });
  }
  return parkedTemplate.clone();
}
