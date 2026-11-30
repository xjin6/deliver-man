import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import library from './character-geometry.json' with { type: 'json' };
import { courierVestGeometry } from './character-workwear.js';
import { uniformWaist } from './character-uniform-details.js';
import { createLocomotion } from './character-motion/locomotion.js';

// Positions in the embedded model library are expressed in tenths of a millimetre.
// The bone weights and UV seams remain intact across outfit and animation changes.
const geometryCache = new Map();
const textureCache = new Map();
const materialCache = new Map();
const accessoryCache = new Map();

function unpack(encoded, ArrayType) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  return new ArrayType(bytes.buffer);
}

function characterGeometry(shape, part) {
  const key = shape + '/' + part;
  if (geometryCache.has(key)) return geometryCache.get(key);
  const data = library.characters[shape].parts[part];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(
    Float32Array.from(unpack(data.position, Int16Array), value => value / 10000), 3));
  geometry.setAttribute('normal', new THREE.Int8BufferAttribute(unpack(data.normal, Int8Array), 3, true));
  geometry.setAttribute('uv', new THREE.Uint16BufferAttribute(unpack(data.uv, Uint16Array), 2, true));
  geometry.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(unpack(data.joint, Uint8Array), 4));
  geometry.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(unpack(data.weight, Uint8Array), 4, true));
  geometry.setIndex(new THREE.Uint16BufferAttribute(unpack(data.index, Uint16Array), 1));
  if (data.morphs) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = Object.entries(data.morphs).map(([name, packed]) => {
      const ids = unpack(packed.vertex, Uint16Array);
      const offsets = unpack(packed.delta, Int16Array);
      const positions = new Float32Array(geometry.attributes.position.count * 3);
      ids.forEach((vertex, i) => {
        for (let k = 0; k < 3; k++) positions[vertex * 3 + k] = offsets[i * 3 + k] / 10000;
      });
      const attribute = new THREE.BufferAttribute(positions, 3);
      attribute.name = name;
      return attribute;
    });
  }
  if (part === 'eyes') {
    const pos = geometry.getAttribute('position'), box = [new THREE.Box3(),new THREE.Box3()];
    const point = new THREE.Vector3(), rotated = new THREE.Vector3();
    for(let i=0;i<pos.count;i++) {
      point.fromBufferAttribute(pos,i);box[point.x>0?1:0].expandByPoint(point);
    }
    const centers=box.map(b=>b.getCenter(new THREE.Vector3()));
    geometry.morphTargetsRelative=true;
    const gaze = (axis,name)=>{
      const values=new Float32Array(pos.count*3);
      for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i);
        const pivot=centers[point.x>0?1:0];
        rotated.copy(point).sub(pivot).applyAxisAngle(axis,.13).add(pivot).sub(point).toArray(values,i*3);
      }
      const attribute=new THREE.Float32BufferAttribute(values,3);attribute.name=name;return attribute;
    };
    geometry.morphAttributes.position=[gaze(new THREE.Vector3(0,1,0),'gazeSide'),gaze(new THREE.Vector3(1,0,0),'gazeUp')];
  }
  geometryCache.set(key, geometry);
  return geometry;
}

function texture(name, color = true) {
  if (typeof document === 'undefined') return null;
  if (!textureCache.has(name)) {
    const map = new THREE.TextureLoader().load('./character-assets/' + name + '.webp');
    map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = 4;
    textureCache.set(name, map);
  }
  return textureCache.get(name);
}

function characterMaterial(name, properties = {}) {
  const { normal, roughnessMap, physical, normalStrength=.65, alpha = false, ...rest } = properties;
  const key = name + JSON.stringify(properties);
  if (!materialCache.has(key)) {
    const Material = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const mat = new Material({
      name, map: texture(name), roughness: 0.82, metalness: 0,
      ...normal && { normalMap: texture(normal, false), normalScale: new THREE.Vector2(normalStrength, normalStrength) },
      ...roughnessMap && { roughnessMap: texture(roughnessMap,false) },
      ...alpha && { alphaTest: 0.43, side: THREE.DoubleSide }, ...rest,
    });
    materialCache.set(key, mat);
  }
  return materialCache.get(key);
}

