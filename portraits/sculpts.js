import {Float32BufferAttribute} from 'three';
import atlas from './features.json' with { type:'json' };

export const unpack=(raw,Type)=>new Type(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)).buffer);

// Apply the same subdivision as the base surface. Keeping the morph data on
// three shared geometries also lets the GPU reuse it across a whole street.
export function identityTargets(origin,count) {
  const definition=atlas.sculpts[Math.round(origin[1]*100000)];
  if(!definition)return [];
  return Object.entries(definition).map(([key,part])=>{
    const ids=unpack(part.vertex,Uint16Array), values=unpack(part.delta,Int16Array);
    const offsets=new Float32Array(count*3);
    for(let k=0;k<ids.length;k++)for(let c=0;c<3;c++) offsets[ids[k]*3+c]=values[k*3+c]/10000;
    const attr=new Float32BufferAttribute(offsets,3);
    attr.name=key;
    return attr;
  });
}
