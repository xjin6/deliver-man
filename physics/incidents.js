import { Vector3, MathUtils } from 'three';
import { createVehicleDamage } from './damage.js';
import { createCrash } from './crash.js';
import { createDestruction } from './destruction.js';
import { createBystanderFalls } from './bystander.js';

const up = new Vector3(0,1,0);
const between = new Vector3(), eye = new Vector3();
const freeBody = id => id==='wreck-bike' || id==='wreck-rider';

// Keep one owner of each transform. A crash replaces the mounted kinematic
// proxy for the duration of the fall. The crowd still reserves both footprints.
export function createIncidents(options) {
  const {scene,physics,rider,city,crowd,runtime,feedback} = options;
  const damage = createVehicleDamage({scene,physics,rider,traffic:city.traffic});
  const crash = createCrash({scene,physics,rider});
  const destruction = createDestruction(options);
  const falls = createBystanderFalls(options);
  let total=0, last=null, standingAt=null, lastRumble=-1, skidTime=0, pending=null;
  const crashDirection = new Vector3();
  function reset() {
    crash.reset();
    falls.reset();
    damage.reset();
    destruction.reset();
    rider.secondaryMotion?.reset();
    total=0; last=standingAt=pending=null; skidTime=0; lastRumble=-1;
  }
  function collide(state, lost, kind, hit) {
    if (crash.active) return false;
    // A lightweight part may break without unseating the rider. A passing
    // pedestrian stopping the bike is handled by the existing street dialogue.
    const vehicle = hit.hitId?.startsWith('traffic-');
    if (kind==='traffic' && !vehicle) return false;
    const broken = kind==='wall' && destruction.impact(state,lost,hit.normal);
    if (broken) {
      options.onFracture?.();
      state.speed = (hit.reverse ? -1 : 1) * Math.min(4.5,hit.speed*.34);
    }
    pending = { ...hit,kind,broken,vehicle, lost,
      fall:!hit.assisted && !hit.reverse && lost >= (broken ? 8 : 10.4) };
    return broken || pending.fall;
  }
  function reserve() {
    if (!crash.active) return;
    crowd.set('player',crash.position,{kind:'person',radius:.53});
    crowd.set('player-bike',crash.bikePosition,{kind:'bike',heading:standingAt.heading});
  }
  function hasKinematicProxy({id}) {
    if (crash.active && (id==='player' || id==='player-bike')) return false;
    return !falls.has(id);
  }
  function applyRide(state, dt, pose, wetness, load) {
    // Sustained lateral slip on soaked roads can take the scooter past its
    // balance limit, even without hitting a fixed object.
    const sliding = !state.cruise && wetness>.55 && state.speed>10 &&
      Math.abs(pose.slip)>.105 && Math.abs(state.steer)>.85;
    skidTime = Math.max(0,skidTime + (sliding ? dt : -dt*3));
    if (!pending && skidTime>.42) {
      pending={kind:'skid',lost:state.speed,speed:state.speed,side:Math.sign(state.steer),fall:true};
    }
    if (!pending) return false;
    const event=pending; pending=null;
    rider.group.position.set(state.x,0,state.z);
    rider.group.rotation.set(0,state.heading,0);
    rider.group.updateMatrixWorld(true);
    if (event.kind!=='skid') damage.impact(state,event.lost,event);
    if (!event.fall || !crash.start({speed:event.speed,side:event.side,load,kind:event.kind})) return false;
    standingAt={x:state.x,z:state.z,heading:state.heading};
    crashDirection.set(Math.sin(state.heading),0,Math.cos(state.heading));
    total++; skidTime=0; lastRumble=-1;
    last={reason:event.broken ? 'structure' : event.kind, speed:event.speed, at:state.time, tilt:0};
    state.speed=state.steer=0; state.cruise=false;state.autopath=[];state.arrivalView=null;
    reserve();
    return true;
  }
  function afterStep(contacts,dt,state) {
    const broken=destruction.broken;
    destruction.afterStep(contacts,dt);
    if (broken!==destruction.broken) options.onFracture?.();
    falls.afterStep(contacts,dt);
    if (crash.active) crash.afterStep(dt);
    damage.afterStep(contacts, crash.active ? crash.syncBike : undefined);
    if (!crash.active) return;
    reserve();
    last.tilt=crash.maxTilt;
    // The game position follows the pelvis, never the tumbling vehicle. This
    // keeps dispatch distances and the camera grounded in the same location.
    if (Number.isFinite(crash.position.x+crash.position.z)) {
      state.x=crash.position.x; state.z=crash.position.z;
    }
    for (const hit of contacts) {
      if (hit.a===hit.b || (!freeBody(hit.a) && !freeBody(hit.b))) continue;
      if (hit.impulse>24 && crash.elapsed-lastRumble>.17) {
        const strength=MathUtils.clamp(hit.impulse/470,.08,.85);
        feedback.impact(state,'wall',strength,0,hit);
        lastRumble=crash.elapsed;
      }
    }
  }
  function render(alpha, time) {
    falls.render(alpha,time);
    destruction.render(alpha);
    damage.render(alpha);
    if (crash.active) {
      crash.render(alpha);
      rider.secondaryMotion?.update(time, undefined, physics.floorAt(crash.position.x, crash.position.z));
    }
  }
  function cameraShot(camera,dt,orbit,zoom) {
    const a=crash.position, b=crash.bikePosition;
    const distance=Math.min(10,a.distanceTo(b));
    between.copy(a).lerp(b,.38);
    between.y=Math.max(between.y,physics.floorAt(a.x,a.z)+.58);
    const r=(4.6+distance*.74)*MathUtils.clamp(zoom,.78,1.42);
    eye.copy(crashDirection).applyAxisAngle(up,.85+orbit).multiplyScalar(r).add(between);
    eye.y+=3.45+.28*distance;
    runtime.clipCamera(between,eye);
    camera.position.lerp(eye,1-Math.exp(-dt*8));
    runtime.clipCamera(between,camera.position);
    camera.lookAt(between);
    camera.fov=MathUtils.damp(camera.fov,61,6,dt);
    camera.updateProjectionMatrix();
  }
  function recover(movement) {
    // Look for a safe footprint before changing ownership, so a blocked
    // attempt never strands the player half mounted.
    const heading=standingAt.heading;
    const places=[crash.bikePosition,crash.position,standingAt,city.spawn].filter(Boolean);
    let spot;
    for (const {x,z} of places) {
      if (Number.isFinite(x+z)) spot=movement.safeParking({x,z,heading},['player-bike']);
      if (spot) break;
    }
    if (!spot) return null;
    crash.reset(); rider.secondaryMotion?.reset();
    crowd.remove('player-bike');
    standingAt=null;
    return spot;
  }
  function dispose() {
    crash.dispose(); falls.dispose(); damage.dispose(); destruction.dispose();
  }
  function stats(secondary = rider.secondaryMotion) {
    return { crash:{...crash.stats(),count:total,last:last && {...last}}, damage:damage.stats(),
      destruction:destruction.stats(), bystanders:falls.stats(), secondary:secondary?.stats() };
  }
  return {reset,collide,reserve,hasKinematicProxy,applyRide,afterStep,render,cameraShot,recover,dispose,stats,
    get active(){return crash.active;},get elapsed(){return crash.elapsed;},
    get ready(){return crash.elapsed>1.2 && (crash.riderGrounded || crash.elapsed>3.5);},
    strikeCar:damage.strikeCar, clearSegment:destruction.clearSegment, snapshot:destruction.snapshot };
}
