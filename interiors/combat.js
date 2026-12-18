import { createCrowd } from '../crowd-collision.js';

// The building instance owns its coordinates. Keep a stable controller for
// input while replacing its population, walls and actors at each threshold.
export function createRoomCombat() {
  const crowd=createCrowd();
  const residents=new Map();
  let room=null;
  crowd.setWorldClear((from,to,r)=>!!room && room.physics.clear(from,to,r));

  function reset() {
    for (const person of residents.values()) person.control=null;
    residents.clear();
    crowd.reset();
    room=null;
  }
  function bind(next,player) {
    reset();
    room=next;
    room.people.forEach((actor,index)=>{
      actor.id=actor.role+'-room-'+index;
      actor.control=null;
      residents.set(actor.id,actor);
    });
    sync(player);
  }
  function setFight(id,control) {
    const actor=residents.get(id);
    if(!actor || (control && actor.control))return false;
    actor.control=control;
    actor.talkUntil=0;
    return true;
  }
  function sync(player) {
    if(!room)return;
    for(const actor of residents.values()) {
      const c=actor.control;
      if(c) {
        actor.x=c.x;
        actor.z=c.z;
      }
      crowd.set(actor.id,actor,{heading:c?.heading??actor.yaw,speed:c?.speed??0});
    }
    room.physics.syncPeople(room.people);
    crowd.set('player',player);
    crowd.beginFrame();
  }
  function walk(body,dx,dz) {
    if(!room)return {x:body.x,z:body.z};
    const end=room.physics.walk(body,dx,dz);
    const point=crowd.resolve('player',body,end.x-body.x,end.z-body.z);
    return room.physics.clear(body,point,.31) ? point : {x:body.x,z:body.z};
  }
  return {crowd,movement:{walk},setFight,bind,sync,reset};
}
