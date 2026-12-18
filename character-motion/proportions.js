import { Matrix4, MathUtils, Vector3 } from 'three';

const { clamp }=MathUtils;
const fits=[
  // shoulder, chest, waist, hip, arm, thigh, forward lean, stride
  [-.067,-.062,-.095,-.038,-.09,-.065,.017,.053],
  [0,0,0,0,0,0,0,0],
  [.090,.095,-.033,.016,.119,.076,-.022,.035],
  [.047,.073,.122,.087,.074,.096,.031,-.068],
  [.141,.129,.032,.021,.071,.036,-.012,.016],
];
const referenceHeight={courier:1.734,security:1.720,kitchen:1.612};
const female='kitchen';

// Circumference is estimated from the dressed avatar's elliptical section,
// not a medical model. Keep it consistent with the actual skinning envelope.
function around(width,depth) {
  return Math.round(100*Math.PI*(3*(width+depth)-Math.sqrt((3*width+depth)*(width+3*depth))));
}
export function dimensions(shape,profile) {
  const source=referenceHeight[shape];
  const heightCm=clamp(Math.round(profile?.heightCm || source*100),150,200);
  const kg=clamp(Math.round(profile?.weightKg || 22.8*(heightCm/100)**2),43,130);
  const build=Number.isInteger(profile?.build)?clamp(profile.build,0,4):1;
  const [shoulders,chest,belt,hips,biceps,thighs,posture,stride]=fits[build];
  const metres=heightCm*.01;
  const delta=metres-source;
  // A soft limit keeps the available clothes and collision envelope in range
  // even when the two dimension controls are pulled in opposite directions.
  const ratio=kg/(metres*metres);
  const mass=ratio>=22.9?Math.tanh((ratio-22.9)/14):Math.tanh((ratio-22.9)/8);
  const fat=Math.max(mass,0), lean=Math.min(mass,0), frame=delta*.30;
  // Increasing body mass broadens the rib cage but doesn't move the
  // shoulder sockets apart by the same amount as the visible deltoids.
  const shoulder=1+frame+shoulders*.72+.074*fat+.052*lean;
  const chestWidth=1+frame+chest*.84+.182*fat+.137*lean;
  const chestDepth=.962+frame+chest+.302*fat+.181*lean;
  const waistWidth=.978+frame+belt+.309*fat+.168*lean;
  const waistDepth=.928+frame+belt+.493*fat+.168*lean;
  const pelvisWidth=1+frame+hips+.202*fat+.145*lean;
  const pelvisDepth=1+frame+hips+.294*fat+.216*lean;
  const arms=.982+frame+biceps+.181*mass;
  const thigh=1.028+frame+thighs+.240*fat+.148*lean;
  const calf=.976+frame+thighs*.48+.138*mass;
  // The visible frame has five modest breadth profiles for the original
  // templates. Length, girth and mass distribution are independent of it.
  const breadth=[.983,1,1.017,1.028,1.038][build];
  const waistCm=around((shape===female?.136:.146)*waistWidth*breadth,(shape===female?.104:.118)*waistDepth);
  const chestCm=around((shape===female?.157:.174)*chestWidth*breadth,(shape===female?.117:.132)*chestDepth);
  const shoulderCm=Math.round((shape===female?37.7:42.1)*shoulder*breadth);
  const strideScale=1+stride-.088*fat+.019*lean;
  // Absolute shoulder-to-elbow and elbow-to-wrist lengths for the
  // anatomical pivots. The old templates were measured in a bent pose
  // and made the forearms as long as (or longer than) the upper arms.
  const upperArm=metres*(shape===female ? .178 : .181);
  const forearm=metres*(shape===female ? .142 : .146);
  return {
    measurements:{heightCm,weightKg:kg,waistCm,chestCm,shoulderCm},
    breadth,delta,mass,shoulder,chestWidth,chestDepth,waistWidth,waistDepth,pelvisWidth,pelvisDepth,
    arms,thigh,calf,upperArm,forearm,lean:posture+.046*fat,strideScale,
    handSpace:.012*(build===2)+.019*(build===4)+.016*(build===3)+.067*fat+.019*mass,
  };
}

