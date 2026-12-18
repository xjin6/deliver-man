import { test } from 'node:test';
import assert from 'node:assert/strict';
const {createCharacter}=await import('../character-model.js');
const {personalLook,defaultLook}=await import('../cast.js');

test('resident eyes share materials without inheriting an individual rider texture',t=>{
  const first=createCharacter({role:'civilian',profile:defaultLook});
  const second=createCharacter({role:'civilian',variant:2,profile:defaultLook});
  t.after(()=>{first.dispose();second.dispose();});
  const eyes=first.group.getObjectByName('civilian-eyes');
  assert.equal(eyes.material,second.group.getObjectByName('civilian-eyes').material);
  assert.ok(eyes.material.clearcoat<.5);
  assert.equal(first.group.getObjectByName('portrait-flyaways'),undefined);
  if(personalLook) {
    const actor=createCharacter({role:'player',profile:personalLook});
    t.after(()=>actor.dispose());
    assert.notEqual(eyes.material,actor.group.getObjectByName('player-eyes').material);
  }
});

if(personalLook)test('the opaque fringe and fine strands follow one head and disappear under a helmet',t=>{
  const spawn=(seated=false,hairTone=0)=>{
    const actor=createCharacter({role:'player',profile:{...personalLook,hairTone},seated});
    t.after(()=>actor.dispose());
    return actor.group;
  };
  const standing=spawn(),dye=spawn(false,5),ride=spawn(true);
  const fringe=standing.getObjectByName('portrait-hair-fringe');
  const strands=standing.getObjectByName('portrait-flyaways');
  assert.equal(strands.parent,standing.getObjectByName('head'));
  assert.equal(fringe.geometry,strands.geometry);
  assert.equal(fringe.material.transparent,false);
  assert.equal(strands.material.transparent,true);
  assert.equal(strands.material.depthWrite,false);
  assert.equal(ride.getObjectByName(strands.name),undefined);
  assert.equal(dye.getObjectByName(strands.name).geometry,strands.geometry);
  assert.notEqual(dye.getObjectByName(strands.name).material,strands.material);
  const {position,uv,normal}=fringe.geometry.attributes;
  assert.ok(position.count===uv.count && position.count===normal.count);
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(position.array.every(v=>Math.abs(v)<.23));
});
