import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import library from './character-geometry.json' with { type: 'json' };
import { courierVestGeometry, courierGloves } from './character-workwear.js';
import { drapeUniform } from './wardrobe/drape.js';
import { uniformWaist } from './character-uniform-details.js';
import { createLocomotion } from './character-motion/locomotion.js';
import { fitProportions } from './character-motion/proportions.js';
import { facialPerformance } from './character-motion/expression.js';
import { createFightMotion } from './character-motion/fight.js';
import { createSecondaryMotion } from './physics/secondary-motion.js';
import { portraitSurface, streetwear } from './character-surface.js';
import { civilianPalette } from './character-persona.js';
import { createWardrobe } from './wardrobe/index.js';
import { fitPortrait,fitLocalPart } from './portraits/index.js';
import { fitResidentPart } from './portraits/resident.js';
import { hasPersonalFace } from './portraits/local.js';
import { helmets,sculptKeys } from './cast.js';

// Positions in the embedded model library are expressed in tenths of a millimetre.
// The bone weights and UV seams remain intact across outfit and animation changes.
const geometryCache = new Map();
const textureCache = new Map();
const materialCache = new Map();
const accessoryCache = new Map();
const gloveMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83,side:THREE.DoubleSide});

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
  if(part==='shoes'){
    // Bind the outsole to the foot. Only the padded collar may flex
    // with the shin, otherwise heel strikes pull the sole apart.
    const {position,skinIndex,skinWeight}=geometry.attributes;
    for(let i=0;i<position.count;i++){
      const side=position.getX(i)>0?'.R':'.L';
      const cuff=THREE.MathUtils.smoothstep(position.getY(i),.082,.185);
      let shin=0;
      const leg=library.bones.indexOf('lowerleg01'+side);
      for(let j=0;j<4;j++){
        if(skinIndex.getComponent(i,j)===leg)shin+=skinWeight.getComponent(i,j);
      }
      skinIndex.setXYZW(i,library.bones.indexOf('foot'+side),leg,0,0);
      skinWeight.setXYZW(i,1-cuff*shin,cuff*shin,0,0);
    }
  }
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
  const anchors=library.characters[shape].joints;
  const fitted=part==='skin' ? portraitSurface(geometry,anchors[library.bones.indexOf('head')]) :
    part==='clothes'?drapeUniform(geometry,shape,anchors,library.bones):geometry;
  geometryCache.set(key, fitted);
  return fitted;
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
  const rows = 22, cols = 72, positions = [], indices = [];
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
  // Keep the split edge around the back of each panel continuous under light.
  const normal=geo.attributes.normal, tmp=new THREE.Vector3(), other=new THREE.Vector3();
  for(let i=0;i<=rows;i++) {
    const a=i*(cols+1), b=a+cols;
    tmp.fromBufferAttribute(normal,a).add(other.fromBufferAttribute(normal,b)).normalize();
    normal.setXYZ(a,tmp.x,tmp.y,tmp.z); normal.setXYZ(b,tmp.x,tmp.y,tmp.z);
  }
  return geo;
}

