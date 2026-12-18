import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from 'three';
import {createCrowd} from '../crowd-collision.js';
import {createCourierRun} from '../encounter-courier.js';
import {createScooterFleet} from '../street-action/scooters.js';
import {createPlayerMovement} from '../player-movement.js';
import {createPhysicsWorld} from '../physics/world.js';
import {createVehicleDamage} from '../physics/damage.js';
import {createCrash} from '../physics/crash.js';
import {createEncounters} from '../encounters.js';
import {pickPerson,screenPeople} from '../street-action/controls.js';

function setup(){
  const scene=new Scene(), crowd=createCrowd();
  const fleet=createScooterFleet({scene,crowd});
  const home=fleet.rider.group;
  const starting={x:0,z:0,heading:0};
  const p={x:1,z:0,heading:0,time:0};
  const streetPlay={onFoot:true,parked:starting,boardBike(next) {
    this.parked=null;this.onFoot=false;
    Object.assign(p,{x:next.x,z:next.z,heading:next.heading});
    crowd.setPlayer(p,false,null);
    fleet.rider.group.position.set(p.x,0,p.z);
    fleet.rider.group.rotation.set(0,p.heading,0);
  }};
  const movement=createPlayerMovement({},crowd,()=>true);
  fleet.rider.setMounted(false);
  crowd.setPlayer(p,true,starting);
  return {scene,crowd,fleet,home,p,streetPlay,movement};
}

test('a taken bike keeps its own parts and crash rig and can be exchanged for the original bike',async t=>{
  const {scene,crowd,fleet,home,p,streetPlay,movement}=setup();
  fleet.parkScooter({id:'rider-bay',bikeX:3,bikeZ:0,heading:0},1,0);
  fleet.reset();
  const physics=await createPhysicsWorld();
  const damage=createVehicleDamage({physics,scene,rider:fleet.rider});
  const crash=createCrash({physics,scene,rider:fleet.rider});
  t.after(()=>{crash.dispose();damage.dispose();physics.dispose()});
  const pilot=home.getObjectByName('character-player');
  assert.equal(fleet.switchTo(p,streetPlay,null,movement).owner,'rider-bay');
  const blue=fleet.rider.group;
  assert.notEqual(blue,home);
  assert.equal(blue.getObjectByName('character-player'),pilot);
  assert.equal(home.getObjectByName('character-player'),undefined);
  assert.equal(crowd.snapshot().find(b=>b.id==='scooter-home').x,0);
  damage.impact(p,12);
  assert.equal(blue.getObjectByName('right-mirror').visible,false);
  assert.equal(home.getObjectByName('right-mirror').visible,true);
  assert.ok(crash.start({speed:14}));
  for(let i=0;i<20;i++) {physics.step();crash.afterStep();crash.render();}
  assert.equal(crash.stats().ragdollBodies,17);
  assert.equal(home.position.x,0);
  crash.reset();
  streetPlay.onFoot=true;
  streetPlay.parked={x:p.x,z:p.z,heading:0};
  p.x=1.55;
  crowd.setPlayer(p,true,streetPlay.parked);
  assert.equal(fleet.switchTo(p,streetPlay,null,movement).first,false);
  assert.equal(fleet.rider.group,home);
  assert.equal(home.getObjectByName('character-player'),pilot);
  assert.equal(fleet.stats().taken,1);
  assert.equal(blue.getObjectByName('right-mirror').visible,false);
  damage.reset();
  fleet.reset();
  assert.equal(fleet.stats().taken,0);
  assert.ok(blue.getObjectByName('right-mirror').visible);
});

test('a moving courier dismounts and stops writing the bike transform, then resumes on shift reset',()=>{
  const {scene,crowd,fleet,p,streetPlay,movement}=setup();
  const mobile=createCourierRun(scene,{name:'Tea',x:-49,z:82},0,null,crowd);
  p.x=mobile.actor.x+1.28;p.z=mobile.actor.z;
  crowd.setPlayer(p,true,streetPlay.parked);
  mobile.update(0,1/60,p);
  assert.ok(mobile.vehicle().occupied);
  const stolen=fleet.switchTo(p,streetPlay,mobile,movement);
  assert.equal(stolen.id,'loop');
  assert.equal(mobile.actor.mounted,false);
  assert.ok(crowd.snapshot().some(a=>a.id==='rider-loop'&&a.kind==='person'));
  assert.ok(!crowd.snapshot().some(a=>a.id==='rider-loop-bike'));
  fleet.rider.group.position.set(-34,0,92);
  for(let i=0;i<600;i++){
    mobile.update(i/30,1/30,p);
    assert.equal(mobile.remount(i/30),false);
  }
  assert.equal(fleet.rider.group.position.x,-34);
  assert.equal(fleet.rider.group.visible,true);
  assert.equal(mobile.vehicle(),null);
  crowd.reset();fleet.reset();mobile.reset();
  assert.equal(mobile.actor.mounted,true);
  assert.equal(fleet.id,'home');
  mobile.update(0,1/60,p);
  assert.ok(mobile.vehicle().occupied);
});

test('a blocked scooter and a bike across a wall cannot be taken',()=>{
  const {crowd,fleet,p,streetPlay,movement}=setup();
  fleet.parkScooter({id:'rider-market',bikeX:2.4,bikeZ:0,heading:0},0,0);
  fleet.reset();
  crowd.setWorldClear(()=>false);
  assert.equal(fleet.nearby(p),null);
  crowd.setWorldClear(()=>true);
  crowd.set('occupied',{x:2.4,z:0});
  assert.equal(fleet.switchTo(p,streetPlay,null,movement),null);
  assert.equal(fleet.id,'home');
  assert.equal(streetPlay.onFoot,true);
});

test('click targets exclude vehicles, distant people and those behind the camera',()=>{
  const camera=new PerspectiveCamera(55,1,.08,100);
  camera.position.set(0,1,3);
  const p={x:0,z:0};
  const people=screenPeople(camera,p,[
    {id:'player',kind:'person',...p},{id:'bike',kind:'bike',x:0,z:-1},
    ...[4,-8,-2,-1].map(z=>({id:String(z),kind:'person',x:0,z})),
  ],()=>0,800,800);
  assert.equal(people.length,2);
  assert.equal(pickPerson(people,400,400).id,'-1');
  assert.equal(pickPerson(people,16,20),null);
});

test('street incidents affect a shift without passing any delivery check',()=>{
  const rules=createEncounters();
  const clerk={id:'clerk-r1',role:'clerk',locationId:'r1',name:'Lin'};
  assert.equal(rules.recordIncident({id:clerk.id,time:1,kind:'fight'}).reputationDelta,-1);
  assert.equal(rules.recordIncident({id:'driver',time:4,kind:'vehicle'}).reputationDelta,-2);
  assert.equal(rules.state.reputation,-3);
  assert.equal(rules.relation(clerk.id),-1);
  assert.ok(rules.start(clerk,50,{order:{id:'job',status:'ready',restaurantId:'r1',pickupCode:'1234'}}).ok);
  assert.equal(rules.recordIncident({id:'driver',time:51,kind:'vehicle'}),null);
  rules.reset();
  assert.equal(rules.state.reputation,0);
});
