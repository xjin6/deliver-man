import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three';
import { createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createCrowd } from '../crowd-collision.js';
import { createWorldLife } from '../world-life.js';
import { createEncounterWorld } from '../encounter-world.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { createTrafficClearance } from '../traffic-clearance.js';

function fixture(name, camera) {
  const scene=new Scene(), crowd=createCrowd();
  const data=selectionFromHash('#city='+name).data;
  const district=data && createRealDistrict(scene,data);
  const city=district || createCity(scene);
  const scenery=[...city.colliders,...(district?[]:createWaterfront(scene).colliders)];
  const life=createWorldLife(scene,{crowd, camera, district, locations:city.locations, scenery});
  const street=createEncounterWorld(scene,{crowd,district,locations:city.locations,
    colliders:[...scenery,...life.solidProps,...life.closures]});
  const traffic=createTrafficClearance(crowd,city.traffic);
  traffic.register();
  function tick(rider,time,wet=false) {
    crowd.beginFrame();
    crowd.setPlayer(rider,true);
    city.update(time,1/60,rider,traffic);
    life.update(time,1/60,{rider,weatherTime:wet ? 190 : 0});
    street.update(time,1/60,rider);
  }
  const people=()=>crowd.snapshot().filter(p=>p.id.startsWith('pedestrian-'));
  return {scene,city,crowd,life,tick,people};
}

for(const name of ['qinghe','beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou']) {
  test(name+' opens on populated, passable sidewalks at both starts',()=>{
    const {life,city,crowd,tick,people}=fixture(name);
    for(const p of [city.spawn??{x:6.4,z:21},city.exploreSpawn??{x:196,z:96}]) {
      for(let n=0;n<45;n++) tick(p,n/60);
      const {residents,visible,articulated,contactBodies,roles}=life.populationStats();
      assert.ok(residents>=130 && visible>=12 && roles.length>=4);
      assert.ok(articulated>0 && articulated<=7 && contactBodies<residents);
      assert.equal(people().length,contactBodies);
      for(const actor of people()) {
        assert.ok(crowd.canPlace(actor.id,actor,actor), actor.id+' overlaps another body');
        assert.ok(crowd.staticClear(actor,actor,.31),actor.id+' in a static obstacle');
      }
    }
  });
}

test('turning the camera changes GPU batches without removing collisions or interrupting a stride',()=>{
  const camera=new PerspectiveCamera(62,1.6,.05,230);
  const {life,scene,tick,people}=fixture('qinghe',camera);
  const rider={x:196,z:96};
  camera.position.set(196,2,99);
  camera.lookAt(196,1,82);
  camera.updateMatrixWorld();
  tick(rider,0);
  const before=people().map(p=>p.id);
  const layers=scene.getObjectByName('street-life').children.filter(n=>n.name.startsWith('street-')&&n.isInstancedMesh);
  assert.ok(layers.length>0 && layers.length<=9);
  const animated = layers.find(layer=>layer.visible && layer.count>0);
  const base=animated.morphTexture.image.data.slice();
  for(let i=1;i<=30;i++) tick(rider,i/60);
  assert.notDeepEqual(animated.morphTexture.image.data,base);
  camera.lookAt(211,1,105);
  camera.updateMatrixWorld();
  tick(rider,.55);
  const after=people().map(p=>p.id);
  assert.ok(before.every(id=>after.includes(id)));
  const {articulated,visible}=life.populationStats();
  const submitted=scene.getObjectByName('street-life').children
    .filter(m=>m.isInstancedMesh && m.name.endsWith('-shirt')).reduce((total,m)=>total+m.count,0);
  assert.equal(submitted+articulated,visible);
});

test('rain deploys handheld umbrellas, then dry weather and restart clear every canopy',()=>{
  const {life,scene,tick,people}=fixture('qinghe');
  const rider={x:196,z:96};
  const initial=people().length;
  tick(rider,0);
  assert.equal(life.populationStats().umbrellas,0);
  for(let i=1;i<=40;i++) tick(rider,i/60,true);
  const canopy=scene.getObjectByName('crowd-umbrella');
  assert.ok(canopy?.count>=3);
  assert.equal(canopy.count,life.populationStats().umbrellas);
  const m=new Matrix4(), p=new Vector3();
  for(let i=0;i<canopy.count;i++){
    canopy.getMatrixAt(i,m);
    p.setFromMatrixPosition(m);
    assert.ok(p.y>.75 && p.y<1.75);
    assert.ok(m.elements.every(Number.isFinite));
  }
  // Ride through the end of the shower and the last umbrella folding up.
  for(let i=41;i<=145;i++) tick(rider,i/60,false);
  assert.ok(life.weather.rain<.03);
  assert.equal(canopy.count,0);
  life.reset();
  assert.equal(people().length,initial);
  assert.equal(life.populationStats().visible,0);
  assert.equal(scene.getObjectByName('walking-civilian'),undefined);
});
