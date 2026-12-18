import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {defaultLook,personFor,sanitizeLook} from '../cast.js';
import {createCharacter} from '../character-model.js';
import {createRider} from '../rider3d.js';

const samples=[[150,43,0],[160,91,3],[175,70,1],[184,110,3],[200,43,0],[200,130,4]];
const profileFor=([heightCm,weightKg,build])=>({...defaultLook,heightCm,weightKg,build});

test('body settings clamp to the supported range and NPC silhouettes follow stable per-person measurements',()=>{
  assert.equal(sanitizeLook({heightCm:130}).heightCm,150);
  assert.equal(sanitizeLook({heightCm:999}).heightCm,200);
  assert.equal(sanitizeLook({weightKg:12}).weightKg,43);
  assert.equal(sanitizeLook({weightKg:1000}).weightKg,130);
  const models=Array.from({length:350},(_,i)=>personFor('res/'+i));
  assert.ok(new Set(models.map(a=>a.profile.heightCm)).size>24);
  assert.ok(new Set(models.map(a=>a.profile.weightKg)).size>40);
  for(const {profile,palette} of models){
    assert.equal(profile.heightCm/100,palette.height);
    assert.ok(profile.weightKg>=43&&profile.weightKg<=130);
  }
});

test('anatomical height changes leg and rib length without scaling fingers, faces or footwear',()=>{
  const joint=new Vector3(),foot=new Vector3();
  let length=0,fingers=0;
  for(const row of samples){
    const profile=profileFor(row);
    const actor=createCharacter({role:'player',profile});
    const {group}=actor;
    group.updateMatrixWorld(true);
    assert.equal(group.scale.y,1);
    group.getObjectByName('head').getWorldPosition(joint);
    group.getObjectByName('foot.R').getWorldPosition(foot);
    assert.ok(Math.abs(joint.y+.159-profile.heightCm/100)<.024);
    assert.ok(Math.abs(foot.y-.08817)<.002);
    const thigh=group.getObjectByName('lowerleg01.R').position.length();
    assert.ok(thigh>length-.012);
    length=thigh;
    const phalanx=group.getObjectByName('finger3-2.R').position.length();
    if(fingers)assert.ok(Math.abs(fingers-phalanx)<1e-7);
    fingers=phalanx;
    actor.dispose();
  }
});

test('mass changes the actual vest geometry and stride, with no shared pose writes',()=>{
  function trace(weightKg){
    const actor=createCharacter({role:'player',profile:{...defaultLook,weightKg}});
    const group=actor.group;
    new Scene().add(group);
    group.updateMatrixWorld(true);
    const vest=group.getObjectByName('player-rain-vest'),point=new Vector3();
    let z=0;
    for(let i=0;i<vest.geometry.attributes.position.count;i+=3){
      vest.getVertexPosition(i,point);
      if(point.y>1.06&&point.y<1.19)z=Math.max(z,-point.z);
    }
    for(let i=0;i<32;i++){
      group.position.z-=1.45/60;
      actor.update(i/60,{motion:'walk',speed:1.45});
    }
    const result={...actor.measurements,z,phase:actor.locomotion.phase};
    actor.dispose();
    return result;
  }
  const slim=trace(52),full=trace(118);
  assert.ok(full.waistCm>slim.waistCm+24);
  assert.ok(full.z>slim.z+.052);
  assert.ok(Math.abs(slim.phase-full.phase)>.02);
  assert.deepEqual(slim,trace(52));
});

test('extreme body presets maintain both handlebar contacts and both footboard targets',()=>{
  const point=new Vector3();
  for(const row of samples) {
    const rider=createRider({profile:profileFor(row)});
    const rig=rider.group.getObjectByName('character-player');
    const bars=rider.group.getObjectByName('scooter-handlebars');
    const frame=rider.group.getObjectByName('scooter-chassis');
    for(let i=0;i<40;i++) {
      const steering=Math.sin(i*.29);
      rider.update(6,steering,i/60,{wheelSteer:.47*steering,lean:.24*steering,acceleration:3});
      rig.updateWorldMatrix(true,true);
      for(const side of ['L','R']){
        rig.getObjectByName('finger3-1.'+side).getWorldPosition(point);
        bars.worldToLocal(point);
        assert.ok(Math.abs(Math.abs(point.x)-.3)<.027);
        assert.ok(Math.hypot(point.y,point.z)<.046);
        rig.getObjectByName('foot.'+side).getWorldPosition(point);
        frame.worldToLocal(point);
        assert.ok(Math.abs(Math.abs(point.x)-.201)<.002);
        assert.ok(Math.abs(point.y-.525)<.002);
      }
    }
    rider.pilot.dispose();
  }
});

test('courier chest ID is personal, skinned and retained when changing back from street clothes',()=>{
  const actors=['player','rider','rider'].map((role,i)=>createCharacter({role,variant:i,profile:defaultLook}));
  const employees=new Set();
  for(const [i,actor] of actors.entries()){
    const role=i?'rider':'player';
    const jacket=actor.group.getObjectByName(role+'-rain-vest');
    assert.equal(jacket.material.name,'express-shell');
    assert.equal(jacket.skeleton,actor.group.getObjectByName(role+'-skin').skeleton);
    employees.add(jacket.material.userData.employee);
    actor.wardrobe.setProfile({...defaultLook,style:3});
    assert.equal(jacket.visible,false);
    actor.wardrobe.setProfile(defaultLook);
    assert.equal(jacket.visible,true);
    actor.dispose();
  }
  assert.equal(employees.size,3);
});
