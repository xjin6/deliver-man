import assert from 'node:assert/strict';
import test from 'node:test';
const {personalLook,casualLook,defaultLook,sanitizeLook,appearanceStore,personFor,sculptKeys}=await import('../cast.js');
const {personalFace,personalHair,cardigan}=await import('../portraits/local.js');

test('the creator is available in every build without assigning the same face to locals',()=>{
  assert.ok(personalLook);
  const reserved={face:personalFace,hair:personalHair,style:cardigan};
  assert.equal(sanitizeLook(reserved).face,personalFace);
  for(let i=0;i<240;i++){
    const {profile}=personFor('resident/'+i);
    assert.ok(profile.face<personalFace && profile.hair<personalHair && profile.style<cardigan);
  }
});

test('the first-run look never displaces a saved outfit and slots contain no artwork',()=>{
  let raw;
  const storage=()=>({getItem:()=>raw??null,setItem:(_,value)=>{raw=value;}});
  const blank=appearanceStore(storage);
  assert.deepEqual(blank.current,personalLook??defaultLook);
  assert.equal(raw,undefined);
  const existing={...defaultLook,face:12,style:5};
  blank.apply(existing);
  const favorite=personalLook??defaultLook;
  blank.save(2,{...favorite,mandible:62,lipBow:-44});
  const reload=appearanceStore(storage);
  assert.deepEqual(reload.current,existing);
  assert.deepEqual(reload.slots[2],{...favorite,mandible:62,lipBow:-44});
  assert.ok(raw.length<2048 && !raw.includes('base64'));
});

if(personalLook)test('a fitted face survives expressions, changes of clothing and riding without leaking to pedestrians',async t=>{
  const {createCharacter}=await import('../character-model.js');
  const actors=[];
  t.after(()=>actors.forEach(a=>a.dispose()));
  function spawn(role,profile,seated=false) {
    const actor=createCharacter({role,profile,seated});
    actors.push(actor);
    return actor;
  }
  const casual=spawn('player',personalLook),ride=spawn('player',personalLook,true);
  const standard=spawn('player',defaultLook),npc=spawn('civilian',personalLook);
  const part=(a,key)=>a.group.getObjectByName('player-'+key);
  assert.equal(casual.group.userData.portrait.face,personalFace);
  assert.equal(casual.wardrobe.style,-1);
  assert.equal(part(casual,'rain-vest').visible,true);
  assert.equal(casualLook.style,cardigan);
  assert.equal(casualLook.face,personalLook.face);
  assert.equal(casualLook.hair,personalLook.hair);
  assert.equal(casual.group.userData.portrait.style,personalHair);
  assert.equal(npc.group.getObjectByName('portrait-hair-fringe'),undefined);
  assert.notEqual(npc.group.userData.portrait.face,personalFace);
  assert.equal(npc.wardrobe.style,-1);
  const fringe=casual.group.getObjectByName('portrait-hair-fringe');
  assert.equal(fringe.parent.name,'head');
  assert.equal(ride.group.getObjectByName('portrait-hair-fringe'),undefined);
  assert.ok(ride.group.getObjectByName('courier-helmet'));
  const skin=part(casual,'skin');
  for(const partName of ['skin','eyes','brows','teeth','lashes']){
    const mesh=part(casual,partName);
    assert.equal(mesh.geometry,part(ride,partName).geometry);
    assert.notEqual(mesh.geometry.attributes.position,part(standard,partName).geometry.attributes.position);
    assert.equal(mesh.skeleton,skin.skeleton);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  for(const mesh of [fringe,part(casual,'clothes'),part(ride,'clothes')]){
    const {position}=mesh.geometry.attributes;
    assert.ok(mesh.geometry.index.array.every(i=>i<position.count));
    assert.ok(position.array.every(Number.isFinite));
  }
  const face=skin.geometry.attributes.position;
  for(const style of [-1,2,cardigan]){
    casual.wardrobe.setProfile({...personalLook,style});
    assert.equal(casual.wardrobe.style,style);
    assert.equal(part(casual,'rain-vest').visible,style===-1);
    assert.equal(skin.geometry.attributes.position,face);
  }
  casual.sculpt(Object.fromEntries(sculptKeys.map(key=>[key,48])));
  const morph=name=>skin.morphTargetInfluences[skin.morphTargetDictionary[name]];
  const edited=sculptKeys.map(morph);
  assert.ok(edited.every(v=>v>0));
  let blink=false,speech=false;
  for(let i=0;i<168;i++) {
    casual.update(i/30,{motion:'talk'});
    ride.update(i/30,{motion:'ride',speed:6});
    blink ||= morph('blink')>.5;
    speech ||= morph('speech')>.06;
    assert.equal(morph('blink'),part(casual,'lashes').morphTargetInfluences[0]);
    assert.deepEqual(sculptKeys.map(morph),edited);
  }
  assert.ok(blink&&speech);
});