function accessory(style, variant, profile) {
  const colorway = style === 'player' || style === 'radio' ? 0 : variant % 3;
  const key = style + colorway + (profile ? '/'+(profile.helmet??0) : '');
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
  // Cut reflective and fabric stripes directly on the curved shell.
  function band(position, color, width=64, height=2) {
    const points=[], indices=[];
    for(let i=0;i<=width;i++) for(let j=0;j<=height;j++){
      points.push(...position(i/width,j/height));
      if (i===width||j===height) continue;
      const a=i*(height+1)+j, b=a+height+1;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
    const strip=new THREE.BufferGeometry();
    strip.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    strip.setIndex(indices); strip.computeVertexNormals();
    add(strip,color);
  }
  const polar=(a,t,rx,ry,rz,y,z)=>[Math.sin(a)*Math.sin(t)*rx,y+Math.cos(t)*ry,z-Math.cos(a)*Math.sin(t)*rz];
  const polyline=(segments,point)=>Array.from({length:segments+1},(_,i)=>point(i/segments));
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
    const cloth=['#aa4337','#896248','#46736c'][colorway], seam='#edbd87';
    add(shell(.084,.091,.109,.067,1.21,1.54),cloth,[0,0,.002]);
    const hem=(a,v)=>polar(a,1.21+.33*(1-Math.cos(a))/2+v,.0846,.0917,.1096,.067,.002);
    band((u,v)=>hem(u*Math.PI*2,v*.17),cloth);
    for (const offset of [.025,.143]) cord(polyline(56,t=>hem(t*Math.PI*2,offset)),.0010,seam);
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      cord(polyline(14,t=>polar(a,.03+1.175*t,.0844,.0916,.1096,.067,.002)),.00064,'#c58b62');
    }
    oval(cloth,[0,.158,.002],[.007,.003,.007]);
    // Short fabric pleats close the gap between the band and temples.
    band((u,v)=>{
      const [x,y,z]=hem(u*2*Math.PI,.17);
      return [x*(1-.24*v),y-.007*v,.007+(z-.007)*(1-.18*v)];
    },'#533a31');
    for(const side of [-1,1]) {
      oval('#d3a86c',[side*.070,.002,-.008],[.0023,.003,.0023]);
      for (let i=0;i<10;i++) {
        const x=.068+i*.0005;
        cord([[side*(x-.018),.089,-.051],[side*x,.063,-.041+i*.0025],
          [side*(x+.004),.039,-.029+i*.0017],[side*(x-.001),.016+i*.0012,-.021+i*.001]],.00031,'#3e2c21');
      }
    }
    oval('#973b31',[0,.092,.116],[.021,.013,.014]);
    oval('#9e4134',[.016,.063,.12],[.009,.033,.005],[.15,.18,-.34]);
    oval('#ad4835',[-.014,.059,.12],[.009,.038,.005],[.15,-.18,.21]);
  } else if (style === 'guard') {
    add(shell(.099, .078, .118, .102, 1.91, 2.15), '#283844', [0, 0, -.004]);
    oval('#172027', [0, .076, -.091], [.092, .009, .083], [0.09, 0, 0]);
    const edge=(a,v)=>polar(a,1.52+.25*v,.100,.079,.119,.102,-.004);
    band((u,v)=>edge(u*2*Math.PI,v),'#405460');
    cord(polyline(34,u=>edge((u-.5)*2.4,.40)),.00135,'#d9b269');
    cord(polyline(34,u=>edge((u-.5)*2.4,.72)),.00073,'#ead1a2');
    oval('#bd9e58', [0, .123, -.118], [.014, .014, .004]);
    oval('#292f36', [0, .123, -.121], [.011, .011, .003]);
    for(const side of [-1,1]) {
      cord([[0,.129,-.124],[side*.006,.126,-.124],[side*.004,.120,-.124],[0,.116,-.124]],.00094,'#ffe6ad');
    }
    // Fine spring frames follow the nose bridge back to the ears.
    if(!profile && colorway!==1)for (const side of [-1,1]) {
      const rim=polyline(32,t=>{
        const a=t*2*Math.PI, x=Math.cos(a), y=Math.sin(a);
        return [side*(.036+.026*Math.sign(x)*Math.pow(Math.abs(x),.72)),
          .040+.016*Math.sign(y)*Math.pow(Math.abs(y),.80),-.112+.007*x-.002*y];
      });
      cord(rim,.00113,'#493831');
      cord([[side*.010,.045,-.118],[side*.004,.048,-.119],[0,.048,-.119]],.0011,'#493831');
      cord([[side*.061,.046,-.108],[side*.069,.043,-.094],[side*.080,.041,-.008],
        [side*.079,.031,.016]],.0014,'#493831');
      oval('#d6bc8d',[side*.064,.046,-.106],[.003,.002,.002]);
    }
    add(new THREE.SphereGeometry(.006, 9, 6), '#20333d', [0, .18, -.001]);
  } else {
    const lacquer=helmets[profile?.helmet]??(style === 'rider' ? ['#d4c393','#5f919e','#ae4f33'][colorway] : '#f8a22b');
    const graphite='#213136', reflector='#fff3c8';
    add(shell(.108, .120, .130, .067, 1.45, 2.08),lacquer,[0,0,-.004]);
    const mould=(a,t,b=.001)=>polar(a,t,.108+b,.120+b,.13+b,.067,-.004);
    band((u,v)=>{
      const a=2*Math.PI*u;
      return mould(a,1.246+.137*v+.315*(1-Math.cos(a)));
    },graphite);
    band((u,v)=>{
      const a=2*Math.PI*u;
      return mould(a,1.21+.019*v+.315*(1-Math.cos(a)));
    },reflector);
    const over=(angle,x,lift=.0009)=>{
      const curve=Math.sqrt(1-(x/.108)**2);
      return [x,.067+(.12+lift)*Math.cos(angle)*curve,-.004+(.13+lift)*Math.sin(angle)*curve];
    };
    band((u,v)=>over(-1.236+3.04*u,(v-.5)*.028),style==='rider'?'#8a3d30':graphite,46,4);
    for (const s of [-1,1]) {
      band((u,v)=>over(-1.21+3.022*u,s*(.0165+.003*v)),reflector,46);
      for (let i=0;i<3;i++) {
        const origin=-.718+i*.106;
        cord(polyline(5,u=>over(origin+u*.052,s*(.032+u*.024))),.0028,graphite);
      }
    }
    // Rubber overmould and a rear red lens with three narrow reflective ribs.
    oval(graphite,[0,.047,.125],[.049,.012,.006]);
    oval('#ad3923',[0,.047,.130],[.039,.007,.003]);
    for(let i=-1;i<=1;i++) oval('#ff8150',[i*.018,.049,.133],[.006,.0015,.0008]);
    // Geometric reflective checks retain definition in silhouette.
    for(const side of [-1,1]) {
      for(let n=0;n<5;n++) {
        const center=(n-2)*.0076;
        band((u,v)=>mould(side*(1.38+center/.13+u*.044),1.15+.086*v,.00155),
          n%2?graphite:reflector,2);
      }
    }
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
      const jaw=style==='rider'?.077:.069;
      cord([[side*.091,.050,-.037],[side*.083,.004,-.025],[side*jaw,-.038,-.049],[side*.036,-.070,-.076]],.0048,'#2c3433');
      cord([[side*.099,.044,.036],[side*.080,-.006,.008],[side*jaw,-.038,-.049]],.004,'#303a39');
    }
    cord([[-.036,-.070,-.076],[0,-.079,-.079],[.036,-.070,-.076]],.0048,'#2e3531');
    add(new THREE.BoxGeometry(.012,.009,.009),'#ae5233',[style==='rider'?.079:.074,-.027,-.046],[1,1,1],[.2,.3,.45]);
    oval('#303a39',[0,.088,-.109],[.098,.010,.048],[-.06,0,0]);
    oval(lacquer,[0,.092,-.109],[.095,.008,.047],[-.06,0,0]);
  }
  const geo = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  const fabric = style==='guard' || style==='clerk';
  const material = new THREE.MeshStandardMaterial({ vertexColors:true, side:THREE.DoubleSide,
    roughness:fabric ? .84 : .37, metalness:fabric ? .015 : .1 });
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

