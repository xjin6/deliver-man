import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { createCity } from '../city3d.js';
import { createWaterfront } from '../waterfront.js';
import { createCrowd } from '../crowd-collision.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createTrafficClearance } from '../traffic-clearance.js';
import { createWorldLife } from '../world-life.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';
import { createPlayerMovement } from '../player-movement.js';
import { selectionFromHash } from '../real-maps/catalog.js';
import { createRealDistrict } from '../real-maps/district.js';
import { createDestruction } from '../physics/destruction.js';
import { createStreetProps } from '../physics/props.js';
import { createPhysicsWorld, PHYSICS_DT as dt } from '../physics/world.js';
import { createCarControl } from '../street-action/cars.js';
import { createScooterFleet } from '../street-action/scooters.js';
import {createVehicle} from '../vehicles.js';

function controller(t, {scene,crowd,physics,city,runtime,freeAt,state,parked}) {
  const owners=[],hits=[];
  const streetPlay={onFoot:true, parked, avatar:{visible:true}, animatePedestrian(){},stop(){state.steer=state.speed=0;}};
  const control=createCarControl({scene,crowd,physics,city,runtime,freeAt,streetPlay,
    clearInput(){},notify(){},onTakeover:e=>owners.push(e),onDamage:(...args)=>hits.push(args)});
  t.after(control.dispose);
  function drive(keys,n) {
    for(let i=0;i<n;i++) {
      state.time+=dt;
      crowd.beginFrame();
      control.tick(state,dt,false);
      control.update(state,dt,{keys:new Set(keys),touches:new Map()});
      physics.step(crowd.snapshot());
    }
  }
  return {owners,control,streetPlay,drive,hits};
}

for(const name of ['qinghe','beijing','beijing&buildings=cmab','beijing&buildings=globfp','shanghai','guangzhou']){
  test(name+' has an accessible free-roam taxi and preserves the original scooter after exit',async t=>{
    const scene=new Scene(), crowd=createCrowd();
    const data=selectionFromHash('city='+name).data;
    const district=data && createRealDistrict(scene,data);
    const city=district || createCity(scene);
    const scenery=[...city.colliders,...(district?[]:createWaterfront(scene).colliders)];
    const life=createWorldLife(scene,{crowd,district,locations:city.locations,scenery});
    const colliders=[...scenery,...life.solidProps,...life.closures];
    const scooters=createScooterFleet({scene,crowd});
    const street=createEncounterWorld(scene,{crowd,district,locations:city.locations,colliders,parkScooter:scooters.parkScooter});
    scooters.reset();
    const boxes=[...colliders,...street.colliders];
    const traffic=createTrafficClearance(crowd,city.traffic);traffic.register();
    const physics=await createPhysicsWorld({city,boxes});
    const runtime=createOpenGameRuntime(scene,{physics});
    const freeAt=(x,z,r)=>(!district || district.freeAt(x,z,r)) &&
      !boxes.some(b=>x>b.minX-r&&x<b.maxX+r&&z>b.minZ-r&&z<b.maxZ+r);
    const props=createStreetProps({scene,city,physics,crowd,freeAt});
    const destruction=createDestruction({scene,city,physics,crowd,freeAt,streetProps:props,runtime});
    t.after(()=>{destruction.dispose();props.dispose();runtime.dispose();physics.dispose()});
    const motion=createPlayerMovement(runtime,crowd,freeAt,physics.clearOfProps);
    const parked=motion.safeParking({...city.exploreSpawn??{x:196,z:96,heading:0}});
    const state={...motion.dismountPoint(parked),heading:parked.heading,mode:'playing',time:0,exploring:true};
    const count=city.traffic.length;
    crowd.setPlayer(state,true,parked);physics.reset(crowd.snapshot());
    const {control,owners,drive,streetPlay}=controller(t,{scene,crowd,physics,city,runtime,freeAt,state,parked});
    control.spawn(state);
    assert.equal(city.traffic.length,count+1);
    const standby=control.stats().standby;
    assert.ok(standby?.occupied);
    assert.ok(control.nearby(state), JSON.stringify({state,standby}));
    assert.ok(control.toggle(state));
    assert.equal(streetPlay.avatar.visible,false);
    assert.equal(owners.length,1);
    assert.equal(control.stats().drivers.length,1);
    const exact={x:state.x,z:state.z};
    city.update(3,dt,state,traffic);
    assert.equal(city.traffic.at(-1).mesh.position.z,exact.z);
    assert.equal(crowd.snapshot().find(o=>o.id==='player'),undefined);
    assert.ok(crowd.snapshot().find(o=>o.id==='player-bike'));
    drive(['w'],94);
    assert.ok(Math.hypot(state.x-exact.x,state.z-exact.z)>7,'parked scooters should be clear of the taxi lane');
    drive([' '],55);
    assert.ok(control.toggle(state));
    assert.equal(streetPlay.avatar.visible,true);
    assert.equal(streetPlay.parked,parked);
    assert.ok(control.toggle(state));
    assert.equal(owners.length,1);
    control.reset();
    assert.equal(control.active,false);
    assert.equal(streetPlay.avatar.visible,true);
    assert.equal(control.stats().takeovers,0);
    assert.equal(city.traffic.length,count);
    assert.ok(!crowd.snapshot().some(b=>b.id.startsWith('driver-')||b.id===standby.id));
  });
}

