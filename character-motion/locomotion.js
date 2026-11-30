import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import clips from './clips.json' with { type: 'json' };

// Each frame has hips (XYZ), pelvis/chest/head orientation (three angles each),
// followed by 20 channels for each side: ankle, knee pole, foot pitch/contact,
// upper arm, forearm, hand direction and the thumb side of the wrist.
const channels = clips.walk.channels;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => x * x * (3 - 2 * x);
const expWeight = (dt, rate) => 1 - Math.exp(-dt * rate);

function readFrame(clip, phase, out) {
  const at = phase * clip.samples;
  const frame = Math.floor(at) % clip.samples, weight = at - Math.floor(at);
  const a = frame * channels, b = ((frame + 1) % clip.samples) * channels;
  for (let i = 0; i < channels; i++) out[i] = lerp(clip.values[a + i], clip.values[b + i], weight) / 1000;
}

export function createLocomotion({ group, bones, joints, byName, parents, variant = 0 }) {
  const root = byName.get('root'), waist = byName.get('spine03'), chest = byName.get('spine01');
  const neck = byName.get('neck01'), head = byName.get('head');
  const positions = bones.map(() => new Vector3()), rotations = bones.map(() => new Quaternion());
  const v = new Vector3(), w = new Vector3(), normal = new Vector3();
  const direction = new Vector3(), pole = new Vector3(), bend = new Vector3(), endpoint = new Vector3();
  const parentInv = new Quaternion(), desiredQ = new Quaternion(), basis = new Matrix4(), euler = new Euler(0,0,0,'YXZ');
  const gait = new Float32Array(channels), running = new Float32Array(channels);
  const world = new Vector3(), previous = new Vector3(), inverse = new Matrix4();
  const legs = [];
  for (const [index, side] of ['L', 'R'].entries()) {
    const bone = s => byName.get(s + '.' + side);
    const hip = bone('upperleg01'), knee = bone('lowerleg01'), ankle = bone('foot');
    const shoulder = bone('upperarm01'), elbow = bone('lowerarm01'), wrist = bone('wrist');
    const upper = bones[knee].position.clone(), lower = bones[ankle].position.clone();
    const upperArm = bones[elbow].position.clone().normalize(), forearm = bones[wrist].position.clone().normalize();
    const along = joints[bone('finger3-1')].clone().sub(joints[wrist]).normalize();
    const radial = joints[bone('finger2-1')].clone().sub(joints[bone('finger5-1')]);
    radial.addScaledVector(along,-radial.dot(along)).normalize();
    const palmInv = new Quaternion().setFromRotationMatrix(basis.makeBasis(radial,along,normal.crossVectors(radial,along))).invert();
    legs.push({hip,knee,ankle,shoulder,elbow,wrist,upperArm,forearm,palmInv,side:index ? 1 : -1,
      topLength:upper.length(), lowerLength:lower.length(), upper:upper.normalize(), lower:lower.normalize(),
      offset:12+index*20, anchor:new Vector3(), planted:false, released:false});
  }
  const nativeLeg = legs[0].topLength + legs[0].lowerLength;
  const scale = nativeLeg / clips.walk.leg;
  const ankleRest = joints[legs[0].ankle].y;
  const pelvisRestOffset = joints[root].y - .5*(joints[legs[0].hip].y+joints[legs[1].hip].y);
  let phase = (Math.abs(variant) * .173 + .012) % 1;
  let opacity = 0, speedFilter = 0, blendRun = 0, last;

  function sync(i) {
    const p = parents[i];
    if (p < 0) {
      rotations[i].copy(bones[i].quaternion); positions[i].copy(bones[i].position);
    } else {
      rotations[i].multiplyQuaternions(rotations[p],bones[i].quaternion);
      positions[i].copy(bones[i].position).applyQuaternion(rotations[p]).add(positions[p]);
    }
  }
  function rotate(i, q, weight) {
    if (parents[i] >= 0) q.premultiply(parentInv.copy(rotations[parents[i]]).invert());
    bones[i].quaternion.slerp(q,weight);
    sync(i);
  }
  function orientation(i, offset, weight, multiplier = 1) {
    desiredQ.setFromEuler(euler.set(gait[offset]*multiplier,gait[offset+1]*multiplier,gait[offset+2]*multiplier,'YXZ'));
    rotate(i,desiredQ,weight);
  }
  function aim(i, rest, target, weight) {
    desiredQ.setFromUnitVectors(rest,target.normalize());
    rotate(i,desiredQ,weight);
  }

  function animateLeg(limb, lengthFactor) {
    const {offset,side,hip,knee,ankle,topLength:a,lowerLength:b} = limb;
    const pitch = clamp(gait[offset+6],-1.6,.65), contact = clamp(gait[offset+7],0,1);
    // Pivot across the heel/toe of the actual shoe rather than driving both
    // feet with horizontal ellipses. The low point shifts during heel-to-toe roll.
    const contactHeight = ankleRest*Math.cos(pitch) + Math.max(.062*Math.sin(pitch),-.188*Math.sin(pitch));
    const x = side * Math.max(.06, side*gait[offset]*scale + .018);
    const y = Math.max(contactHeight,gait[offset+1]*scale + ankleRest-.08*scale);
    endpoint.set(x,y,gait[offset+2]*scale*lengthFactor);
    if (contact < .12 || opacity < .4) { limb.planted=false; limb.released=false; }
    if (contact > .62 && !limb.planted && !limb.released && opacity > .65) {
      limb.anchor.copy(endpoint).applyMatrix4(group.matrixWorld);
      limb.planted = true;
    }
    if (limb.planted) {
      v.copy(limb.anchor).applyMatrix4(inverse);
      const gap = Math.hypot(v.x-endpoint.x,v.z-endpoint.z);
      if (gap > .42) { limb.planted=false; limb.released=true; }
      else {
        // Ease the support foot out of its anchor when an abrupt turn would
        // stretch the leg; a hard distance cutoff would pop the ankle sideways.
        const release = 1 - smooth(clamp((gap-.16)/.26,0,1));
        const weight = smooth(clamp(contact/.65,0,1)) * release;
        endpoint.x=lerp(endpoint.x,v.x,weight); endpoint.z=lerp(endpoint.z,v.z,weight);
      }
    }
    sync(hip);
    direction.subVectors(endpoint,positions[hip]);
    const reach=clamp(direction.length(),Math.abs(a-b)+.0001,(a+b)*.9965);
    direction.normalize();
    pole.fromArray(gait,offset+3);
    pole.addScaledVector(direction,-pole.dot(direction));
    if (pole.lengthSq()<.0001) pole.set(side*.08,0,-1).addScaledVector(direction,direction.z-side*.08*direction.x);
    pole.normalize();
    const along=(a*a-b*b+reach*reach)/(2*reach);
    bend.copy(direction).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    aim(hip,limb.upper,v.copy(bend),opacity);
    aim(knee,limb.lower,v.copy(direction).multiplyScalar(reach).sub(bend),opacity);
    desiredQ.setFromEuler(euler.set(pitch,-side*.065,-gait[5]*.12,'YXZ'));
    rotate(ankle,desiredQ,opacity);
  }

  function animateArm(limb, carrying) {
    const {offset,side,shoulder,elbow,wrist} = limb;
    const bag = carrying > (side < 0 ? 0 : 1);
    v.fromArray(gait,offset+8); if(bag)v.lerp(w.set(side*.18,-.984,0),.78);
    aim(shoulder,limb.upperArm,v,opacity);
    v.fromArray(gait,offset+11); if(bag)v.lerp(w.set(side*.045,-.973,-.23),.84);
    aim(elbow,limb.forearm,v,opacity);
    v.fromArray(gait,offset+14); w.fromArray(gait,offset+17);
    if (bag) {v.set(side*.06,-.988,-.12); w.set(-side*.08,.1,-1);}
    v.normalize(); w.addScaledVector(v,-w.dot(v)).normalize(); normal.crossVectors(w,v);
    desiredQ.setFromRotationMatrix(basis.makeBasis(w,v,normal)).multiply(limb.palmInv);
    rotate(wrist,desiredQ,opacity);
  }

  function apply(time, {motion='idle',intensity=1,speed,carrying=0}={}) {
    group.updateWorldMatrix(true,false); world.setFromMatrixPosition(group.matrixWorld);
    const elapsed=last === undefined ? 0 : time-last;
    const reset=!Number.isFinite(elapsed) || elapsed<0 || elapsed>.45 || last===undefined;
    const dt=reset ? 0 : elapsed;
    let distance = reset ? 0 : Math.hypot(world.x-previous.x,world.z-previous.z);
    const walking = motion==='walk' || motion==='run';
    const absSpeed = Number.isFinite(speed) ? Math.abs(speed) : null;
    if (distance > Math.max(1.2,dt*9)) { distance=0; for(const limb of legs)limb.planted=false; }
    let metresPerSecond = dt>0 ? distance/dt : 0;
    // Explicit speed supports stationary previews and callers with a fixed
    // simulation tick; normal gameplay supplies displacement after collision.
    if (walking && absSpeed!==null && distance<.00001) {
      metresPerSecond=absSpeed; distance=absSpeed*dt;
    } else if (walking && !group.parent && !distance && dt>0) {
      metresPerSecond=motion==='run' ? 3.8 : 1.4*clamp(intensity,.4,1.3);
      distance=metresPerSecond*dt;
    }
    previous.copy(world); last=time;
    if (reset) { for(const limb of legs){limb.planted=false;limb.released=false;} opacity=0; speedFilter=0; }
    speedFilter=lerp(speedFilter, walking ? clamp(metresPerSecond,0,6) : 0,expWeight(dt,14));
    const targetWeight=walking ? smooth(clamp(speedFilter/.38,0,1)) : 0;
    opacity=lerp(opacity,targetWeight,expWeight(dt,walking?14:13));
    if (opacity<.001) {opacity=0; return;}
    blendRun=lerp(blendRun,smooth(clamp((speedFilter-2.00)/1.20,0,1)),expWeight(dt,10));
    const walkFactor=clamp(.65+.25*speedFilter,.73,1.19);
    const runFactor=clamp(.87+.042*speedFilter,.94,1.12);
    const stretch=lerp(walkFactor,runFactor,blendRun);
    const travelPerCycle=lerp(clips.walk.stride,clips.run.stride,blendRun)*stretch*scale;
    if (walking) phase=(phase+Math.min(distance,.9)/travelPerCycle)%1;
    readFrame(clips.walk,phase,gait); readFrame(clips.run,phase,running);
    for(let i=0;i<channels;i++)gait[i]=lerp(gait[i],running[i],blendRun);
    inverse.copy(group.matrixWorld).invert();
    const rp=bones[root].position;
    rp.x=lerp(rp.x,joints[root].x+gait[0]*scale,opacity);
    rp.y=lerp(rp.y,gait[1]*scale+pelvisRestOffset+ankleRest-.08*scale-.006,opacity);
    rp.z=lerp(rp.z,joints[root].z+gait[2]*scale*stretch,opacity);
    orientation(root,3,opacity);
    orientation(waist,6,opacity,.58); orientation(chest,6,opacity);
    orientation(neck,9,opacity,.66); orientation(head,9,opacity);
    for (const limb of legs) {
      animateLeg(limb,stretch); animateArm(limb,carrying);
    }
  }
  return {apply, get phase(){return phase;}, get weight(){return opacity;}, get runWeight(){return blendRun;}};
}
