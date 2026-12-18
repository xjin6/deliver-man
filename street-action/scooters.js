import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';

const distance = (p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const bikeShape = {kind:'bike',speed:0};

// Only the active scooter occupies the player/player-bike slot. All other
// scooters retain a stable identity, transform, damage and collision proxy.
export function createScooterFleet({scene,crowd,profile}) {
  const original=createRider({profile});
  batchRider(original.group);
  scene.add(original.group);
  const home={id:'home',rig:original,owner:null,crowdId:'scooter-home',claimed:true};
  const bikes=new Map([[home.id,home]]);
  let current=home, switches=0, taken=0;
  const rider={
    redress(person) {
      const old=current.rig.pilot;
      const mounted=old.group.visible;
      current.rig.setPilot(person);
      current.rig.setMounted(mounted);
      old.dispose();
    },
    get group(){return current.rig.group;},
    get movingParts(){return current.rig.movingParts;},
    get secondaryMotion(){return current.rig.secondaryMotion;},
    get headlight(){return current.rig.headlight;},
    setMounted(mounted){current.rig.setMounted(mounted);},
    update(...args){current.rig.update(...args);},
    setPhoneMap(map){current.rig.setPhoneMap(map);},
  };
  function parkScooter(site,index,floor) {
    const id=index?'bay':'market';
    const rig=createRider({parked:true,livery:id});
    batchRider(rig.group);
    scene.add(rig.group);
    rig.group.name='scooter-'+id;
    const spawn={x:site.bikeX,z:site.bikeZ,heading:site.heading};
    bikes.set(id,{id,owner:site.id,crowdId:'scooter-'+id,rig,spawn,floor,claimed:false});
  }
  function reserve(bike,pose) {
    bike.parked={x:pose.x,z:pose.z,heading:pose.heading};
    crowd.set(bike.crowdId,pose,{...bikeShape,heading:pose.heading});
  }
  function transfer(next) {
    const pilot=current.rig.pilot;
    current.rig.setPilot(null);
    next.rig.setPilot(pilot);
    current=next;
    next.parked=null;
    crowd.remove(next.crowdId);
  }
  function reset() {
    if(current!==home)transfer(home);
    switches=taken=0;
    bikes.delete('loop');
    for (const b of bikes.values()) {
      crowd.remove(b.crowdId);
      if (b===home)continue;
      b.claimed=false;
      const p=b.spawn,rig=b.rig;
      rig.group.visible=true;
      rig.group.position.set(p.x,0,p.z);
      rig.group.rotation.set(0,p.heading,0);
      rig.setMounted(false);
      rig.update(0,0,0,{heave:b.floor});
      reserve(b,p);
    }
  }
  function vehicles(mobile) {
    const result=[];
    for (const b of bikes.values()) {
      if(b!==current && b.parked)
        result.push({id:b.id,owner:b.owner,claimed:b.claimed,crowdId:b.crowdId,...b.parked,speed:0,occupied:false});
    }
    const courier=mobile?.vehicle();
    if(courier) result.push({...courier,claimed:false});
    return result;
  }
  function nearby(p,mobile) {
    const candidates=vehicles(mobile);
    let best=null;
    for (const b of candidates) {
      const gap=distance(p,b);
      if(gap>(b.occupied?3.05:3.45) || gap>=(best?.distance??Infinity))continue;
      if(!crowd.staticClear(p,b,.12)) continue;
      best={...b,distance:gap};
    }
    return best;
  }
  function switchTo(state,streetPlay,mobile,movement) {
    if(!streetPlay.onFoot || !streetPlay.parked || streetPlay.active)return null;
    const candidate=nearby(state,mobile);
    if(!candidate || !movement.fitsBike(candidate,[candidate.crowdId]))return null;
    let next=bikes.get(candidate.id);
    if(!next) {
      const rig=mobile.release(state.time);
      if(!rig)return null;
      next={id:'loop',owner:candidate.owner,rig,crowdId:'scooter-loop',claimed:false};
      bikes.set('loop',next);
    }
    const first=!next.claimed;
    reserve(current,streetPlay.parked);
    transfer(next);
    next.claimed=true;
    if(first)taken++;
    switches++;
    streetPlay.boardBike(candidate);
    return {...candidate,first};
  }
  function stats(mobile) {
    return {current:current.id,taken,switches,others:vehicles(mobile)};
  }
  return {rider,parkScooter,reset,switchTo,nearby,stats,get id(){return current.id;}};
}
