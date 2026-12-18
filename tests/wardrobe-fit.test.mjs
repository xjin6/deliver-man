import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene,Vector3} from 'three';
import {createCharacter} from '../character-model.js';
import {outfitNames} from '../wardrobe/index.js';

const profile={shirt:0x365a8b,pants:0x443322,shoe:0xc4aa71,accent:0xefdfc8,style:0};
function make(role,variant=0,seated=false) {
  const actor=createCharacter({role,variant,seated,profile});
  new Scene().add(actor.group);
  const mesh=suffix=>actor.group.getObjectByName(role+'-'+suffix);
  return {actor,mesh};
}

test('all twelve tailored cuts on three bases have finite, normalized rig data and no unbound triangles',()=>{
  assert.equal(outfitNames.length,12);
  for (let variant=0;variant<3;variant++) {
    const {actor,mesh}=make('civilian',variant);
    const shapes=new Set();
    for(let style=0; style<outfitNames.length;style++) {
      actor.wardrobe.setProfile({...profile,style});
      const cloth=mesh('clothes');
      shapes.add(cloth.geometry);
      assert.equal(cloth.skeleton,mesh('skin').skeleton);
      const {attributes,index}=cloth.geometry;
      assert.ok(index.count>6500);
      for (const a of Object.values(attributes)) {
        assert.equal(a.count,attributes.position.count);
        assert.ok(a.array.every(Number.isFinite));
      }
      const {skinIndex,skinWeight}=attributes;
      assert.ok(index.array.every(v=>v<skinIndex.count));
      assert.ok(skinIndex.array.every(v=>v<cloth.skeleton.bones.length));
      let err=0;
      for(let v=0;v<skinWeight.count;v++) {
        let total=0;
        for(let k=0;k<4;k++)total+=skinWeight.getComponent(v,k);
        err=Math.max(err,Math.abs(total-1));
      }
      assert.ok(err<.005);
    }
    assert.equal(shapes.size,12);
    actor.dispose();
  }
});

test('per-person dye and pattern edits reuse skeletons and do not contaminate a neighbour',()=>{
  const a=make('civilian'),b=make('civilian');
  const left=a.mesh('clothes'),right=b.mesh('clothes');
  assert.equal(left.geometry,right.geometry);
  assert.notEqual(left.material,right.material);
  const other=right.material.userData.swatches;
  const shirt=other.fibre.value[0].clone();
  const current=left.material.userData.swatches;
  for(let pattern=0;pattern<8;pattern++){
    a.actor.wardrobe.setProfile({...profile,pattern,shirt:0xff7700});
    assert.equal(current.motif.value,pattern);
    assert.ok(other.fibre.value[0].equals(shirt));
    assert.ok(!current.fibre.value[0].equals(shirt));
  }
  let releases=0;
  left.material.addEventListener('dispose',()=>releases++);
  a.actor.dispose();a.actor.dispose();
  assert.equal(releases,1);
  b.actor.dispose();
});

test('the delivery jacket and its original face surface return after a civilian outfit is removed',()=>{
  const {actor,mesh}=make('player');
  const civilian=mesh('skin').geometry;
  assert.equal(mesh('rain-vest').visible,false);
  actor.wardrobe.setProfile({...profile,style:-1});
  assert.equal(mesh('rain-vest').visible,true);
  assert.notEqual(mesh('skin').geometry,civilian);
  assert.equal(mesh('skin').geometry.morphAttributes.position,civilian.morphAttributes.position);
  actor.wardrobe.setProfile({...profile,style:6});
  assert.equal(mesh('skin').geometry,civilian);
  assert.equal(mesh('rain-vest').visible,false);
  actor.dispose();
});

test('the seated coat raises its hem and remains articulated during movement and gestures',()=>{
  const standing=make('player'),seated=make('player',0,true);
  const coat={...profile,style:10};
  for(const {actor} of [standing,seated])actor.wardrobe.setProfile(coat);
  const hem=mesh=>{
    const {position,swatch}=mesh.geometry.attributes;
    let min=2;
    for(let i=0;i<position.count;i++)if(swatch.getX(i)!==1)min=Math.min(min,position.getY(i));
    return min;
  };
  assert.ok(hem(seated.mesh('clothes'))-hem(standing.mesh('clothes'))>.13);
  for(const {actor,mesh} of [standing,seated]){
    for(let i=0;i<64;i++){
      actor.update(i/60,actor===seated.actor?{motion:'ride',steer:.58,speed:13}:
        i<36?{motion:'walk',speed:2}: {motion:'idle',fight:{action:'punch',side:-1,phase:(i-36)/27}});
      actor.group.updateMatrixWorld(true);
      if(i%12)continue;
      const cloth=mesh('clothes'),p=new Vector3();
      for(let j=0;j<cloth.geometry.attributes.position.count;j+=32) {
        cloth.getVertexPosition(j,p);
        assert.ok(Number.isFinite(p.length())&&p.length()<2);
      }
    }
    actor.dispose();
  }
});
