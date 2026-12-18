import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createCharacter } from '../character-model.js';
import { PUNCH_CONTACT } from '../character-motion/fight.js';

const joint=(actor,name)=>actor.group.getObjectByName(name);
const pos=(actor,name)=>actor.group.worldToLocal(joint(actor,name).getWorldPosition(new Vector3()));

test('both fists extend at the shared contact phase with an opposed thumb and fixed bone lengths',()=>{
  for (const role of ['player','guard','clerk','civilian','rider']) {
    for (const side of [-1,1]) {
      const actor=createCharacter({role});
      actor.group.position.set(-22,.13,37);
      actor.group.rotation.y=1.72;
      const arm=side>0?'R':'L', other=side>0?'L':'R';
      const wrist='wrist.'+arm, far='finger3-1.'+arm;
      const elbow='lowerarm01.'+arm, length=joint(actor,wrist).position.length();
      actor.update(1,{fight:{action:'idle',side}});
      const start=pos(actor,far);
      actor.update(1.19,{fight:{action:'punch',phase:PUNCH_CONTACT,side}});
      const end=pos(actor,far);
      // The clerk has a shorter reach. The gesture must move the knuckles
      // at least one forearm length and clear the front of the torso.
      assert.ok(end.z<-.70 && end.z<start.z-length,role);
      assert.ok(pos(actor,'wrist.'+other).z>-.57);
      assert.ok(Math.abs(pos(actor,elbow).distanceTo(pos(actor,wrist))-length)<1e-5);
      assert.ok(pos(actor,'finger1-3.'+arm).distanceTo(end)<.07);
      assert.ok(pos(actor,'finger3-3.'+arm).distanceTo(pos(actor,wrist))<.122);
      actor.update(1.44,{fight:{action:'punch',phase:1,side}});
      assert.ok(pos(actor,far).distanceTo(start)<.10);
      assert.deepEqual(actor.group.position.toArray(),[-22,.13,37]);
      assert.equal(actor.group.rotation.y,1.72);
    }
  }
});

test('guard and recoil react immediately and blend back into the on-foot controller',()=>{
  const actor=createCharacter({role:'player'});
  actor.update(1,{fight:{action:'idle'}});
  const hand=pos(actor,'wrist.R'), head=pos(actor,'head');
  actor.update(1.22,{fight:{action:'guard'}});
  assert.ok(pos(actor,'wrist.R').y>hand.y+.10);
  assert.ok(pos(actor,'wrist.R').distanceTo(pos(actor,'wrist.L'))<.23);
  actor.update(1.32,{fight:{action:'hit',phase:.2}});
  assert.ok(pos(actor,'head').z>head.z+.15);
  const skin=joint(actor,'player-skin');
  assert.ok(skin.morphTargetInfluences[skin.morphTargetDictionary.blink]>.72);
  for(let i=1;i<44;i++) actor.update(1.32+i/60);
  assert.ok(pos(actor,'wrist.R').y<hand.y-.14);
});

test('fall, floor contact and recovery keep a tethered helmet, hair and body clear of the pavement',()=>{
  for(const role of ['clerk','player','guard']) {
    const actor=createCharacter({role});
    const sample=new Vector3();
    let head=pos(actor,'head'),bottom=head.y;
    for(let i=0;i<=168;i++) {
      actor.update(.8+i/60,{fight:{action:'down',side:1,phase:i/168}});
      const next=pos(actor,'head');
      assert.ok(head.distanceTo(next)<.14);
      head=next;
      bottom=Math.min(bottom,head.y);
      if(i===80) {
        actor.group.updateMatrixWorld(true);
        actor.group.traverse(node=>{
          if (!node.isMesh) return;
          for(let k=0;k<node.geometry.attributes.position.count;k+=4) {
            node.getVertexPosition(k,sample).applyMatrix4(node.matrixWorld);
            assert.ok(sample.y>=-.013,node.name+' '+sample.y);
          }
        });
      }
    }
    assert.ok(bottom<.28 && head.y>1.29,role);
  }
});

test('a moving attack retains walking contacts, tolerates bad samples and never affects a seated rider',()=>{
  const walk=createCharacter({role:'player'}),reference=createCharacter({role:'player'});
  const ride=createCharacter({role:'player',seated:true});
  const action={action:'punch',phase:PUNCH_CONTACT,side:-1};
  for(let i=0;i<60;i++) {
    reference.group.position.z=walk.group.position.z=-i/30;
    walk.update(i/60,{motion:'walk',speed:2,fight:action});
    reference.update(i/60,{motion:'walk',speed:2});
    if(i>32) for (const side of ['L','R']) {
      const shoe='foot.'+side;
      assert.ok(pos(walk,shoe).distanceTo(pos(reference,shoe))<.001);
    }
  }
  assert.ok(walk.locomotion.weight>.9 && pos(walk,'wrist.L').z<-.60);
  walk.update(1,{fight:{action:'hit',phase:NaN,weight:Infinity}});
  assert.ok(walk.group.getObjectsByProperty('isBone',true)
    .every(b=>Number.isFinite(b.position.length()+b.quaternion.length())));
  ride.update(1,{speed:10});
  const before=pos(ride,'wrist.L');
  ride.update(1,{speed:10,fight:action});
  assert.ok(before.distanceTo(pos(ride,'wrist.L'))<1e-5);
});
