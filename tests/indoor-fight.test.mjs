import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhysicsWorld } from '../physics/world.js';
import { createStreetFight } from '../street-action/fight.js';
import { createRoomCombat } from '../interiors/combat.js';
import { roomPlan, createRoomPhysics, near } from '../interiors/layout.js';

async function visit(t,site='r1',upper=false) {
  const physics=await createPhysicsWorld(), combat=createRoomCombat();
  const plan=roomPlan({type:site.startsWith('r')?'restaurant':'customer',id:site},upper);
  const room={plan,people:plan.people.map(p=>({...p})),physics:createRoomPhysics(physics.RAPIER,plan)};
  const fight=createStreetFight({street:combat,crowd:combat.crowd,movement:combat.movement});
  const player={...plan.spawn,speed:0,heading:0,time:0};
  combat.bind(room,player);
  function step(n) {
    for (let i=0;i<n;i++) {
      player.time+=1/60;
      fight.update(player,1/60);
      combat.sync(player);
    }
  }
  t.after(()=>{fight.reset();combat.reset();room.physics.dispose();physics.dispose();});
  return {combat,room,player,step,fight};
}

test('a straight indoor walk reaches the counter, the lift and the apartment doorway',async t=>{
  for(const [site,upper] of [['r1'],['r2'],['r3'],['c1'],['c2',true]]) {
    const {combat,room,player}=await visit(t,site,upper);
    const {area,service,lift}=room.plan;
    const target=area==='lobby'?lift:service;
    for(let i=0;i<360&&!near(player,target,1.1);i++) {
      Object.assign(player,combat.movement.walk(player,0,-1.72/60));
      combat.sync(player);
    }
    assert.ok(near(player,target,1.2),area);
  }
});

test('people move aside with their own Rapier collision body and release all claims on exit',async t=>{
  const {combat,room,player,fight,step}=await visit(t);
  const initial={...room.people[2]};
  assert.ok(fight.punch(initial.id,0));
  step(180);
  const stats=fight.stats();
  assert.equal(stats.hits,1);
  assert.ok(stats.taken>=1);
  assert.deepEqual(new Set(stats.opponents.map(o=>o.id)),new Set(['civilian-room-1','civilian-room-2']));
  const helper=room.people[1];
  assert.ok(helper.control && !near(helper,room.plan.people[1],.75));
  const old=room.plan.people[1];
  const clear=room.physics.walk({x:old.x,z:old.z+.6},0,-.61);
  assert.ok(near(old,clear,.06),'old position must no longer block the aisle');
  const end=room.physics.walk(player,helper.x-player.x,helper.z-player.z);
  assert.ok(!near(end,helper,.65),'the moving person must still block the player');
  step(600);
  assert.ok(fight.stats().defeats>0 && !fight.active);
  fight.reset(); combat.reset();
  assert.equal(combat.crowd.snapshot().length,0);
  assert.ok(room.people.every(p=>!p.control));
  assert.equal(combat.setFight(initial.id,{}),false);
});

test('counters and partitions block both arm reach and target approach',async t=>{
  const {combat,player,room,fight,step}=await visit(t);
  const clerk=room.people[0];
  player.z=-1.57;combat.sync(player);
  assert.equal(combat.crowd.staticClear(player,clerk,.03),false);
  assert.equal(combat.crowd.staticClear(player,{x:.2,z:-2.02},.03),false);
  fight.punch(clerk.id,0);step(55);
  assert.equal(fight.stats().hits,0);
  assert.ok(!fight.engaged);
  assert.equal(player.z,-1.57);
  const flat=await visit(t,'c1',true);
  assert.ok(!flat.combat.crowd.staticClear({x:2,z:1.82},{x:2,z:.79},.035));
  assert.ok(flat.combat.crowd.staticClear({x:0,z:1.82},{x:0,z:.79},.32));
});

test('lobby and upstairs residents can respond once they are on the same side of the furniture',async t=>{
  for(const upper of [false,true]) {
    const {combat,room,player,fight,step}=await visit(t,'c1',upper);
    if(!upper){player.x=-3.2;player.z=1.03;combat.sync(player);}
    fight.punch(room.people[upper?0:1].id,0);
    step(156);
    assert.equal(fight.stats().hits,1);
    assert.ok(fight.stats().taken>0);
  }
});
