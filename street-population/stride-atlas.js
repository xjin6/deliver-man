import * as THREE from 'three';
import { createCharacter } from '../character-model.js';
import { civilianPalette } from '../character-persona.js';

const templates = new Map();
const steps = 12;
const cloth = new THREE.MeshStandardMaterial({
  vertexColors:true, side:THREE.DoubleSide, roughness:.91, metalness:0,
});
// Each of the three instanced layers carries its own secondary colour and
// cut. Work in the rest-space coordinates so patterns remain stitched to
// clothes during GPU animation rather than sliding as arms move.
cloth.onBeforeCompile=shader=>{
  shader.vertexShader=`
    attribute vec3 trim;
    attribute vec3 outfit;
    attribute float section;
    varying vec3 tailoring;
    varying vec3 trimDye;
    varying vec3 rest;
  `+shader.vertexShader.replace('#include <morphtarget_vertex>',`
    #include <morphtarget_vertex>
    rest=position;
    trimDye=trim;
    tailoring=outfit;
    if(section>1.5) vColor.rgb=trim;
    else if(section>.5) vColor.rgb=outfit;
    if(outfit.x>=1. && (outfit.x==3. || outfit.x==6. || outfit.x==11.)){
      float mask=1.-smoothstep(.17,.25,abs(position.x));
      transformed.x*=1.+mask*.065;
      transformed.z*=1.+mask*.19;
    }
  `);
  shader.fragmentShader=`
    varying vec3 tailoring;
    varying vec3 trimDye;
    varying vec3 rest;
  `+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    if (tailoring.x>=1.) {
      float cut=tailoring.x;
      vec2 uv=rest.xy;
      float stripe=1.-smoothstep(.006,.006+max(.002,fwidth(uv.y)),abs(fract(uv.y*10.)-.5)*.1);
      float check=1.-smoothstep(.005,.005+max(.002,fwidth(uv.x)),abs(fract(uv.x*8.)-.5)*.125);
      float seam=1.-smoothstep(.009,.024,abs(uv.x));
      float wear=1.-smoothstep(.014,.063,fwidth(uv.y));
      float dye=0.;
      if(cut==1.)dye=.45*max(stripe,check);
      if(cut==2.)dye=.88*smoothstep(.18,.25,abs(uv.x));
      if(cut==4.)dye=1.-smoothstep(.022,.042,abs(uv.x)+max(0.,1.38-uv.y)*.35);
      if(cut==6.)dye=1.-smoothstep(.05,.085,abs(uv.y-1.32));
      if(cut==8.)dye=.8*smoothstep(.15,.21,abs(uv.x));
      if(cut==9.)dye=.83*step(.18,abs(uv.x));
      if(cut==10.)dye=.38*stripe;
      if(cut==11.||cut==12.||cut==7.)dye=.57*seam;
      if(tailoring.y==1.)dye=max(dye,.35*stripe);
      diffuseColor.rgb=mix(diffuseColor.rgb,trimDye,dye*wear);
    }
  `);
};
const v = new THREE.Vector3();
const color = new THREE.Color();
const matrix = new THREE.Matrix4();

// Collapse a dressed source rig in bind space. Every pose reuses the same
// representatives, so a moving knee cannot change topology during a step.
// Maintain a single seam across the waist even though the colours differ.
function decimate(actor) {
  const channels = ['skin','shirt','pants'].map(name=>({name, vertices:[], triangles:[], colors:[], sections:[]}));
  for (const [part,cell,tint] of [
    ['clothes', .047, 0xffffff], ['skin', .032, 0xffffff], ['shoes', .038, 0x363d49],
    ['hair', .026, 0x312e34], ['brows',.01,0x3c3231], ['eyes',.018,0x382d29],
  ]) {
    const mesh = actor.group.getObjectByName('civilian-'+part);
    if (!mesh?.isSkinnedMesh) continue;
    const { attributes:{position}, index } = mesh.geometry;
    const buckets = new Map(), mapping=[];
    for (let i=0;i<position.count;i++) {
      v.fromBufferAttribute(position,i);
      const size = part==='skin' && v.y>1.38 ? .021 : cell;
      const x = Math.round(v.x/size), y = Math.round(v.y/size), z = Math.round(v.z/size);
      const id = ((x+64)*256 + y)*256 + z;
      if (!buckets.has(id)) buckets.set(id,i);
      mapping[i]=buckets.get(id);
    }
    const slots=channels.map(()=>new Map());
    const waist = actor.group.getObjectByName('root').position.y + .095;
    for(let i=0;i<index.count;i+=3) {
      const a=mapping[index.getX(i)], b=mapping[index.getX(i+1)], c=mapping[index.getX(i+2)];
      if (a===b || b===c || c===a) continue;
      const y=(position.getY(a)+position.getY(b)+position.getY(c))/3;
      const layer = part==='clothes' ? (y>waist ? 1 : 2) : 0;
      const table=slots[layer], channel=channels[layer];
      for (const source of [a,b,c]) {
        if (!table.has(source)) {
          table.set(source,channel.vertices.length);
          channel.vertices.push({mesh,source});
          channel.sections.push(part==='hair'?2:part==='shoes'?1:0);
          const py=position.getY(source);
          const occlusion=part==='clothes' ? .8 + .16*Math.cos(12*py) : 1;
          color.set(tint).multiplyScalar(occlusion).toArray(channel.colors,channel.colors.length);
        }
        channel.triangles.push(table.get(source));
      }
    }
  }
  return channels;
}

function frameFor(channel) {
  const frame = new THREE.BufferGeometry();
  const positions = new Float32Array(channel.vertices.length*3);
  let i=0;
  for (const {mesh,source} of channel.vertices) {
    v.fromBufferAttribute(mesh.geometry.attributes.position,source);
    mesh.applyBoneTransform(source,v);
    v.applyMatrix4(mesh.matrixWorld).toArray(positions,i);
    i+=3;
  }
  frame.setAttribute('position',new THREE.BufferAttribute(positions,3));
  frame.setIndex(channel.triangles);
  frame.computeVertexNormals();
  return frame;
}

// Sample the same CMU gait as the full rig, once per body type. The distant
// crowd interpolates two adjacent frames on the GPU instead of running one
// full skinning solver and submitting every shoe, eye and garment separately.
function template(variant) {
  if (templates.has(variant)) return templates.get(variant);
  const actor=createCharacter({role:'civilian',variant});
  const channels=decimate(actor);
  const anchors = ['finger3-1.L','spine01','head'].map(name=>actor.group.getObjectByName(name));
  const sockets=[];
  function capture() {
    actor.group.updateMatrixWorld(true);
    sockets.push(anchors.map(bone=>new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld)));
    for(const channel of channels) {
      const frame=frameFor(channel);
      if (!channel.geometry) {
        frame.setAttribute('color',new THREE.Float32BufferAttribute(channel.colors,3));
        frame.setAttribute('section',new THREE.Float32BufferAttribute(channel.sections,1));
        frame.morphAttributes={position:[],normal:[]};
        channel.geometry=frame;
      } else {
        channel.geometry.morphAttributes.position.push(frame.attributes.position);
        channel.geometry.morphAttributes.normal.push(frame.attributes.normal);
      }
    }
  }
  actor.update(0,{motion:'idle'});
  capture();
  actor.update(1,{motion:'talk'});
  capture();
  let t=2;
  const walk=()=>actor.update(t,{motion:'walk',speed:1.4});
  for(let i=0;i<20;i++) { t+=1/20; walk(); }
  const at=actor.locomotion.phase;
  t+=.05;
  walk();
  const period=.05/((actor.locomotion.phase-at+1)%1);
  for(let i=0;i<steps;i++) {
    t+=period/steps;
    walk();
    capture();
  }
  const data={sockets,height:civilianPalette(variant).height,period,
    meshes:channels.map(({geometry,name})=>({geometry,name}))};
  templates.set(variant,data);
  return data;
}

export function createStrideAtlas(root,capacity) {
  const bodies=new Map();
  const pose={ morphTargetInfluences:new Float32Array(steps+1) };
  const weights=pose.morphTargetInfluences;
  function bodyFor(shape) {
    if (!bodies.has(shape)) {
      const body=template(shape);
      const layers=body.meshes.map(({geometry,name})=>{
        const instance=new THREE.BufferGeometry();
        instance.setIndex(geometry.index);
        for(const [key,value] of Object.entries(geometry.attributes))instance.setAttribute(key,value);
        instance.morphAttributes=geometry.morphAttributes;
        const stream=()=>new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
        const trim=stream(),outfit=stream();
        instance.setAttribute('trim',trim);
        instance.setAttribute('outfit',outfit);
        const mesh=new THREE.InstancedMesh(instance,cloth,capacity);
        mesh.name='street-'+shape+'-'+name;
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.frustumCulled=false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setMorphAt(0,pose);
        mesh.setColorAt(0,color.set(0xffffff));
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        root.add(mesh);
        return {mesh,name,trim,outfit};
      });
      bodies.set(shape,{...body,layers,count:0});
    }
    return bodies.get(shape);
  }
  function begin() {
    for(const body of bodies.values()) body.count=0;
  }
  function draw(walker,time) {
    const {variant,palette,group,sockets,profile}=walker;
    const body=bodyFor(variant%3);
    const slot=body.count++;
    const scale=palette.height/body.height;
    const breadth=[.905,1,1.083,1.15,1.168][profile.build];
    const depth=[.88,1,1.049,1.21,1.11][profile.build];
    matrix.makeRotationY(group.rotation.y).scale(v.set(breadth*scale,scale,depth*scale)).setPosition(group.position);
    const phase=(walker.travelled/(1.4*body.period*scale)+walker.phase)%1*steps;
    const i=Math.floor(phase), frac=phase-i;
    const left=i+1, right=(i+1)%steps+1;
    const talk=walker.speaking ? .6+.35*Math.sin(5*time+walker.seed) : 0;
    weights.fill(0);
    weights[0]=talk*(1-walker.stride);
    weights[left]=(1-frac)*walker.stride;
    weights[right]=frac*walker.stride;
    for(const {mesh,name,trim,outfit} of body.layers) {
      mesh.setMatrixAt(slot,matrix);
      mesh.setColorAt(slot,color.set(palette[name]));
      color.set(name==='skin'?palette.hair:profile.accent);
      trim.setXYZ(slot,color.r,color.g,color.b);
      if(name==='shirt')outfit.setXYZ(slot,profile.style+1,profile.pattern,0);
      else if(name==='skin'){
        color.set(profile.shoe);
        outfit.setXYZ(slot,Math.min(.98,color.r),color.g,color.b);
      }
      mesh.setMorphAt(slot,pose);
    }
    for(let j=0;j<sockets.length;j++) {
      sockets[j].copy(body.sockets[0][j]).lerp(body.sockets[1][j],talk);
      v.lerpVectors(body.sockets[left+1][j],body.sockets[right+1][j],frac);
      sockets[j].lerp(v,walker.stride).multiplyScalar(scale);
      sockets[j].x*=breadth;sockets[j].z*=depth;
    }
  }
  function end() {
    for(const body of bodies.values()) for(const {mesh,trim,outfit} of body.layers) {
      mesh.count=body.count;
      mesh.visible=body.count>0;
      if (!body.count) continue;
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=mesh.morphTexture.needsUpdate=true;
      for(const attr of [trim,outfit]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,body.count*3);attr.needsUpdate=true;
      }
    }
  }
  return { begin, draw, end };
}
