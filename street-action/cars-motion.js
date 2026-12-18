import { MathUtils } from 'three';
import { trafficShape } from '../traffic-clearance.js';

// A car has one collision identity for its entire life. The swept body used
// for driving additionally checks the full corners against Rapier walls.
const walls=(8<<16)|1;
const yaw=h=>({x:0,y:Math.sin(h*.5),z:0,w:Math.cos(h*.5)});
const atan=(a)=>Math.atan2(Math.sin(a),Math.cos(a));
const {clamp}=MathUtils;

export function pointAt(p,side,forward) {
  const s=Math.sin(p.heading), c=Math.cos(p.heading);
  return {x:p.x+c*side-s*forward, z:p.z-s*side-c*forward};
}

export function makeCarRecord(car,index,physics) {
  const shape=trafficShape(car,index);
  const spec=car.mesh.userData.vehicle;
  const bevel=.16;
  const solid = new physics.RAPIER.RoundCuboid(
    spec.width/2+.03-bevel, spec.height/2-bevel, spec.length/2+.05-bevel, bevel,
  );
  return { car, shape, solid, spec, id:shape.id, occupied:true, standby:false };
}

export function poseOf(record) {
  const {position, rotation}=record.car.mesh;
  return {x:position.x,z:position.z,heading:atan(rotation.y+Math.PI)};
}

export function createCarMotion({physics,crowd,freeAt}) {
  function center(record,p) {
    return {x:p.x,y:physics.floorAt(p.x,p.z)+record.spec.height/2+.02,z:p.z};
  }

  function intersectsWall(record,p) {
    return !!physics.world.intersectionWithShape(center(record,p),yaw(p.heading),record.solid,
      undefined,walls);
  }

  function parkable(record,p) {
    if (intersectsWall(record,p) || !crowd.canPlace(record.id,p,{...record.shape, heading:p.heading})) return false;
    const {radius,halfSegment}=record.shape;
    if (!physics.clearOfProps(p.x,p.z,radius,record.spec.height,p.heading,halfSegment)) return false;
    for (const side of [-1,1]) for(const along of [-1,0,1]) {
      const edge=pointAt(p,side*record.spec.width*.42,along*record.spec.length*.45);
      if (!freeAt(edge.x,edge.z,.25)) return false;
    }
    return true;
  }

  function canAdvance(record,from,to,speed) {
    const {id,shape,solid}=record;
    const spin=atan(to.heading-from.heading);
    const options={...shape,heading:to.heading,speed,slide:false};
    if (Math.abs(crowd.limitTurn(id,from,from.heading,to.heading,options)-to.heading)>.00001)
      return {blocked:true,actor:true};
    const dx=to.x-from.x, dz=to.z-from.z;
    const hit=physics.world.castShape(center(record,from),yaw(from.heading+spin*.5),
      {x:dx,y:0,z:dz},solid,0,1,false,undefined,walls);
    if (hit || intersectsWall(record,to)) return {blocked:true,normal:hit?.normal1};
    const move=crowd.resolve(id,from,dx,dz,options);
    if (move.blocked || Math.hypot(move.x-to.x,move.z-to.z)>.002 || !crowd.canPlace(id,to,options))
      return {blocked:true,actor:true,hitId:move.hitId};
    return null;
  }

  function drive(record,state,dt,{keys,touches,locked=false,grip=1}) {
    const touch=Array.from(touches.values());
    const key=(one,two,button)=>!locked && (keys.has(one)||keys.has(two)||touch.includes(button));
    const forward=key('w','arrowup','throttle'), reverse=key('s','arrowdown','brake');
    const braking=locked || keys.has(' ') || (forward&&reverse);
    const direction=Number(key('a','arrowleft','left'))-Number(key('d','arrowright','right'));
    const boost=!locked&&(keys.has('shift')||touch.includes('boost'));
    const bus=record.spec.variant==='bus';
    const target=braking?0:reverse?-6.5:forward?(bus?(boost?17:13):(boost?24:17.5)):0;
    const old=state.speed;
    const brakes=braking || old*target<0;
    const throttle=(bus?4.2:boost?8.2:6.5)*grip;
    const rate=brakes?15*grip*grip:target===0?3.1+.018*old*old:throttle;
    let speed=old+clamp(target-old,-rate*dt,rate*dt);
    if(Math.abs(speed)<.04&&!target) speed=0;
    state.steer=MathUtils.damp(state.steer||0,direction,8.1,dt);
    const velocity=(speed+old)*.5;
    const steering=state.steer*.54/(1+.0067*velocity*velocity);
    const yawRate=velocity*Math.tan(steering)/(record.spec.length*.62);
    const lateralLimit=9.35*grip*grip/Math.max(.03,Math.abs(velocity));
    const spin=clamp(yawRate,-lateralLimit,lateralLimit)*dt;
    const distance=velocity*dt;
    const segments=Math.max(1,Math.ceil((Math.abs(distance)+Math.abs(spin)*record.spec.length*.5)/.21));
    let p={x:state.x,z:state.z,heading:state.heading}, collision=null;
    if (Math.abs(distance)>.000001) for(let i=0;i<segments;i++){
      const d=distance/segments, angle=spin/segments;
      function next(t) {
        const heading=p.heading+angle*t*.5;
        return {x:p.x-Math.sin(heading)*d*t,z:p.z-Math.cos(heading)*d*t,heading:p.heading+angle*t};
      }
      const end=next(1);
      collision=canAdvance(record,p,end,speed);
      if(!collision){p=end;continue;}
      let lo=0,hi=1;
      for(let j=0;j<7;j++){
        const m=(lo+hi)/2;
        if(canAdvance(record,p,next(m),speed)) hi=m;
        else lo=m;
      }
      if(lo>0) p=next(lo);
      const n=collision.normal;
      const side=n?clamp(n.x*Math.cos(p.heading)-n.z*Math.sin(p.heading),-1,1):0;
      Object.assign(collision,{speed:Math.abs(speed),side,reverse:speed<0});
      speed=0;
      break;
    }
    Object.assign(state,p,{speed});
    const {car,shape}=record;
    car.actual=speed;
    car.mesh.position.set(p.x,physics.floorAt(p.x,p.z)+.008,p.z);
    car.mesh.rotation.y=p.heading+Math.PI;
    car.model.update(speed,dt,steering);
    crowd.set(shape.id,p,{...shape,heading:p.heading,speed});
    return {brakes,steering,collision};
  }

  function doorSpot(record,id,preferred=1) {
    const p=poseOf(record);
    // Keep mounts clear of street furniture, nearby people, moving traffic
    // and the player's own parked scooter. Never place through a wall.
    for(const side of [preferred,-preferred]) for(const forward of [.34,-.62,1.2,-1.38]) {
      const spot=pointAt(p,side*(record.spec.width/2+.62),forward);
      const hinge=pointAt(p,side*record.spec.width*.5,forward);
      if (!freeAt(spot.x,spot.z,.34) || !crowd.canPlace(id,spot,{kind:'person',radius:.34})
          || !physics.clearOfProps(spot.x,spot.z,.34,1.77)
          || !crowd.staticClear(hinge,spot,.16) || physics.queryPath(hinge,spot,.12,1.5).blocked) continue;
      return {...spot,side,heading:p.heading};
    }
    return null;
  }
  return {parkable,drive,doorSpot};
}
