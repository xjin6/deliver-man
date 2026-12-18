import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { createPhysicsWorld } from '../physics/world.js';
import { createRoomPhysics, roomBounds, roomPlan, near } from '../interiors/layout.js';
import { nearestEntrance } from '../interiors/tour.js';
import { createCity } from '../city3d.js';
import { createRealDistrict } from '../real-maps/district.js';
import { selectionFromHash } from '../real-maps/catalog.js';

test('entrance chooses the nearest visible door only after leaving assist and slowing down', () => {
  const player={x:0,z:0,speed:0};
  const a={x:1,z:0},b={x:2.3,z:0};
  assert.equal(nearestEntrance([b,a],player,()=>true),a);
  assert.equal(nearestEntrance([a,b],player,p=>p===b),b);
  for(const p of [{z:12},{cruise:true},{speed:7},{speed:-3}])
    assert.equal(nearestEntrance([a,b],{...player,...p},()=>true),null);
});

test('all mapped services and additional shopfronts have a valid room, a clear approach and a free spawn', () => {
  for (const id of ['qinghe','beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou']) {
    const data=selectionFromHash('city='+id).data;
    const scene=new Scene();
    const city=data ? createRealDistrict(scene,data) : createCity(scene);
    const all=[...city.locations,...city.streetscape.entrances];
    assert.ok(all.length>=18,id);
    assert.equal(new Set(all.map(p=>p.id)).size,all.length);
    for(const p of all) {
      assert.ok(Number.isFinite(p.x+p.z));
      const plan=roomPlan(p);
      assert.ok(plan.variant>=1 && plan.variant<=(p.type==='restaurant'?3:4));
      if (p.type==='customer') assert.equal(roomPlan(p,true).area,'flat');
      const visible=q=>!data||city.clearSegment(p,q,.03);
      assert.equal(nearestEntrance(all,{...p,speed:0},visible)?.id,p.id,id+' '+p.id);
      assert.ok(!plan.people.some(person=>near(person,plan.spawn,.8)));
    }
  }
});

test('swept interior movement blocks furniture, the shopkeeper and outer walls while keeping service points reachable', async t => {
  const physics=await createPhysicsWorld();
  t.after(physics.dispose);
  function make(area) {
    const plan=roomPlan(area==='shop'?{id:'r1',type:'restaurant'}:{id:'c1',type:'customer'},area==='flat');
    const room=createRoomPhysics(physics.RAPIER,plan);
    t.after(room.dispose);
    return {plan,room};
  }
  const {plan,room}=make('shop');
  const stop=room.walk(plan.spawn,0,-20);
  assert.ok(near(stop,plan.service,1.1));
  assert.ok(stop.z>-1.62);
  assert.ok(room.walk({x:0,z:.4},7,0).x<2.5);
  const edge=room.walk(plan.spawn,0,50);
  assert.ok(edge.z<roomBounds.z-.33);
  const npc=plan.people[1];
  assert.ok(room.walk({x:0,z:npc.z},-3,0).x>npc.x+.65);
  const lobby=make('lobby');
  const lift=lobby.room.walk(lobby.plan.spawn,0,-100);
  assert.ok(near(lift,lobby.plan.lift,1.4));
  const desk=lobby.room.walk({x:-2.32,z:2},0,-11);
  assert.ok(near(desk,lobby.plan.service,1.9));
  const upstairs=make('flat');
  const flat=upstairs.room.walk(upstairs.plan.spawn,0,-3.9);
  assert.ok(near(flat,upstairs.plan.service,1));
  assert.ok(upstairs.room.walk({x:2,z:3.4},0,-4).z>1.7);
  assert.ok(near(upstairs.room.walk(flat,0,11),upstairs.plan.lift,1.55));
});
