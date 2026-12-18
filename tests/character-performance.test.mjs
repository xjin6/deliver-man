import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createCharacter } from '../character-model.js';
import { civilianPalette } from '../character-persona.js';

test('refined portraits preserve joint weights, texture bounds and independent facial controls', () => {
  for (const role of ['player','clerk','guard','rider']) {
    const actor=createCharacter({role});
    const skin=actor.group.getObjectByName(role+'-skin');
    const {position,uv,skinWeight}=skin.geometry.attributes;
    assert.ok(skin.geometry.index.count/3 > 40000);
    for (const key of ['mandible','nasalBridge','blink','browLift','speech','roundedMouth']) {
      const morph=skin.geometry.morphAttributes.position[skin.morphTargetDictionary[key]];
      assert.equal(morph.count,position.count);
      assert.ok(morph.array.some(v=>Math.abs(v)>.001));
    }
    for (let i=0;i<position.count;i++) {
      let total=0;
      for (let j=0;j<4;j++) total+=skinWeight.getComponent(i,j);
      assert.ok(Math.abs(total-1)<.005);
      assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
    }
    if(role==='player'||role==='rider') {
      const mitts=actor.group.getObjectByName(role+'-mitts');
      assert.equal(mitts.skeleton,skin.skeleton);
      assert.ok(mitts.geometry.index.count>3000);
    }
  }
});

test('a speaking actor closes their lips on a recorded pause without stopping their idle pose',()=>{
  const actor=createCharacter({role:'guard'});
  const skin=actor.group.getObjectByName('guard-skin');
  const lip=key=>skin.morphTargetInfluences[skin.morphTargetDictionary[key]];
  actor.update(1,{motion:'talk',articulation:{open:.85,round:.5,stress:.6}});
  assert.ok(lip('speech')>.28&&lip('roundedMouth')>.08);
  actor.update(1.25,{motion:'talk',articulation:{open:0,round:0,stress:0}});
  assert.equal(lip('speech'),0);
  assert.equal(lip('roundedMouth'),0);
  actor.dispose();
});

test('dialogue separates vowel shapes, blinks and complete lip closures', () => {
  const actor=createCharacter({role:'clerk'});
  const skin=actor.group.getObjectByName('clerk-skin');
  const value=k=>skin.morphTargetInfluences[skin.morphTargetDictionary[k]];
  let open=0,rest=0,round=0,blink=0;
  for (let i=0;i<360;i++) {
    actor.update(i/60,{motion:'talk'});
    if(value('speech')>.22) open++;
    if(value('speech')<.002 && value('roundedMouth')<.002) rest++;
    if(value('roundedMouth')>.2) round++;
    if(value('blink')>.65) blink++;
  }
  assert.ok(open>16 && rest>16 && round>16 && blink>1);
});

test('civilian colours and stature vary without writing into another outfit', () => {
  const models=[0,3,6,9].map(variant=>createCharacter({role:'civilian',variant}));
  const clothes=models.map(m=>m.group.getObjectByName('civilian-clothes'));
  assert.equal(new Set(models.map(m=>m.group.scale.y)).size,4);
  for (const other of clothes.slice(1)) {
    assert.equal(other.geometry.attributes.position,clothes[0].geometry.attributes.position);
    assert.notEqual(other.geometry.attributes.color.getX(0),clothes[0].geometry.attributes.color.getX(0));
  }
  const palette=Array.from({length:36},(_,i)=>civilianPalette(i));
  assert.equal(new Set(palette.map(p=>p.shirt)).size,36);
});

test('feet respond separately to raised pavement, then settle back onto level ground', () => {
  const actor=createCharacter({role:'player'});
  new Scene().add(actor.group);
  const feet=['L','R'].map(s=>actor.group.getObjectByName('foot.'+s));
  const point=new Vector3();
  let low=Infinity, high=Infinity, flat=Infinity;
  for (let i=0;i<230;i++) {
    actor.group.position.z-=1.5/60;
    actor.update(i/60,{motion:'walk',speed:1.5,floorAt:x=>i<110&&x>.02 ? .1 : 0});
    actor.group.updateMatrixWorld(true);
    const y=feet.map(bone=>bone.getWorldPosition(point).y);
    if(i>=25 && i<110){low=Math.min(low,y[0]); high=Math.min(high,y[1]);}
    if(i>=145)flat=Math.min(flat,y[1]);
  }
  assert.ok(high-low>.084 && high-low<.119);
  assert.ok(Math.abs(flat-low)<.01);
});