// Inverse binds contain the rest-pose tailoring transform. Each arm and
// leg is lengthened only along its own axis and scaled radially around it.
// The wrist, shoe and crown are translated intact. All mesh layers share
// this one small per-person matrix palette and retain their original UVs,
// weights, facial morphs, seam topology and clothing material caches.
export function fitProportions({group,shape,role,profile,rest,bones,byName,parents,skeleton}) {
  const dims=dimensions(shape,profile);
  const {delta,breadth,shoulder,mass}=dims;
  const names=[...byName.keys()];
  const j=rest.map(p=>p.clone());
  const index=name=>byName.get(name);
  const head=index('head'),hip=index('root'),neck=index('neck01');
  const baseY=rest[hip].y;
  const ankleY=rest[index('foot.R')].y;
  const legGain=.556*delta-.005;
  const ribGain=.394*delta+.005;
  const leg=1+legGain/(baseY-ankleY);
  const spine=1+ribGain/(rest[neck].y-baseY);
  const hipWidth=(shape===female ? .963 : .897)+.048*mass+.27*delta;
  const trunkY=y=>baseY+legGain+(y-baseY)*spine;
  const positions=new Map();
  const posed=name=>j[index(name)];
  for(const [i,point] of j.entries()) {
    const label=names[i];
    const base=rest[i];
    const parent=parents[i];
    if(label==='head'||label==='jaw')point.y+=delta;
    else if (label.startsWith('upperarm')) {
      point.x*=shoulder;
      point.y=trunkY(point.y)+.015;
      point.z-=.012+Math.max(0,mass)*.014;
    } else if (label.startsWith('lowerarm')||label.startsWith('wrist')) {
      point.sub(rest[parent]).setLength(label.startsWith('lowerarm')?dims.upperArm:dims.forearm).add(j[parent]);
    } else if (label.startsWith('finger')) {
      point.sub(rest[parent]).add(j[parent]);
    } else if (label.includes('leg')||label.startsWith('foot')) {
      if(label.startsWith('upperleg'))point.x*=hipWidth;
      else point.x-=Math.sign(point.x)*rest[index('upperleg01.R')].x*(1-hipWidth);
      point.y=ankleY+(base.y-ankleY)*leg;
      if(label.startsWith('lowerleg'))point.y+=.008;
    } else {
      point.y=trunkY(point.y);
    }
    if(parent>=0)positions.set(parent,i);
  }
  // A limb's transverse plane remains perpendicular to the axis joining its
  // two endpoints. The matrix maps both rest endpoints onto the fitted bones.
  const from=new Vector3(), desired=new Vector3(), column=new Vector3();
  function limb(i,thickness) {
    const child=positions.get(i);
    from.subVectors(rest[child],rest[i]);
    desired.subVectors(j[child],j[i]).addScaledVector(from,-thickness).divideScalar(from.lengthSq());
    const matrix=new Matrix4().makeScale(thickness,thickness,thickness);
    const arr=matrix.elements;
    for(let col=0;col<3;col++) {
      column.copy(desired).multiplyScalar(from.getComponent(col));
      arr[col*4]+=column.x;
      arr[col*4+1]+=column.y;
      arr[col*4+2]+=column.z;
    }
    return matrix;
  }
  for(const [i,point] of j.entries()) {
    bones[i].position.copy(point);
    if(parents[i]>=0)bones[i].position.sub(j[parents[i]]);
    const label=names[i];
    let matrix;
    if(label.startsWith('upperarm'))matrix=limb(i,dims.arms);
    else if(label.startsWith('lowerarm'))matrix=limb(i,.70+.30*dims.arms);
    else if(label.startsWith('upperleg'))matrix=limb(i,dims.thigh);
    else if(label.startsWith('lowerleg'))matrix=limb(i,dims.calf);
    else if(i===hip)matrix=new Matrix4().makeScale(dims.pelvisWidth,spine,dims.pelvisDepth);
    else if(label==='spine03')matrix=new Matrix4().makeScale(dims.waistWidth,spine,dims.waistDepth);
    else if(label==='spine01')matrix=new Matrix4().makeScale(dims.chestWidth,spine,dims.chestDepth);
    else if(i===neck)matrix=new Matrix4().makeScale(1+.066*mass,1+.05*delta/(rest[head].y-rest[neck].y),1+.043*mass);
    if(matrix) {
      // Shift the centre of the belly forward rather than expanding the back
      // into the seat and delivery box. The chest and hips follow less.
      if(i===index('spine03'))matrix.elements[14]=-.017*Math.max(0,mass);
      if(i===index('spine01'))matrix.elements[14]=-.008*Math.max(0,mass);
      skeleton.boneInverses[i].premultiply(matrix);
    }
  }
  if(profile)group.scale.set(breadth,1,1);
  const skull=bones[head].scale;
  skull.x/=breadth;
  dims.joints=j;
  dims.stance=posed('upperleg01.R').x+.023+.026*Math.max(0,mass);
  dims.reach=posed('lowerarm01.R').distanceTo(posed('wrist.R'))+posed('upperarm01.R').distanceTo(posed('lowerarm01.R'));
  group.userData.measurements={...dims.measurements};
  return dims;
}
