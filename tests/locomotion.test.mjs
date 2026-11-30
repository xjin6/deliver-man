import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCharacter } from '../character-model.js';
import clips from '../character-motion/clips.json' with { type: 'json' };
import { createLocomotion } from '../character-motion/locomotion.js';
import library from '../character-geometry.json' with { type:'json' };

// Use the same authored proportions as the live models and reset their base
// pose on every frame, exactly as character-model does before an overlay.
function walker(shape = 'courier') {
  const scene = new THREE.Scene(), group = new THREE.Group(); scene.add(group);
  const joints = library.characters[shape].joints.map(v => new THREE.Vector3(...v));
  const byName = new Map(library.bones.map((name,i)=>[name,i]));
  const bones = joints.map((point,i)=>{
    const bone = new THREE.Bone(); bone.position.copy(point);
    if (library.parents[i]>=0) bone.position.sub(joints[library.parents[i]]);
    return bone;
  });
  bones.forEach((b,i)=>(bones[library.parents[i]]||group).add(b));
  const gait=createLocomotion({group,bones,joints,byName,parents:library.parents});
  let time=0;
  function frame(speed, motion=speed?'walk':'idle', yaw=0, carrying=0) {
    time+=1/60;
    group.rotation.y=yaw;
    group.position.x-=Math.sin(yaw)*speed/60; group.position.z-=Math.cos(yaw)*speed/60;
    bones.forEach(b=>b.quaternion.identity()); bones[0].position.copy(joints[0]);
    gait.apply(time,{motion,speed,carrying}); group.updateMatrixWorld(true);
  }
  const joint = name=>bones[byName.get(name)].getWorldPosition(new THREE.Vector3());
  return {frame,joint,gait,group,bones};
}

test('captured midstance holds the supporting ankle against the street while the body advances',()=>{
  const rig=walker();
  let last=null;
  const slip=[],walk=clips.walk;
  for(let i=0;i<240;i++) {
    rig.frame(1.4);
    const ankle=rig.joint('foot.R');
    const sample=Math.floor(rig.gait.phase*walk.samples);
    const plant=walk.values[sample*walk.channels+12+20+7]/1000;
    if(i>60 && plant>.8 && last) slip.push(Math.hypot(ankle.x-last.x,ankle.z-last.z)*60);
    last=ankle;
  }
  slip.sort((a,b)=>a-b);
  assert.ok(slip.length>24,'test must include several real support windows');
  assert.ok(slip[Math.floor(slip.length*.80)]<.07,'eight out of ten planted frames must drift under 7 cm/s while moving 1.4 m/s');
});

test('speed selects the real running take; swing-foot clearance rises and left/right remain opposed',()=>{
  const heights=[];
  for(const speed of [1.4,4.7]){
    const rig=walker('security');let high=0,alternations=0,old=0;
    for(let i=0;i<240;i++){
      rig.frame(speed);
      if(i<60)continue;
      const left=rig.joint('foot.L'),right=rig.joint('foot.R');
      high=Math.max(high,left.y,right.y);
      if((left.z-right.z)*old<0)alternations++;
      old=left.z-right.z;
      assert.ok(Math.min(left.y,right.y)>.045);
    }
    assert.ok(alternations>=5);
    assert.ok(speed<2 ? rig.gait.runWeight<.01 : rig.gait.runWeight>.99);
    heights.push(high);
  }
  assert.ok(heights[1]>heights[0]+.10,'running recovers the heel noticeably higher than walking');
});

test('a blocked walker has no advancing gait phase and fades out into the current base pose',()=>{
  const rig=walker('kitchen');
  for(let i=0;i<90;i++)rig.frame(1.6);
  const phase=rig.gait.phase, before=rig.joint('foot.R');
  rig.frame(0,'idle');assert.ok(before.distanceTo(rig.joint('foot.R'))<.15,'no single-frame pop on release');
  for(let i=0;i<90;i++)rig.frame(0,'walk');
  assert.equal(phase,rig.gait.phase);
  assert.equal(rig.gait.weight,0);
  for(const b of rig.bones)assert.ok(Number.isFinite(b.quaternion.w));
});

test('a hand carrying the meal has a smaller swing arc than the free hand',()=>{
  const rig=walker();const extrema=[[],[]];
  for(let i=0;i<165;i++){
    rig.frame(1.55,'walk',0,1);
    if(i>55)for(const [index,side] of ['L','R'].entries())extrema[index].push(rig.joint('wrist.'+side).z-rig.group.position.z);
  }
  const range=a=>Math.max(...a)-Math.min(...a);
  assert.ok(range(extrema[0])<range(extrema[1])*.8);
});

test('the actual skinned shoe clears the street through heel roll and has a running flight phase',()=>{
  const scene=new THREE.Scene(), actor=createCharacter({role:'player'});
  const shoe=actor.group.getObjectByName('player-shoes'), vertex=new THREE.Vector3();
  scene.add(actor.group);
  let lowest=Infinity, airborne=0;
  for(let i=0;i<155;i++){
    const speed=i<62 ? 1.65 : 3.9;
    actor.group.position.z-=speed/60;
    actor.update(i/60,{motion:'walk',speed});
    if(i<30 || i%3)continue;
    actor.group.updateMatrixWorld(true);shoe.skeleton.update();
    let sole=Infinity;
    for(let k=0;k<shoe.geometry.attributes.position.count;k++){
      shoe.getVertexPosition(k,vertex);sole=Math.min(sole,vertex.y);
    }
    lowest=Math.min(lowest,sole);
    if(i>100 && sole>.026)airborne++;
  }
  assert.ok(lowest>-.012,`shoe went below the ground by ${-lowest} metres`);
  assert.ok(airborne>=1,'running should include frames with both shoes above the street');
});
