import {localRider,personalFace,personalHair,cardigan,guestFace,isImported,faceCount} from './portraits/local.js';
import {guest} from './portraits/scan/identity.js';

// One key per resident, stable across visibility changes, cutscenes and visits.
// Independent deterministic draws avoid locking hair, age and clothing to the
// same small set of combinations just because the character uses a given rig.
export const helmets=[0xf8a22b,0xdee5e5,0xb14430,0x197275,0x2e3542,0x477da8,0xd9bb78,0x9674a0];
export const dyes=[
  0xece5d6,0xc7bba6,0x9f784f,0x524539,0x282c33,0x363f57,0x355578,0x779bbb,
  0x326966,0x70866d,0xa5c3b1,0xcaa150,0xd46f42,0x983e3c,0xba8284,0x9784a2,
];
export const soles=[0xe7e5dc,0x3c4349,0x27314a,0xa77353,0xa34738,0x668675,0x8e8379,0xd1ae70];
export const defaultLook=Object.freeze({
  heightCm:175,weightKg:70,
  face:2,hair:1,hairTone:0,accessory:0,beard:0,build:1,
  style:-1,bottom:0,pattern:0,shirt:0x326966,pants:0x363f57,accent:0xff7028,shoe:0x3c4349,helmet:0,
  noHelmet:true,skin:0xe6b99a,
  mandible:0,fullness:0,alae:0,lipBow:0,nasalBridge:0,contour:0,
});
export const bodyLimits=Object.freeze({heightCm:{min:150,max:200},weightKg:{min:43,max:130}});
export const sculptKeys=['mandible','fullness','alae','lipBow','nasalBridge','contour'];
const limits={face:guestFace+faceCount-1,hair:personalHair,
  hairTone:7,accessory:5,beard:3,build:4,style:localRider?cardigan:11,bottom:5,pattern:7,
  shirt:0xffffff,pants:0xffffff,accent:0xffffff,shoe:0xffffff,skin:0xffffff,helmet:helmets.length-1};
export function sanitizeLook(look) {
  const p={...defaultLook};
  for(const key in limits) {
    const v=look?.[key];
    if(Number.isInteger(v) && v>=(key==='style'?-1:0) && v<=limits[key])p[key]=v;
  }
  for(const key of sculptKeys) if(Number.isFinite(look?.[key]))p[key]=Math.min(100,Math.max(-100,Math.round(look[key])));
  for(const [key,{min,max}] of Object.entries(bodyLimits)) {
    if(Number.isFinite(look?.[key]))p[key]=Math.max(min,Math.min(max,Math.round(look[key])));
  }
  if(typeof look?.noHelmet==='boolean')p.noHelmet=look.noHelmet;
  if(isImported(p.face)&&!guest().scans[p.face-guestFace])p.face=personalFace;
  return p;
}
export const casualLook=localRider ? Object.freeze(sanitizeLook({
  ...localRider.look,face:personalFace,hair:personalHair,style:cardigan,
})) : null;
export const personalLook=casualLook ? Object.freeze({...casualLook,style:-1,shirt:defaultLook.shirt,
  pants:defaultLook.pants,shoe:defaultLook.shoe,accent:defaultLook.accent,helmet:defaultLook.helmet}) : null;
export const workLook=personalLook??defaultLook;
export function appearanceStore(storage) {
  const key='alley.courier.look.v1';
  const read=()=>{try{return JSON.parse(storage().getItem(key))??{};}catch{return {};}};
  const saved=read();
  const current=sanitizeLook(saved.current??personalLook);
  const slots=Array.from({length:3},(_,i)=>saved.slots?.[i]?sanitizeLook(saved.slots[i]):null);
  function write(){
    try {storage().setItem(key,JSON.stringify({current,slots}));return true;} catch {return false;}
  }
  return {current,slots,apply(look){Object.assign(current,sanitizeLook(look));return write();},
    save(index,look){
      if(!Number.isInteger(index)||index<0||index>=slots.length)return false;
      slots[index]=sanitizeLook(look);
      return write();
    }};
}

function hash(value) {
  let n=2166136261;
  for(const c of value)n=Math.imul(n^c.charCodeAt(0),16777619);
  return n>>>0;
}
function sampler(key) {
  let n=hash(key);
  return max=>{
    n=(n+0x6d2b79f5)|0;
    let t=Math.imul(n^n>>>15,1|n);
    t^=t+Math.imul(t^t>>>7,61|t);
    return Math.floor(((t^t>>>14)>>>0)/4294967296*max);
  };
}
const uniforms={
  guard:[0x475c6b,0x343e59,0x426174,0x405851,0x777663],
  clerk:[0xa74638,0x956234,0x306857,0x497286,0x753349],
  rider:[0x0e6f8c,0xb04339,0x77599d],
};
const fits={
  commuter:[0,3,3,6,9,10,11], runner:[4,5,7,7,2], student:[2,1,7,4,6,9],
  shopper:[0,1,4,6,9,10,11], worker:[8,8,5,0,6], neighbour:[11,9,0,8,4,10],
  tourist:[4,1,5,6,2,8], coffee:[1,3,9,6,11], driver:[0,3,4,6,8,9,11],
};
export const complexions=[0xe6b99a,0xcc9675,0xebc3a0,0xc78c6a,0xb88363,0xe0af92,0xd6a37b,0xf2cba9,0xb97a54];
const hairOptions=[[0,1,1,2,3,6,5,7],[0,1,2,2,3,6,7],[0,3,4,4,5,5,6,7,1]];
const hairShades=[0x251e1d,0x41342b,0x694333,0x753728,0xb78d52,0x25374b,0x8f8981,0xc4c0b8];
const accents=[0xf6e5ca,0xd8ad62,0x272f37,0xb55d43,0x517f82,0xf2f5ed,0x7593bd,0xa75d72];
const trousers=[0x26354a,0x4f6d89,0x27292f,0x475464,0x847461,0xb3a28b,0x40534b,0x4b3840,0x58585c,0x343c40];
const tops=[...dyes,0x90bcbc,0xf2c488,0x576378,0x4f7165,0xc66035,0x3c303f,0x99aa70,
  0x825043,0x943447,0x3b5259,0x877259,0x7f98a7,0xbda982,0xc9b4be,0xc6d2db,0x303840];