async function road(t,wall) {
  const scene=new Scene(),crowd=createCrowd(),model=createVehicle(),mesh=model.group;
  mesh.rotation.y=Math.PI;
  scene.add(mesh);
  const city={traffic:[{model,mesh,actual:.8,phase:.37,speed:6}]};
  const physics=await createPhysicsWorld({boxes:wall?[wall]:[]}),runtime=createOpenGameRuntime(scene,{physics});
  const state={x:1.74,z:0,mode:'playing',time:0,heading:0,speed:0};
  const traffic=createTrafficClearance(crowd,city.traffic);
  traffic.register();
  crowd.setPlayer(state,true,null);
  physics.reset(crowd.snapshot());
  t.after(()=>{runtime.dispose();physics.dispose()});
  return {state,crowd,mesh,car:city.traffic[0],...controller(t,{scene,crowd,physics,city,runtime,state,freeAt:()=>true})};
}

test('route car supports steering, braking, reversing, alternate camera and reset',async t=>{
  const {state,control,car,mesh,drive}=await road(t);
  car.actual=7;
  assert.equal(control.toggle(state),false);
  control.tick(state,dt,true);
  assert.equal(car.yielding,true);
  car.actual=1;
  assert.ok(control.toggle(state));
  assert.equal(car.manual,true);
  drive(['w','shift','a'],75);
  assert.ok(state.x<-.4 && state.z<-2);
  assert.ok(mesh.getObjectByName('front-right-wheel').rotation.y>.01);
  assert.ok(!control.toggle(state),'cannot dismount at speed');
  const camera=new PerspectiveCamera();
  control.cameraShot(camera,dt,0,1,true);
  assert.ok(!mesh.visible && camera.position.y>1);
  control.cameraShot(camera,dt,0,1,false);
  assert.ok(mesh.visible && camera.position.y>2);
  drive([' '],55);
  assert.equal(state.speed,0);
  drive(['s'],50);
  assert.ok(state.speed<-2);
  control.reset();
  assert.ok(!car.manual && !car.yielding && !control.active);
  assert.equal(mesh.position.z,0);
  assert.equal(car.phase,.37);
});

test('a thin wall stops a boosted car nose and damage fires once before reversing away',async t=>{
  const {state,control,hits,drive}=await road(t,{minX:-5,maxX:5,minZ:-18.01,maxZ:-18});
  assert.ok(control.toggle(state));
  drive(['w','shift'],210);
  assert.equal(hits.length,1);
  assert.ok(hits[0][2]>12);
  assert.ok(state.z>-16 && state.z<-15.5);
  assert.equal(state.speed,0);
  drive(['s'],80);
  assert.ok(state.z>-13);
});

test('wall between the player and the car prevents entry',async t=>{
  const {state,control}=await road(t,{minX:1.31,maxX:1.39,minZ:-5,maxZ:5});
  assert.equal(control.toggle(state),false);
});

test('driver control can transfer to and return from the crowd simulation',async t=>{
  const {state,control,owners,crowd,drive}=await road(t);
  assert.ok(control.toggle(state));
  const id=owners[0].driver;
  assert.ok(id.startsWith('driver-'));
  assert.ok(owners[0].isOccupied);
  assert.equal(control.setFight('unknown',{}),false);
  const command={x:2,z:1,heading:Math.PI,speed:.8,pose:{action:'idle',phase:0,side:1,weight:1}};
  assert.ok(control.setFight(id,command));
  drive([],2);
  assert.deepEqual(control.stats().drivers,[{id,x:2,z:1}]);
  command.z=1.2;drive([],1);
  assert.equal(control.stats().drivers[0].z,1.2);
  assert.ok(control.setFight(id,null));
  drive([],2);
  assert.notEqual(control.stats().drivers[0].z,1.2);
  control.reset();
  assert.ok(!crowd.snapshot().some(b=>b.id===id));
});
