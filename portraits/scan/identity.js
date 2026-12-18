import * as T from 'three';
import {grid,displacement} from './registration.js';
import {guestFace,localRider,personalFace,faceCount,isImported} from '../local.js';

const key='qinghe.photo-fit.1';
const blank=()=>({scans:Array(faceCount).fill(null),team:[null,null]});
let current=blank(),creator;
export function scanFor(profile) {
  if(isImported(profile?.face))return current.scans[profile.face-guestFace]??creator;
  return profile?.face===personalFace?creator:null;
}
function instance(field,skin,lids=[0,0,0]) {
  const texture=typeof document==='undefined'?null:new T.TextureLoader().load(skin);
  if(texture){
    texture.anisotropy=8;
    texture.colorSpace=T.SRGBColorSpace;
    texture.name='portrait-capture';
  }
  return {field,skin,lids,texture,geometries:new Map()};
}
function unpack(raw){
  if(typeof raw?.skin!=='string'||!/^data:image\/webp;base64,UklGR/.test(raw.skin)||raw.skin.length>3600000||
    typeof raw.field!=='string'||raw.field.length>60000)return null;
  const field=new Int16Array(Uint8Array.from(atob(raw.field),v=>v.charCodeAt(0)).buffer);
  if(field.length!==grid.cols*grid.rows*3||field.some(v=>Math.abs(v)>400))return null;
  const lids=raw.lids;
  return instance(field,raw.skin,Array.isArray(lids)&&lids.length===3&&lids.every(v=>Number.isFinite(v)&&Math.abs(v)<.31)?lids:undefined);
}
export function packScan(scan){
  return {skin:scan.skin,lids:scan.lids,field:btoa(String.fromCharCode(...new Uint8Array(scan.field.buffer)))};
}
if(localRider.scan)creator=unpack(localRider.scan);
export function readLibrary(data){
  const result=blank();
  if(!Array.isArray(data?.scans))return result;
  for(let i=0;i<faceCount;i++){
    try{result.scans[i]=unpack(data.scans[i]);}catch{result.scans[i]=null;}
  }
  for(let i=0;i<2;i++){
    const n=data.team?.[i];
    if(Number.isInteger(n)&&result.scans[n]&&!result.team.includes(n))result.team[i]=n;
  }
  return result;
}
if(typeof window!=='undefined'){
  try{current=readLibrary(JSON.parse(localStorage.getItem(key)));}catch{current=blank();}
}
export function guest(){return current;}
export function previewScan(next){current=next;}
export function persistScan(){
  try{
    if(current.scans.some(Boolean))localStorage.setItem(key,JSON.stringify({
      scans:current.scans.map(scan=>scan?packScan(scan):null),team:current.team}));
    else localStorage.removeItem(key);
    return true;
  }catch{return false;}
}
export function release(scan){
  if(!scan||scan===creator||current.scans.includes(scan))return;
  scan.texture?.dispose();
  for(const geo of scan.geometries.values())geo.dispose();
  scan.geometries.clear();
}
function eyelid(scan,x,y,z){
  const u=Math.abs(x)-.03175,v=y-1.616;
  const [length,opening,tilt]=scan.lids;
  const f=Math.exp(-(u*u/.000392+v*v/.000138))*T.MathUtils.smoothstep(-z,.115,.139);
  return [Math.sign(x)*f*u*length,f*(v*opening+u*tilt)];
}
export function fitShape(source,scan,name){
  if(scan.geometries.has(source))return scan.geometries.get(source);
  const geo=source.clone(),p=geo.attributes.position;
  const v=new T.Vector3();
  const mobile=geo.morphAttributes.position?.filter(attr=>['blink','browLift','smile','speech','roundedMouth','tense'].includes(attr.name))??[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y<1.47||z>-.025)continue;
    const [dx,dy,dz]=displacement(scan.field,x,y,z);
    const [ex,ey]=name==='eyes'?[0,0]:eyelid(scan,x,y,z);
    p.setXYZ(i,x+dx+ex,y+dy+ey,z+dz);
    for(const morph of mobile){
      const a=morph.getX(i),b=morph.getY(i),c=morph.getZ(i);
      if(!(a||b||c))continue;
      const [nx,ny,nz]=displacement(scan.field,x+a,y+b,z+c);
      const [fx,fy]=eyelid(scan,x+a,y+b,z+c);
      morph.setXYZ(i,a+nx-dx+fx-ex,b+ny-dy+fy-ey,c+nz-dz);
    }
  }
  if(name==='skin'){
    geo.computeVertexNormals();
    const n=geo.attributes.normal,rest=source.attributes.normal;
    for(let i=0;i<n.count;i++){
      v.fromBufferAttribute(rest,i);
      const x=n.getX(i),y=n.getY(i),z=n.getZ(i);
      const w=T.MathUtils.smoothstep(v.x*x+v.y*y+v.z*z,.63,.98)*.77;
      n.setXYZ(i,v.x*(1-w)+x*w,v.y*(1-w)+y*w,v.z*(1-w)+z*w);
    }
    geo.normalizeNormals();
  }
  // Keep this reference non-enumerable, outside serializable mesh metadata.
  if(name==='skin')Object.defineProperty(geo.userData,'captureBase',{value:source});
  scan.geometries.set(source,geo);
  return geo;
}
export {instance as createScan};
