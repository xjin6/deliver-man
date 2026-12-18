import {
  BufferGeometry, BoxGeometry, Color, DynamicDrawUsage, Float32BufferAttribute,
  MathUtils, Mesh, MeshStandardMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createParticleSystem } from './secondary-constraints.js';

const { clamp, smoothstep } = MathUtils;

// Bind the high-resolution surface to a coarse simulation once. Deformations
// happen before GPU skinning, so existing weights still handle the thigh,
// spine and shoulder joints. Never write to shared character-library buffers.
function bindSurface(mesh, guides, map, normals = false) {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.setIndex(source.index);
  for (const [name, attr] of Object.entries(source.attributes)) {
    const dynamic = name === 'position' || (normals && name === 'normal');
    geometry.setAttribute(name, dynamic ? attr.clone().setUsage(DynamicDrawUsage) : attr);
  }
  mesh.geometry = geometry;
  const original = source.attributes.position;
  const output = geometry.attributes.position;
  const vertices = [], weights = [], indices = [], ends = [];
  function add(index, weight) {
    if (weight > 0 && guides[index].weight) {
      weights.push(weight);
      indices.push(index);
    }
  }
  function patch(first, cols, rows, x, y, strength = 1) {
    const u = clamp(x, 0, 1) * (cols - 1), v = clamp(y, 0, 1) * (rows - 1);
    const i = Math.min(cols - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v));
    const a = first + j * cols + i, t = u - i, s = v - j;
    add(a, (1-t)*(1-s)*strength);
    add(a+1, t*(1-s)*strength);
    add(a+cols, (1-t)*s*strength);
    add(a+cols+1, t*s*strength);
  }
  for (let i=0; i<original.count; i++) {
    const start = weights.length;
    map(patch, original.getX(i), original.getY(i), original.getZ(i));
    if (start !== weights.length) {
      vertices.push(i*3);
      ends.push(weights.length);
    }
  }
  const displacements = guides.map(() => new Vector3());
  return function write(restore = false) {
    if (restore) {
      output.array.set(original.array);
      output.needsUpdate = true;
      if (normals) {
        geometry.attributes.normal.array.set(source.attributes.normal.array);
        geometry.attributes.normal.needsUpdate = true;
      }
      return;
    }
    for (let i=0; i<guides.length; i++) displacements[i].subVectors(guides[i].p, guides[i].rest);
    const base = original.array, result = output.array;
    for (let k=0, j=0; k<vertices.length; k++) {
      const i = vertices[k];
      let x = base[i], y = base[i+1], z = base[i+2];
      for (; j<ends[k]; j++) {
        const d = displacements[indices[j]], w = weights[j];
        x += d.x*w; y += d.y*w; z += d.z*w;
      }
      result[i] = x; result[i+1] = y; result[i+2] = z;
    }
    output.needsUpdate = true;
    if (normals) geometry.computeVertexNormals();
  };
}

export function jacketHem(mesh) {
  const system = createParticleSystem({ damping: 8, stiffness: 310, drag: .16, iterations: 4 });
  const guides = [], cols = 11, rows = 5;
  const top = 1.112, length = top - .957, width = .346;
  for (const side of [-1, 1]) {
    for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
      const u = i / (cols-1), v = j / (rows-1), index = guides.length;
      const x = (u - .5) * width;
      // Two curved panels, stitched at the top and the underarm seams.
      const z = side * (.145 - .066*(2*u-1)**2);
      const a = system.point(x, top - v*length, z, !j || !i || i === cols-1,
        (.4 + .6*v) * (1 + .23*Math.cos(u*16)));
      guides.push(a);
      if (i) system.link(a, guides[index-1], .85);
      if (j) system.link(a, guides[index-cols]);
      if (j && i) system.link(a, guides[index-cols-1], .32);
      if (j && i+1<cols) system.link(a, guides[index-cols+1], .32);
      if (j>1) system.link(a, guides[index-2*cols], .21);
    }
  }
  const write = bindSurface(mesh, guides, (patch,x,y,z) => {
    if (y < top) patch(z > 0 ? cols*rows : 0, cols, rows, x/width+.5, (top-y)/length);
  }, true);
  function collide({ rest, p }) {
    // The fitted inner jacket acts as a one-sided contact surface. Limit
    // tangential movement near the seams and keep clear of the waist pack.
    const v = (top-rest.y)/length;
    const side = Math.sign(rest.z);
    const gap = side > 0 && Math.abs(rest.x) < .105 ? .003+.023*smoothstep(v,.68,1) : .024*v;
    p.z = rest.z + side*clamp((p.z-rest.z)*side, -.001, gap);
    p.x = clamp(p.x, rest.x-.006*v, rest.x+.006*v);
    p.y = clamp(p.y, rest.y-.004*v, rest.y+.012*v);
  }
  return { system, write, collide };
}

