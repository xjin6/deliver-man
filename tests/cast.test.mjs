import test from 'node:test';
import assert from 'node:assert/strict';
import {createCasting,appearanceKey,appearanceStore,defaultLook,personFor,sanitizeLook,sculptKeys} from '../cast.js';
import {createCharacter} from '../character-model.js';
import {createScooterFleet} from '../street-action/scooters.js';
import {createCrowd} from '../crowd-collision.js';
import {Scene,Vector3} from 'three';
import {createRider} from '../rider3d.js';
import {createCrash} from '../physics/crash.js';
import {createPhysicsWorld} from '../physics/world.js';

test('a neighbourhood has stable named residents and avoids dressing neighbours alike',()=>{
  const cast=createCasting('beijing');
  const seen=new Set();
  const jobs=['student','neighbour','commuter','shopper','tourist','runner','coffee','phone','customer','worker'];
  let twin=0;
  for(let k=0;k<350;k++){
    const spot={x:k%20*3,z:Math.floor(k/20)*3};
    const p=cast.choose('pedestrian-'+k,jobs[k%10],spot);
    const same=cast.choose('pedestrian-'+k,'runner',{x:2,z:2});
    assert.equal(p,same);
    assert.ok(!seen.has(appearanceKey(p)));
    seen.add(appearanceKey(p));
    if (k) {
      const q=cast.choose('pedestrian-'+(k-1),'shopper',spot);
      if(q.profile.style===p.profile.style&&q.profile.shirt===p.profile.shirt)twin++;
    }
    assert.equal(p.profile.shirt,p.palette.shirt);
    assert.equal(p.profile.pants,p.palette.pants);
  }
  const s=cast.stats();
  assert.deepEqual([s.distinct,s.residents,s.faces,s.styles,s.hair],[350,350,24,12,8]);
  assert.equal(twin,0);
  const resident=personFor('beijing/tea/1','commuter');
  assert.deepEqual(personFor('beijing/tea/1','commuter'),resident);
  assert.notEqual(appearanceKey(personFor('shanghai/tea/1','commuter')),appearanceKey(resident));
});

test('three saved outfits and current look persist independently and invalid imports are rejected',()=>{
  const data=new Map(),storage=()=>({getItem:key=>data.get(key), setItem:(k,v)=>data.set(k,v)});
  const a=appearanceStore(storage);
  for(let i=0;i<3;i++)a.save(i,{...defaultLook,style:i,face:8+i,mandible:40,shirt:0xa86521});
  const next={...defaultLook,style:11,beard:2};
  a.apply(next);
  const b=appearanceStore(storage);
  assert.deepEqual(b.current,next);
  assert.deepEqual(b.slots.map(x=>x.style),[0,1,2]);
  assert.ok(b.slots.every(x=>x.mandible===40&&x.shirt===0xa86521));
  const bad={style:'3',hair:-1,helmet:44,skin:NaN,pattern:Infinity,noHelmet:0,alae:420};
  assert.deepEqual(sanitizeLook(bad),{...defaultLook,alae:100});
  assert.equal(appearanceStore(()=>{throw Error('Private storage')}).apply(next),false);
  assert.equal(b.save(3,next),false);
});

test('manual face edits persist in talk, walk and ride without mutating shared face data',()=>{
  const profile={...defaultLook,style:9,accessory:2,face:2,beard:1};
  const foot=createCharacter({role:'player',profile}),ride=createCharacter({role:'player',profile,seated:true});
  const features=m=>{
    const skin=m.group.getObjectByName('player-skin');
    return sculptKeys.map(k=>skin.morphTargetInfluences[skin.morphTargetDictionary[k]]);
  };
  const initial=features(foot);
  assert.deepEqual(features(ride),initial);
  const adjusted=Object.fromEntries(sculptKeys.map(k=>[k,56]));
  foot.sculpt(adjusted);
  assert.ok(features(foot).every((n,i)=>n!==initial[i]));
  assert.deepEqual(features(ride),initial);
  ride.sculpt(adjusted);
  for (let i=0;i<24;i++) {
    foot.update(i/60,{motion:'talk'});
    ride.update(i/60,{motion:'ride',speed:7});
    assert.deepEqual(features(foot),features(ride));
  }
  foot.sculpt({});
  assert.deepEqual(features(foot),initial);
  foot.dispose();ride.dispose();
});
test('changing the lower garment keeps its skeleton while producing distinct silhouettes',()=>{
  const actor=createCharacter({role:'player',profile:{...defaultLook,style:1}});
  const clothes=actor.group.getObjectByName('player-clothes');
  const initial=clothes.skeleton,variants=new Set();
  for(let i=0;i<=5;i++) {
    actor.wardrobe.setProfile({...defaultLook,style:1,bottom:i});
    assert.equal(initial,clothes.skeleton);
    assert.equal(clothes.material.userData.swatches.trousers.value,i);
    variants.add(clothes.geometry.attributes.position);
    assert.ok(clothes.geometry.attributes.position.array.every(Number.isFinite));
  }
  assert.equal(variants.size,6);
  actor.dispose();
});

test('a customized rider keeps their appearance and all joints through a crash and remount',async t=>{
  const physics=await createPhysicsWorld();
  const scene=new Scene(), crowd=createCrowd();
  const fleet=createScooterFleet({scene,crowd,profile:defaultLook});
  const {rider}=fleet;
  const changed={...defaultLook,style:10,face:22,accessory:3,helmet:4};
  rider.redress(createCharacter({role:'player',seated:true,profile:changed}));
  rider.update(15,0,2);
  const person=rider.group.getObjectByName('character-player');
  const crash=createCrash({physics,scene,rider});
  t.after(()=>{crash.dispose();physics.dispose();});
  assert.ok(crash.start({speed:15}));
  for(let i=0;i<90;i++){physics.step();crash.afterStep(1/60);crash.render(1);}
  assert.equal(crash.stats().ragdollBodies,17);
  crash.reset();rider.setMounted(false);rider.setMounted(true);
  assert.equal(rider.group.getObjectByName('character-player'),person);
  assert.equal(person.userData.appearance.style,10);
  assert.equal(person.userData.portrait.face,22);
  assert.ok(person.getObjectByName('courier-helmet').visible);
  assert.equal(person.getObjectByName('player-rain-vest').visible,false);
  assert.equal(physics.world.impulseJoints.len(),0);
});

test('the five rider builds preserve the pose on both grips during hard steering',()=>{
  const shapes=new Set(),tip=new Vector3();
  for(let build=0;build<5;build++){
    const rider=createRider({profile:{...defaultLook,style:build,build}});
    const rig=rider.group.getObjectByName('character-player');
    const bars=rider.group.getObjectByName('scooter-handlebars');
    shapes.add(rig.scale.x);
    for(let frame=0;frame<48;frame++) {
      const steering=Math.sin(frame*.29);
      rider.update(6,steering,frame/60,{wheelSteer:.47*steering,lean:.24*steering,acceleration:3});
      rig.updateWorldMatrix(true,true);
      for(const side of ['L','R']){
        rig.getObjectByName('finger3-1.'+side).getWorldPosition(tip);
        bars.worldToLocal(tip);
        assert.ok(Math.abs(Math.abs(tip.x)-.3)<.027);
        assert.ok(Math.hypot(tip.y,tip.z)<.046,'hand detached on build '+build);
      }
    }
    rider.pilot.dispose();
  }
  assert.equal(shapes.size,5);
});