// A fitted open-face helmet leaves the eyes and face readable. Its skirt drops
// behind the ears, with a raised brow and an uninterrupted rear moulding.
function shell(rx, ry, rz, baseY, frontAngle, backAngle, start = 0.02) {
  const rows = 12, cols = 48, positions = [], indices = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= cols; x++) {
      const a = x / cols * Math.PI * 2;
      const limit = frontAngle + (backAngle - frontAngle) * (1 - Math.cos(a)) / 2;
      const t = start + (limit - start) * (y / rows);
      positions.push(Math.sin(a) * Math.sin(t) * rx, baseY + Math.cos(t) * ry,
        -Math.cos(a) * Math.sin(t) * rz);
      if (x < cols && y < rows) {
        const i = y * (cols + 1) + x;
        indices.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  return geo;
}

function accessory(style, variant) {
  const colorway = style === 'rider' ? variant % 3 : 0;
  const key = style + colorway;
  if (accessoryCache.has(key)) return accessoryCache.get(key);
  const pieces = [];
  const transform = new THREE.Object3D();
  function add(geo, color, pos = [0, 0, 0], scale = [1, 1, 1], rotation = [0, 0, 0]) {
    transform.position.fromArray(pos); transform.scale.fromArray(scale);
    transform.rotation.set(...rotation); transform.updateMatrix();
    geo.applyMatrix4(transform.matrix);
    if (geo.index) { const g = geo.toNonIndexed(); geo.dispose(); geo = g; }
    for (const attr of Object.keys(geo.attributes)) if (attr !== 'position' && attr !== 'normal') geo.deleteAttribute(attr);
    const c = new THREE.Color(color), rgb = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); pieces.push(geo);
  }
  const oval = (color, pos, size, rotation) =>
    add(new THREE.SphereGeometry(1, 20, 12), color, pos, size, rotation);
  function cord(points, radius, color) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    add(new THREE.TubeGeometry(curve, Math.max(12, points.length * 3), radius, 6, false), color);
  }
  if (style === 'radio') {
    const box=(color,xyz,size)=>add(new THREE.BoxGeometry(...size),color,xyz);
    box('#263136',[0,0,0],[.049,.073,.028]);
    box('#3a4345',[0,.003,-.015],[.041,.058,.004]);
    box('#77877b',[0,.020,-.018],[.027,.013,.002]);
    for (let i=0;i<5;i++) box('#151f24',[0,.003-i*.004,-.018],[.029,.0018,.002]);
    box('#b77a48',[-.025,.012,0],[.003,.012,.014]);
    cord([[-.015,.035,0],[-.016,.052,0],[-.015,.088,.004]],.0028,'#283139');
    oval('#172329',[.013,.039,0],[.006,.010,.006]);
    oval('#91bf87',[.014,.028,-.018],[.002,.002,.001]);
  } else if (style === 'clerk') {
    add(shell(.093,.095,.108,.060,1.15,1.47),'#a14436',[0,.007,.006]);
    const edge=[];
    for (let i=0;i<=48;i++) {
      const a=i/48*Math.PI*2,t=1.15+.32*(1-Math.cos(a))/2;
      edge.push([Math.sin(a)*Math.sin(t)*.093,.067+Math.cos(t)*.095,.006-Math.cos(a)*Math.sin(t)*.108]);
    }
    cord(edge,.004,'#d3a27a');
    oval('#973b31',[0,.092,.116],[.021,.013,.014]);
    oval('#9e4134',[.016,.063,.12],[.009,.033,.005],[.15,.18,-.34]);
    oval('#ad4835',[-.014,.059,.12],[.009,.038,.005],[.15,-.18,.21]);
  } else if (style === 'guard') {
    add(shell(.105, .078, .12, .102, 1.91, 2.15), '#22333d', [0, 0, -.004]);
    oval('#172027', [0, .076, -.091], [.092, .009, .083], [0.09, 0, 0]);
    cord([[-.074,.095,-.087],[0,.087,-.121],[.074,.095,-.087]],.0025,'#c7af71');
    oval('#c9aa62', [0, .114, -.121], [.013, .018, .003]);
    oval('#62503c', [0, .114, -.125], [.006, .009, .001]);
    add(new THREE.SphereGeometry(.006, 9, 6), '#20333d', [0, .18, -.001]);
  } else {
    add(shell(.108, .120, .130, .067, 1.45, 2.08), style === 'rider' ? ['#d4c393','#5f919e','#9a4f3d'][colorway] : '#f3a342', [0,0,-.004]);
    // Black rim and reflective centre marking follow the curved shell surface.
    const rim = [];
    for (let i = 0; i <= 48; i++) {
      const a = i / 48 * Math.PI * 2, t = 1.45 + .63 * (1 - Math.cos(a)) / 2;
      rim.push([Math.sin(a)*Math.sin(t)*.108, .067+Math.cos(t)*.120, -.004-Math.cos(a)*Math.sin(t)*.130]);
    }
    cord(rim, .0038, '#273235');
    // Expanded foam and the side pads fill the gap under the outer shell.
    add(shell(.102,.112,.120,.066,1.56,2.13,1.40),'#38403e',[0,-.001,-.004]);
    for (const side of [-1, 1]) {
      const stripe = [];
      for (let i=0; i<=18; i++) {
        const a = -.99 + i / 18 * 2.73;
        stripe.push([side*.018, .067+.120*Math.cos(a)*.991, -.004+.130*Math.sin(a)*.991]);
      }
      cord(stripe,.0029,'#ffecb9');
      oval('#384144',[side*.073,.149,.032],[.019,.005,.033],[.10,side*.21,side*-.66]);
      oval('#273234',[side*.105,.053,-.015],[.006,.013,.013]);
      oval('#bbc4bd',[side*.111,.053,-.015],[.003,.005,.005]);
      oval('#384342',[side*.089,.036,.034],[.013,.028,.034],[.03,side*.18,side*.20]);
      oval('#525e5b',[side*.093,.057,.032],[.013,.015,.045]);
      for (let i=0;i<3;i++) {
        const x=side*(.056+i*.013);
        const y=.067+.12*Math.sqrt(1-(x/.108)**2-(.061/.13)**2)+.001;
        oval('#5a5544',[x,y,.057],[.005,.002,.013],[.55,.18*side,-.55*side]);
      }
      cord([[side*.091,.050,-.037],[side*.082,.004,-.025],[side*.061,-.036,-.049],[side*.029,-.067,-.076]],.0048,'#2c3433');
      cord([[side*.099,.044,.036],[side*.080,-.006,.008],[side*.061,-.036,-.049]],.004,'#303a39');
    }
    cord([[-.029,-.067,-.076],[0,-.073,-.079],[.029,-.067,-.076]],.0048,'#2e3531');
    add(new THREE.BoxGeometry(.012,.009,.009),'#ae5233',[.067,-.027,-.046],[1,1,1],[.2,.3,.45]);
    oval('#303a39',[0,.088,-.109],[.098,.010,.048],[-.06,0,0]);
    oval('#ffc277',[0,.092,-.109],[.095,.008,.047],[-.06,0,0]);
  }
  const geo = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  const material = new THREE.MeshStandardMaterial({ vertexColors:true,
    roughness:style==='guard' ? .85 : .40, metalness: style==='guard' ? .02 : .12 });
  const result = {geometry:geo,material};
  accessoryCache.set(key,result);
  return result;
}

