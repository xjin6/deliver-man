import * as T from 'three';
import { roomPlan, createRoomPhysics, near } from './layout.js';
import { workshop, releaseTextures } from './workshop.js';
import { architecture, palette } from './architecture.js';
import { furnish } from './furnishings.js';
import { roomLife } from './life.js';
import { createRoomCombat } from './combat.js';
import { createCharacter } from '../character-model.js';
import { xiaohuaCharacterOptions } from '../story/scene.js';
import { createCasting } from '../cast.js';
import { createTakeoutBag } from '../encounter-props.js';

const ground=()=>0;
const angle=(x,z)=>Math.atan2(-x,-z);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp=T.MathUtils.clamp;
export function nearestEntrance(places, player, visible) {
  if (player.cruise || Math.abs(player.speed)>2.4) return null;
  let best=7.25, result=null;
  for (const site of places) {
    const dist=Math.hypot(site.x-player.x,site.z-player.z);
    if (dist>best || !visible(site)) continue;
    best=dist;result=site;
  }
  return result;
}

// Only the visited floor is resident. City time, traffic and the parked
// scooter retain their exterior coordinates, including during lift travel.
export function createTour({scene:outside,city,region,physics,streetPlay,renderer,english,crowd,
  clearInput,notify,chime,dispatch,entryVisible,transition,markers,voices}) {
  const actorPool=new Map();
  const entrances=[...city.locations,...(city.streetscape?.entrances??[])];
  const parcel=createTakeoutBag();
  // The portable bag is pivoted at the handle, not at the base.
  const drop=-new T.Box3().setFromObject(parcel,true).min.y;
  parcel.rotation.y=Math.PI;
  const player={x:0,z:0,heading:0,speed:0,time:0}, stride=new T.Vector2();
  const combat=createRoomCombat();
  const view=new T.Vector3(),focus=new T.Vector3(), forward=new T.Vector3();
  const stageWindow=new T.PerspectiveCamera(91,2,.12,1100);
  const windowView=new T.WebGLRenderTarget(1024,512,{type:T.HalfFloatType});
  stageWindow.layers.enable(3);
  let room=null, talkingUntil=0, lastWeather, visits=0, liftTrips=0;
  const say=(cn,en)=>english?en:cn;
  function captureWindow(night) {
    const {place,plan}=room;
    const n=place.approach ?? {x:-1,z:0};
    const y=1.6+(plan.floor-1)*3.12;
    stageWindow.position.set(place.x+n.x*.2,y,place.z+n.z*.2);
    stageWindow.lookAt(place.x+n.x*15,y-(plan.floor>1?3:0),place.z+n.z*15);
    const previous=renderer.getRenderTarget(), visible=markers.map(m=>m.visible);
    markers.forEach(m=>m.visible=false);
    try {
      renderer.setRenderTarget(windowView);
      renderer.render(outside,stageWindow);
    } finally {
      renderer.setRenderTarget(previous);
      markers.forEach((m,i)=>m.visible=visible[i]);
    }
    lastWeather=night;
  }
  function unload() {
    if (!room) return;
    combat.reset();
    for(const a of room.people) a.model.group.removeFromParent();
    streetPlay.avatar.removeFromParent();
    parcel.removeFromParent();
    room.physics.dispose();
    room.life.dispose();
    room.art.dispose();
    room.shell.dispose();
    room.scene.clear();
    room=null;
  }
  function load(place,upper,now) {
    unload();
    const plan=roomPlan(place,upper);
    const paletteSet=palette(region.id,plan);
    const scene=new T.Scene();
    const art=workshop(scene);
    scene.environment=outside.environment;
    scene.environmentIntensity=.36;
    scene.background=new T.Color('#b6cbc6');
    const shell=architecture(scene,art,plan,paletteSet,windowView.texture,english);
    furnish(art,plan,place,region.id,paletteSet,english);
    const life=roomLife({scene,plan,place,art,english});
    room={place,plan,scene,art,shell,life,physics:createRoomPhysics(physics.RAPIER,plan),people:[]};
    Object.assign(player,plan.spawn,{speed:0,heading:0,time:now});
    scene.add(streetPlay.avatar,parcel);
    parcel.position.set(.22,1.064+drop,-2.25);
    parcel.visible=false;
    const casting=createCasting(region.id+'/indoors');
    plan.people.forEach((p,i)=>{
      const key=[place.id,plan.floor,p.role,i].join('/');
      const identity=casting.choose(key,p.role,p);
      // The street counter, every apartment and every customer have
      // independent identities even if they share a furniture plan.
      const hua=place.id==='c1'&&upper&&i===0;
      const model=actorPool.get(key)??createCharacter(hua?xiaohuaCharacterOptions():{role:p.role,...identity});
      actorPool.delete(key);
      actorPool.set(key,model);
      if(actorPool.size>10) {
        const oldest=actorPool.keys().next().value;
        actorPool.get(oldest).dispose();
        actorPool.delete(oldest);
      }
      model.group.position.set(p.x,0,p.z);
      model.group.rotation.set(0,p.yaw,0);
      model.secondaryMotion?.reset();
      scene.add(model.group);
      room.people.push({...p,name:hua?say('小花','Hua'):p.name,model});
    });
    stride.set(0,0);
    streetPlay.secondaryMotion?.reset();
    streetPlay.animatePedestrian(player,now,0,'idle',1,ground);
    for (const p of room.people) p.model.update(now,{motion:'idle',speed:0});
    combat.bind(room,player);
    clearInput();
    lastWeather=undefined;
    talkingUntil=now;
    transition(upper?'up':plan.area);
    voices?.enter(plan.area);
  }
  function door(state) {
    return nearestEntrance(entrances,state,entryVisible);
  }
  function liftReady() {return room && near(player,room.plan.lift,2.08);}
  function atCounter() {
    if (!room) return false;
    const {plan}=room;
    return near(player,plan.service,plan.area==='shop'?2.12:1.9) &&
      (plan.area!=='flat'||player.z<1.21);
  }
  function eligible(item) {
    if (!room || room.fighting || !item || !atCounter()) return false;
    return (item.status==='delivering'?item.customerId:item.restaurantId)===room.place.id;
  }
  function exit(state) {
    if(!room) return false;
    unload();
    outside.add(streetPlay.avatar);
    streetPlay.avatar.visible=true;
    streetPlay.stop();
    streetPlay.secondaryMotion?.reset();
    streetPlay.animatePedestrian(state,state.time,0,'idle',1,(x,z)=>physics.floorAt(x,z)+.008);
    crowd.setPlayer(state,true,streetPlay.parked);
    transition('street');
    voices?.enter(null);
    return true;
  }
  function use(state) {
    if (room) {
      if (liftReady()) {
        const up=room.plan.area==='lobby';
        load(room.place,up,state.time);
        if(!up) {
          player.z=-3.67; player.heading=Math.PI;
          combat.sync(player);
          streetPlay.animatePedestrian(player,state.time,0,'idle',1,ground);
        }
        liftTrips++;
        chime([662,888]);return true;
      }
      return exit(state);
    }
    const site=door(state);
    if (!site || !streetPlay.stand(site)) return false;
    streetPlay.stop();
    state.arrivalView=null;state.signal=null;
    load(site,false,state.time);
    visits++;
    chime([740,890]);
    return true;
  }
  function talk(state) {
    if (!room || room.fighting) return;
    const p=room.people.find(a=>near(player,a,2.72));
    if (!p) {
      notify(room.place.name,say('走到对方身旁再按 F。','Get closer and press F.'),2);
      return;
    }
    const item=dispatch.state.orders.find(eligible);
    const line=item && item.status!=='delivering' ? say('取餐码 '+item.pickupCode+'，在柜台按 E 核对吧。','Order '+item.pickupCode+'? Press E at the counter.') :
      p.role==='guard'?say('餐放前台就行。楼上的住户在家，电梯在中间。','Leave the meal here or take the lift up to the resident.') :
      p.role==='clerk'?say('新出炉的在这边。取餐请到柜台核对号码。','The pickup point is here. Bring your order number.') :
      room.plan.area==='flat'?say('进来坐坐吧。外面跑单很累吧？','Come on in. Long day on the road?') :
      say('门口的车是你的吧？外面车多，路上慢一点。','Is that your scooter outside? Take care in the traffic.');
    p.talkUntil=talkingUntil=state.time+(item&&item.status!=='delivering'?4.5:2.55);
    player.heading=angle(p.x-player.x,p.z-player.z);
    voices?.indoors(p.role,item&&item.status!=='delivering'?item.pickupCode:null,room.people.indexOf(p));
    notify(room.place.name,line,3);
  }
  function update(state,dt,{keys,touches,locked,heading,fight}) {
    const {plan}=room, now=state.time;
    player.time=now;
    room.fighting=!!fight?.active;
    room.down=!!fight?.down;
    if(room.fighting) talkingUntil=0;
    locked=locked||!!fight?.locked;
    // Move the physical cylinders to the controller's accepted positions
    // before evaluating the player's normal walking sweep.
    combat.sync(player);
    const touch=Array.from(touches.values());
    const press=(a,b,c)=>!locked && (keys.has(a)||keys.has(b)||touch.includes(c));
    const f=Number(press('w','arrowup','throttle'))-Number(press('s','arrowdown','brake'));
    const r=Number(press('d','arrowright','right'))-Number(press('a','arrowleft','left'));
    const norm=Math.hypot(f,r);
    const speed=norm?(keys.has('shift')||touch.includes('boost')?3.35:1.72)/norm:0;
    const vx=(Math.cos(heading)*r-Math.sin(heading)*f)*speed;
    const vz=(-Math.sin(heading)*r-Math.cos(heading)*f)*speed;
    const dx=vx-stride.x,dz=vz-stride.y, a=Math.min(1,(norm?8:12)*dt/(Math.hypot(dx,dz)||1));
    stride.x+=dx*a;stride.y+=dz*a;
    if (locked) stride.set(0,0);
    if (norm) player.heading+=wrap(angle(vx,vz)-player.heading)*(1-Math.exp(-dt*14));
    const p=combat.movement.walk(player,stride.x*dt,stride.y*dt);
    stride.set(p.x-player.x,p.z-player.z).multiplyScalar(dt>0?1/dt:0);
    player.x=p.x;player.z=p.z;
    player.speed=fight?.pose?.speed||stride.length();
    combat.crowd.set('player',player);
    const action=player.speed>.045?'walk':'idle';
    streetPlay.animatePedestrian(player,now,dt,action,action==='walk'?Math.min(1.3,player.speed/1.65):1,ground,fight?.pose);
    room.people.forEach((obj,index)=>{
      const c=obj.control;
      obj.model.group.position.set(obj.x,0,obj.z);
      const looking=near(player,obj,index===0?4:1.95);
      const yaw=c?.heading ?? (looking ? angle(player.x-obj.x,player.z-obj.z) : obj.yaw+.17*Math.sin(now*.74+index));
      const rotation=obj.model.group.rotation;
      rotation.y+=wrap(yaw-rotation.y)*(1-Math.exp(-dt*(c?24:4)));
      const talk=!room.fighting && (now<obj.talkUntil || (index===0 && now<talkingUntil) || (looking && (now+index*4)%7<1.74));
      obj.model.update(now+index*.673,{motion:c?.speed>.04?'walk':talk?'talk':'idle',
        intensity:talk?.85:.6,speed:c?.speed??0,fight:c?.pose,articulation:!room.fighting?voices?.mouth?.('indoor-'+index):null});
    });
    parcel.visible=plan.area==='shop' && dispatch.state.orders.some(o=>o.restaurantId===room.place.id && o.status!=='delivering' && now>=o.readyAt);
  }
  function cameraShot(camera,heading,pitch,zoom,first,dt,displayed=player) {
    const {x,z}=displayed;
    const shoulder=.33;
    const stature=((streetPlay.avatar.userData?.measurements?.heightCm??175)-175)*.01;
    forward.set(-Math.sin(heading),0,-Math.cos(heading));
    focus.set(x,room.down?.63:1.51+stature*.8,z);
    view.copy(focus).addScaledVector(forward,-(room.fighting?2.87:2.29)*zoom);
    view.x+=Math.cos(heading)*shoulder;
    view.z-=Math.sin(heading)*shoulder;
    view.y=(room.fighting?2.43:1.97+stature*.73)+clamp(pitch,-.69,.89);
    room.physics.clip(focus,view);
    if(room.down && focus.distanceTo(view)<1.49)
      view.set(x+.04,2.85,z+.11);
    const distance=focus.distanceTo(view);
    room.retracted=room.retracted ? distance<1.07 : distance<.71;
    const close=!room.down&&(first||room.retracted);
    streetPlay.avatar.visible=!close||room.fighting;
    if(close) {
      camera.position.set(x,1.635+stature,z).addScaledVector(forward,room.fighting?-.11:0);
      focus.copy(camera.position).addScaledVector(forward,3);
      focus.y-=clamp(pitch+(room.fighting?.67:.22),-1.42,3.4);
    } else {
      camera.position.copy(view);
      if (!room.down) {
        focus.addScaledVector(forward,1.13);
        focus.y-=.27;
      }
    }
    camera.lookAt(focus);
    camera.fov=T.MathUtils.damp(camera.fov,close?72:63,8,dt);
    camera.updateProjectionMatrix();
  }
  function render(night,rain,time,dt) {
    if (lastWeather!==night) captureWindow(night);
    room.scene.environment=outside.environment;
    room.shell.update(night,rain);
    room.life.update(time,dt,night);
  }
  // Give the speaker a close shot while the rest of the room, order
  // clocks and input stay frozen. Use the same rig and audio as gameplay.
  function conversation(camera,target,line,time) {
    if(!room||room.place.id!=='c1'||room.plan.area!=='flat')return;
    const actor=room.people[0],model=actor.model;
    const head=(model.measurements?.heightCm??162)/100-.128;
    const offset=camera.aspect>1.3 ? .27 : 0;
    camera.position.set(actor.x-.5,head+.045,actor.z+1.44);
    target.set(actor.x+offset,head-(offset ? .098 : .22),actor.z);
    camera.fov=camera.aspect>1.3?30:45;
    camera.lookAt(target);camera.updateProjectionMatrix();
    model.group.rotation.y=Math.PI-.27;
    const articulation=voices.mouth(line);
    model.update(time,{motion:articulation?'talk':'idle',articulation,intensity:.7,speed:0});
  }
  function stats() {
    if (!room) return null;
    const {place,plan}=room;
    return {id:place.id,area:plan.area,floor:plan.floor,atLift:!!liftReady(),atCounter:atCounter(),
      fixtures:plan.fixtures.length,people:plan.people.length,player:{...player}};
  }
  function dispose(){
    unload();
    for (const model of actorPool.values())model.dispose();
    actorPool.clear();windowView.dispose();releaseTextures();
  }
  return {combat,get active(){return !!room;},get scene(){return room?.scene;},get plan(){return room?.plan;},
    get place(){return room?.place;},get player(){return player;},get visits(){return visits;},
    get liftTrips(){return liftTrips;},nearLift:liftReady,door,atCounter,eligible,use,exit,update,talk,stats,dispose,
    reset(state){if(room)exit(state);visits=liftTrips=0;},cameraShot,render,conversation,
    respond(time){talkingUntil=time+1.25;}};
}
