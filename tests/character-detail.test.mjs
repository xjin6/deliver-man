import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCharacter } from '../character-model.js';

function posedTriangles(mesh) {
  const { position }=mesh.geometry.attributes;
  const vertices=Array.from({ length:position.count }, (_,i)=>mesh.getVertexPosition(i,new THREE.Vector3()));
  const index=mesh.geometry.index;
  const triangles=[];
  for(let i=0;i<index.count;i+=3) {
    const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    if(ids.some(v=>position.getY(v)>.88 && position.getY(v)<1.50 && Math.abs(position.getX(v))<.245)) {
      triangles.push(new THREE.Triangle(...ids.map(v=>vertices[v])));
    }
  }
  return triangles;
}

test('vest panels stay fitted to the jacket across a running stride and the seated grip',()=>{
  const query=new THREE.Vector3(), closest=new THREE.Vector3(), normal=new THREE.Vector3();
  for(const motion of ['idle','run','ride']){
    const model=createCharacter({role:'player',seated:motion==='ride'});
    new THREE.Scene().add(model.group);
    for(let i=0;i<=42;i++) {
      if(motion==='run') model.group.position.z-=4.2/60;
      model.update(i/60,{motion,speed:motion==='run'?4.2:0});
    }
    model.group.updateMatrixWorld(true);
    const jacket=model.group.getObjectByName('player-clothes'),vest=model.group.getObjectByName('player-rain-vest');
    const base=posedTriangles(jacket);
    for(let i=0;i<vest.geometry.attributes.position.count;i+=29) {
      vest.getVertexPosition(i,query);
      let minimum=Infinity,distance=Infinity;
      for (const triangle of base) {
        triangle.closestPointToPoint(query,closest);
        const d=closest.distanceToSquared(query);
        if(d<minimum){minimum=d; distance=Math.sign(triangle.getNormal(normal).dot(closest.sub(query).negate()))*Math.sqrt(d);}
      }
      assert.ok(distance>-.009 && distance<.043,`${motion} panel ${i} has signed separation ${distance} m`);
    }
  }
});

test('facial detail is fitted per actor, eyelids carry lashes and moving eyes keep their pivots',()=>{
  for(const role of ['player','rider','clerk','guard','civilian']){
    const model=createCharacter({role,variant:2});
    const skin=model.group.getObjectByName(role+'-skin');
    const eyelashes=model.group.getObjectByName(role+'-lashes');
    const eyes=model.group.getObjectByName(role+'-eyes');
    const teeth=model.group.getObjectByName(role+'-teeth');
    assert.equal(skin.skeleton,eyelashes.skeleton);
    assert.ok(eyes.geometry.index.count/3>1800);
    assert.ok(teeth.geometry.index.count>0);
    assert.deepEqual(Object.keys(eyes.morphTargetDictionary),['gazeSide','gazeUp']);
    let blinks=0, rounded=0;
    for(let i=0;i<270;i++){
      model.update(i/60,{motion:'talk'});
      const blink=skin.morphTargetInfluences[skin.morphTargetDictionary.blink];
      assert.equal(eyelashes.morphTargetInfluences[0],blink);
      assert.ok(eyes.morphTargetInfluences.every(Number.isFinite));
      blinks+=Number(blink>.5);
      rounded=Math.max(rounded,skin.morphTargetInfluences[skin.morphTargetDictionary.roundedMouth]);
    }
    assert.ok(blinks>0 && rounded>.1);
  }
});
