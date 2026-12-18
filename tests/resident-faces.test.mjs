import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {createCharacter} from '../character-model.js';
import {defaultLook,personalLook} from '../cast.js';

test('resident skin tiles and coordinated face controls stay stable across conversation and outfits',()=>{
  const tiles=new Set(),point=new Vector3();
  for(const variant of [0,1,2]) {
    const shapes=new Set(),surfaces=new Set();
    for(let face=0;face<24;face++) {
      const profile={...defaultLook,face,style:-1};
      const actor=createCharacter({role:'civilian',variant,profile});
      const tile=actor.group.userData.residentSkin;
      assert.ok(tile>=0&&tile<48&&Number.isInteger(tile));
      tiles.add(tile);surfaces.add(tile);
      const part=name=>actor.group.getObjectByName('civilian-'+name);
      const weight=(part,key)=>part.morphTargetInfluences[part.morphTargetDictionary[key]];
      const skin=part('skin');
      const patch=skin.geometry.attributes.facePatch;
      assert.equal(skin.geometry.attributes.position.count,patch.count);
      shapes.add(skin.geometry);
      const signature=()=>['eyeSpan','eyeSlant','eyeWidth','nasalTip','mouthLength','lowerFace']
        .map(name=>weight(skin,name));
      const before=signature();
      assert.ok(before.every(Number.isFinite));
      for(const name of ['eyes','lashes','brows'])
        assert.equal(weight(part(name),'eyeSpan'),weight(skin,'eyeSpan'));
      assert.equal(weight(part('teeth'),'mouthLength'),weight(skin,'mouthLength'));
      actor.wardrobe.setProfile({...profile,style:face%12});
      actor.update(.925,{motion:'talk',intensity:.8});
      assert.equal(skin.geometry.attributes.facePatch,patch);
      assert.deepEqual(signature(),before);
      skin.getVertexPosition(180,point);
      assert.ok(point.toArray().every(Number.isFinite));
      actor.dispose();
    }
    assert.equal(shapes.size,1);
    assert.equal(surfaces.size,24);
  }
  assert.equal(tiles.size,48);
});

test('facial surface selection is isolated from the creator and follows NPC occupations',()=>{
  for(const role of ['rider','guard','clerk','player']) {
    const actor=createCharacter({role,profile:defaultLook});
    const skin=actor.group.getObjectByName(role+'-skin');
    assert.ok(skin.geometry.attributes.facePatch);
    assert.ok(Number.isInteger(actor.group.userData.residentSkin));
    assert.equal(!!actor.group.getObjectByName('hairline-fibres'),role==='player');
    actor.dispose();
  }
  if(personalLook) {
    const actor=createCharacter({role:'player',profile:personalLook});
    assert.equal(actor.group.userData.residentSkin,undefined);
    assert.equal(actor.group.getObjectByName('player-skin').geometry.attributes.facePatch,undefined);
    actor.dispose();
  }
});
