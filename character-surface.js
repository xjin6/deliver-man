import * as THREE from 'three';
import { identityTargets } from './portraits/sculpts.js';

// Refine the head and its neighbouring neck, eyelid and mouth islands. The projected edge point uses both
// endpoint tangents and all adjacent triangles reuse the same midpoints.
// Original UV seams and joint weights stay distinct where required.
export function portraitSurface(source, origin) {
  const { position:p, normal:n, uv, skinWeight:weights, skinIndex:joints }=source.attributes;
  const positions=Array.from(p.array), normals=[], coords=[], colors=[];
  const morphs=[...source.morphAttributes.position, ...identityTargets(origin,p.count)];
  const blends=morphs.map(attr=>Array.from(attr.array));
  const ids=Array.from(joints.array), influences=Array.from(weights.array, x=>x/255);
  const edges=new Map(), indices=[], portrait=new Uint8Array(p.count);
  for (let i=0;i<p.count;i++) {
    const u=uv.getX(i), v=uv.getY(i), row=(1-v)*1536;
    const head=u*1536>=976 && row>272 && row<1320 && p.getY(i)>1.35;
    // Refine both sides of UV seams. Subdividing just the colour island
    // would open small cracks where the neck bends away from the jaw.
    portrait[i]=Number(p.getY(i)>1.31);
    if (head) coords.push((u*1536-976)*1.95/2048,1-(row-272)*2044/(1048*2048));
    else coords.push((1104+u*944)/2048,1-(1-v)*944/2048);
    normals.push(n.getX(i),n.getY(i),n.getZ(i));
    const height=1536*u-1110;
    const hairline=head ? .49*(1-THREE.MathUtils.smoothstep(height,72,157)) : 0;
    colors.push(1-hairline,1-hairline,1-hairline);
  }
  const a=new THREE.Vector3(), b=new THREE.Vector3(), na=new THREE.Vector3(), nb=new THREE.Vector3();
  const tangent=new THREE.Vector3();
  function middle(i,j) {
    const key=Math.min(i,j)*p.count+Math.max(i,j);
    if (edges.has(key)) return edges.get(key);
    const index=positions.length/3;
    edges.set(key,index);
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,j);
    na.fromBufferAttribute(n,i).normalize(); nb.fromBufferAttribute(n,j).normalize();
    tangent.subVectors(b,a);
    // Limit displacement along sharp seams such as lip corners and nostrils.
    const gain=.125*THREE.MathUtils.smoothstep(na.dot(nb),.45,.96);
    a.lerp(b,.5).addScaledVector(na,-gain*tangent.dot(na)).addScaledVector(nb,gain*tangent.dot(nb));
    a.toArray(positions,positions.length);
    na.add(nb).normalize().toArray(normals,normals.length);
    for (let k=0;k<2;k++) coords.push((coords[i*2+k]+coords[j*2+k])*.5);
    for (let k=0;k<3;k++) {
      colors.push((colors[i*3+k]+colors[j*3+k])*.5);
      for (const blend of blends) blend.push((blend[i*3+k]+blend[j*3+k])*.5);
    }
    const totals=new Map();
    for (const v of [i,j]) for(let k=0;k<4;k++) {
      const joint=ids[v*4+k], w=influences[v*4+k];
      if (w>0) totals.set(joint,(totals.get(joint)??0)+w);
    }
    const top=[...totals].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=top.reduce((s,pair)=>s+pair[1],0);
    for (let k=0;k<4;k++) {
      ids.push(top[k]?.[0]??0);
      influences.push(top[k] ? top[k][1]/sum : 0);
    }
    return index;
  }
  for (let i=0;i<source.index.count;i+=3) {
    const x=source.index.getX(i), y=source.index.getX(i+1), z=source.index.getX(i+2);
    if (!portrait[x]) {indices.push(x,y,z);continue;}
    const xy=middle(x,y), yz=middle(y,z), zx=middle(z,x);
    indices.push(x,xy,zx, xy,y,yz, zx,yz,z, xy,yz,zx);
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
  geo.setAttribute('skinIndex',new THREE.Uint8BufferAttribute(ids,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(influences,4));
  geo.morphTargetsRelative=true;
  geo.morphAttributes.position=blends.map((values,i)=>{
    const attr=new THREE.Float32BufferAttribute(values,3);
    attr.name=morphs[i].name;
    return attr;
  });
  // Two additional independent sculpt channels. Keep the eye socket,
  // bite and outer ears fixed so lashes, teeth and eyewear still fit.
  const jaw=new THREE.Float32BufferAttribute(new Float32Array(positions.length),3);
  const nose=new THREE.Float32BufferAttribute(new Float32Array(positions.length),3);
  jaw.name='mandible';
  nose.name='nasalBridge';
  const bell=t=>Math.exp(-t*t);
  for(let i=0;i<positions.length/3;i++){
    const x=positions[i*3], y=positions[i*3+1]-origin[1], z=positions[i*3+2]-origin[2];
    if (Math.abs(x)>.092 || z>-.01 || y<-.105 || y>.076) continue;
    const cheek=bell((Math.abs(x)-.049)/.028)*bell((y+.038)/.033)
      *THREE.MathUtils.smoothstep(-z,.01,.045);
    const chin=bell(x/.036)*bell((y+.060)/.018);
    const bridge=bell(x/.0105)*bell((y-.018)/.022)*THREE.MathUtils.smoothstep(-z,.087,.11);
    jaw.setXYZ(i,Math.sign(x)*.010*cheek,-.005*cheek-.003*chin,-.006*chin);
    nose.setXYZ(i,x*.21*bridge,.0023*bridge,-.006*bridge);
  }
  geo.morphAttributes.position.push(jaw,nose);
  return geo;
}

// All commuters sharing a body type reuse positions and bone buffers. Only
// the dye for each fabric section varies, keeping a single skinned draw.
const clothing=new WeakMap();
export function streetwear(source, shape, palette) {
  if (!clothing.has(source)) clothing.set(source,new Map());
  const key=palette.shirt+'-'+palette.pants;
  const variants=clothing.get(source);
  if (variants.has(key)) return variants.get(key);
  const geo=new THREE.BufferGeometry();
  for (const [name,attr] of Object.entries(source.attributes)) geo.setAttribute(name,attr);
  geo.setIndex(source.index);
  const {position,uv}=geo.attributes;
  const shirt=new THREE.Color(palette.shirt).multiplyScalar(1.36);
  const pants=new THREE.Color(palette.pants).multiplyScalar(1.64);
  const colors=new THREE.Float32BufferAttribute(new Float32Array(position.count*3),3);
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i), v=uv.getY(i), y=position.getY(i);
    const trousers=shape==='kitchen' ? v<.642 || (y<1.23 && v<.78) :
      shape==='courier' ? u<.59 && v<.44 : y<1.005 && v>.41;
    const c=trousers ? pants : shirt;
    colors.setXYZ(i,c.r,c.g,c.b);
  }
  geo.setAttribute('color',colors);
  variants.set(key,geo);
  return geo;
}
