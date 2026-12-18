import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Matrix4 } from 'three';
import { addSkyline, streetExits } from '../streetscape/skyline.js';
import { districts } from '../real-maps/catalog.js';

test('visual roads begin at the boundary with the correct tangent, width and no duplicates',()=>{
  const exit=streetExits(600,400);
  const a={x:118,z:23},b={x:300,z:50};
  exit.add(a,b,9);
  exit.add(a,b,9);
  exit.add({x:-300,z:0},{x:-299,z:146},7);
  exit.add({x:0,z:23},{x:0,z:198},7);
  assert.equal(exit.routes.length,1);
  const p=exit.routes[0];
  assert.equal(p.w,9);
  assert.ok(p.dx>.98 && p.dz>.14);
  const root=new Group();
  addSkyline(root,'beijing',600,400,{value:0},exit.routes);
  const matrix=new Matrix4();
  const road=root.getObjectByName('continuation-roads');
  assert.equal(road.count,1);
  road.getMatrixAt(0,matrix);
  const m=matrix.elements;
  assert.ok(Math.abs(m[12]-m[8]/2-b.x)<.0001);
  assert.ok(Math.abs(m[14]-m[10]/2-b.z)<.0001);
});

for (const [id,{data}] of Object.entries(districts)) {
  test(id+' has stable mixed silhouettes outside the playable footprint with real supports and bounded draw calls',()=>{
    const width=data?.width??440, depth=data?.depth??440;
    const root=new Group();
    const dusk={value:0};
    const sky=addSkyline(root,id,width,depth,dusk);
    assert.ok(root.children.length<=7);
    const styles=new Set(), bases=new Set();
    const heights=new Set();
    const world=new Matrix4();
    function key(m){return m[12].toFixed(2)+','+m[14].toFixed(2);}
    for(const name of ['outside-district-skyline','skyline-glass-rotundas']){
      const mesh=root.getObjectByName(name);
      const pattern=mesh.geometry.attributes.pattern;
      assert.equal(pattern.count,mesh.count);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,world);
        const m=world.elements;
        const sizeX=(Math.abs(m[0])+Math.abs(m[8]))/2;
        const sizeZ=(Math.abs(m[2])+Math.abs(m[10]))/2;
        assert.ok(Math.abs(m[12])-sizeX>width/2 || Math.abs(m[14])-sizeZ>depth/2);
        if(id==='qinghe')assert.ok(m[12]+sizeX<212,'offshore tower');
        if(m[13]-m[5]/2<=0)bases.add(key(m));
        else assert.ok(bases.has(key(m)),name+' without a podium');
        const style=pattern.getX(i);
        styles.add(style);
        assert.ok(style>=0 && style<8 && Math.abs(pattern.getY(i))>0 && pattern.getZ(i)>0);
        assert.ok(m.every(Number.isFinite));
      }
    }
    for(const t of sky.towers)heights.add(Math.round(t.height));
    assert.ok(heights.size>=22);
    assert.ok(styles.size>=7);
    assert.equal(bases.size,sky.count);
    const lights=root.getObjectByName('skyline-lights');
    sky.update();const day=lights.material.color.r;
    dusk.value=1;sky.update();
    assert.ok(lights.material.color.r>day);
    assert.deepEqual(addSkyline(new Group(),id,width,depth).towers,sky.towers);
  });
}
