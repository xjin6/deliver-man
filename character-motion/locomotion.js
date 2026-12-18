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
  const before=((frame+clip.samples-1)%clip.samples)*channels, next=((frame+2)%clip.samples)*channels;
  // Cyclic Hermite reconstruction retains velocity through the sample boundary.
  for (let i = 0; i < channels; i++) {
    const from=clip.values[a+i], to=clip.values[b+i], delta=to-from;
    const inSpeed=(to-clip.values[before+i])*.5, outSpeed=(clip.values[next+i]-from)*.5;
    out[i]=(from+weight*(inSpeed+weight*(3*delta-2*inSpeed-outSpeed+weight*(inSpeed+outSpeed-2*delta))))/1000;
  }
}

// The foot joint is several centimetres away from the centre of a sole.
// Tabulate the supporting edge of the indexed shoe in joint space, once
// per mesh. A flat outsole, round heel and turned-up toe have different
// contact heights at every angle. Pitch is in radians, distances in metres.
const supportTables=new WeakMap();
const toeDown=-1.6, heelDown=.65, divisions=144;
function soleProfile(sole,ankle) {
  if(!sole)return null;
  if(supportTables.has(sole))return supportTables.get(sole);
  const curve=new Float32Array(divisions+1);
  for(let i=0;i<=divisions;i++) {
    const pitch=lerp(toeDown,heelDown,i/divisions);
    const sin=Math.sin(pitch),cos=Math.cos(pitch);
    for(let k=0;k<sole.count;k++){
      if(sole.getX(k)<0||sole.getY(k)>.082)continue;
      const y=sole.getY(k)-ankle.y,z=sole.getZ(k)-ankle.z;
      curve[i]=Math.max(curve[i],z*sin-y*cos);
    }
  }
  const height=pitch=>{
    const at=(pitch-toeDown)*divisions/(heelDown-toeDown);
    const i=Math.min(divisions-1,Math.max(0,Math.floor(at)));
    return lerp(curve[i],curve[i+1],at-i)+.00035;
  };
  supportTables.set(sole,height);
  return height;
}