export function ponytail(mesh, headRest) {
  const system = createParticleSystem({ damping: 6, stiffness: 21, drag: .58, iterations: 5 });
  const guides = [], cols = 3, rows = 10;
  const top = .042, length = .269;
  for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
    const v = j/(rows-1), index = guides.length;
    const a = system.point((i-1)*(.016-.009*v), top - v*length, .116+.013*Math.sin(Math.PI*v),
      !j, .74+.18*i);
    guides.push(a);
    if (j) system.link(a, guides[index-cols]);
    if (j>1) system.link(a, guides[index-2*cols], .48);
    if (i) system.link(a, guides[index-1], .28);
  }
  const write = bindSurface(mesh, guides, (patch,x,y,z) => {
    const v = (top-y+headRest.y)/length;
    const depth = smoothstep(z-headRest.z, .066, .106-.025*smoothstep(v,.15,.50));
    if (depth && v>0) patch(0, cols, rows, .5+(x-headRest.x)/.045, v, depth);
  });
  // In head coordinates the shoulder blades move when the neck turns.
  // Contact them using the back plane of the animated chest in that frame.
  const backNormal = new Vector3(), backPoint = new Vector3();
  function prepare(chestToHead) {
    backNormal.set(0,0,1).transformDirection(chestToHead);
    backPoint.set(0,0,.119).applyMatrix4(chestToHead);
  }
  const temp = new Vector3();
  function collide({ rest, p }) {
    const v = (top-rest.y)/length;
    temp.subVectors(p,rest).clampLength(0,.132*v);
    p.copy(rest).add(temp);
    p.z = Math.max(p.z, .101 - .033*v);
    const clearance = temp.subVectors(p,backPoint).dot(backNormal);
    if (clearance < 0 && v > .24) p.addScaledVector(backNormal,-clearance*smoothstep(v,.24,.55));
  }
  return { system, write, prepare, collide };
}

