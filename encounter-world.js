import * as THREE from 'three';
import { CITY } from './city3d.js';
import { createCharacter } from './character-model.js';
import { personFor } from './cast.js';
import { guestFace,localRider } from './portraits/local.js';
import { guest } from './portraits/scan/identity.js';
import { createGateDesk, createParkedScooter, createPickupShelf, createTakeoutBag } from './encounter-props.js';
import { createCourierRun } from './encounter-courier.js';

const staff = {
  r1: '林师傅', r2: '阿满', r3: '小麦',
  c1: '陈师傅', c2: '老周', c3: '唐队长', c4: '阿兆',
};
const couriers = [
  { id: 'rider-market', name: '阿峻', placeName: '巷口面馆街沿', x: 8.5, z: 16.3, bikeX: 8.43, bikeZ: 13.35, heading: -.16,
    route: [[8.9, 14.7], [9.07, 17.5], [9.84, 19.25], [8.5, 16.3]] },
  { id: 'rider-bay', name: '小海', placeName: '东岸观景平台', x: 197.9, z: 92.9, bikeX: 198.25, bikeZ: 91.45, heading: .28,
    route: [[197.12, 91.45], [197.16, 94.2], [201.4, 101.5], [197.9, 92.9]] },
];
const standingMotion = new Set(['idle', 'talk', 'argue', 'scuffle', 'recoil', 'walk']);
const nearestRoad = value => CITY.roads.reduce((best, road) => Math.abs(road - value) < Math.abs(best - value) ? road : best);
const facing = (dx, dz) => Math.atan2(-dx, -dz);
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function gridFrontage(place) {
  const streetX = nearestRoad(place.x), streetZ = nearestRoad(place.z);
  return Math.abs(streetX - place.x) < Math.abs(streetZ - place.z)
    ? { x:Math.sign(streetX-place.x), z:0 }
    : { x:0, z:Math.sign(streetZ-place.z) };
}
function streetLevel(actor, fallback) {
  const roadDistance = Math.min(Math.abs(actor.x-nearestRoad(actor.x)), Math.abs(actor.z-nearestRoad(actor.z)));
  return actor.x < 188 && roadDistance < CITY.roadHalf ? .032 : fallback;
}

// A straight ray from the rider's eye to a person must not pass through a shop
// wall. The same segment test gives walking pedestrians shoulder clearance.
function clearSegment(start, end, obstacles, padding = 0) {
  const dx = end.x - start.x, dz = end.z - start.z;
  for (const box of obstacles) {
    const left = box.minX - padding, right = box.maxX + padding;
    const near = box.minZ - padding, far = box.maxZ + padding;
    if (Math.max(start.x, end.x) < left || Math.min(start.x, end.x) > right ||
        Math.max(start.z, end.z) < near || Math.min(start.z, end.z) > far) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) > 1e-8) {
      const a = (left - start.x) / dx, b = (right - start.x) / dx;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (Math.abs(dz) > 1e-8) {
      const a = (near - start.z) / dz, b = (far - start.z) / dz;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1) return false;
  }
  return true;
}

function marker() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 96;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.beginPath(); c.moveTo(24, 16); c.lineTo(72, 16);
  c.quadraticCurveTo(85, 16, 85, 29); c.lineTo(85, 53); c.quadraticCurveTo(85, 66, 72, 66);
  c.lineTo(53, 66); c.lineTo(35, 83); c.lineTo(35, 66); c.lineTo(24, 66);
  c.quadraticCurveTo(11, 66, 11, 53); c.lineTo(11, 29); c.quadraticCurveTo(11, 16, 24, 16);
  c.closePath(); c.fillStyle = '#172d30'; c.fill(); c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = '#fae6b7'; c.stroke();
  c.fillStyle = '#ffeac2';
  for (const x of [32, 48, 64]) { c.beginPath(); c.arc(x, 41, 3.8, 0, Math.PI * 2); c.fill(); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  sprite.visible = false; sprite.name = 'available-conversation';
  return sprite;
}

