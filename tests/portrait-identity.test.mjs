import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createCharacter} from '../character-model.js';
import {hairColors} from '../portraits/index.js';
import {defaultLook} from '../cast.js';

test('all 24 face recipes share the same rig but produce distinct anatomy during speech',()=>{
  let shared=null;
  const signatures=new Set();
  for(let face=0;face<24;face++){
    const actor=createCharacter({role:'player',profile:{...defaultLook,face}});
    const skin=actor.group.getObjectByName('player-skin');
    shared??=skin.geometry;
    assert.equal(skin.geometry,shared);
    const keys=['age','fullness','contour','taper','alae','lipBow'];
    const morph=key=>skin.morphTargetInfluences[skin.morphTargetDictionary[key]];
    const before=keys.map(morph);
    assert.ok(before.every(Number.isFinite));
    for(const key of keys) {
      const layer=shared.morphAttributes.position[skin.morphTargetDictionary[key]];
      assert.equal(layer.count,shared.attributes.position.count);
      assert.ok(layer.array.some(x=>Math.abs(x)>.001));
    }
    actor.update(1,{motion:'talk'});
    assert.deepEqual(keys.map(morph),before);
    signatures.add(before.join(':'));
    actor.dispose();
  }
  assert.equal(signatures.size,24);
});

test('fitted haircuts use shared meshes, valid indices and head-local transformations on each rig',()=>{
  for(let variant=0;variant<3;variant++)for(let hair=0;hair<8;hair++){
    const profile={...defaultLook,style:2,hair,hairTone:hair,accessory:hair%6,face:hair+8*variant};
    const actor=createCharacter({role:'civilian',variant,profile});
    const head=actor.group.getObjectByName('head');
    const base=actor.group.getObjectByName('civilian-hair');
    assert.equal(base.visible,!hair);
    if(hair) {
      const obj=head.children.find(o=>o.name.startsWith('portrait-hair-'));
      assert.ok(obj && obj.geometry.index.count>2700);
      const {position:p,uv}=obj.geometry.attributes;
      assert.equal(p.count,uv.count);
      assert.ok(obj.geometry.index.array.every(i=>i<p.count));
      assert.ok(p.array.every(n=>Number.isFinite(n)&&Math.abs(n)<.23));
      if(hair===5)assert.ok(head.getObjectByName('portrait-knot'));
      if(hair===6)assert.ok(head.getObjectByName('portrait-cap'));
      const second=createCharacter({role:'civilian',variant,profile:{...profile,hairTone:(hair+1)%8}});
      const other=second.group.getObjectByName(obj.name);
      assert.equal(other.geometry,obj.geometry);
      assert.notEqual(other.material,obj.material);
      second.dispose();
    }
    if(profile.accessory)assert.ok(head.getObjectByName('portrait-'+profile.accessory));
    actor.update(1,{motion:'walk',speed:1.42});
    const pos=head.getWorldPosition(new Vector3());
    assert.ok(pos.y>1.12 && pos.y<2);
    actor.dispose();
  }
  assert.equal(new Set(hairColors).size,8);
});

test('standing player, seated courier and clerk retain the correct headgear and secondary motion',()=>{
  const profile={...defaultLook,noHelmet:true,hair:7,face:21,accessory:2,beard:3};
  const standing=createCharacter({role:'player',profile}), seated=createCharacter({role:'player',seated:true,profile});
  const clerk=createCharacter({role:'clerk',profile:{...profile,noHelmet:false}});
  assert.ok(standing.group.getObjectByName('portrait-hair-bob01'));
  assert.equal(standing.group.getObjectByName('courier-helmet'),undefined);
  assert.ok(seated.group.getObjectByName('courier-helmet'));
  assert.equal(seated.group.getObjectByName('portrait-hair-bob01'),undefined);
  assert.equal(standing.group.userData.portrait.age,seated.group.userData.portrait.age);
  assert.ok(clerk.group.getObjectByName('clerk-hair').visible);
  assert.equal(clerk.secondaryMotion.stats().hair.particles,30);
  for(const actor of [standing,seated,clerk]) {actor.dispose();actor.dispose();}
});