function visorGeometry() {
  const key='visor';
  if (accessoryCache.has(key)) return accessoryCache.get(key);
  const p=[],indices=[];
  // A short, lifted polycarbonate shield follows the brow without hiding the eyes.
  const segments=32,rows=5;
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++) {
    const a=(i/segments-.5)*2.65,v=j/rows,side=Math.abs(Math.sin(a));
    const y=.082-v*(.027-.012*side)+.005*side;
    const depth=.139+.010*Math.sin(v*Math.PI);
    p.push(Math.sin(a)*(.109+.005*v),y,-Math.cos(a)*depth-.006);
    if(i<segments && j<rows){
      const k=j*(segments+1)+i;indices.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);
    }
  }
  const geo=new THREE.BufferGeometry();geo.setIndex(indices);geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.computeVertexNormals();
  const result={geometry:geo,material:new THREE.MeshPhysicalMaterial({color:'#92b0b1',transparent:true,opacity:.27,
    roughness:.17,metalness:.08,clearcoat:1,depthWrite:false,side:THREE.DoubleSide})};
  accessoryCache.set(key,result);return result;
}

const clamp = THREE.MathUtils.clamp;
const invParent = new THREE.Quaternion();
const target = new THREE.Vector3();
const axis = new THREE.Vector3();
const pole = new THREE.Vector3();
const bend = new THREE.Vector3();
const desired = new THREE.Vector3();
const rotation = new THREE.Euler();

