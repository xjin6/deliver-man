import * as THREE from 'three';
import { createCharacter } from './character-model.js';
import { createRider } from './rider3d.js';
import { batchRider } from './render-quality.js';

// A narrow oval follows the east edge of the road outside the tea shop. Both
// U-turns finish before the crossings. It stays clear of the city's car loops.
const cx = -55.55, radius = 1.12, north = 70.5, south = 105.5;
const straight = south - north, bend = Math.PI * radius;
const length = 2 * (straight + bend);
function roadPoint(distance, position) {
  const s = distance % length;
  if (s < straight) {
    position.set(cx + radius, 0, north + s);
    return { yaw: Math.PI, curve: false };
  }
  if (s < straight + bend) {
    const angle = (s - straight) / radius;
    position.set(cx + radius * Math.cos(angle), 0, south + radius * Math.sin(angle));
    return { yaw: Math.PI - angle, curve: true };
  }
  if (s < straight * 2 + bend) {
    position.set(cx - radius, 0, south - (s - straight - bend));
    return { yaw: 0, curve: false };
  }
  const angle = Math.PI + (s - straight * 2 - bend) / radius;
  position.set(cx + radius * Math.cos(angle), 0, north + radius * Math.sin(angle));
  return { yaw: Math.PI - angle, curve: true };
}

function districtRun(district, shop) {
  const { stop, points } = district.mobileRoute;
  const pickup = {
    x: shop.x + shop.approach.x*.95 + shop.approach.z*.75,
    z: shop.z + shop.approach.z*.95 - shop.approach.x*.75,
  };
  // Park between the street centreline and the shop, leaving the cruising
  // waypoint free. The marked frontage already has a verified clear approach.
  const kerb = { x: stop.x + (pickup.x-stop.x)*.5, z: stop.z + (pickup.z-stop.z)*.5 };
  const lane = [district.clearSegment(stop,kerb,.45) ? kerb : stop, ...points];
  const segments = [];
  let total = 0;
  for (let i=1;i<lane.length;i++) {
    const a=lane[i-1], b=lane[i];
    const distance=Math.hypot(b.x-a.x,b.z-a.z);
    if (distance<.04) continue;
    segments.push({a,b,start:total,end:total+distance,length:distance});
    total+=distance;
  }
  if (!segments.length) return null;
  const cycle = total*2;
  const initial = cycle - Math.min(9, total*.7);
  function at(travelled, position) {
    const round=travelled%cycle, returning=round>=total;
    const distance=returning ? cycle-round : round;
    const segment=segments.find(s=>distance<=s.end)||segments.at(-1);
    const t=THREE.MathUtils.clamp((distance-segment.start)/segment.length,0,1);
    const dx=segment.b.x-segment.a.x,dz=segment.b.z-segment.a.z;
    const x=segment.a.x+dx*t,z=segment.a.z+dz*t;
    position.set(x,district.groundHeight(x,z),z);
    return {yaw:Math.atan2(returning?dx:-dx, returning?dz:-dz),curve:total-distance<2.8};
  }
  return {at,initial,length:cycle,firstStop:cycle,pickup};
}

