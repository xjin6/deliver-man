import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { createCity } from '../city3d.js';
import { createRealDistrict } from '../real-maps/district.js';
import { selectionFromHash } from '../real-maps/catalog.js';

for (const id of ['qinghe','beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou']) {
  test(id+' renders independently lit windows and accessible extra entrances without changing dispatch',()=>{
    const scene=new Scene();
    const data=selectionFromHash('#city='+id).data;
    const city=data?createRealDistrict(scene,data):createCity(scene);
    const {entrances,update,stats}=city.streetscape;
    assert.equal(city.locations.length,7);
    assert.ok(entrances.length>=6);
    assert.equal(new Set(entrances.map(p=>p.id)).size,entrances.length);
    for(const p of entrances){
      const d=Math.hypot(p.x-p.front.x,p.z-p.front.z);
      assert.ok(Math.abs(d-2)<.01 && [1,2,3].includes(p.variant));
      assert.ok(city.locations.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>20));
      if(data){
        assert.ok(city.freeAt(p.x,p.z,.75),p.id+' requires standing room');
        assert.ok(city.route(city.spawn,p).length>=2,p.id+' requires an approach');
      } else {
        assert.ok(!city.colliders.some(c=>p.x>c.minX-.75&&p.x<c.maxX+.75&&p.z>c.minZ-.75&&p.z<c.maxZ+.75));
      }
    }
    const info=stats();
    assert.equal(info.services,7);
    assert.ok(info.windows>1000&&info.shops>=entrances.length&&info.skyline>30);
    assert.ok(info.nearbyDetails>0&&info.nearbyDetails<info.detailCount);
    const glass=scene.getObjectByName('street-fronts');
    assert.ok(glass.geometry.attributes.lightLevel.count>=4*info.windows);
    const light=scene.getObjectByName('nearby-shop-light'), pools=scene.getObjectByName('shop-light-pools');
    update({...entrances[0],night:false,rain:0});
    const daylight=light.intensity;
    assert.equal(pools.visible,false);
    update({...entrances[0],night:true,rain:1});
    assert.ok(light.intensity>daylight&&pools.visible);
    update({x:10000,z:10000,night:true});
    assert.equal(light.intensity,0);
    assert.equal(stats().nearbyDetails,0);
  });
}
