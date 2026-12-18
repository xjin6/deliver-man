import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { createCrowd } from '../crowd-collision.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createWorldLife } from '../world-life.js';
import { createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createStreetFight } from '../street-action/fight.js';

const dt=1/60;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function setup(positions=[[0,-.98]]) {
  const crowd=createCrowd(),events=[],actors=new Map();
  const player={x:0,z:0,heading:0,time:0};
  positions.forEach(([x,z],i)=>crowd.set('p'+i,{x,z}));
  const owner={
    setFight(id,control) {
      if(!id.startsWith('p'))return false;
      if(control)actors.set(id,control);
      else actors.delete(id);
      return true;
    }
  };
  const fight=createStreetFight({crowd,extra:owner,onEvent:e=>events.push(e)});
  function tick(count,options={}) {
    for(let i=0;i<count;i++) {
      player.time+=dt;
      crowd.beginFrame();
      crowd.setPlayer(player,true);
      fight.update(player,dt,options);
      for(const b of crowd.snapshot()) {
        assert.ok(Number.isFinite(b.x+b.z+b.heading));
        assert.ok(crowd.canPlace(b.id,b,b),b.id+' should remain clear of other bodies');
      }
    }
    return fight.stats();
  }
  return {fight,player,events,actors,tick,crowd};
}

test('the swing commits exactly once on the contact frame and alternates hands',()=>{
  const {fight,tick,events}=setup();
  assert.ok(fight.punch('p0'));
  assert.equal(fight.punch('p0'),false);
  assert.equal(tick(10).hits,0);
  assert.equal(fight.pose.action,'punch');
  assert.equal(tick(3).hits,1);
  assert.ok(fight.pose.phase>=.43);
  assert.ok(fight.punch('p0'));
  assert.equal(fight.punch('p0'),false);
  assert.equal(tick(30).hits,2);
  assert.deepEqual(events.filter(e=>e.type==='hit').map(e=>e.side),[1,-1]);
  const frame=fight.stats();
  frame.opponents[0].pose.action='corrupt';
  assert.notEqual(fight.stats().opponents[0].pose.action,'corrupt');
});

test('empty clicks can miss, and a moving or occluded target cannot be hit through a wall',()=>{
  const {fight,crowd,tick}=setup();
  fight.punch(null,Math.PI);
  assert.equal(tick(45).hits,0);
  crowd.setWorldClear((a,b)=>b.z>-.5 && a.z>-.5);
  fight.punch('p0');
  assert.equal(tick(45).hits,0);
  crowd.setWorldClear(()=>true);
  fight.punch('p0');
  tick(8);
  crowd.set('p0',{x:0,z:-3});
  const result=tick(30);
  assert.equal(result.hits,0);
  assert.equal(result.punches,3);
  assert.equal(result.opponents.length,0);
});

test('an aimed click closes a short gap and manual movement can cancel the approach',()=>{
  const {fight,player,tick}=setup([[.5,-3.6]]);
  fight.punch('p0');
  tick(8);
  assert.ok(fight.locked && fight.pose.speed>2);
  const z=player.z;
  assert.equal(tick(20,{moving:true}).punches,0);
  assert.equal(player.z,z);
  fight.punch('p0');
  assert.equal(tick(74).hits,1);
  assert.ok(distance(player,{x:.5,z:-3.6})<1.1);
});

test('guard absorbs a face-on reply, releasing it restores incoming hits',()=>{
  const {fight,tick}=setup();
  fight.punch();
  tick(16);
  fight.guard(true);
  const guarded=tick(100,{heading:0});
  assert.ok(guarded.blocks>0);
  assert.equal(guarded.health,100);
  assert.equal(guarded.pose.action,'guard');
  fight.guard(false);
  assert.ok(tick(130).health<100);
  fight.reset();
  assert.equal(fight.active,false);
  assert.equal(fight.stats().blocks,0);
});

test('a downed opponent recovers, relinquishes its rig and does not immediately restart the fight',()=>{
  const {fight,tick,actors}=setup();
  for(let i=0;i<3;i++) {
    assert.ok(fight.punch('p0'));
    tick(28);
  }
  assert.equal(fight.stats().knockdowns,1);
  assert.equal(actors.get('p0').pose.action,'down');
  tick(190);
  assert.equal(actors.size,0);
  assert.equal(fight.engaged,false);
  fight.punch();
  assert.equal(tick(45).hits,3);
});