export function createLocomotion({ group, bones, joints, byName, parents, variant = 0, body=null, sole }) {
  const root = byName.get('root'), waist = byName.get('spine03'), chest = byName.get('spine01');
  const neck = byName.get('neck01'), head = byName.get('head');
  const positions = bones.map(() => new Vector3()), rotations = bones.map(() => new Quaternion());
  const v = new Vector3(), w = new Vector3(), normal = new Vector3();
  const direction = new Vector3(), pole = new Vector3(), bend = new Vector3();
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
      offset:12+index*20, anchor:new Vector3(), target:new Vector3(),planted:false,released:false,ground:0,pitch:0});
  }
  const nativeLeg = legs[0].topLength + legs[0].lowerLength;
  const scale = nativeLeg / clips.walk.leg;
  const ankleRest = joints[legs[0].ankle].y;
  const support=soleProfile(sole,joints[legs[1].ankle]);
  const heelHeight=support?support(0):ankleRest;
  const pelvisRestOffset = joints[root].y - .5*(joints[legs[0].hip].y+joints[legs[1].hip].y);
  let phase = (Math.abs(variant) * .173 + .012) % 1;
  let opacity = 0, speedFilter = 0, blendRun = 0, last;
  let heading=0, yawRate=0, acceleration=0;
  const load=body?.mass??0;
  const stance=.024+.019*Math.max(load,0);
  const strideVariation = (1+.044*Math.sin(variant*2.35))*(body?.strideScale??1);
  const shoulderSwing = (1+.11*Math.sin(variant*1.73))*(1-.138*load);

  // Use both ends of each shoe so the toe clears the kerb before the
  // ankle crosses it. Sample only for the controlled on-foot character.
  function groundBeneath(x,z,floorAt) {
    v.set(x,0,z).applyMatrix4(group.matrixWorld);
    const h=floorAt(v.x,v.z);
    return Number.isFinite(h) ? clamp((h-world.y)/group.scale.y,-.19,.19) : 0;
  }

  function adaptToGround(limb,stretch,floorAt,dt) {
    const {side,offset}=limb;
    const x=side*Math.max(.06,side*gait[offset]*scale+stance);
    const z=gait[offset+2]*scale*stretch;
    const toe=groundBeneath(x,z-.164,floorAt), heel=groundBeneath(x,z+.052,floorAt);
    const height=Math.max(toe,heel);
    // The sole cannot descend as fast as a single step down the pavement.
    limb.ground=Math.max(height,lerp(limb.ground,height,expWeight(dt,23)));
  }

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

  function placeFoot(limb,lengthFactor,treadmill) {
    const {offset,side}=limb;
    const pitch = clamp(gait[offset+6],toeDown,heelDown), contact = clamp(gait[offset+7],0,1);
    // Pivot across the heel/toe of the actual shoe rather than driving both
    // feet with horizontal ellipses. The low point shifts during heel-to-toe roll.
    const contactHeight=support?support(pitch):ankleRest*Math.cos(pitch)+Math.max(.062*Math.sin(pitch),-.188*Math.sin(pitch));
    const x = side * Math.max(.06, side*gait[offset]*scale + stance);
    const lift=Math.max(0,(gait[offset+1]-.08)*scale + heelHeight-contactHeight);
    const y = contactHeight+lift*(1-smooth(clamp(contact/.88,0,1)));
    const endpoint=limb.target;
    endpoint.set(x,y+limb.ground,gait[offset+2]*scale*lengthFactor);
    limb.pitch=pitch;
    limb.contact=contact;
    if(treadmill)limb.planted=false;
    if (contact < .12 || opacity < .4) { limb.planted=false; limb.released=false; }
    if (!treadmill && contact > .62 && !limb.planted && !limb.released && opacity > .65) {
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
  }
  function animateLeg(limb) {
    const {hip,knee,ankle,side,offset,topLength:a,lowerLength:b,pitch,target:endpoint}=limb;
    sync(hip);
    direction.subVectors(endpoint,positions[hip]);
    const reach=clamp(direction.length(),Math.abs(a-b)+.0001,(a+b)*.9985);
    direction.normalize();
    pole.fromArray(gait,offset+3);
    pole.addScaledVector(direction,-pole.dot(direction));
    // Near extension, the sampled femur is almost collinear with hip to
    // ankle. Supply a gently outward patella plane before it can reverse.
    const extension=1-smooth(clamp(pole.length()/.39,0,1));
    w.set(side*.09,0,-1).addScaledVector(direction,direction.z-side*.09*direction.x);
    pole.addScaledVector(w,.13*extension);
    if(pole.dot(w)<.001)pole.copy(w);
    pole.normalize();
    const along=(a*a-b*b+reach*reach)/(2*reach);
    bend.copy(direction).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    aim(hip,limb.upper,v.copy(bend),opacity);
    aim(knee,limb.lower,v.copy(direction).multiplyScalar(reach).sub(bend),opacity);
    desiredQ.setFromEuler(euler.set(pitch,-side*(.10-.052*blendRun),-gait[5]*.08,'YXZ'));
    rotate(ankle,desiredQ,opacity);
  }

  function animateArm(limb, carrying) {
    const {offset,side,shoulder,elbow,wrist} = limb;
    const bag = carrying > (side < 0 ? 0 : 1);
    v.fromArray(gait,offset+8);
    v.z*=shoulderSwing;
    v.x+=side*.016*Math.min(1,Math.abs(yawRate)*.4);
    v.x+=side*(body?.handSpace??0)*1.35;
    if(bag)v.lerp(w.set(side*.18,-.984,0),.78);
    aim(shoulder,limb.upperArm,v,opacity);
    v.fromArray(gait,offset+11);
    v.x*=.52+.48*blendRun;
    if(bag)v.lerp(w.set(side*.09,-.973,-.23),.84);
    aim(elbow,limb.forearm,v,opacity);
    v.fromArray(gait,offset+14); w.fromArray(gait,offset+17);
    v.x*=.28+.72*blendRun;
    w.x=lerp(side*.15,w.x,.29+.71*blendRun);
    if (bag) {v.set(side*.06,-.988,-.12); w.set(-side*.08,.1,-1);}
    v.normalize(); w.addScaledVector(v,-w.dot(v)).normalize(); normal.crossVectors(w,v);
    desiredQ.setFromRotationMatrix(basis.makeBasis(w,v,normal)).multiply(limb.palmInv);
    rotate(wrist,desiredQ,opacity);
  }

  function apply(time, {motion='idle',intensity=1,speed,carrying=0,floorAt}={}) {
    group.updateWorldMatrix(true,false); world.setFromMatrixPosition(group.matrixWorld);
    const elapsed=last === undefined ? 0 : time-last;
    const reset=!Number.isFinite(elapsed) || elapsed<0 || elapsed>.45 || last===undefined;
    const dt=reset ? 0 : elapsed;
    let distance = reset ? 0 : Math.hypot(world.x-previous.x,world.z-previous.z);
    const walking = motion==='walk' || motion==='run';
    const absSpeed = Number.isFinite(speed) ? Math.abs(speed) : null;
    const jumped=distance>Math.max(1.2,dt*9);
    if (jumped) distance=0;
    // In a turntable preview the ground travels backwards while the root
    // stays put. Pinning the heel in world space there makes every other
    // step hitch just before toe-off.
    const treadmill=distance<.00001;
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
    const yaw=group.rotation.y;
    if (reset || jumped) {
      for(const limb of legs){limb.planted=false;limb.released=false;limb.ground=0;}
      opacity=speedFilter=blendRun=acceleration=yawRate=0; heading=yaw;
    }
    const velocityBefore=speedFilter;
    speedFilter=lerp(speedFilter, walking ? clamp(metresPerSecond,0,6) : 0,expWeight(dt,14-load*2));
    if (dt>0) {
      const delta=Math.atan2(Math.sin(yaw-heading),Math.cos(yaw-heading));
      yawRate=lerp(yawRate,clamp(delta/dt,-4.8,4.8),expWeight(dt,11));
      acceleration=lerp(acceleration,clamp((speedFilter-velocityBefore)/dt,-9,8),expWeight(dt,11));
      heading=yaw;
    }
    const targetWeight=walking ? smooth(clamp(speedFilter/.38,0,1)) : 0;
    opacity=lerp(opacity,targetWeight,expWeight(dt,walking?14:13));
    if (opacity<.001) {opacity=0; return;}
    blendRun=lerp(blendRun,smooth(clamp((speedFilter-2.00)/1.20,0,1)),expWeight(dt,10));
    const walkFactor=clamp(.65+.25*speedFilter,.73,1.19);
    const runFactor=clamp(.87+.042*speedFilter,.94,1.12);
    const stretch=lerp(walkFactor,runFactor,blendRun)*strideVariation;
    const travelPerCycle=lerp(clips.walk.stride,clips.run.stride,blendRun)*stretch*scale*group.scale.z;
    if (walking) phase=(phase+Math.min(distance,.9)/travelPerCycle)%1;
    readFrame(clips.walk,phase,gait); readFrame(clips.run,phase,running);
    for(let i=0;i<channels;i++)gait[i]=lerp(gait[i],running[i],blendRun);
    // The optical marker root starts 22 mm to the right of the walking
    // corridor. Recenter all three tracks together rather than leaning
    // the spine to cancel a fixed translation.
    const lateral=lerp(.022,-.005,blendRun);
    gait[0]-=lateral;
    gait[12]-=lateral;gait[32]-=lateral;
    // Bend the trunk slightly toward travel. Raw shoulder positions also
    // contain the performer's arm marker offset, which pulled the hands wide.
    gait[6]-=.105*(1-blendRun);
    // The pelvis turns under a lagging rib cage, while the head leads into
    // the corner. Fore/aft load transfer reverses when the rider slows.
    const turnLean=clamp(yawRate*speedFilter*.018,-.18,.18);
    const loadLean=acceleration*.009;
    gait[3]-=loadLean*.35;
    gait[4]-=.029*yawRate;
    gait[5]+=turnLean*.28;
    gait[6]-=loadLean+(body?.lean??0);
    gait[7]-=.016*yawRate;
    gait[8]+=turnLean;
    gait[9]-=loadLean*.28;
    gait[10]+=.057*yawRate;
    gait[11]+=turnLean*.48;
    inverse.copy(group.matrixWorld).invert();
    if (floorAt) for(const limb of legs) adaptToGround(limb,stretch,floorAt,dt);
    else for (const limb of legs) limb.ground=0;
    const stepLift=Math.min(0,legs[0].ground,legs[1].ground)*.76;
    const rp=bones[root].position;
    rp.x=lerp(rp.x,joints[root].x+gait[0]*scale*(1+.18*load)-.135*turnLean,opacity);
    const mid=clamp((gait[1]-.864)/.034,0,1);
    const supportRise=.012*mid*(1-blendRun);
    rp.y=lerp(rp.y,gait[1]*scale+pelvisRestOffset+heelHeight-.08*scale-.006+stepLift+supportRise-.12*Math.abs(loadLean),opacity);
    rp.z=lerp(rp.z,joints[root].z+gait[2]*scale*stretch,opacity);
    orientation(root,3,opacity);
    // Keep the supporting limb inside the reachable sphere before solving
    // the knee. Both feet must see the same pelvis adjustment on a stair.
    let drop=0;
    for(const limb of legs) {
      placeFoot(limb,stretch,treadmill);
      if(limb.contact<=.05)continue;
      sync(limb.hip);
      v.subVectors(positions[limb.hip],limb.target);
      const reach=(limb.topLength+limb.lowerLength)*.9975;
      const maxY=Math.sqrt(Math.max(0,reach*reach-v.x*v.x-v.z*v.z));
      const pressure=smooth(clamp(limb.contact/.56,0,1));
      drop=Math.max(drop,pressure*clamp(v.y-maxY,0,.026));
    }
    if(drop>0){rp.y-=drop*opacity;sync(root);}
    orientation(waist,6,opacity,.58); orientation(chest,6,opacity);
    orientation(neck,9,opacity,.66); orientation(head,9,opacity);
    for (const limb of legs) {
      animateLeg(limb); animateArm(limb,carrying);
    }
  }
  return {apply,heelHeight,get phase(){return phase;}, get weight(){return opacity;}, get runWeight(){return blendRun;}};
}
