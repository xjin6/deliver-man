import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { districts } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { footprintOf } from '../real-maps/navigation.js';
import { createShamianLandmark } from '../real-maps/shamian-landmark/index.js';

const feature = districts.guangzhou.data.buildings.find(b => b.id.startsWith('way/509641361:'));
const footprint = footprintOf(feature);
const model = createShamianLandmark(footprint);
model.updateMatrixWorld(true);
const ring = model.userData.horizontalControls.map(([x,z]) => new THREE.Vector3(x,0,z));
const mix = (a,b,t) => a.clone().lerp(b,t);
const naveNorth = mix(ring[0],ring[7],.5);
const naveSouth = mix(ring[1],ring[6],.5);
const south = naveSouth.clone().sub(naveNorth).normalize();
const east = ring[7].clone().sub(ring[0]).normalize();

test('church fits the eight mapped corners for either winding and keeps the tower over the southern porch', () => {
  const reversed = {...footprint, rings:[footprint.rings[0].slice(2).concat(footprint.rings[0].slice(0,2)).reverse()]};
  const second = createShamianLandmark(reversed);
  assert.deepEqual(second.userData.horizontalControls,model.userData.horizontalControls);
  for (const p of footprint.rings[0]) assert.ok(ring.some(v=>Math.hypot(v.x-p.x,v.z-p.z)<.01));
  assert.ok(model.children.length <= 4);
  const bounds = new THREE.Box3().setFromObject(model);
  assert.ok(Math.abs(bounds.max.y-19.4)<.02);
  const porch = mix(ring[3],ring[4],.5), high = new THREE.Vector3();
  let count=0;
  for(const mesh of model.children) {
    const position=mesh.geometry.attributes.position;
    for(let i=0;i<position.count;i++){
      const p=new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      assert.ok(p.toArray().every(Number.isFinite));
      if(p.y>19.38) {high.add(p);count++;}
    }
  }
  assert.ok(count>0);
  high.multiplyScalar(1/count);
  assert.ok(Math.hypot(high.x-porch.x,high.z-porch.z)<4, 'the tower belongs over the southern entrance');
  assert.equal(createShamianLandmark({...footprint,feature:{id:'way/123:0'}}),null);
  assert.equal(createShamianLandmark({...footprint,rings:[footprint.rings[0].slice(0,7)]}),null);
});

test('Guangzhou mounts the landmark once and retains a closed OSM building collider', () => {
  const scene=new THREE.Scene();
  const city=createRealDistrict(scene,districts.guangzhou.data);
  const rendered=[];
  scene.traverse(o=>{if(o.userData.osmId==='way/509641361')rendered.push(o);});
  assert.equal(rendered.length,1);
  assert.equal(city.freeAt((naveNorth.x+naveSouth.x)/2,(naveNorth.z+naveSouth.z)/2,.3),false);
  assert.equal(city.collisionTargets.filter(o=>o.userData.entityId===feature.id).length,1);
  assert.ok(city.locations.every(p=>p.buildingId!==feature.id));
});

test('the structural mesh has a recessed southern entrance and a central northern lancet', () => {
  const walls=model.getObjectByName('shamian-church-walls');
  const hit = (point, outward, height, side) => {
    const origin=point.clone().addScaledVector(outward,1.1).addScaledVector(east,side);
    origin.y=height;
    return new THREE.Raycaster(origin,outward.clone().negate(),.02,1.75).intersectObject(walls).length>0;
  };
  const porch=mix(ring[3],ring[4],.5), north=south.clone().negate();
  assert.equal(hit(porch,south,2,0),false,'southern arch is open through the front face');
  assert.equal(hit(porch,south,2,2.38),true,'masonry flanks the arch');
  assert.equal(hit(naveNorth,north,2.6,0),false,'northern stained-glass lancet cuts through structural wall');
  assert.equal(hit(naveNorth,north,2.6,2.65),true,'wall next to the window exists');
});
