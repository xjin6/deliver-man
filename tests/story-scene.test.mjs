import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Scene, Vector3, PerspectiveCamera } from 'three';
import { createStoryScene, xiaohuaCharacterOptions } from '../story/scene.js';
import { goals } from '../story/script.js';
import { createCharacter } from '../character-model.js';
import { createCity } from '../city3d.js';
import { createRealDistrict } from '../real-maps/district.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createPhysicsWorld } from '../physics/world.js';

const point={x:0,z:0,approach:{x:0,z:1}};
const steps=Object.values(goals).flatMap(g=>g.steps).filter(step=>step.prop);
const stages=new Set(steps.map(s=>s.prop));

test('Hua has the same face, bob, glasses and knitwear on a return visit',()=>{
  const first=xiaohuaCharacterOptions(), returnVisit=xiaohuaCharacterOptions(true);
  assert.deepEqual(first,returnVisit);
  first.profile.face=14;
  assert.notEqual(first.profile.face,returnVisit.profile.face);
  const actor=createCharacter(returnVisit);
  actor.update(.7,{motion:'talk'});
  const {appearance,portrait}=actor.group.userData;
  assert.equal(appearance.shape,'kitchen');
  assert.equal(appearance.style,9);
  assert.deepEqual([portrait.face,portrait.style,portrait.ornament],[4,4,1]);
  actor.dispose();
});

test('scene streams only the current prop and releases each cached GPU resource once',()=>{
  let probes=0;
  const scene=new Scene();
  const models=createStoryScene({scene,physics:{floorAt:()=>.07,queryPath:()=>{probes++;return {blocked:false};}}});
  const resources=new Map();
  assert.equal(stages.size,7);
  for(const stage of stages){
    const frame={stage,point,player:{x:0,z:2}};
    models.update(frame);
    const object=scene.getObjectByName('story-'+stage);
    assert.ok(object);
    assert.equal(scene.children.length,1);
    assert.ok(Math.abs(new Box3().setFromObject(object,true).min.y-.07)<.005);
    const before=probes;
    for(let i=0;i<12;i++)models.update({...frame,time:i/60});
    assert.equal(probes,before);
    object.traverse(o=>{
      if(!o.isMesh)return;
      for (const resource of [o.geometry,o.material]) {
        if(resources.has(resource))continue;
        resources.set(resource,0);
        resource.addEventListener('dispose',()=>resources.set(resource,resources.get(resource)+1));
      }
    });
    models.update({...frame,player:{x:200,z:100}});
    assert.equal(object.visible,false);
    models.update({...frame,indoors:true});
    assert.equal(scene.children.length,0);
    models.update(frame);
    assert.equal(scene.children[0],object);
  }
  models.reset();
  assert.equal(scene.children.length,0);
  models.dispose();
  models.dispose();
  assert.ok(resources.size>stages.size && [...resources.values()].every(count=>count===1));
});

test('the quiet activity camera frames small subjects and lets go when the prop is hidden',()=>{
  const scene=new Scene(),models=createStoryScene({scene,physics:{floorAt:()=>0}});
  const camera=new PerspectiveCamera(53,16/9,.1,200),focus=new Vector3();
  const player={x:0,z:4};
  assert.equal(models.detailShot(camera,focus,player,0),false);
  for(const stage of ['cat','recorder']){
    models.update({stage,point,player,time:.1});
    assert.ok(models.detailShot(camera,focus,player,.5));
    const d=camera.position.distanceTo(focus);
    assert.ok(models.detailShot(camera,focus,player,2.5));
    assert.ok(camera.position.distanceTo(focus)<d);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    const head=scene.getObjectByName(stage==='cat'?'cat-head':'story-recorder');
    const view=head.getWorldPosition(new Vector3());
    if(stage==='recorder')view.y+=1.16;
    view.project(camera);
    assert.ok(Math.abs(view.x)<.6&&Math.abs(view.y)<.6&&view.z<1);
    models.update({stage,point,player:{x:300,z:300}});
    assert.equal(models.detailShot(camera,focus,player,2.5),false);
  }
  models.dispose();
});

test('Marmalade looks at the player, wags his tail, blinks and leaves the crate planted',()=>{
  const scene=new Scene(), models=createStoryScene({scene,physics:{floorAt:()=>0}});
  const frame={point,stage:'cat',dt:.8};
  models.update({...frame,time:0,player:{x:0,z:1}});
  const head=scene.getObjectByName('cat-head'), eyes=scene.getObjectByName('cat-eyes');
  const tail=scene.getObjectByName('cat-tail'), base=scene.children[0];
  const start=base.position.clone(), yaw=head.rotation.y, swing=tail.rotation.y;
  assert.ok(eyes.scale.y>.9);
  models.update({...frame,time:.61/1.46,player:{x:2,z:1}});
  assert.ok(head.rotation.y>yaw);
  assert.notEqual(tail.rotation.y,swing);
  assert.ok(eyes.scale.y<.08);
  assert.deepEqual(base.position,start);
  models.dispose();
});

test('a blocked side is skipped and tuning the radio moves the physical needle',()=>{
  const scene=new Scene(),physics={floorAt:()=>0,queryPath:(from,to)=>({blocked:to.x>0})};
  const models=createStoryScene({scene,physics});
  models.update({stage:'radio',point,frequency:89});
  assert.ok(scene.children[0].position.x<0);
  const needle=scene.getObjectByName('tuning-needle'), initial=needle.position.x;
  models.update({stage:'radio',point,frequency:97.3});
  assert.ok(needle.position.x>initial);
  models.reset();
  physics.clearOfProps=()=>false;
  models.update({stage:'photo',point});
  assert.equal(scene.children.length,0);
  models.dispose();
});

test('all scripted exterior stops preserve a clear approach on every building layer',async()=>{
  for (const region of ['qinghe','beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou']) {
    const street=new Scene(),data=selectionFromHash('#city='+region).data;
    const city=data?createRealDistrict(street,data):createCity(street);
    const fixtures=createEncounterWorld(street,{locations:city.locations,colliders:city.colliders,district:data?city:null});
    const physics=await createPhysicsWorld({city,boxes:city.colliders.concat(fixtures.colliders)});
    const scene=new Scene(),models=createStoryScene({scene,physics});
    try {
      for (const {prop,site} of steps) {
        const point=city.locations.find(p=>p.id===site);
        const label=[region,site,prop].join('/');
        models.update({stage:prop,point,player:point,rain:1,time:1.78});
        const g=scene.getObjectByName('story-'+prop);
        assert.ok(g,label);
        assert.ok(physics.queryPath(point,g.position,.36).blocked===false,label);
        const {x:nx,z:nz}=point.approach;
        const v=new Vector3();
        let clearance=Infinity;
        g.updateMatrixWorld(true);
        g.traverse(mesh=>{
          if(!mesh.isMesh||mesh.material.transparent)return;
          const p=mesh.geometry.attributes.position;
          for(let i=0;i<p.count;i++){
            v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
            clearance=Math.min(clearance,Math.abs((v.x-point.x)*nz-(v.z-point.z)*nx));
          }
        });
        assert.ok(clearance>.77,label+' narrows the scooter lane to '+clearance);
      }
    } finally {
      models.dispose();
      physics.dispose();
    }
  }
});