const fabric = new MeshStandardMaterial({ vertexColors:true, roughness:.79, metalness:.04 });
const width = .216, height = .102, depth = .077;
let pouchTemplate;
function pouchGeometry() {
  if (pouchTemplate) return pouchTemplate;
  const parts = [];
  function piece(geometry, shade, x=0, y=0, z=0, tilt=0) {
    if (geometry.index) geometry = geometry.toNonIndexed();
    geometry.rotateZ(tilt).translate(x,y,z);
    const c = new Color(shade);
    const colors = new Float32Array(geometry.attributes.position.count*3);
    for (let i=0; i<colors.length; i+=3) c.toArray(colors,i);
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    parts.push(geometry);
  }
  piece(new RoundedBoxGeometry(width,height,depth,3,.021), '#1b3032');
  piece(new RoundedBoxGeometry(.19,.071,.024,2,.011), '#365052', 0,-.006,.034);
  piece(new BoxGeometry(.166,.006,.002), '#142324', 0,.015,.046);
  piece(new BoxGeometry(.161,.002,.003), '#a6a58c', 0,.015,.046);
  piece(new BoxGeometry(.008,.019,.005), '#f29647', .073,.008,.049,-.26);
  for (let i=-2; i<=2; i++) piece(new BoxGeometry(.007,.014,.002), '#dadcc2', i*.017,-.014,.046,-.66);
  for (const sign of [-1,1]) {
    piece(new RoundedBoxGeometry(.013,.041,.104,1,.004).rotateY(-sign*.31),
      '#203534', sign*.121,.010,-.061);
    for (const edge of [-1,1]) piece(new BoxGeometry(.003,.002,.072).rotateY(-sign*.31),
      '#536762', sign*.127,.01+edge*.015,-.058);
    piece(new RoundedBoxGeometry(.027,.065,.054,1,.007), '#283c3d', sign*.103,.011,-.023);
    piece(new BoxGeometry(.016,.047,.009), '#566763', sign*.113,.011,-.004);
  }
  pouchTemplate = mergeGeometries(parts);
  return pouchTemplate;
}

export function softPouch(waist) {
  const mesh = new Mesh(pouchGeometry(), fabric);
  mesh.name = 'player-soft-pouch';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.set(0,.004,.161);
  waist.add(mesh);
  const system = createParticleSystem({ damping: 10, stiffness: 420, drag: .024, iterations: 5 });
  const guides = [], cols = 4, rows = 3, layer = cols*rows;
  // A closed lattice. Every hexahedron is split into six tetrahedra sharing
  // one diagonal. Each independently conserves volume as the contents shift.
  for (let k=0; k<2; k++) for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
    const index = guides.length;
    const node = system.point(width*(i/(cols-1)-.5), height*(j/(rows-1)-.5), depth*(k-.5),
      !k && j>0);
    guides.push(node);
    if (i) system.link(node,guides[index-1],.62);
    if (j) system.link(node,guides[index-cols],.62);
    if (k) system.link(node,guides[index-layer],.62);
    if (!i || !j || !k) continue;
    const origin = index-1-cols-layer;
    system.link(node,guides[origin],.09);
    system.link(guides[index-cols],guides[origin+cols],.09);
    system.link(guides[index-1],guides[origin+1],.09);
    system.link(guides[index-layer],guides[origin+layer],.09);
    const ring = [1,1+cols,cols,cols+layer,layer,layer+1];
    for (let n=0; n<6; n++) {
      system.tetrahedron(guides[origin], guides[origin+ring[n]], guides[origin+ring[(n+1)%6]], node);
    }
  }
  const write = bindSurface(mesh, guides, (patch,x,y,z) => {
    const t = clamp(.5+z/depth,0,1);
    patch(0, cols, rows, .5+x/width, .5+y/height, 1-t);
    patch(layer, cols, rows, .5+x/width, .5+y/height, t);
  });
  const temp = new Vector3(), floorNormal = new Vector3();
  let floorPlane = -Infinity;
  function ground(height, inverse) {
    floorNormal.set(0,1,0).applyQuaternion(inverse);
    const origin = temp.setFromMatrixPosition(waist.matrixWorld);
    // Allow for the zipper and outer pocket beyond the lattice. The
    // ragdoll collider supports the load, while contact dents the soft skin.
    floorPlane = Number.isFinite(height) ? height - origin.y - floorNormal.dot(mesh.position)
      + .003 + .011*Math.max(0,-floorNormal.z) : -Infinity;
  }
  function collide({ rest, p }) {
    const penetration = floorPlane - floorNormal.dot(p);
    if (penetration > 0) p.addScaledVector(floorNormal,penetration);
    temp.subVectors(p,rest).clampLength(0,.030);
    p.copy(rest).add(temp);
    if (rest.z<0) p.z = Math.max(p.z,rest.z);
    return penetration>0;
  }
  return { system, write, ground, collide };
}
