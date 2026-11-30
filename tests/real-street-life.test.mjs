import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRealDistrict } from '../real-maps/district.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createWorldLife } from '../world-life.js';
import { createEncounterWorld } from '../encounter-world.js';

for (const selection of ['beijing', 'beijing&buildings=cmab', 'beijing&buildings=globfp', 'shanghai', 'guangzhou']) {
  test(selection + ': mapped doorways, pedestrian lanes and courier pickup share the same unobstructed streets', () => {
    const scene = new THREE.Scene();
    const data = selectionFromHash('#city=' + selection).data;
    const district = createRealDistrict(scene, data);
    const life = createWorldLife(scene, { district });
    const street = createEncounterWorld(scene, { district, locations:district.locations, colliders:district.colliders });
    assert.deepEqual(life.closures, []);
    assert.equal(life.signalAt(0,0), null);
    assert.equal(scene.getObjectByName('visible-road-closure'), undefined);
    assert.ok(district.walkerPaths.length >= 5);
    for (const {a,b} of district.walkerPaths) {
      assert.ok(district.clearSegment(a,b,.2), 'a pedestrian route crosses fixed scenery');
    }
    for (const p of district.locations) {
      assert.equal(street.nearest(p,4,actor => actor.locationId === p.id)?.locationId, p.id);
      const direction=p.approach, front=p.front;
      const inside={x:front.x-direction.x*.75, z:front.z-direction.z*.75};
      assert.equal(street.nearest(inside,10,actor => actor.locationId === p.id), null, 'cannot talk through the facade');
    }
    const mobile=street.get('rider-loop');
    assert.ok(mobile?.mounted);
    const observer={x:10000,z:10000};
    let collected=false, returned=false;
    for (let frame=0; frame<900; frame++) {
      const time=frame*.1;
      street.update(time,.1,observer);
      life.update(time,.1);
      if (frame % 10 === 0) {
        for (const actor of street.actors) {
          assert.ok(district.freeAt(actor.x,actor.z,.16),actor.id+' walked into a wall or water');
        }
      }
      collected ||= mobile.carrying;
      returned ||= collected && mobile.mounted && !mobile.carrying;
      if(returned)break;
    }
    assert.ok(collected, 'courier reached the restaurant and picked up the bag');
    assert.ok(returned, 'courier returned to its parked scooter and rode off');
    street.reset();life.reset();
    assert.ok(mobile.mounted && !mobile.carrying);
  });
}
