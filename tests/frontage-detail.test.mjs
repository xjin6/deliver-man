import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Group} from 'three';
import {createCity} from '../city3d.js';
import {createRealDistrict} from '../real-maps/district.js';
import {selectionFromHash} from '../real-maps/catalog.js';
import {makePanels} from '../streetscape/panels.js';

test('adjacent glass and door frames expose a single continuous room at real scales',()=>{
  const root=new Group();
  const panels=makePanels(root,'beijing',{value:0});
  for(const u of [-2,0,2])panels.add('display',0,{x:u,z:0},1.3,2,2,0,1,
    {style:0,width:6,height:3.25,u,y:1.3});
  panels.finish();
  const {roomSize,roomStyle,panelSize}=root.getObjectByName('street-fronts').geometry.attributes;
  for(let pane=0;pane<3;pane++){
    const j=pane*4;
    assert.equal(roomSize.getX(j),pane*2);
    assert.equal(roomSize.getX(j+1),pane*2+2);
    assert.equal(roomSize.getZ(j),6);
    assert.equal(roomSize.getW(j),3.25);
    assert.equal(roomStyle.getX(j),0);
    assert.equal(panelSize.getZ(j),2);
    assert.equal(panelSize.getX(j),0);
    assert.equal(panelSize.getX(j+1),1);
  }
});

for(const city of ['beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou','qinghe']){
  test(city+' has furnished rooms and distance-limited near details without duplicate storefront draws',()=>{
    const root=new Scene(), data=selectionFromHash('#city='+city).data;
    const district=data?createRealDistrict(root,data):createCity(root);
    const batch=root.getObjectByName('street-fronts');
    const {roomStyle,roomSize,position}=batch.geometry.attributes;
    const rows=new Set(), accents=new Set();
    assert.equal(roomStyle.count,position.count);
    for(let i=0;i<roomStyle.count;i+=4) {
      const style=roomStyle.getX(i);
      if (style<0)continue;
      assert.ok(roomSize.getZ(i)>0&&roomSize.getW(i)>0 && style<8);
      rows.add(Math.floor(style));
      if(style>=4)accents.add(style);
    }
    assert.equal(rows.size,8);
    assert.ok(accents.size>200);
    const details=['facade-fasteners','service-pipes','window-merchandise','window-fronds'].map(n=>root.getObjectByName(n));
    district.streetscape.update(district.locations[0]);
    const counts=details.map(b=>b.count);
    assert.ok(details.every(b=>b?.isInstancedMesh && b.count>0 && b.count<b.instanceMatrix.count));
    district.streetscape.update({x:10000,z:10000});
    assert.ok(details.every(b=>b.count===0));
    district.streetscape.update({...district.locations[0],night:true});
    assert.deepEqual(details.map(b=>b.count),counts);
  });
}
