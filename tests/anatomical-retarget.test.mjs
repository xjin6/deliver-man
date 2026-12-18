import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createCharacter} from '../character-model.js';
import clips from '../character-motion/clips.json' with {type:'json'};
import {defaultLook} from '../cast.js';
import {createRider} from '../rider3d.js';
import {batchRider} from '../render-quality.js';

const examples=[
  ['player',175,70],['rider',195,96],['clerk',162,60],
  ['guard',174,76],['civilian',155,51],
];
const character=([role,heightCm,weightKg])=>
  createCharacter({role,profile:{...defaultLook,heightCm,weightKg}});

test('shoulder, elbow and wrist landmarks stay proportional across adults and job roles',()=>{
  for(const row of examples) {
    const actor=character(row);
    const height=row[1]*.01;
    actor.update(.5);
    const joint=name=>actor.group.getObjectByName(name+'.R').getWorldPosition(new Vector3());
    const shoulder=joint('upperarm01'),elbow=joint('lowerarm01'),wrist=joint('wrist');
    assert.ok(shoulder.distanceTo(elbow)/height>.17);
    assert.ok(shoulder.distanceTo(elbow)/height<.19);
    assert.ok(elbow.distanceTo(wrist)/height>.135);
    assert.ok(elbow.distanceTo(wrist)/height<.155);
    assert.ok(wrist.y/height<.52&&wrist.y/height>.44);
    assert.ok(joint('finger3-3').y<joint('upperleg01').y-.12);
    actor.dispose();
  }
});

test('each shoe rolls as a unit and contacts level ground in the supporting part of the captured walk',()=>{
  const vertex=new Vector3();
  for(const row of examples) {
    const actor=character(row);
    const mesh=actor.group.getObjectByName(row[0]+'-shoes');
    const {position,skinWeight,skinIndex}=mesh.geometry.attributes;
    const sole=[];
    for(let i=0;i<position.count;i++){
      if(position.getY(i)>.047||position.getX(i)<0)continue;
      assert.equal(mesh.skeleton.bones[skinIndex.getX(i)].name,'foot.R');
      assert.equal(skinWeight.getX(i),1);
      sole.push(i);
    }
    assert.ok(sole.length>70);
    let contacts=0;
    for(let i=0;i<108;i++){
      actor.group.position.z-=1.45/60;
      actor.update(i/60,{motion:'walk',speed:1.45});
      if(i<42)continue;
      const frame=Math.floor(actor.locomotion.phase*clips.walk.samples);
      if(clips.walk.values[frame*clips.walk.channels+39]<900)continue;
      actor.group.updateMatrixWorld(true);
      let low=Infinity;
      for(const k of sole)low=Math.min(low,mesh.getVertexPosition(k,vertex).y);
      assert.ok(low>-.004&&low<.009,row[0]+' sole clearance '+low);
      contacts++;
    }
    assert.ok(contacts>12);
    actor.dispose();
  }
});

test('a sliding courier scooter exposes its rear cargo shell to impact deformation after batching',()=>{
  const scooter=createRider();
  batchRider(scooter.group);
  const cargo=scooter.group.getObjectByName('scooter-cargo-case');
  assert.ok(cargo.isMesh && cargo.userData.crumple);
  scooter.pilot.dispose();
});
