import * as T from 'three';

// Millimetres in the rest space of the three skinned body meshes.  These
// are *bind-pose* joint coordinates, independent of the actor's stature.
const origins = {
  courier: [1574.24,-43.70,43.5,32.3],
  security:[1560.82,-36.36,41.3,31.3],
  kitchen: [1471.87,-40.26,33.2,29.8],
};
const bell=(x,w)=>Math.exp(-(x*x)/(w*w));
const smooth=T.MathUtils.smoothstep;
const fitted=new WeakMap();
const dimensions=['eyeSpan','eyeSlant','eyeWidth','lowerFace','nasalTip','mouthLength'];

function sculpt(x,y,z,part,shape) {
  const female=shape==='kitchen';
  const [, ,cy,cx]=origins[shape];
  const a=Math.abs(x), sign=Math.sign(x), u=a-cx, v=y-cy;
  const eye=part==='eyes', lash=part==='lashes', front=smooth(-z,36,80);
  const ocular=eye||lash?1:bell(v,16)*bell(u,22)*front;
  const tissue=eye?0:ocular;
  // Widen the aperture around each canthus, leaving the eyeball spherical.
  // The same function is evaluated on rest/open and fully closed lids.
  const aperture=bell(u,16)*bell(v,10)*front;
  const cheek=bell(y+9,37)*bell(a-53,22)*smooth(-z,26,78);
  const jowl=bell(y+42,30)*bell(a-48,32)*smooth(-z,20,59);
  const lip=bell(y+31,18)*bell(x,30)*front;
  const jaw=bell(y+61,22)*bell(x,43)*front;
  const nose=bell(x,14)*bell(y+(female?4:1),16)*smooth(-z,85,106);
  const tip=bell(y+(female?3:0),10)*nose;
  const upper=bell(x,16)*bell(y-20,24)*front;
  const chin=smooth(-y,19,71)*smooth(y,-124,-81)*smooth(-z,0,65);
  const width=sign*(.46*cheek+1.17*jowl)+(eye?0:sign*u*.20*ocular);
  const vertical=(eye?0:.28*v*aperture-.087*u*tissue-.29*aperture)+3.36*lip+2.9*jaw;
  const volume=3.18*lip-1.69*jaw-2.64*tip-1.41*upper-.72*cheek;
  return {
    base:[x+width,y+vertical,z+volume],
    eyeSpan:[sign*tissue*2.5+(eye?sign*2.5:0),0,0],
    eyeSlant:[0,.154*u*tissue,0],
    eyeWidth:[.121*sign*u*tissue,.119*v*tissue,0],
    lowerFace:[sign*1.97*jowl,-3.4*chin-1.9*lip,1.34*chin],
    nasalTip:[x*nose*.125,1.47*tip,-2.67*nose],
    mouthLength:[x*lip*.133,1.01*lip,1.22*lip],
  };
}

// A neutral local coordinate on the exterior skin. Interpolated as a mesh
// attribute, so that skin marks and wrinkles travel with the eyelids, jaw,
// smile and head. Never sample the atlas in camera or screen coordinates.
function register(x,y,z,shape) {
  const female=shape==='kitchen', [, ,cy,cx]=origins[shape];
  const a=Math.abs(x), sign=Math.sign(x),v=y-cy;
  const lower=shape==='security'?2.7:female?1:0;
  const t=smooth(v,-68,-18);
  const eyebrow=bell(v-14,6)*bell(a-34,31);
  const nose=bell(x,19)*bell(y+(female?7:0),17);
  const skin=smooth(-z,31,70)*smooth(y,-84,-62)*(1-smooth(y,89,113));
  const dx=sign*((32.35-cx)*t*bell(a-32,23)+.13*Math.max(0,a-40));
  const dy=T.MathUtils.lerp(lower,43.5-cy,t)+.72*eyebrow-1.22*nose;
  return [(.5-(x+dx)/170),(y+dy+76)/200,skin];
}