export function createCharacter({ role = 'civilian', variant = 0, seated = false, profile, palette:customDyes } = {}) {
  const choice = Number.isFinite(variant) ? Math.abs(Math.trunc(variant)) : 0;
  if (role==='player'&&seated&&profile?.noHelmet)profile={...profile,noHelmet:false};
  const noHelmet=role==='player'&&!!profile?.noHelmet;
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
  const rest = source.joints.map(point => new THREE.Vector3(...point));
  let joints=rest;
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
  const personal=hasPersonalFace(role,profile);
  // Fit before the wardrobe caches its neck-and-hands cut, so changing
  // garments never restores the original face underneath a fitted texture.
  function part(name, material, geometry=characterGeometry(shape, name)) {
    if(personal)geometry=fitLocalPart(geometry,name,profile);
    else if(profile)geometry=fitResidentPart(geometry,name,shape);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = role + '-' + name;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.bind(skeleton, new THREE.Matrix4());
    // Covers the whole range of gestures and the seated figure.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.22);
    rig.add(mesh);
    return mesh;
  }
  const palette=role==='civilian' ? (customDyes??civilianPalette(choice)) : null;
  const tone = palette ? new THREE.Color(palette.skin).lerp(new THREE.Color(0xffffff),.18).multiplyScalar(1.33)
    : role === 'rider' ? [0xfff0e5,0xf6e5d8,0xffede3][choice%3] : 0xffffff;
  const complexion = role === 'rider' ? 'rival' : shape;
  const skin = part('skin', characterMaterial(complexion + '-portrait', { normal:complexion+'-relief', normalStrength:1.04,
    vertexColors:true,physical:true, roughness:.5, specularIntensity:.54, sheen:.16, sheenRoughness:.68, sheenColor:0xd28162,color:tone}));
  const personalShape = [{angular:.69,soft:.02},{angular:.09,soft:.86},{angular:.36,soft:.21},
    {angular:.06,soft:.53},{angular:.81,soft:.18}][(choice+({player:2,clerk:3,guard:0,rider:4,civilian:1}[role]||0))%5];
  for(const [name,value] of Object.entries(personalShape))skin.morphTargetInfluences[skin.morphTargetDictionary[name]]=value;
  const variantFace=(choice*7+1)%13/12;
  skin.morphTargetInfluences[skin.morphTargetDictionary.mandible]=
    ({player:.23,guard:.64,rider:.69,clerk:-.08}[role]??-.33)+.35*variantFace;
  skin.morphTargetInfluences[skin.morphTargetDictionary.nasalBridge]=
    ({player:.25,guard:.44,rider:-.36,clerk:-.13}[role]??-.49)+.6*variantFace;
  const tint = role === 'rider' ? [0xfff6df,0xe3b87c,0xedc4a4][choice%3]
    : role === 'clerk' ? [0xffffff,0xdfd5c3,0xe5eddb][choice%3] : 0xffffff;
  const isCourier=role==='player' || role==='rider';
  const shellFabric = isCourier ? 'express-under' : role==='guard' ? 'gate-uniform' : outfit;
  const clothing=characterGeometry(shape,'clothes');
  const clothes=part('clothes', characterMaterial(palette ? shellFabric+'-cloth' : shellFabric,
    {normal:shape+'-normal',normalStrength:role==='guard'?.38:.65,side:THREE.DoubleSide,color:tint,vertexColors:!!palette}),
    palette && !profile ? streetwear(clothing,shape,palette) : clothing);
  let vest;
  if(isCourier) {
    vest=part('rain-vest',characterMaterial('express-shell',{physical:true,side:THREE.DoubleSide,roughness:.93,roughnessMap:'express-rough',normal:'ripstop',normalStrength:1.12,
      sheen:.31,sheenRoughness:.62,sheenColor:0x96a890}),courierVestGeometry(characterGeometry(shape,'clothes')));
    part('mitts',gloveMaterial,courierGloves(skin.geometry,joints[byName.get('wrist.R')],joints[byName.get('finger3-1.R')]));
  }
  if(role==='guard' || role==='clerk'){
    const workwear=uniformWaist(role,characterGeometry(shape,'clothes'));
    part(role==='guard'?'utility-belt':'apron-towel',workwear.material,workwear.geometry);
  }
  const shoes=part('shoes', characterMaterial('shoes',{roughness:.78}));
  const wardrobe=profile ? createWardrobe({role,shape,variant:choice,profile,palette,clothes,shoes,skin,vest,part,joints,byName,seated}) : null;
  if(profile)group.userData.appearance={...profile,shape};
  const eyes=part('eyes', characterMaterial('eyes', {alpha:true,physical:true,roughness:.22,clearcoat:1,clearcoatRoughness:.065,specularIntensity:.75}));
  part('teeth', characterMaterial('teeth',{roughness:.46,color:0xb7a697}));
  const lashes=part('lashes',characterMaterial('lashes',{alpha:true,alphaTest:.015,transparent:true,opacity:.54,depthWrite:false,roughness:.83,color:0x917667}));
  lashes.castShadow=false;
  part('brows', characterMaterial('brows',{alpha:true,alphaTest:.04,transparent:true,depthWrite:false,roughness:.87,color:0xb8a693}));
  let hairGeometry=characterGeometry(shape,'hair');
  if((isCourier&&!noHelmet) || role==='guard'){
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
  const hair=part('hair', characterMaterial(shape === 'kitchen' ? 'hair-tied' : 'hair-short',
    {alpha:true,roughness:.68,color:palette ? new THREE.Color(palette.hair).multiplyScalar(8) : 0xa4948c}),hairGeometry);
  if (!noHelmet && (role === 'player' || role === 'rider' || role === 'guard' || role === 'clerk')) {
    const hat = accessory(role,choice,profile);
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
  const scale = palette ? palette.height/[1.75,1.734,1.614][choice%3] :
    role==='player' || role==='rider' ? 1 : .98 + (choice % 5) * .012;
  group.scale.setScalar(scale);
  if (palette) {
    const width=[1.01,1.115,.915,.955,1.04,1.036,.97][Math.floor(choice/3)%7];
    group.scale.x*=width;
    group.scale.z*=1+(width-1)*1.35;
  }

  const portrait=fitPortrait({profile,role,shape,variant:choice,group,head:bones[byName.get('head')],skin,hair});
  const body=fitProportions({group,shape,role,profile,rest,bones,byName,parents:library.parents,skeleton});
  if(body)joints=body.joints;
  // Anatomical offsets are relative to the chosen face, not expression
  // channels. The blink, speech, and impact animator never overwrites them.
  const anatomicalRest=sculptKeys.map(key=>skin.morphTargetInfluences[skin.morphTargetDictionary[key]]);
  function sculpt(changes) {
    sculptKeys.forEach((key,i)=>{
      const index=skin.morphTargetDictionary[key];
      const strength=key==='mandible'||key==='nasalBridge'?.46:.37;
      const offset=clamp(changes[key]||0,-100,100)*strength/100;
      skin.morphTargetInfluences[index]=clamp(anatomicalRest[i]+offset,-.86,1.10);
    });
  }
  if(profile)sculpt(profile);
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
    // Retarget the outstretched thumb in the T-pose to rest against the
    // side of the index finger. Keep the MCP and IP joints independent so
    // the base can abduct for a handle or a takeout bag.
    const [a,b,c]=fingers[0];
    const thumbAxis=(x,y,z)=>hand.along.clone().multiplyScalar(y).addScaledVector(hand.radial,x)
      .addScaledVector(hand.along.clone().cross(hand.radial),-side*z).normalize();
    const align=(i,j,target)=>new THREE.Quaternion().setFromUnitVectors(
      joints[j].clone().sub(joints[i]).normalize(),target);
    const base=align(a,b,thumbAxis(.55,.81,.22)),tip=align(b,c,thumbAxis(.21,.95,.25));
    const thumb=[base,base.clone().invert().multiply(tip),new THREE.Quaternion()];
    return {side, arm, leg:chain('upperleg01'+suffix,'lowerleg01'+suffix,'foot'+suffix),
      fingers,hand,fromRest:hand.quaternion.clone().invert(),spread,thumb};
  });
  const root=byName.get('root'), waist=byName.get('spine03'), chest=byName.get('spine01');
  const neck=byName.get('neck01'), head=byName.get('head'), jaw=byName.get('jaw');
  const offsets = new THREE.Vector3();
  const shoulderHeight = joints[limbs[0].arm.a].y;
  const stanceTurn=.102+.041*Math.sin(choice*1.527+1.6);
  const stanceDepth=.046+.029*Math.cos(choice*1.903);
  const leadBias=.014*Math.sin(choice*3.54+.71);
  const hipHeight = joints[limbs[0].leg.a].y;
  const footHeight = joints[limbs[0].leg.c].y;
  const phase = ({ player:.1,rider:2.4,guard:4.7,clerk:1.55,civilian:3.5 }[role] ?? 0) + choice*1.71;
  const express=facialPerformance({skin,eyes,lashes,role,choice,phase});
  const leadingHand = (choice+(role==='clerk' || role==='player'?1:0))%2 ? -1 : 1;
  const locomotion = seated ? null : createLocomotion({group,bones,joints,byName,parents:library.parents,variant:choice,body,
    sole:shoes.geometry.attributes.position});
  const secondaryMotion = createSecondaryMotion({
    group, waist:bones[waist], chest:bones[chest], head:bones[head], headRest:rest[head],
    vest:role==='player' ? vest : null, hair:shape==='kitchen' && hair.visible ? hair : null,
  });
  const pouch=group.getObjectByName('player-soft-pouch');
  // Keep the reference pouch at the physical contact plane shared by the
  // waist collider and the soft-body solver. Alter it only for size changes.
  if(pouch)pouch.position.z+=.112*(body.waistDepth-.928)-.024*Math.max(0,body.mass);
  let lastTime, leanVelocity=0, lean=0, bank=0, fightMotion;
  function newFightLayer() {
    return createFightMotion({group,bones,joints,byName,limbs,leadingHand,skin,eyes,lashes,
      ponytail:shape==='kitchen' && hair.visible,pouch:role==='player',
      localRotations,worldPositions,applyRotation,local,world,solve});
  }
  const blend={talk:0,argue:0,scuffle:0,recoil:0,ride:seated ? 1 : 0};
  function update(time=0, {motion=seated?'ride':'idle', intensity=1, steer=0, speed, carrying=0, ridePose, floorAt, fight, articulation,portraitView=false}={}) {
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
    const impact=Number.isFinite(ridePose?.impact) ? ride*ridePose.impact : 0;
    const barAngle=Number.isFinite(ridePose?.barAngle) ? ridePose.barAngle : turn/6;
    const barSin=Math.sin(barAngle), barCos=Math.cos(barAngle);
    // Turn the shoulders towards the outside grip before solving the arms.
    // Otherwise the far hand runs out of reach near full steering lock.
    const twist=ride*barAngle;
    const targetLean=Number.isFinite(ridePose?.pitch) ? ridePose.pitch : 0;
    const roll=Number.isFinite(ridePose?.roll) ? ride*ridePose.roll : 0;
    // A damped torso response lets the upper body continue forward as
    // the fork rebounds. Wrists remain constrained to the actual bars.
    if (!(dt>=0 && dt<=.25) || !ride) {
      lean=targetLean; leanVelocity=0; bank=roll;
    } else if(dt>0) {
      const steps=Math.ceil(dt*120), h=dt/steps;
      for(let i=0;i<steps;i++) {
        leanVelocity+=((targetLean-lean)*292-19*leanVelocity)*h;
        lean+=leanVelocity*h;
      }
      bank+= (roll-bank)*(1-Math.exp(-dt*10));
    }
    const wind=ride*THREE.MathUtils.smoothstep(Number.isFinite(speed)?speed:0,5,22);
    const pitch=ride*(.55*targetLean+.45*lean-.08-.45*Math.abs(barAngle)-Math.abs(body?.delta??0)*.43)-.074*wind;
    const breath=Math.sin(t*1.78+phase), speech=Math.sin(t*4.15+phase);
    const tussle=Math.sin(t*7.1+phase), flinch=(.7+.3*Math.cos(t*7+phase))*recoil;
    const face=express(t,blend,flinch,turn,impact,articulation,portraitView);
    const resting=1-Math.min(1,ride+scuffle+flinch+(locomotion?.weight??0));
    const shift=resting*Math.tanh(1.95*Math.sin(t*.60+phase));
    offsets.set(.018*scuffle*tussle+.028*shift,-.059*scuffle-.035*flinch-(.004+.004*(1-shift*shift))*resting,.006*resting);
    offsets.x+=ride*bank*.145;
    const seatedWidth=group.scale.x,seatedDepth=group.scale.z;
    offsets.y+=ride*(1.025-hipHeight); offsets.z+=ride*(.115+Math.min(0,body?.delta??0)*.28)/seatedDepth;
    bones[root].position.copy(joints[root]).add(offsets);
    local(root,-.06*ride+.08*flinch+.015*resting,.064*shift,-.045*scuffle*tussle+.023*shift);
    local(waist,-.23*ride-.05*argue-.10*scuffle+.14*flinch+.005*breath+.62*pitch-(body?.lean??0)*(1-ride)-.042*resting,
      .09*scuffle*tussle+.42*twist,.011*breath+.58*roll+.042*shift);
    local(chest,-.15*ride-.032*argue-.045*scuffle+.04*flinch+.38*pitch,
      .08*argue*speech+.16*scuffle*tussle+.58*twist-.10*shift,.42*roll-.052*shift);
    local(neck,.19*ride+.024*talk*speech+.025*flinch-.56*pitch-.12*impact+.022*wind,
      -.075*ride*turn+.033*breath+.056*shift,.65*bank-.013*shift);
    local(head,.12*ride+.023*talk*speech+.045*argue*Math.sin(t*5.4+phase)+face.nod,
      -.085*ride*turn+.04*talk*Math.sin(t*.89+phase)-.06*scuffle*tussle+face.yaw,
      .015*breath+.055*flinch);
    local(jaw,face.jaw);
    for (const {side,arm,leg,fingers,hand,fromRest,spread,thumb} of limbs) {
      const ankleX=side*(THREE.MathUtils.lerp(body.stance+leadBias,.201/seatedWidth,ride)+scuffle*.065);
      const ankleY=THREE.MathUtils.lerp(locomotion?.heelHeight??footHeight,.525,ride);
      const ankleZ=-ride*.246/seatedDepth+scuffle*.15*side+(.013+side*stanceDepth*leadingHand)*resting;
      solve(leg,ankleX,ankleY,ankleZ,side*(.08+.07*ride),0,-1);
      world(leg.c,-.08*ride,-side*(.055+resting*(stanceTurn-.055+.045*side*leadingHand)));
      const reachHeight=worldPositions[chest].y-joints[chest].y;
      const carryingBag=carrying>=(side<0?1:2);
      const width=body.handSpace;
      const reach=arm.lenA+arm.lenB;
      const easeHand=.021+.008*Math.sin(t*.84+side+phase)+.22*Math.max(0,width);
      const hangX=side*(.235+width+(carryingBag?.042:0)+(shape==='kitchen'?-.007:0));
      let tx=hangX,ty=shoulderHeight-reach+easeHand+reachHeight,tz=-.084;
      const active = side===leadingHand ? 1 : .20;
      const gesture = active*talk*(.07+.91*face.gesture);
      tx+=.013*shift;
      ty+=.011*resting*side*shift;
      tz+=resting*(side*.028*shift+.013*Math.sin(t*1.66+phase))-(carryingBag?.033:0);
      tx+=side*(gesture*(.055+.045*speech)+.075*argue+.07*scuffle+.075*flinch);
      ty+=gesture*(.25+.045*speech)+argue*(.23+.065*side*speech)
        +scuffle*(.29+.065*side*tussle)+.25*flinch;
      tz-=gesture*(.14+.035*speech)+argue*(.14+.075*side*speech)
        +scuffle*(.15+.145*side*tussle)+.10*flinch;
      // Target the wrist behind the end of the handle, leaving room for the palm and knuckles.
      tx=THREE.MathUtils.lerp(tx,(side*.30*barCos+.077*barSin)/seatedWidth,ride);
      ty=THREE.MathUtils.lerp(ty,1.201,ride);
      tz=THREE.MathUtils.lerp(tz,(-.51+.077*barCos*seatedDepth-side*.30*barSin)/seatedDepth,ride);
      solve(arm,tx,ty,tz,side*(.39+.43*ride+.35*gesture+5.2*Math.max(0,width)),-.25,1);
      // The thumb direction and wrist axis fix palm orientation independently.
      // The palm faces the leg at rest and covers the handlebar when seated.
      handLength.set(side*(-.041-.16*gesture),-.985+.79*gesture+.73*argue+.69*scuffle,
        -.212-.72*gesture-.68*argue-.65*scuffle);
      radialDirection.set(side*(.115-.5*gesture-.35*argue+.12*shift*side),.07+.45*gesture,-1+.47*gesture);
      handLength.lerp(desired.set(side*.04*barCos-barSin,-.23,-barCos-side*.04*barSin),ride).normalize();
      radialDirection.lerp(desired.set(-side*barCos-.04*barSin,.10,side*barSin-.04*barCos),ride);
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
          if(i===0&&!holdingBag)fingerRotation.slerp(thumb[segment],1-Math.min(1,ride+gesture+.7*argue+scuffle+runGrip));
          bones[bone].quaternion.copy(fingerRotation);
        });
      });
    }
    locomotion?.apply(t,{motion,intensity,speed,carrying,floorAt});
    if (!seated && (fight || fightMotion?.active)) {
      fightMotion ??= newFightLayer();
      fightMotion.apply(t,dt,fight,locomotion.weight,floorAt);
    }
    secondaryMotion?.update(t,seated ? speed : undefined,
      fight?.action==='down' ? group.matrixWorld.elements[13] : undefined);
  }
  update(0);
  let released=false;
  function dispose() {
    if(released)return;
    released=true;
    group.removeFromParent();
    skeleton.dispose();
    wardrobe?.dispose();
    portrait?.dispose();
    // Secondary surfaces own dynamic coordinates but share the bind-pose
    // indices, UVs and weights with the next instance on the same skeleton.
    group.traverse(node=>{
      const geometry=node.geometry;
      if(geometry?.attributes.position?.usage!==THREE.DynamicDrawUsage)return;
      geometry.setIndex(null);
      for (const [key,attribute] of Object.entries(geometry.attributes))
        if(attribute.usage!==THREE.DynamicDrawUsage)geometry.deleteAttribute(key);
      geometry.dispose();
    });
  }
  return { group, update, locomotion, secondaryMotion, wardrobe, sculpt, dispose,measurements:body?.measurements };
}