export function createEncounterWorld(scene, { locations = [], colliders = [], district = null, crowd = null, extraClear = null, parkScooter = null, mouth, immersive } = {}) {
  const root = new THREE.Group(); root.name = 'encounter-characters'; scene.add(root);
  const actors = [], roster = new Map(), props = [];
  let focusId = null, clock = 0;
  const bubble = marker();
  if (bubble) root.add(bubble);
  function floorAt(point, fallback) {
    return district ? district.groundHeight(point.x,point.z) : fallback;
  }

  function addProp(group, x, z, floor, heading, rectangle) {
    group.position.set(x, floor, z); group.rotation.y = heading; root.add(group);
    // Convert the prop's oriented footprint into a small static collision box.
    const [centerX, centerZ, width, depth] = rectangle;
    const c = Math.cos(heading), s = Math.sin(heading);
    const cx = x + c * centerX + s * centerZ, cz = z - s * centerX + c * centerZ;
    const halfX = (Math.abs(c) * width + Math.abs(s) * depth) / 2;
    const halfZ = (Math.abs(s) * width + Math.abs(c) * depth) / 2;
    props.push({ minX: cx - halfX, maxX: cx + halfX, minZ: cz - halfZ, maxZ: cz + halfZ });
  }
  function addActor(data, floor, heading, route) {
    const actor = data;
    actors.push(actor);
    const identity=personFor((district?.region??'qinghe')+'/'+actor.id,actor.role==='courier'?'rider':actor.role);
    actor.heightCm=identity.profile.heightCm??175;
    if(actor.role==='courier'){
      const team=actor.id==='rider-bay'?0:actor.id==='rider-market'?1:2;
      identity.profile.helmet=[5,2,7][team];
      identity.profile.shirt=[0x408aba,0xe34b42,0x9b76cd][team];
    }
    roster.set(actor.id, { actor, identity, variant: actors.length - 1, floor, heading, route,
      home: { x: actor.x, z: actor.z }, model: null, routeIndex: 0, restUntil: 0,
      reaction: null, nextPoseAt: 0, lastActive: false, returnPoint: null, travelled:0, poseDt:0 });
  }
  for (const place of locations) {
    if (!['restaurant', 'customer'].includes(place.type)) continue;
    const role = place.type === 'restaurant' ? 'clerk' : 'guard';
    const {x:nx,z:nz} = place.approach ?? gridFrontage(place);
    const heading = facing(nx, nz), tx = -nz, tz = nx;
    const apron = (out, along) => ({ x: place.x + nx * out + tx * along, z: place.z + nz * out + tz * along });
    const home = apron(.65, 1);
    const workstation = apron(-.24, role === 'clerk' ? 4.12 : 4.35);
    const fixture = role === 'clerk' ? createPickupShelf(place.id) : createGateDesk();
    addProp(fixture, workstation.x, workstation.z, floorAt(workstation,.165), heading, role === 'clerk' ? [0, 0, 1.4, .64] : [.51, 0, 2.08, .61]);
    const route = [apron(.87, role === 'clerk' ? 3.68 : 4.4), apron(1.13, role === 'clerk' ? 1.9 : -.55), home];
    addActor({ id: `${role}-${place.id}`, role, name: staff[place.id] || (role === 'clerk' ? '值班店员' : '值班门卫'),
      locationId: place.id, placeName: place.name, ...home }, floorAt(home,.167), heading, route);
  }
  const waitingCouriers = district ? district.couriers : couriers;
  for (const [index, site] of waitingCouriers.entries()) {
    const floor = floorAt(site,index === 0 ? .164 : .027);
    const bikeFloor=district ? district.groundHeight(site.bikeX,site.bikeZ) : floor;
    if (parkScooter) parkScooter(site,index,bikeFloor);
    else addProp(createParkedScooter(), site.bikeX, site.bikeZ, bikeFloor, site.heading, [0, .04, .63, 1.97]);
    addActor({ id: site.id, role: 'courier', name: site.name, locationId: null,
      placeName: site.placeName, x: site.x, z: site.z }, floor, index ? Math.PI : -.36,
    site.route.map(([x, z]) => ({ x, z })));
  }
  const teaShop = locations.find(place => place.id === 'r2');
  function teammate(entry){
    const seat=entry.actor.id==='rider-market'?0:entry.actor.id==='rider-bay'?1:-1;
    if(seat<0)return null;
    const n=guest().team[seat];
    return Number.isInteger(n)?guest().scans[n]:null;
  }
  function updateTeammates(){
    for(const entry of roster.values()){
      if(!entry.model||entry.actor.fallen||entry.actor.fight)continue;
      const fitted=teammate(entry);
      if((entry.scan??null)===fitted)continue;
      entry.model.dispose();entry.model=null;entry.nextPoseAt=0;
      entry.hand=entry.bag=null;
    }
  }
  const mobile = teaShop ? createCourierRun(root, teaShop, actors.length, district, crowd) : null;
  if (mobile) {
    addActor(mobile.actor, floorAt(mobile.actor,.164), Math.PI, []);
    mobile.actor.identity=roster.get(mobile.actor.id).identity;
  }
  const obstructions = colliders.concat(props);
  function accessible(a,b,padding=0) {
    if (extraClear && !extraClear(a,b,padding)) return false;
    return (!district || district.clearSegment(a,b,padding)) && clearSegment(a,b,obstructions,padding);
  }
  crowd?.setWorldClear(accessible);
  function nearest(position, maxDistance = 5, filter = null) {
    if (!Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return null;
    let best = null, range = maxDistance;
    for (const actor of actors) {
      if (actor.mounted || actor.fallen || actor.fight) continue;
      const d = distance(actor, position);
      if (d > range || (filter && !filter(actor)) || !accessible(position, actor)) continue;
      best = actor; range = d;
    }
    return best ? { ...best, distance: range } : null;
  }
  function react(actorId, motion, now, duration = .9) {
    const entry = roster.get(actorId);
    if (!entry || entry.actor.fallen || !standingMotion.has(motion) || !Number.isFinite(now)) return;
    entry.reaction = { motion, until: now + Math.max(.08, duration) };
  }
  // Transfer the existing visible rig to physics. A conversation or the
  // moving courier's pickup sequence retains ownership until it finishes.
  function beginFall(id) {
    const entry = roster.get(id);
    if (!entry?.model?.group.visible || entry.lastActive || entry.actor.fight) return null;
    const { actor, model } = entry;
    if (actor === mobile?.actor || actor.mounted || actor.fallen) return null;
    actor.fallen = true;
    entry.returnPoint ??= { x:actor.x, z:actor.z };
    entry.reaction = null;
    if (focusId === id) {
      focusId = null;
      if (bubble) bubble.visible = false;
    }
    return { actor, model };
  }
  function finishFall(id, point) {
    const entry = roster.get(id);
    if (!entry?.actor.fallen) return;
    const { actor, model } = entry;
    delete actor.fallen;
    actor.x = point.x; actor.z = point.z;
    entry.travelled = entry.poseDt = entry.nextPoseAt = 0;
    entry.restUntil = clock + .65;
    const lift = floorAt(actor, streetLevel(actor,entry.floor));
    model.group.position.set(actor.x,lift,actor.z);
    model.group.rotation.set(0,entry.yaw,0);
    model.secondaryMotion?.reset();
    model.update(clock + entry.variant * .79, { motion:'idle', speed:0 });
    crowd?.set(id,actor,{ heading:entry.yaw });
  }
  function setFight(id, control) {
    const entry=roster.get(id);
    if(!entry) return false;
    const {actor}=entry;
    if(!control) {
      if(actor.fight) {
        delete actor.fight;
        entry.restUntil=clock+1.15;
        entry.nextPoseAt=0;
      }
      return true;
    }
    if(actor.fallen || actor.mounted || entry.lastActive) return false;
    entry.returnPoint ??= {x:actor.x,z:actor.z};
    entry.reaction=null;
    actor.fight=control;
    if(focusId===id) focusId=null;
    return true;
  }
  function reset() {
    focusId = null; clock = 0;
    for (const id of roster.keys())crowd?.remove(id);
    crowd?.remove('rider-loop-bike');
    for (const entry of roster.values()) {
      const { actor, home } = entry;
      delete actor.fallen;
      delete actor.fight;
      Object.assign(actor, home);
      if (crowd && actor!==mobile?.actor) {
        const start=crowd.resolve(actor.id,actor,0,0);
        actor.x=start.x;actor.z=start.z;
        crowd.set(actor.id,actor);
      }
      entry.yaw = entry.heading; entry.routeIndex = 0; entry.restUntil = 5 + entry.variant % 4;
      entry.reaction = null; entry.lastActive = false; entry.returnPoint = null; entry.nextPoseAt = 0;
      entry.travelled=0;entry.poseDt=0;
      if (entry.model) { entry.model.group.position.set(actor.x, entry.floor, actor.z); entry.model.group.rotation.y = entry.yaw; entry.model.group.visible = false; }
    }
    mobile?.reset();
    if (bubble) bubble.visible = false;
  }
  function walkToward(entry, target, step) {
    const actor = entry.actor, d = distance(actor, target);
    if (d < .025 || step <= 0) return false;
    if(crowd) {
      const next=crowd.stepToward(actor.id,actor,target,step);
      if(distance(actor,next)<.001)return false;
      actor.x=next.x;actor.z=next.z;
      return true;
    }
    const fraction = Math.min(1, step / d);
    const next = { x: actor.x + (target.x - actor.x) * fraction, z: actor.z + (target.z - actor.z) * fraction };
    if (!accessible(actor, next, .22)) return false;
    actor.x = next.x; actor.z = next.z;
    return true;
  }
  function update(now, dt, player, encounter = null) {
    if (!player || !Number.isFinite(now)) return;
    const delta = THREE.MathUtils.clamp(dt || 0, 0, .12);
    clock = now;
    mobile?.update(now, delta, player);
    const participant = roster.get(encounter?.actorId)?.actor;
    for (const entry of roster.values()) {
      const { actor } = entry;
      if (actor.fallen) continue;
      if (actor.mounted) {
        if (entry.model) entry.model.group.visible = false;
        continue;
      }
      const range = distance(actor, player), active = actor.id === encounter?.actorId;
      const oldX=actor.x,oldZ=actor.z;
      // A distant actor continues the shift, but does not allocate or animate a
      // detailed face until the player reaches the surrounding block.
      let motion = 'idle', yaw = entry.heading;
      const localTime = now + entry.variant * .79;
      if (entry.reaction && now >= entry.reaction.until) entry.reaction = null;
      const fighting=actor.fight;
      const yielding = !active && !fighting && crowd?.giveWay(actor.id,actor,delta*1.35);
      if(fighting) {
        actor.x=fighting.x;actor.z=fighting.z;
        yaw=fighting.heading;
        motion=fighting.speed>.04?'walk':'idle';
      } else if(yielding) {
        entry.returnPoint ??= {x:actor.x,z:actor.z};
        actor.x=yielding.x;actor.z=yielding.z;
        motion='walk';
      } else if (active) {
        if (!entry.lastActive) entry.returnPoint = { x: actor.x, z: actor.z };
        yaw = facing(player.x - actor.x, player.z - actor.z);
        const gap = encounter.phase === 'clash' ? 1.04 : 1.55;
        if (range > gap + .06 && range < 7.5) {
          if (walkToward(entry, player, Math.min((range - gap), delta * 1.75))) motion = 'walk';
        } else if (range < gap - .08) {
          // A rider can stop right beside the NPC before dismounting. Give both
          // silhouettes space even if their initial ground positions overlap.
          const away = range > .01 ? yaw : entry.heading;
          for (const turn of [0, Math.PI / 3, -Math.PI / 3]) {
            const target = { x: actor.x + Math.sin(away + turn), z: actor.z + Math.cos(away + turn) };
            if (walkToward(entry, target, Math.min(gap - range, delta * 1.4))) break;
          }
        }
        if (motion !== 'walk') motion = encounter.phase === 'clash' ? 'argue' : 'talk';
      } else if (entry.lastActive || entry.reaction) {
        yaw = facing(player.x - actor.x, player.z - actor.z);
        if (entry.lastActive) entry.restUntil = Math.max(entry.restUntil, now + 2.25);
      } else if (entry.returnPoint) {
        // After the exchange, the person walks back to the place they left,
        // so a conversation cannot permanently pull the clerk into the road.
        if (now >= entry.restUntil) {
          yaw = facing(entry.returnPoint.x - actor.x, entry.returnPoint.z - actor.z);
          if (distance(actor, entry.returnPoint) < .05 || !walkToward(entry, entry.returnPoint, delta * .96)) entry.returnPoint = null;
          else motion = 'walk';
        } else yaw = facing(player.x - actor.x, player.z - actor.z);
      } else if (participant && encounter.phase === 'clash' && distance(actor, participant) < 11 && accessible(actor, participant)) {
        yaw = facing(participant.x - actor.x, participant.z - actor.z);
        motion = 'recoil';
      } else if (actor !== mobile?.actor && range < 4.9 && Math.abs(player.speed || 0) < 2 && accessible(actor, player)) {
        yaw = facing(player.x - actor.x, player.z - actor.z);
      } else if (mobile && actor === mobile.actor) {
        const target = mobile.standTarget(now);
        if (mobile.remount(now)) {
          if (entry.model) entry.model.group.visible = false;
          continue;
        }
        if (distance(actor, target) > .07) {
          yaw = facing(target.x - actor.x, target.z - actor.z);
          if (walkToward(entry, target, delta * 1.18)) motion = 'walk';
        } else yaw = range < 5 ? facing(player.x - actor.x, player.z - actor.z) : facing(teaShop.x - actor.x, teaShop.z - actor.z);
      } else if (now >= entry.restUntil) {
        const target = entry.route[entry.routeIndex];
        yaw = facing(target.x - actor.x, target.z - actor.z);
        if (distance(actor, target) < .09 || !walkToward(entry, target, delta * (actor.role === 'courier' ? 1.06 : .66))) {
          entry.restUntil = now + (actor.role === 'courier' ? 3.5 : 6) + (entry.variant + entry.routeIndex) % 4;
          entry.routeIndex = (entry.routeIndex + 1) % entry.route.length;
        } else motion = 'walk';
      }
      const step=Math.hypot(actor.x-oldX,actor.z-oldZ);
      const speed=delta>0?step/delta:0;
      if(step>.001 && !fighting) yaw=facing(actor.x-oldX,actor.z-oldZ);
      entry.travelled+=step;entry.poseDt+=delta;
      if(!fighting) crowd?.set(actor.id,actor,{speed,heading:yaw});
      if (entry.reaction && !fighting) motion = entry.reaction.motion;
      entry.lastActive = active;
      const turn = Math.atan2(Math.sin(yaw - entry.yaw), Math.cos(yaw - entry.yaw));
      entry.yaw += turn * (1 - Math.exp(-delta * (fighting?24:7)));
      if (!active && range > 62) {
        if (entry.model) entry.model.group.visible=false;
        entry.travelled=0;entry.poseDt=0;
        continue;
      }
      if (!entry.model) {
        entry.scan=teammate(entry);
        const profile=entry.scan?{...entry.identity.profile,face:guestFace+guest().scans.indexOf(entry.scan),
          beard:0,accessory:0,skin:localRider.look.skin,mandible:0,fullness:0,alae:0,lipBow:0,nasalBridge:0,contour:0}:entry.identity.profile;
        entry.model = createCharacter({ role: actor.role === 'courier' ? 'rider' : actor.role, ...entry.identity,profile });
        entry.model.group.name = actor.id;
        if (actor === mobile?.actor) {
          entry.bag = createTakeoutBag(); entry.bag.visible = false;
          entry.hand = entry.model.group.getObjectByName('finger3-1.L');
          entry.model.group.add(entry.bag);
        }
        root.add(entry.model.group);
      }
      const avatar = entry.model.group;
      avatar.visible = true; avatar.rotation.y = entry.yaw;
      // The first shop is next to a 16 cm curb; conversations can cross it.
      const lift = district ? district.groundHeight(actor.x,actor.z) : streetLevel(actor,entry.floor);
      avatar.position.set(actor.x, lift, actor.z);
      if (range < 21 || active || now >= entry.nextPoseAt) {
        entry.model.update(localTime,{motion,articulation:!fighting?mouth?.(actor.id):null,intensity:fighting||active||entry.reaction?1:.77,
          speed:fighting?.speed ?? (entry.poseDt>0?entry.travelled/entry.poseDt:0),distanceMoved:entry.travelled,dt:entry.poseDt,
          carrying:!fighting&&Boolean(actor.carrying),fight:fighting?.pose});
        entry.travelled=0;entry.poseDt=0;
        entry.nextPoseAt = now + .14;
      }
      if (entry.bag && entry.hand) {
        entry.bag.visible = actor.carrying && !fighting;
        if (actor.carrying) {
          // Keep the handle in the fingers, but let gravity keep the tea upright.
          entry.hand.getWorldPosition(entry.bag.position);
          avatar.worldToLocal(entry.bag.position);
        }
      }
    }
    if (bubble) {
      const focused = !encounter && !roster.get(focusId)?.actor.fallen && roster.get(focusId);
      bubble.visible = Boolean(focused)&&!immersive?.();
      if (focused) {
        bubble.position.set(focused.actor.x, floorAt(focused.actor,focused.floor) + focused.actor.heightCm*.01+.29, focused.actor.z);
        bubble.scale.setScalar(.32 + distance(focused.actor, player) * .009);
      }
    }
  }
  reset();
  return { actors, colliders: props, update, react, reset, nearest, beginFall, finishFall, setFight, mobile,updateTeammates,
    get: id => roster.get(id)?.actor || null,
    setFocus(id) { focusId = id || null; },
    flagDown(player, maxDistance = 2.5) { return mobile?.flagDown(player, clock, maxDistance) || null; },
  };
}