export function fitResidentPart(source,name,shape) {
  if(!['skin','eyes','lashes','teeth','brows'].includes(name))return source;
  if(fitted.has(source))return fitted.get(source);
  const geo=new T.BufferGeometry(),[Y,Z]=origins[shape];
  for(const [key,attr] of Object.entries(source.attributes))geo.setAttribute(key,attr);
  geo.setIndex(source.index);
  const old=source.attributes.position,p=old.clone(),isSkin=name==='skin';
  const patch=isSkin?new T.Float32BufferAttribute(new Float32Array(p.count*3),3):null;
  const native=source.morphAttributes.position??[];
  const shapes=native.map(attr=>attr.clone());
  const add=dimensions.filter(k=>isSkin||(name==='eyes'?k==='eyeSpan':
    name==='teeth'?k==='lowerFace'||k==='mouthLength':k.startsWith('eye'))).map(key=>{
    const attr=new T.Float32BufferAttribute(new Float32Array(3*p.count),3);
    attr.name=key;return attr;
  });
  for(let i=0;i<p.count;i++){
    const x=old.getX(i)*1e3,y=old.getY(i)*1e3-Y,z=old.getZ(i)*1e3-Z;
    if(y< -125||z>0||Math.abs(x)>106)continue;
    const result=sculpt(x,y,z,name,shape),[a,b,c]=result.base;
    p.setXYZ(i,a*.001,(b+Y)*.001,(c+Z)*.001);
    if(patch)patch.setXYZ(i,...register(x,y,z,shape));
    for(const attr of add){
      const [dx,dy,dz]=result[attr.name];
      attr.setXYZ(i,dx*.001,dy*.001,dz*.001);
    }
    for(const attr of shapes) {
      const dx=attr.getX(i)*1e3,dy=attr.getY(i)*1e3,dz=attr.getZ(i)*1e3;
      if(!(dx||dy||dz))continue;
      const [u,v,w]=sculpt(x+dx,y+dy,z+dz,name,shape).base;
      // Large jaw or cheek presets used to accumulate into spikes. Keep
      // mouth, eyelid, brow and consonant performance at original strength.
      const k=['angular','soft','fullness','contour','taper','mandible'].includes(attr.name)? .47 : 1;
      attr.setXYZ(i,(u-a)*.001*k,(v-b)*.001*k,(w-c)*.001*k);
    }
  }
  geo.setAttribute('position',p);
  if(patch)geo.setAttribute('facePatch',patch);
  geo.morphTargetsRelative=true;
  geo.morphAttributes.position=shapes.concat(add);
  if(isSkin) {
    geo.deleteAttribute('normal');geo.computeVertexNormals();
    const src=source.attributes.normal,dst=geo.attributes.normal;
    const n=new T.Vector3(),prev=new T.Vector3();
    for(let i=0;i<p.count;i++){
      n.fromBufferAttribute(dst,i);prev.fromBufferAttribute(src,i);
      prev.lerp(n,.76*smooth(n.dot(prev),.62,.93)).normalize().toArray(dst.array,i*3);
    }
  }
  fitted.set(source,geo);
  return geo;
}

// Atlas allocation follows the same young/adult/mature order as the 24
// anatomical recipes. There is no per-actor texture or mesh allocation.
const maleTiles=[0,4,10,6,9,1,3,5,26,2,7,11,8,24,27,29,36,37,38,39,28,30,25,31];
const femaleTiles=[12,18,16,22,14,13,19,15,20,21,40,41,17,23,43,47,44,45,46,42,32,34,33,35];
export function setResidentFeatures(group,role,shape,face){
  const tile=(shape==='kitchen'?femaleTiles:maleTiles)[face];
  const weights=[Math.sin(4.743*face),Math.cos(1.38*face+.5),Math.sin(6.97*face+.4),
    Math.sin(4.658*face+.84),Math.cos(4.613*face+.23),Math.cos(5.1*face)];
  for(const part of ['skin','eyes','lashes','brows','teeth']){
    const mesh=group.getObjectByName(role+'-'+part);
    dimensions.forEach((name,i)=>{
      const k=mesh.morphTargetDictionary?.[name];
      if(k!==undefined)mesh.morphTargetInfluences[k]=weights[i];
    });
  }
  group.userData.residentSkin=tile;
  return tile;
}
