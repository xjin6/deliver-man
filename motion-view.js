import {MathUtils, Vector3} from 'three';

const shortest = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const mix = MathUtils.lerp;
function pose() {
  return {x:0, y:0, z:0, heading:0, speed:0, lean:0, heave:0, time:0, battery:100};
}

// One pair of authoritative 60 Hz samples drives both the moving object
// and its camera. Never feed a partially displayed pose back into physics.
export function createMotionView() {
  let previous=pose(), current=pose(), body=null, mode=null, cut=true;
  const view=pose(), savedPosition=new Vector3();
  let savedYaw, painted=null;
  function reset() {
    restore();
    mode=body=null;
    cut=true;
  }
  function commit(kind,root,player,suspension) {
    if (!root) {reset();return;}
    const temp=previous;
    previous=current;
    current=temp;
    const scooter=kind==='scooter';
    current.x=scooter?player.x:root.position.x;
    current.y=scooter?0:root.position.y;
    current.z=scooter?player.z:root.position.z;
    current.heading=player.heading;
    current.speed=player.speed;
    current.heave=scooter?suspension.heave:current.y;
    current.time=player.time??0;
    current.battery=player.battery??100;
    current.lean=scooter?suspension.lean:0;
    if(root!==body || mode!==kind || Math.hypot(current.x-previous.x,current.z-previous.z)>1.15) {
      Object.assign(previous,current);
      cut=true;
    }
    mode=kind;body=root;
  }
  function sample(alpha,dt) {
    const t=MathUtils.clamp(alpha,0,1);
    view.x=mix(previous.x,current.x,t);
    view.y=mix(previous.y,current.y,t);
    view.z=mix(previous.z,current.z,t);
    view.speed=mix(previous.speed,current.speed,t);
    view.time=mix(previous.time,current.time,t);
    view.battery=current.battery;
    view.heading=previous.heading+shortest(current.heading-previous.heading)*t;
    const heave=mix(previous.heave,current.heave,t);
    const bank=mix(previous.lean,current.lean,t);
    view.heave=cut?heave:MathUtils.damp(view.heave,heave,11,dt);
    view.lean=cut?bank:MathUtils.damp(view.lean,bank,12,dt);
    view.cut=cut;
    cut=false;
    return view;
  }
  function apply() {
    if(!body || painted)return;
    painted=body;
    savedPosition.copy(body.position);
    savedYaw=body.rotation.y;
    body.position.set(view.x,view.y,view.z);
    body.rotation.y=view.heading+(mode==='car'?Math.PI:0);
  }
  function restore(){
    if(!painted)return;
    painted.position.copy(savedPosition);
    painted.rotation.y=savedYaw;
    painted=null;
  }
  return {commit,sample,apply,restore,reset,view,get root(){return body;},get mode(){return mode;}};
}

// Store the small set of changing local frames (bike suspension, wheels,
// traffic) once per simulation step. Geometry, bones and collision shapes stay
// shared. Restore the original Euler representation before the next tick.
export function createMovingParts() {
  const tracks=new Map();
  let t=1;
  function reset(){tracks.clear();}
  function commit(object) {
    let item=tracks.get(object);
    if(!item) {
      item={position:object.position.clone(),rotation:object.rotation.clone(),
        q:object.quaternion.clone(),from:object.position.clone(),start:object.quaternion.clone()};
      tracks.set(object,item);
    } else {
      item.from.copy(item.position);
      item.start.copy(item.q);
      item.position.copy(object.position);
      item.rotation.copy(object.rotation);
      item.q.copy(object.quaternion);
      if(item.position.distanceToSquared(item.from)>1.5 ||
        Math.abs(item.start.dot(item.q))<.75) {
        item.from.copy(item.position);
        item.start.copy(item.q);
      }
    }
  }
  function sample(alpha){t=MathUtils.clamp(alpha,0,1);}
  function apply() {
    for (const [object,item] of tracks) {
      object.position.lerpVectors(item.from,item.position,t);
      object.quaternion.slerpQuaternions(item.start,item.q,t);
    }
  }
  function restore() {
    for(const [object,item] of tracks) {
      object.position.copy(item.position);
      object.rotation.copy(item.rotation);
    }
  }
  return {reset,commit,sample,apply,restore};
}

// Work in the rider's frame. Damping absolute world coordinates introduces
// speed-dependent lag and changes the apparent vehicle size on dropped frames.
export function createFollowRig() {
  const last=new Vector3(), offset=new Vector3(), candidate=new Vector3();
  let mode=null;
  function place(camera,origin,desired,kind,dt,clip) {
    const cut=mode!==kind || last.distanceToSquared(origin)>16;
    candidate.copy(desired).sub(origin);
    if(cut)offset.copy(candidate);
    else offset.lerp(candidate,1-Math.exp(-14*dt));
    camera.position.copy(origin).add(offset);
    // Retract immediately at a wall. Unwind the shortened arm gradually
    // after clearing it, including single-frame gaps between posts.
    clip(origin,camera.position);
    offset.subVectors(camera.position,origin);
    last.copy(origin);mode=kind;
  }
  return {place,reset(){mode=null;}};
}

// Stabilise the directional shadow projection in the light's axes rather
// than snapping X and Z on an unrelated grid in world coordinates.
export function createSunTracker(light) {
  const dir=new Vector3(),right=new Vector3(),up=new Vector3(), target=new Vector3();
  return function track(x,z,opening) {
    const {camera,mapSize}=light.shadow;
    const step=(camera.right-camera.left)/mapSize.x;
    dir.set(opening?-35:-79,opening?61:72,opening?-67:47);
    right.crossVectors(light.up,dir).normalize();
    up.crossVectors(dir,right).normalize();
    target.set(x,0,z);
    for (const axis of [right,up]) {
      const val=target.dot(axis);
      target.addScaledVector(axis,Math.round(val/step)*step-val);
    }
    light.target.position.copy(target);
    light.position.copy(target).add(dir);
  };
}

// Shift scale only after sustained pressure. Hysteresis avoids repeated
// render-target reallocations when a scene is close to the requested rate.
export function createFrameBudget(){
  let elapsed=0, frames=0,slow=0,fast=0,level=0, settle=1.4;
  function reset(){
    elapsed=frames=slow=fast=level=0;
    settle=1.4;
  }
  function update(dt) {
    if(!(dt>0) || dt>.18)return false;
    if(settle>0){settle-=dt;return false;}
    elapsed+=dt;frames++;
    if(elapsed<1.4)return false;
    const fps=frames/elapsed;
    elapsed=frames=0;
    slow=fps<45 ? slow+1 : 0;
    fast=fps>57 ? fast+1 : 0;
    if(slow>=2 && level<3)level++;
    else if(fast>=9 && level>0)level--;
    else return false;
    slow=fast=0;settle=2.4;
    return true;
  }
  return {reset,update,get factor(){return [1,.91,.82,.73][level];}};
}