test('responders fill distinct slots, stagger replies and release everyone on player recovery',()=>{
  const {fight,tick,actors,events}=setup([[0,-1],[1.5,-3],[-2,-2],[2,3],[-1,-6]]);
  fight.punch();
  const encircled=tick(185);
  assert.equal(actors.size,3);
  assert.ok(encircled.opponents.every(p=>distance(p,{x:0,z:0})<1.65));
  assert.ok(encircled.opponents.some(p=>p.x<-.5) && encircled.opponents.some(p=>p.x>.5));
  for(let i=0;i<450&&!fight.down;i++)tick(1);
  assert.ok(fight.down && fight.locked);
  assert.equal(fight.health,0);
  assert.equal(fight.punch(),false);
  const replies=events.filter(e=>e.type==='hit'&&e.target==='player');
  assert.ok(new Set(replies.map(e=>e.source)).size>=3);
  assert.ok(replies.slice(1).every((e,i)=>e.time-replies[i].time>.5));
  const recovered=tick(185);
  assert.equal(recovered.health,100);
  assert.equal(recovered.defeats,1);
  assert.equal(recovered.active,false);
  assert.equal(actors.size,0);
});

test('a vehicle takeover starts a chase, permits a later confrontation and can end by driving away',()=>{
  const {fight,tick,player,actors}=setup([[-1.6,0],[3,1],[5,0]]);
  fight.provoke('p0');
  const pursued=tick(70,{enabled:false,driving:true});
  assert.equal(pursued.opponents.length,3);
  assert.equal(pursued.pose,null);
  assert.equal(pursued.taken,0);
  assert.ok(tick(75).taken>0);
  player.x=45;
  tick(1,{enabled:false,driving:true});
  assert.equal(actors.size,0);
  assert.ok(!fight.active);
  player.x=0;
  fight.provoke();
  assert.ok(tick(1,{enabled:false,driving:true}).opponents.length);
  tick(1,{enabled:false});
  assert.equal(actors.size,0);
});

test('responders walk around either side of a parked taxi without crossing it',()=>{
  for(const dir of [-1,1]){
    const {crowd,fight,tick}=setup([[dir*6,0]]);
    crowd.set('taxi',{x:dir*3,z:0},{kind:'vehicle',heading:0});
    fight.provoke('p0');
    let peak=0;
    for(let i=0;i<280;i++) peak=Math.max(peak,Math.abs(tick(1).opponents[0].z));
    assert.ok(peak>2.39);
    assert.ok(fight.stats().taken>0);
  }
});

test('the waterfront courier and actual pedestrians can share a fight, then resume their own jobs',()=>{
  const scene=new Scene(), crowd=createCrowd(), city=createCity(scene);
  const surroundings=[...city.colliders,...createWaterfront(scene).colliders];
  const life=createWorldLife(scene,{locations:city.locations,crowd,scenery:surroundings});
  const street=createEncounterWorld(scene,{locations:city.locations,crowd,
    colliders:[...surroundings,...life.closures,...life.solidProps]});
  const fight=createStreetFight({crowd,street,life});
  const player={x:197.03,z:96,time:0,heading:0};
  function frame(){
    player.time+=dt;
    crowd.beginFrame();
    crowd.setPlayer(player,true,{x:196,z:96,heading:0});
    fight.update(player,dt);
    life.update(player.time,dt,{rider:player,witness:fight.active?player:null});
    street.update(player.time,dt,player);
  }
  frame();
  fight.punch('rider-bay');
  for(let i=0;i<155;i++)frame();
  assert.equal(fight.stats().hits,1);
  const courier=street.get('rider-bay');
  assert.ok(courier.fight);
  assert.equal(street.nearest(player,5,a=>a.id===courier.id),null);
  const helper=fight.stats().opponents.find(a=>a.id.startsWith('pedestrian-'));
  assert.ok(helper);
  const actor=scene.getObjectByName(helper.id);
  assert.ok(actor.getObjectByName('walking-civilian'));
  assert.ok(distance(actor.position,helper)<.001);
  assert.ok(life.populationStats().articulated<=7);
  fight.disengage();
  frame();
  assert.equal(courier.fight,undefined);
  assert.equal(street.nearest(courier,1)?.id,courier.id);
  assert.ok(crowd.snapshot().some(a=>a.id===helper.id));
});