export function personFor(key,activity='pedestrian',attempt=0) {
  const next=sampler(key+'#'+attempt);
  const pick=a=>a[next(a.length)];
  const shape=pick([0,1,2,0,1,2,2]);
  // Low digits still select the reference rig. Identity never wraps at 97.
  const variant=next(10000)*3+shape;
  const worker=activity==='worker', grey=shape===1&&next(3)===0;
  const uniform=uniforms[activity];
  const shirt=uniform?pick(uniform):pick(tops);
  const pants=uniform?pick(trousers.slice(0,4)):pick(trousers);
  const fit=next(6)>0?fits[activity]:null;
  const profile={
    face:grey?pick([14,15,20,21,22,23]):next(24),build:next(5),hair:worker?1:pick(hairOptions[shape]),
    hairTone:grey?6+next(2):pick([0,0,0,1,1,1,1,2,2,3,4,5]),
    accessory:pick([0,0,0,0,1,2,3,4,5]),beard:shape===2?0:pick([0,0,0,0,1,1,2,3]),
    style:uniform?-1:fit?pick(fit):next(12),pattern:next(8),shirt,pants,accent:pick(accents),shoe:pick(soles),
    helmet:next(helmets.length),noHelmet:false,
  };
  if(activity==='rider')profile.accent=pick([0xff7028,0xffca20,0xe7ece0,0xf7af45]);
  if(profile.shirt===profile.accent)profile.accent=0xfcdf90;
  if(activity==='clerk'){profile.hair=0;profile.beard=0;}
  const base=[1.75,1.734,1.614][shape];
  const palette={shirt,pants,skin:pick(complexions),height:base+(.005*(next(32)-14)),hair:hairShades[profile.hairTone],shoe:profile.shoe};
  profile.skin=palette.skin;
  profile.bottom=activity==='runner'?3:activity==='worker'?4:pick([0,0,1,1,2,3,4,5]);
  for (const key of sculptKeys)profile[key]=next(85)-42;
  // Keep the physical profile on its own random stream. Revisiting a street
  // never changes the walker's outfit or face when body ranges are refined.
  const sample=sampler(key+'@body'+attempt);
  const spread=()=>((sample(101)+sample(101)+sample(101)+sample(101))-200)/55;
  const baseHeight=activity==='clerk'?162:uniform?174:[175,171,163][shape];
  const cm=Math.max(151,Math.min(198,Math.round(baseHeight+spread()*7)));
  const bmi=22.5+spread()*3.15+[-2,0,1,5,3][profile.build]+(activity==='runner'?-2:0);
  profile.heightCm=cm;
  profile.weightKg=Math.min(128,Math.max(43,Math.round(Math.max(17.25,bmi)*cm*cm/1e4)));
  palette.height=cm/100;
  return {variant,profile,palette};
}

export function appearanceKey({profile:p,variant}) {
  return [variant%3,p.face,p.hair,p.hairTone,p.beard,p.accessory,p.style,p.bottom,p.pattern,p.shirt,p.pants,p.shoe,p.heightCm,p.weightKg,p.build].join('.');
}

// Pick among seeded alternatives only at spawn, never as a player turns
// the camera. Prefer different silhouettes and colours among neighbours.
export function createCasting(district) {
  const all=new Map(),looks=new Set(),cells=new Map();
  const cell=(x,z)=>Math.floor(x/14)+','+Math.floor(z/14);
  function choose(id,activity,position) {
    if(all.has(id))return all.get(id);
    const {x,z}=position;
    const nearby=[];
    for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++)
      for (const other of cells.get(cell(x+u*14,z+v*14))??[]) {
        const d=Math.hypot(other.x-x,other.z-z);
        if(d<=14)nearby.push({other,d});
      }
    let selected,best=Infinity;
    for(let i=0;i<32;i++){
      const candidate=personFor(district+'/'+id,activity,i);
      const p=candidate.profile, shape=candidate.variant%3;
      if(looks.has(appearanceKey(candidate)))continue;
      let penalty=0;
      for(const {other,d} of nearby) {
        const q=other.profile,same=other.variant%3===shape;
        penalty+=(1-d/15)*(
          (same&&p.face===q.face?30:0)+(same&&p.hair===q.hair?9:0)+
          (p.shirt===q.shirt?17:0)+(p.style===q.style?8:0)+(same?1:0)+
          (p.hair===q.hair?1:0)+(p.pants===q.pants?.65:0)
        );
      }
      if(penalty<best) {selected=candidate;best=penalty;}
      if(best===0)break;
    }
    const result=selected??personFor(district+'/'+id,activity,32);
    all.set(id,result);
    looks.add(appearanceKey(result));
    const tile=cell(x,z);
    if(!cells.has(tile))cells.set(tile,[]);
    cells.get(tile).push({...result,x,z});
    return result;
  }
  function stats() {
    const list=Array.from(all.values());
    const count=field=>new Set(list.map(a=>a.profile[field])).size;
    return {residents:list.length,distinct:looks.size,faces:count('face'),hair:count('hair'),
      styles:count('style'),tops:count('shirt'),pants:count('pants')};
  }
  return {choose,stats};
}