export function createCourierRun(root, teaShop, variant, district = null, crowd = null) {
  const bike = new THREE.Vector3();
  const preview = new THREE.Vector3();
  const run = district ? districtRun(district,teaShop) : {
    at: roadPoint,initial:.6,length,firstStop:teaShop.z-north,pickup:{x:teaShop.x-1.72,z:teaShop.z+1.16},
  };
  if (!run) return null;
  const shopStop = run.pickup;
  const sideStand = { x: 0, z: 0 };
  const actor = { id: 'rider-loop', name: 'Chuan', role: 'courier', locationId: null,
    placeName: teaShop.name + ' curbside', x: 0, z: 0, mounted: true };
  const bikeId='rider-loop-bike';
  let travelled, nextStop, speed, direction, yaw, departAt, readyAt, flagged, flagReady, rig, seated, taken;
  function reset() {
    taken=false;
    travelled = run.initial; nextStop = run.firstStop;
    speed = 2.2; direction = run.at(travelled, bike); yaw=direction.yaw;
    departAt = 0; readyAt = 0; flagged = false; flagReady = 0; actor.carrying = false;
    actor.mounted = true; actor.x = bike.x; actor.z = bike.z;
    crowd?.remove(bikeId);crowd?.set(actor.id,bike,{kind:'bike',heading:yaw,speed});
    if (rig) rig.group.visible = false;
  }
  function park(now, nearMiss) {
    // Step off towards the sidewalk. Keep the vehicle exactly where it stopped.
    if (district) {
      const gap=Math.hypot(shopStop.x-bike.x,shopStop.z-bike.z);
      const scale=gap ? Math.min(.85,gap)/gap : 0;
      const towardsShop = {x:bike.x+(shopStop.x-bike.x)*scale,z:bike.z+(shopStop.z-bike.z)*scale};
      const side = {x:bike.x+Math.cos(direction.yaw)*.82, z:bike.z-Math.sin(direction.yaw)*.82};
      const safe = [towardsShop,side].find(p=>district.clearSegment(bike,p,.24)) || bike;
      Object.assign(sideStand,{x:safe.x,z:safe.z});
    } else {
      const side = Math.cos(direction.yaw) < 0 ? -1 : 1;
      sideStand.x = bike.x + Math.cos(direction.yaw) * side * .79;
      sideStand.z = bike.z - Math.sin(direction.yaw) * side * .79;
    }
    if(crowd) {
      crowd.set(bikeId,bike,{kind:'bike',heading:yaw});
      const rx=Math.cos(yaw),rz=-Math.sin(yaw),fx=-Math.sin(yaw),fz=-Math.cos(yaw);
      const options=[{...sideStand},...[1,-1].map(s=>({x:bike.x+rx*s*1.03,z:bike.z+rz*s*1.03})),
        ...[1,-1].map(s=>({x:bike.x+fx*s*1.46,z:bike.z+fz*s*1.46}))];
      const safe=options.find(p=>crowd.canPlace(actor.id,p) && crowd.staticClear(bike,p,.32));
      if(!safe){crowd.remove(bikeId);return false;}
      Object.assign(sideStand,safe);
    }
    speed = 0; actor.mounted = false; actor.x = sideStand.x; actor.z = sideStand.z;
    crowd?.set(actor.id,actor);
    flagged = nearMiss; departAt = now + (nearMiss ? 20 : 17); readyAt = now + 5.5;
    if (seated) seated.group.visible = false;
    return true;
  }
  function flagDown(player, now, maxDistance) {
    if (!actor.mounted || now < flagReady || Math.hypot(player.x - bike.x, player.z - bike.z) > maxDistance) return null;
    if(!park(now,true))return null;
    flagReady = now + 90;
    return actor;
  }
  function update(now, dt, player) {
    if (taken) return;
    if (actor.mounted) {
      const remaining = Math.max(0, nextStop - travelled);
      const limit = direction.curve ? 2 : 3.9;
      const wantedSpeed = Math.min(limit, Math.sqrt(2 * 2.8 * remaining));
      speed += THREE.MathUtils.clamp(wantedSpeed - speed, -dt * 2.8, dt * 1.8);
      let advance = Math.min(speed * dt, remaining);
      const desiredYaw=run.at(travelled+advance,preview).yaw;
      const turn=Math.atan2(Math.sin(desiredYaw-yaw),Math.cos(desiredYaw-yaw));
      const newYaw=district ? yaw + turn*(1-Math.exp(-dt*8)) : desiredYaw;
      if(crowd) {
        const safeYaw=crowd.limitTurn(actor.id,bike,yaw,newYaw,{kind:'bike'});
        const shape={kind:'bike',heading:safeYaw,slide:false};
        const dx=preview.x-bike.x, dz=preview.z-bike.z;
        const move=crowd.resolve(actor.id,bike,dx,dz,shape);
        const endpointsClear=[-.61,0,.61].every(offset=>{
          const x=offset*Math.sin(safeYaw),z=offset*Math.cos(safeYaw);
          return crowd.staticClear({x:bike.x+x,z:bike.z+z},{x:preview.x+x,z:preview.z+z},.42);
        });
        if(Math.abs(safeYaw-newYaw)>.0001 || move.blocked || !endpointsClear ||
          Math.hypot(move.x-preview.x,move.z-preview.z)>.002 || !crowd.canPlace(actor.id,preview,shape)) {
          advance=0;speed=0;
        }
        yaw=safeYaw;
      } else yaw=newYaw;
      travelled += advance; direction = run.at(travelled, bike);
      crowd?.set(actor.id,bike,{kind:'bike',heading:yaw,speed});
      actor.x = bike.x; actor.z = bike.z;
      if (remaining - advance < .028) {
        travelled = nextStop; direction = run.at(travelled, bike);
        if(park(now,false))nextStop += run.length;
      }
    } else if (!flagged && now >= readyAt && Math.hypot(actor.x - shopStop.x, actor.z - shopStop.z) < .24) {
      actor.carrying = true;
    }
    if (Math.hypot(player.x - bike.x, player.z - bike.z) > 66) { if (rig) rig.group.visible = false; return; }
    if (!rig) {
      rig = createRider({ parked: true, livery:'loop' });
      batchRider(rig.group);
      seated = createCharacter({ role: 'rider', variant, ...actor.identity, seated: true });
      seated.group.position.y = -.021;
      rig.group.add(seated.group); rig.group.name = 'rider-loop-scooter'; root.add(rig.group);
    }
    rig.group.visible = true; rig.group.position.copy(bike); rig.group.rotation.y = yaw;
    const steer = actor.mounted && direction.curve ? -.84 : 0;
    rig.update(speed, steer, now);
    seated.group.visible = actor.mounted;
    if (actor.mounted) seated.update(now, { motion: 'ride', intensity: .85, steer });
  }
  function standTarget(now) { return !flagged && now < departAt ? shopStop : sideStand; }
  function remount(now) {
    if(taken || actor.fight) return false;
    if (now < departAt || Math.hypot(actor.x - sideStand.x, actor.z - sideStand.z) > .09) return false;
    if(crowd && !crowd.canPlace(actor.id,bike,{kind:'bike',heading:yaw,ignore:[bikeId]}))return false;
    actor.mounted = true; actor.carrying = false; actor.x = bike.x; actor.z = bike.z; speed = 0;
    crowd?.remove(bikeId);crowd?.set(actor.id,bike,{kind:'bike',heading:yaw});
    return true;
  }
  reset();
  function vehicle() {
    if(taken || !rig?.group.visible) return null;
    return {id:'loop',owner:actor.id,x:bike.x,z:bike.z,heading:yaw,speed,occupied:actor.mounted,
      crowdId:actor.mounted?actor.id:bikeId};
  }
  function release(now) {
    if(!vehicle() || (actor.mounted&&!park(now,true))) return null;
    taken=flagged=true;
    actor.carrying=false;
    seated.group.visible=false;
    crowd?.remove(bikeId);
    return rig;
  }
  return { actor, reset, update, flagDown, standTarget, remount, vehicle, release };
}
