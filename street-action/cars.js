import { MathUtils, Vector3 } from 'three';
import { createVehicle } from '../vehicles.js';
import { createCharacter } from '../character-model.js';
import { personFor } from '../cast.js';
import { makeCarRecord, createCarMotion, pointAt, poseOf } from './cars-motion.js';
import { createCarView } from './cars-view.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const {clamp}=MathUtils;
function doorAt(state,p,spec) {
  const dx=state.x-p.x,dz=state.z-p.z;
  const along=-dx*Math.sin(p.heading)-dz*Math.cos(p.heading);
  const side=Math.sign(dx*Math.cos(p.heading)-dz*Math.sin(p.heading))||1;
  return {...pointAt(p,side*spec.width*.5,clamp(along,-.68,spec.length*.27)),side};
}

export function createCarControl({
  city,scene,crowd,physics,runtime,streetPlay,freeAt,feedback,notify,clearInput,english=false,
  onTakeover,onDamage,
}) {
  const motion=createCarMotion({physics,crowd,freeAt});
  const fleet=city.traffic.map((car,i)=>{
    const record=makeCarRecord(car,i,physics);
    record.home={position:car.mesh.position.clone(),rotation:car.mesh.rotation.clone(),phase:car.phase,actual:car.actual};
    return record;
  });
  const taxi=createVehicle({variant:'taxi',color:'#f2a021'});
  const standby=makeCarRecord({mesh:taxi.group,model:taxi,speed:0,actual:0,manual:true},fleet.length,physics);
  standby.standby=true;
  const view=createCarView({scene,physics,runtime});
  const drivers=[];
  const say=(cn,en)=>english?en:cn;
  const stop=()=>{streetPlay.stop(); clearInput();};
  let current=null, takeovers=0, crashes=0, lastHit=null, lastDriver=null;
  function reserve(record) {
    const p=poseOf(record);
    crowd.set(record.id,p,{...record.shape,heading:p.heading,speed:record.car.actual??0});
  }
  function spawn(state) {
    if (state.mode!=='playing'||!state.exploring||fleet.includes(standby)) return;
    const start=streetPlay.parked??state;
    // Close to the curb in free roam, outside both the courier's straight
    // practice run and the conversations beside the initial parking spot.
    const choices=[];
    for(const side of [1,-1]) for(const x of [3.72,4.38,4.66,5.25,6.20]) {
      for(const f of [.18,-1.1,1.42,-2.31,3.52,-3.7]){
        const p=pointAt(start,side*x,f);
        for(const turn of [0,Math.PI,Math.PI/2,-Math.PI/2]){
          p.heading=start.heading+turn;
          if (!motion.parkable(standby,p)) continue;
          const door=doorAt(state,p,standby.spec);
          if(!crowd.staticClear(state,door,.1))continue;
          // A courier's parked bike is a live crowd body rather than a
          // fixed wall. Reserve clearance for the nose, not just the doors.
          let advance=0;
          for (let n=1;n<=12;n++) {
            const end=pointAt(p,0,n*.75);
            if (!crowd.canPlace(standby.id,end,{...standby.shape,heading:p.heading}) ||
                !crowd.staticClear(p,pointAt(p,0,n*.75+1.29),.95))break;
            advance=n;
          }
          const gap=distance(state,door);
          const score=gap+.12*Math.abs(f)+Math.abs(turn)*.38+(12-advance)*.37+(gap>2.61?6:0);
          choices.push({...p,score});
          if(score<2.1)break;
        }
        if(choices.at(-1)?.score<2.1) break;
      }
      if(choices.at(-1)?.score<2.1) break;
    }
    const p=choices.sort((a,b)=>a.score-b.score)[0];
    if (!p) return;
    standby.car.mesh.position.set(p.x,physics.floorAt(p.x,p.z)+.008,p.z);
    standby.car.mesh.rotation.y=p.heading+Math.PI;
    scene.add(standby.car.mesh);
    city.traffic.push(standby.car);
    fleet.push(standby);
    reserve(standby);
  }
  function locate(state) {
    if (current || !streetPlay.onFoot || state.mode!=='playing')return null;
    let best=null;
    for (const entry of fleet) {
      const {car,spec}=entry;
      if (Math.abs(car.actual??0)>3.2) continue;
      const p=poseOf(entry),door=doorAt(state,p,spec);
      const gap=distance(door,state);
      if (gap>2.62||gap>=(best?.distance??Infinity)||!crowd.staticClear(state,door,.08))continue;
      if(physics.queryPath(state,door,.08,1.45).blocked)continue;
      best={entry,id:entry.id,distance:gap,variant:spec.variant,occupied:entry.occupied,x:p.x,z:p.z,doorSide:door.side};
    }
    return best;
  }
  function nearby(state) {
    const hit=locate(state);
    if(!hit)return null;
    const {entry,...info}=hit;
    return info;
  }
  function releaseDriver(record,state,side) {
    lastDriver=null;
    const id='driver-'+record.id;
    const p=motion.doorSpot(record,id,side);
    if(!p)return;
    const model=createCharacter({role:'civilian',...personFor((city.region??'qinghe')+'/'+id,'driver')});
    model.group.name=id;
    model.group.position.set(p.x,physics.floorAt(p.x,p.z)+.01,p.z);
    model.group.rotation.y=p.heading-Math.PI/2*p.side;
    scene.add(model.group);
    const driver={id,model,x:p.x,z:p.z,age:0,yaw:model.group.rotation.y};
    drivers.push(driver);
    crowd.set(id,p);
    lastDriver=id;
    model.update(state.time,{motion:'recoil',speed:0});
  }
  function removeDriver(index) {
    const {id,model}=drivers.splice(index,1)[0];
    crowd.remove(id);
    model.group.removeFromParent();
    model.dispose();
  }
  function setFight(id,control) {
    const driver=drivers.find(d=>d.id===id);
    if (!driver) return false;
    driver.fight=control;
    if (!control) driver.age=Math.max(driver.age,.46);
    return true;
  }
  function tick(state,dt,onFoot) {
    if (state.mode!=='playing')return;
    for (const {car} of fleet) {
      if(!car.manual)car.yielding=Boolean(onFoot&&!current&&distance(car.mesh.position,state)<8.15);
    }
    for (let i=drivers.length-1;i>=0;i--) {
      const d=drivers[i];
      if (d.fight) {
        const {x,z,heading,speed,pose}=d.fight;
        d.x=x;d.z=z;d.yaw=heading;
        d.model.group.position.set(x,physics.floorAt(x,z)+.01,z);
        d.model.group.rotation.y=heading;
        d.model.update(state.time,{motion:speed>.05?'walk':'idle',speed,fight:pose});
        continue;
      }
      d.age+=dt;
      if (d.age>13||distance(d,state)>52) {removeDriver(i); continue;}
      const recoil=d.age<.46;
      const dx=-Math.sin(d.yaw)*dt*2.85,dz=-Math.cos(d.yaw)*dt*2.85;
      let travelled=0;
      if (!recoil) {
        const move=crowd.resolve(d.id,d,dx,dz);
        if(crowd.staticClear(d,move,.325)&&freeAt(move.x,move.z,.33)) {
          travelled=distance(d,move); d.x=move.x;d.z=move.z;
        }
        if (travelled<dt*.9) d.yaw+=dt*4.75;
      }
      const speed=dt>0?travelled/dt:0;
      crowd.set(d.id,d,{speed,heading:d.yaw});
      d.model.group.position.set(d.x,physics.floorAt(d.x,d.z)+.01,d.z);
      d.model.group.rotation.y=d.yaw;
      d.model.update(state.time,{motion:recoil?'recoil':speed>.1?'walk':'idle',speed,intensity:1.12});
    }
  }
  function enter(state) {
    const hit=locate(state);
    if(!hit)return false;
    const {entry:record,doorSide}=hit;
    const p=poseOf(record);
    stop();
    crowd.remove('player');
    current=record;
    const occupied=record.occupied;
    record.car.manual=true;
    record.car.yielding=false;
    record.car.actual=0;
    if (occupied) {
      takeovers++;
      releaseDriver(record,state,doorSide);
      record.occupied=false;
    }
    Object.assign(state,p,{speed:0,steer:0,cruise:false,signal:null,arrivalView:null,autopath:[]});
    streetPlay.avatar.visible=false;
    reserve(record);
    view.mount(record,doorSide,occupied);
    if(occupied)onTakeover?.({id:record.id,...p,variant:record.spec.variant,isOccupied:true,driver:lastDriver});
    return true;
  }
  function leave(state) {
    if(Math.abs(state.speed)>2.4) {
      notify(say('先停车','Brake first'),say('按住空格，车停稳再下车。','Hold Space to stop before getting out.'),2.3);
      return false;
    }
    const spot=motion.doorSpot(current,'player');
    if(!spot) {
      notify(say('车门被挡住了','Door blocked'),say('挪动车辆，给车边留出空间。','Move to a clear spot and try again.'),2.3);
      return false;
    }
    stop(); view.leave();
    current.car.actual=0;
    current.car.model.update(0,0,0);
    reserve(current);
    current=null;
    Object.assign(state,{x:spot.x,z:spot.z,heading:spot.heading,speed:0,steer:0});
    streetPlay.avatar.visible=true;
    streetPlay.secondaryMotion?.reset();
    streetPlay.animatePedestrian(state,state.time,0,'idle',1,(x,z)=>physics.floorAt(x,z)+.008);
    crowd.setPlayer(state,true,streetPlay.parked);
    return true;
  }
  function toggle(state) {
    if (state.mode!=='playing' || streetPlay.active)return false;
    return current ? leave(state) : enter(state);
  }
  function update(state,dt,input) {
    if(!current || state.mode!=='playing')return;
    const result=motion.drive(current,state,dt,input);
    view.drive(state,result,dt);
    const hit=result.collision;
    if(hit && hit.speed>1.4) {
      const where=pointAt(state,-hit.side*current.spec.width*.43,(hit.reverse?-1:1)*current.spec.length*.5);
      const point=new Vector3(where.x,current.car.mesh.position.y+.67,where.z);
      const other=hit.hitId && fleet.find(o=>o.id===hit.hitId);
      feedback?.impact(state,other?'traffic':'wall',Math.min(1,hit.speed/16),hit.side,point);
      if (!hit.actor || other) {
        view.exterior();
        onDamage?.(current.car.mesh,point,hit.speed);
        if(other)onDamage?.(other.car.mesh,point,hit.speed*.8);
      }
      lastHit={id:current.id,other:hit.hitId??(hit.actor?'actor':'wall'),speed:hit.speed,at:state.time};
      crashes++;
    }
  }
  function reset() {
    view.leave();
    if(current)streetPlay.avatar.visible=true;
    current=null;
    while(drivers.length)removeDriver(drivers.length-1);
    for (const rec of fleet) {
      const {car,home}=rec;
      car.model.resetWheels?.();
      rec.occupied=true;
      delete car.yielding;
      if(home) {
        delete car.manual;
        car.mesh.position.copy(home.position);
        car.mesh.rotation.copy(home.rotation);
        car.phase=home.phase; car.actual=home.actual;
      } else {
        car.actual=0;car.mesh.removeFromParent();
        crowd.remove(rec.id);
      }
    }
    if(fleet.at(-1)===standby) {
      fleet.pop();
      const index=city.traffic.indexOf(standby.car);
      if(index>=0)city.traffic.splice(index,1);
    }
    crashes=takeovers=0;lastHit=lastDriver=null;
  }
  function stats() {
    const describe=r=>r && ({id:r.id,...poseOf(r),occupied:r.occupied,variant:r.spec.variant,speed:r.car.actual??0});
    return {
      active:!!current, id:current?.id??null, variant:current?.spec.variant??null, takeovers,
      occupied:current?.occupied??false, crashes,lastHit:lastHit&&{...lastHit},
      standby:fleet.includes(standby)?describe(standby):null,
      parked:fleet.filter(r=>!r.occupied&&r!==current).map(describe),
      drivers:drivers.map(({id,x,z})=>({id,x,z})),
    };
  }
  function dispose(){reset();view.dispose();}
  return {get active(){return !!current;},get vehicleMesh(){return current?.car.mesh;},get variant(){return current?.spec.variant;},
    tick,update,spawn,nearby,toggle,setFight,reset,stats,dispose,cameraShot:view.cameraShot};
}