export function createCharacter({ role = 'civilian', variant = 0, seated = false } = {}) {
  const choice = Number.isFinite(variant) ? Math.abs(Math.trunc(variant)) : 0;
  let shape = 'courier', outfit = 'courier';
  if (role === 'guard') { shape = 'security'; outfit = 'security'; }
  if (role === 'rider') outfit = 'rival';
  if (role === 'clerk') { shape = 'kitchen'; outfit = 'kitchen'; }
  if (role === 'civilian') {
    shape = ['courier','security','kitchen'][choice % 3];
    outfit = { courier:'casual', security:'shirt', kitchen:'kitchen' }[shape];
  }
  const source = library.characters[shape];
  const group = new THREE.Group();
  group.name = 'character-' + role;
  const rig = new THREE.Group(); group.add(rig);
  const joints = source.joints.map(point => new THREE.Vector3(...point));
  const bones = library.bones.map((name, i) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(joints[i]);
    if (library.parents[i] !== -1) bone.position.sub(joints[library.parents[i]]);
    return bone;
  });
  const byName = new Map(library.bones.map((name, index) => [name, index]));
  bones.forEach((bone, i) => (bones[library.parents[i]] || rig).add(bone));
  rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  function part(name, material, geometry=characterGeometry(shape, name)) {
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = role + '-' + name;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.bind(skeleton, new THREE.Matrix4());
    // Covers the whole range of gestures and the seated figure.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.22);
    rig.add(mesh);
    return mesh;
  }
  const tone = role === 'rider' ? [0xf8e8d8,0xecdbc8,0xffeddf][choice%3] : 0xffffff;
  const complexion = role === 'rider' ? 'security' : shape;
  const skin = part('skin', characterMaterial(complexion + '-skin', { normal:complexion+'-dermis', normalStrength:.57,
    physical:true, roughness:.63, specularIntensity:.39, sheen:.13, sheenRoughness:.68, sheenColor:0xb1745c,color:tone}));
  const personalShape = [{angular:.69,soft:.02},{angular:.09,soft:.86},{angular:.36,soft:.21},
    {angular:.06,soft:.53},{angular:.81,soft:.18}][(choice+({player:2,clerk:3,guard:0,rider:4,civilian:1}[role]||0))%5];
  for(const [name,value] of Object.entries(personalShape))skin.morphTargetInfluences[skin.morphTargetDictionary[name]]=value;
  const tint = role === 'rider' ? [0xfff6df,0xe3b87c,0xedc4a4][choice%3]
    : role === 'clerk' ? [0xffffff,0xdfd5c3,0xe5eddb][choice%3] : 0xffffff;
  const isCourier=role==='player' || role==='rider';
  const shellFabric = isCourier ? outfit+'-under' : role==='guard' ? 'gate-uniform' : outfit;
  part('clothes', characterMaterial(shellFabric, {normal:shape+'-normal',normalStrength:role==='guard'?.38:.65,side:THREE.DoubleSide,color:tint}));
  if(isCourier) {
    part('rain-vest',characterMaterial(outfit+'-shell',{physical:true,side:THREE.DoubleSide,roughness:.95,roughnessMap:'shell-rough',
      sheen:.31,sheenRoughness:.62,sheenColor:0x96a890}),courierVestGeometry(characterGeometry(shape,'clothes')));
  }
  if(role==='guard' || role==='clerk'){
    const workwear=uniformWaist(role,characterGeometry(shape,'clothes'));
    part(role==='guard'?'utility-belt':'apron-towel',workwear.material,workwear.geometry);
  }
  part('shoes', characterMaterial('shoes',{roughness:.78}));
  const eyes=part('eyes', characterMaterial('eyes', {alpha:true,physical:true,roughness:.22,clearcoat:1,clearcoatRoughness:.065,specularIntensity:.75}));
  part('teeth', characterMaterial('teeth',{roughness:.46,color:0xe9d9c7}));
  const lashes=part('lashes',characterMaterial('lashes',{alpha:true,alphaTest:.015,transparent:true,opacity:.32,depthWrite:false,roughness:.83,color:0xa58875}));
  lashes.castShadow=false;
  part('brows', characterMaterial('brows',{alpha:true,alphaTest:.04,transparent:true,depthWrite:false,roughness:.87,color:0xb8a693}));
  let hairGeometry=characterGeometry(shape,'hair');
  if(isCourier || role==='guard'){
    const key=shape+'/'+role+'-under-cap';
    if(!geometryCache.has(key)){
      const trimmed=new THREE.BufferGeometry();
      for(const [name,attribute] of Object.entries(hairGeometry.attributes))trimmed.setAttribute(name,attribute);
      const vertices=hairGeometry.getAttribute('position'),origin=joints[byName.get('head')],idx=hairGeometry.index,ids=[];
      for(let i=0;i<idx.count;i+=3){
        const face=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
        const covered=face.every(k=>{
          const x=vertices.getX(k)-origin.x,z=vertices.getZ(k)-origin.z;
          const front=-z/(Math.hypot(x,z)||1);
          const rim=role==='guard' ? .079 : .067+.12*Math.cos(1.45+.315*(1-front));
          return vertices.getY(k)-origin.y > rim-.009;
        });
        if(!covered)ids.push(...face);
      }
      trimmed.setIndex(ids);geometryCache.set(key,trimmed);
    }
    hairGeometry=geometryCache.get(key);
  }
  part('hair', characterMaterial(shape === 'kitchen' ? 'hair-tied' : 'hair-short',
    {alpha:true,roughness:.75,color:0x958682}),hairGeometry);
  if (role === 'player' || role === 'rider' || role === 'guard' || role === 'clerk') {
    const hat = accessory(role,choice);
    const mesh = new THREE.Mesh(hat.geometry,hat.material);
    mesh.name = role === 'clerk' ? 'kitchen-kerchief' : role === 'guard' ? 'uniform-cap' : 'courier-helmet';
    mesh.castShadow = true; mesh.receiveShadow = true;
    bones[byName.get('head')].add(mesh);
    if(isCourier){
      const shield=visorGeometry();
      const visor=new THREE.Mesh(shield.geometry,shield.material);
      visor.name='raised-helmet-visor';visor.renderOrder=1;bones[byName.get('head')].add(visor);
    }
  }
  if (role === 'guard') {
    const radio = accessory('radio',0);
    const mesh = new THREE.Mesh(radio.geometry,radio.material);
    mesh.name='shoulder-radio'; mesh.position.set(-.101,.043,-.196);
    mesh.rotation.set(-.12,-.20,-.075); mesh.castShadow=true; mesh.receiveShadow=true;
    bones[byName.get('spine01')].add(mesh);
  }
  // Standing and riding versions of the player share face, clothing and proportions.
  if (role === 'rider') {
    const fit = [[1.07,.965,1.03],[1.04,1.018,1.05],[1.095,.99,.97]][choice % 3];
    bones[byName.get('head')].scale.set(...fit);
  }
  const scale = role==='player' || role==='rider' ? 1 : .98 + (choice % 5) * .012;
  group.scale.setScalar(scale);

  const localRotations = bones.map(() => new THREE.Quaternion());
  const worldRotations = bones.map(() => new THREE.Quaternion());
  const worldPositions = bones.map(() => new THREE.Vector3());
  const applyRotation = (index, absolute = false) => {
    const parent = library.parents[index];
    const parentQ = worldRotations[parent];
    if (absolute && parentQ) {
      localRotations[index].premultiply(invParent.copy(parentQ).invert());
    }
    const q = bones[index].quaternion.copy(localRotations[index]);
    if (parentQ) {
      worldRotations[index].multiplyQuaternions(parentQ, q);
      worldPositions[index].copy(bones[index].position).applyQuaternion(parentQ).add(worldPositions[parent]);
    } else {
      worldRotations[index].copy(q); worldPositions[index].copy(bones[index].position);
    }
  };
  function local(index, x, y = 0, z = 0) {
    localRotations[index].setFromEuler(rotation.set(x,y,z));
    applyRotation(index);
  }
  function world(index, x = 0, y = 0, z = 0) {
    localRotations[index].setFromEuler(rotation.set(x,y,z));
    applyRotation(index, true);
  }
  function aim(index, restDir, dir) {
    localRotations[index].setFromUnitVectors(restDir,dir.normalize());
    applyRotation(index, true);
  }
  function chain(top, middle, end) {
    const a=byName.get(top), b=byName.get(middle), c=byName.get(end);
    const first=bones[b].position.clone(), second=bones[c].position.clone();
    return {a,b,c, lenA:first.length(),lenB:second.length(),dirA:first.normalize(),dirB:second.normalize()};
  }
  function solve(limb, tx, ty, tz, px, py, pz) {
    const {a,b,c,lenA,lenB,dirA,dirB}=limb;
    const parent = library.parents[a];
    const start = worldPositions[a].copy(bones[a].position)
      .applyQuaternion(worldRotations[parent]).add(worldPositions[parent]);
    target.set(tx,ty,tz);
    axis.subVectors(target,start);
    const reach=clamp(axis.length(),Math.abs(lenA-lenB)+.0001,lenA+lenB-.0001);
    axis.normalize();
    pole.set(px,py,pz);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const along=(lenA*lenA-lenB*lenB+reach*reach)/(2*reach);
    const height=Math.sqrt(Math.max(0,lenA*lenA-along*along));
    bend.copy(axis).multiplyScalar(along).addScaledVector(pole,height);
    aim(a,dirA,desired.copy(bend));
    aim(b,dirB,desired.copy(axis).multiplyScalar(reach).sub(bend));
    return c;
  }
  function handFrame(length, radial) {
    const along = length.clone().normalize();
    const across = radial.clone().addScaledVector(along,-radial.dot(along)).normalize();
    const normal = across.clone().cross(along);
    return {radial:across,along,
      quaternion:new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across,along,normal))};
  }
  const handRotation = new THREE.Quaternion(), fingerRotation = new THREE.Quaternion();
  const handLength = new THREE.Vector3(), radialDirection = new THREE.Vector3(), handNormal = new THREE.Vector3();
  const handBasis = new THREE.Matrix4();
  const limbs = [-1,1].map(side => {
    const suffix = side < 0 ? '.L' : '.R';
    const arm=chain('upperarm01'+suffix,'lowerarm01'+suffix,'wrist'+suffix);
    const fingers=[1,2,3,4,5].map(i=>[1,2,3].map(segment=>byName.get('finger'+i+'-'+segment+suffix)));
    const hand=handFrame(joints[fingers[2][0]].clone().sub(joints[arm.c]),
      joints[fingers[1][0]].clone().sub(joints[fingers[4][0]]));
    const spread=fingers.map(([a,b])=>{
      const dir=joints[b].clone().sub(joints[a]).normalize();
      return new THREE.Quaternion().setFromUnitVectors(dir,dir.clone().lerp(hand.along,.57).normalize());
    });
    return {side, arm, leg:chain('upperleg01'+suffix,'lowerleg01'+suffix,'foot'+suffix),
      fingers,hand,fromRest:hand.quaternion.clone().invert(),spread};
  });
  const root=byName.get('root'), waist=byName.get('spine03'), chest=byName.get('spine01');
  const neck=byName.get('neck01'), head=byName.get('head'), jaw=byName.get('jaw');
  const offsets = new THREE.Vector3();
  const shoulderHeight = joints[limbs[0].arm.a].y;
  const hipHeight = joints[limbs[0].leg.a].y;
  const footHeight = joints[limbs[0].leg.c].y;
  const phase = ({ player:.1,rider:2.4,guard:4.7,clerk:1.55,civilian:3.5 }[role] ?? 0) + choice*1.71;
  const leadingHand = (choice+(role==='clerk' || role==='player'?1:0))%2 ? -1 : 1;
  const locomotion = seated ? null : createLocomotion({group,bones,joints,byName,parents:library.parents,variant:choice});
  let lastTime;
  const blend={talk:0,argue:0,scuffle:0,recoil:0,ride:seated ? 1 : 0};
  function update(time=0, {motion=seated?'ride':'idle', intensity=1, steer=0, speed, carrying=0}={}) {
    const t=Number.isFinite(time)?time:0;
    const dt=t-lastTime;
    const ease=lastTime===undefined || dt<0 || dt>.35 ? 1 : 1-Math.exp(-Math.max(0,dt)*16);
    lastTime=t;
    const amount=clamp(Number.isFinite(intensity)?intensity:1,0,1.3);
    const turn=clamp(Number.isFinite(steer)?steer:0,-1,1);
    for (const key of Object.keys(blend)) {
      const wanted=(key==='ride' && seated) || motion===key;
      blend[key]+=((wanted ? (key==='ride'?1:amount) : 0)-blend[key])*ease;
    }
    const {talk,argue,scuffle,recoil,ride}=blend;
    const breath=Math.sin(t*1.78+phase), speech=Math.sin(t*4.15+phase);
    const tussle=Math.sin(t*7.1+phase), flinch=(.7+.3*Math.cos(t*7+phase))*recoil;
    offsets.set(.018*scuffle*tussle,-.059*scuffle-.035*flinch,0);
    offsets.y+=ride*(1.025-hipHeight); offsets.z+=ride*.115;
    bones[root].position.copy(joints[root]).add(offsets);
    local(root,-.06*ride+.08*flinch,0,-.045*scuffle*tussle);
    local(waist,-.23*ride-.05*argue-.10*scuffle+.14*flinch+.005*breath,
      .09*scuffle*tussle,.011*breath);
    local(chest,-.15*ride-.032*argue-.045*scuffle+.04*flinch,
      .08*argue*speech+.16*scuffle*tussle);
    local(neck,.19*ride+.024*talk*speech+.025*flinch,
      -.075*ride*turn+.033*breath);
    local(head,.12*ride+.023*talk*speech+.045*argue*Math.sin(t*5.4+phase),
      -.085*ride*turn+.04*talk*Math.sin(t*.89+phase)-.06*scuffle*tussle,
      .015*breath+.055*flinch);
    const syllable=.5+.5*Math.sin(t*10.2+phase)*Math.cos(t*2.7+phase);
    local(jaw,-(.010+syllable*.047)*(talk+argue));
    const eyelidPhase=(t+1.23+phase*1.37)%(3.05+(choice%4)*.32);
    const expression = skin.morphTargetDictionary;
    skin.morphTargetInfluences[expression.blink] = Math.max(0,1-Math.abs(eyelidPhase-.112)/.106);
    lashes.morphTargetInfluences[0]=skin.morphTargetInfluences[expression.blink];
    skin.morphTargetInfluences[expression.tense] = .42*argue+.7*scuffle+.28*flinch;
    skin.morphTargetInfluences[expression.speech] = (.12+.46*syllable)*(talk+.68*argue);
    skin.morphTargetInfluences[expression.roundedMouth] = .34*(1-syllable)*(talk+argue*.40);
    skin.morphTargetInfluences[expression.browLift] = .10*talk+.25*flinch;
    skin.morphTargetInfluences[expression.smile] = .10+.15*talk-.10*Math.min(1,scuffle+argue);
    const glance = Math.tanh(5*Math.sin(t*.91+phase))*.32 + Math.tanh(4*Math.sin(t*1.83+phase*1.6))*.17;
    eyes.morphTargetInfluences[0] = (glance+.27*turn*ride)*(1-.56*argue);
    eyes.morphTargetInfluences[1] = -.12+.14*Math.sin(t*.7+phase)+.12*flinch;
    for (const {side,arm,leg,fingers,hand,fromRest,spread} of limbs) {
      const ankleX=side*(.142+ride*.059+scuffle*.065);
      const ankleY=footHeight+ride*(.525-footHeight);
      const ankleZ=-ride*.246+scuffle*.15*side;
      solve(leg,ankleX,ankleY,ankleZ,side*.15,0,-1);
      world(leg.c,-.08*ride,side*-.055);
      const reachHeight=worldPositions[chest].y-joints[chest].y;
      let tx=side*.205,ty=shoulderHeight-.47+reachHeight,tz=-.061;
      const active = side===leadingHand ? 1 : .20;
      const gesture = active*talk*(.50+.47*Math.sin(t*1.8+phase));
      tx+=side*(gesture*(.055+.045*speech)+.075*argue+.07*scuffle+.075*flinch);
      ty+=gesture*(.25+.045*speech)+argue*(.23+.065*side*speech)
        +scuffle*(.29+.065*side*tussle)+.25*flinch;
      tz-=gesture*(.14+.035*speech)+argue*(.14+.075*side*speech)
        +scuffle*(.15+.145*side*tussle)+.10*flinch;
      // Target the wrist behind the end of the handle, leaving room for the palm and knuckles.
      tx=THREE.MathUtils.lerp(tx,side*.30,ride);
      ty=THREE.MathUtils.lerp(ty,1.201,ride);
      tz=THREE.MathUtils.lerp(tz,-.433-side*turn*.05,ride);
      solve(arm,tx,ty,tz,side*.68,-.25,1);
      // The thumb direction and wrist axis fix palm orientation independently.
      // The palm faces the leg at rest and covers the handlebar when seated.
      handLength.set(side*(.035-.16*gesture),-.985+.79*gesture+.73*argue+.69*scuffle,
        -.09-.72*gesture-.68*argue-.65*scuffle);
      radialDirection.set(-side*(.05+.40*gesture+.35*argue),.07+.45*gesture,-1+.47*gesture);
      handLength.lerp(desired.set(side*.04,-.23,-1),ride).normalize();
      radialDirection.lerp(desired.set(-side,.10,-.04),ride);
      radialDirection.addScaledVector(handLength,-radialDirection.dot(handLength)).normalize();
      handNormal.crossVectors(radialDirection,handLength);
      handRotation.setFromRotationMatrix(handBasis.makeBasis(radialDirection,handLength,handNormal)).multiply(fromRest);
      localRotations[arm.c].copy(handRotation); applyRotation(arm.c,true);
      fingers.forEach((digits,i)=>{
        const holdingBag=carrying >= (side<0 ? 1 : 2);
        const runGrip=THREE.MathUtils.smoothstep(Number.isFinite(speed)?speed:0,2.1,3.8)*.45;
        const curl=(i===0?.18:.24+i*.055)+ride*(i===0?.33:.79)+(holdingBag?.67:runGrip)+scuffle*.65-gesture*.12;
        digits.forEach((bone,segment)=>{
          const bendAmount=curl*(segment===0?.64:segment===1?1.03:.78);
          fingerRotation.setFromAxisAngle(hand.radial,side*bendAmount);
          if (!segment && i>0) fingerRotation.multiply(spread[i]);
          bones[bone].quaternion.copy(fingerRotation);
        });
      });
    }
    locomotion?.apply(t,{motion,intensity,speed,carrying});
  }
  update(0);
  return { group, update, locomotion };
}
