import * as THREE from 'three';
import { createCharacter } from './character-model.js';
import { createEncounters } from './encounters.js';
import { createTakeoutBag } from './encounter-props.js';
import { createMedicineBag, createFoldedUmbrella } from './story/props.js';
import { CITY } from './city3d.js';

const $ = id => document.getElementById(id);
const roles = { courier: '同行骑手', guard: '门岗保安', clerk: '门店店员' };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angleTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
function groundHeight(x, z) {
  if (x >= 188) return 0.03;
  const streetDistance = CITY.roads.reduce((d, road) => Math.min(d, Math.abs(x - road), Math.abs(z - road)), Infinity);
  return streetDistance <= CITY.roadHalf ? 0.034 : 0.166;
}

export function createStreetPlay({ scene, rider, street, freeAt, lineClear, clearInput, notify, record, orders, selectedOrder, runtime, movement, crowd, floorAt = groundHeight, onMountChange, voices, profile, carryingMedicine, carryingUmbrella }) {
  const rules = createEncounters();
  const calledAfter = new Map();
  let incident = null;
  let pedestrian = createCharacter({ role: 'player',profile });
  const firstBag = createTakeoutBag();
  let medicine, umbrella;
  const carried = ['L', 'R'].map((side, index) => {
    const grip = new THREE.Group();
    grip.name = 'hand-load.' + side;
    pedestrian.group.add(grip);
    return { side, grip, meal:index ? firstBag.clone() : firstBag,
      hand:pedestrian.group.getObjectByName('finger3-1.' + side) };
  });
  scene.add(pedestrian.group);
  const stride = {x:0,z:0};
  let player, parked, onFoot, pose, reactionUntil, lastChoiceAt, frameSide, promptActor, lastPanel;
  const panel = $('street-dialogue');
  const options = $('street-options');

  function reset(state) {
    player = state;
    stride.x = stride.z = 0;
    parked = null; onFoot = false; promptActor = null; lastPanel = null;
    pose = 'idle'; reactionUntil = 0; lastChoiceAt = -Infinity; frameSide = 1;
    rules.reset(); street.reset(); rider.setMounted(true); pedestrian.group.visible = false;
    for (const {grip} of carried) grip.clear();
    incident = null; calledAfter.clear();
    panel.hidden = true; $('talk-prompt').hidden = true;
    document.body.classList.remove('in-conversation', 'on-foot');
  }
  function matchingOrder(actor) {
    if (!actor.locationId) return null;
    const matches = item => (actor.role === 'clerk' && item.status !== 'delivering' && item.restaurantId === actor.locationId)
      || (actor.role === 'guard' && item.status === 'delivering' && item.customerId === actor.locationId);
    const selected = selectedOrder();
    return selected && matches(selected) ? selected : orders().find(matches);
  }
  function nearest() {
    if (incident && player.time < incident.until) {
      const witness = street.nearest(player, 5.6, actor => actor.id === incident.actorId && rules.available(actor, player.time, { incident: 'nearMiss', order: matchingOrder(actor) }));
      if (witness) return witness;
    }
    return street.nearest(player, 5.6, actor => lineClear(actor) && rules.available(actor, player.time, { order: matchingOrder(actor) }));
  }
  function ridingContact() {
    if (onFoot || rules.state.active || Math.abs(player.speed) < 3) return;
    const actor = street.flagDown(player, 2.4) || street.nearest(player, 1.65);
    if (!actor || player.time < (calledAfter.get(actor.id) || 0)) return;
    calledAfter.set(actor.id, player.time + 24);
    player.speed *= 0.18; player.cruise = false; player.bumpUntil = player.time + 0.9;
    runtime.impact('scrape', player);
    street.react(actor.id, 'recoil', player.time, 0.85);
    if (!rules.available(actor, player.time, { incident: 'nearMiss', order: matchingOrder(actor) })) return;
    incident = { actorId: actor.id, until: player.time + 18 };
    notify(actor.name + ' 喊住了你', '你的车刚从对方身边擦过。停下按 F 回应，或继续走。', 4);
  }
  function stop() {
    player.speed = 0; player.steer = 0; player.cruise = false; clearInput();
    stride.x = stride.z = 0;
  }
  function stand(toward=null) {
    if (onFoot) return true;
    const spot = movement.dismountPoint(player,toward);
    if (!spot) { notify('暂时下不了车','车旁没有站立的空间。挪开一点再下车。',2.5); return false; }
    stop();
    parked = { x: player.x, z: player.z, heading: player.heading };
    onMountChange();
    rider.group.position.set(parked.x, 0, parked.z); rider.group.rotation.y = parked.heading;
    player.x = spot.x; player.z = spot.z;
    rider.setMounted(false); pedestrian.group.visible = true; onFoot = true;
    crowd.setPlayer(player,onFoot,parked);
    pedestrian.group.position.set(player.x, floorAt(player.x, player.z), player.z); pedestrian.group.rotation.y = player.heading;
    document.body.classList.add('on-foot');
    return true;
  }
  function toggleMount() {
    if (rules.state.active) return false;
    if (!onFoot) {
      if (Math.abs(player.speed) > 2.4) { notify('下车', '先刹车停稳，再按 G 下车。'); return false; }
      return stand();
    }
    if (distance(player, parked) > 3.2 || !lineClear(parked)) {
      notify('电动车停在原地', `离车还有 ${Math.ceil(distance(player, parked))} 米，走到车旁按 G。`); return false;
    }
    if (!movement.canRemount(player,parked)) { notify('车旁有人或障碍','靠近车把，从有空位的一侧上车。',2.5); return false; }
    return boardBike(parked);
  }
  function boardBike(bike) {
    stop(); player.x = bike.x; player.z = bike.z; player.heading = bike.heading; parked = null; onFoot = false;
    player.signal=null; player.arrivalView=null; player.bumpUntil=0;
    crowd.setPlayer(player,onFoot,null);
    pedestrian.group.visible = false; rider.setMounted(true); document.body.classList.remove('on-foot');
    for (const {grip} of carried) grip.clear();
    onMountChange();
    return true;
  }
  function start(actor, order, automatic = false) {
    if (!actor || rules.state.active || Math.abs(player.speed) > 2.4) return false;
    const nearMiss = incident?.actorId === actor.id && player.time < incident.until;
    const context = { order, automatic, incident: nearMiss ? 'nearMiss' : null };
    if (!rules.available(actor,player.time,context) || !stand(actor)) return false;
    const result = rules.start(actor, player.time, context);
    if (!result.ok) return false;
    if (nearMiss) incident = null;
    stop();
    player.heading = angleTo(player, actor);
    // Put the dialogue camera on the open side of the pair at shopfronts and gates.
    const sideX = Math.cos(player.heading), sideZ = -Math.sin(player.heading);
    const mx = (player.x + actor.x) / 2, mz = (player.z + actor.z) / 2;
    const clearance = sign => {
      let d = 0;
      for (; d <= 3.5; d += 0.25) if (!freeAt(mx + sideX * sign * d, mz + sideZ * sign * d, 0.12)) break;
      return d;
    };
    frameSide = clearance(1) >= clearance(-1) ? 1 : -1;
    reactionUntil = 0; lastChoiceAt = -Infinity; lastPanel = null;
    syncPanel(); return true;
  }
  function startNearby() {
    if (Math.abs(player.speed) > 2.4) { notify('街坊交谈', '先在对方身旁停稳。'); return false; }
    const actor = nearest();
    if (!actor) { notify('街坊交谈', '走近店员、门岗保安或等单的骑手，按 F 交谈。'); return false; }
    return start(actor, actor.role === 'courier' ? selectedOrder() : matchingOrder(actor));
  }
  function startHandoff(item, place) {
    if (item.status === 'waiting') return false;
    const role = item.status === 'delivering' ? 'guard' : 'clerk';
    const actor = street.nearest(player, 8, candidate => candidate.role === role && candidate.locationId === place.id && lineClear(candidate));
    return start(actor, item, true);
  }
  function finish(outcome) {
    record(outcome);
    const change = outcome.reputationDelta;
    const reputation = change ? ` · 口碑 ${change > 0 ? '+' : ''}${change}` : '';
    notify(`${outcome.name} · ${outcome.title}${reputation}`, outcome.text, 6);
    clearInput(); syncPanel();
  }
  function choose(action) {
    const active = rules.state.active;
    if (player.mode !== 'playing' || !active || (action !== 'leave' && player.time - lastChoiceAt < 0.32)) return;
    const result = rules.choose(action, player.time);
    if (!result.ok) return;
    if (action === 'push' || action === 'brace') runtime.impact('clash', player);
    lastChoiceAt = player.time;
    pose = action === 'push' ? 'scuffle' : action === 'brace' ? 'recoil' : action === 'clash' ? 'argue' : 'talk';
    reactionUntil = player.time + (action === 'leave' ? 0 : 0.76);
    street.react(active.actorId, action === 'push' ? 'recoil' : action === 'brace' ? 'scuffle' : pose, player.time, 0.76);
    if (result.outcome) finish(result.outcome); else syncPanel();
  }
  function syncPanel() {
    const active = rules.state.active;
    panel.hidden = !active;
    document.body.classList.toggle('in-conversation', Boolean(active));
    if (!active) {
      if(lastPanel) voices?.dialogue(null);
      lastPanel = null;
      return;
    }
    const signature = [active.actorId, active.phase, active.title, active.line, active.round, active.cue, active.choices.map(c => c.id).join(',')].join('|');
    if (signature === lastPanel) return;
    lastPanel = signature;
    voices?.dialogue(active);
    const clash = active.phase === 'clash';
    panel.classList.toggle('in-clash', clash);
    $('street-kicker').textContent = [active.placeName, roles[active.role], active.relationship].filter(Boolean).join(' · ');
    $('street-name').textContent = active.name;
    $('street-title').textContent = active.title;
    $('street-line').textContent = active.line;
    $('street-bout').hidden = !clash;
    if (clash) {
      $('street-player-balance').value = active.playerBalance;
      $('street-npc-balance').value = active.npcBalance;
      $('street-cue').textContent = active.cue;
    }
    options.replaceChildren(...active.choices.map((choice, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.choice = choice.id;
      const key = document.createElement('kbd'); key.textContent = String(index + 1);
      button.append(key, document.createTextNode(choice.label));
      button.addEventListener('click', () => choose(choice.id)); return button;
    }));
    options.firstElementChild?.focus({ preventScroll: true });
  }
  function move(dx, dz) {
    const result = movement.walk(player,dx,dz);
    player.x=result.x; player.z=result.z;
    crowd.setPlayer(player,true,parked);
  }
  function update(dt, { cameraAngle, keys, touches, locked, fight }) {
    const now = player.time;
    const tick = rules.tick(now);
    if (tick?.outcome) finish(tick.outcome);
    const active = rules.state.active;
    street.update(now, dt, player, active);
    if (!onFoot) return;
    const previousX=player.x, previousZ=player.z;
    let motion = 'idle', intensity = 1;
    if (active) {
      const actor = street.get(active.actorId);
      const gap = distance(player, actor); player.heading = angleTo(player, actor); player.speed = 0;
      if (gap > 1.55) {
        const step = Math.min(gap - 1.55, dt * 2.25);
        const next=crowd.stepToward('player',player,actor,step);
        move(next.x-player.x,next.z-player.z); motion = 'walk';
      } else motion = active.phase === 'clash' ? 'argue' : 'idle';
    } else if (!locked) {
      const pressed = (key, arrow, touch) => keys.has(key) || keys.has(arrow) || [...touches.values()].includes(touch);
      const forward = Number(pressed('w','arrowup','throttle')) - Number(pressed('s','arrowdown','brake'));
      const side = Number(pressed('d','arrowright','right')) - Number(pressed('a','arrowleft','left'));
      const length = Math.hypot(side, forward), running = keys.has('shift') || [...touches.values()].includes('boost');
      const scale = length ? (running ? 3.9 : 1.65) / length : 0;
      const desiredX = (Math.cos(cameraAngle) * side - Math.sin(cameraAngle) * forward) * scale;
      const desiredZ = (-Math.sin(cameraAngle) * side - Math.cos(cameraAngle) * forward) * scale;
      const dx=desiredX-stride.x, dz=desiredZ-stride.z, change=Math.hypot(dx,dz);
      const factor=change ? Math.min(1,dt*(length ? 7.5 : 11)/change) : 0;
      stride.x+=dx*factor; stride.z+=dz*factor;
      if (length) player.heading += wrap(Math.atan2(-desiredX,-desiredZ)-player.heading)*(1-Math.exp(-14*dt));
      move(stride.x*dt,stride.z*dt);
      if (dt>0) {
        stride.x=(player.x-previousX)/dt; stride.z=(player.z-previousZ)/dt;
      }
    } else { stride.x = stride.z = 0; }
    const travelled = Math.hypot(player.x-previousX,player.z-previousZ);
    player.speed = fight?.speed>0 ? fight.speed : dt>0 ? travelled/dt : 0;
    if (player.speed>.045) { motion='walk'; intensity=Math.min(1.3,player.speed/1.65); }
    else if (motion==='walk') motion='idle';
    let accent = 0;
    if (!fight && now < reactionUntil && motion !== 'walk') {
      motion = pose;
      const beat = Math.sin(Math.PI * THREE.MathUtils.clamp((reactionUntil - now) / 0.76, 0, 1));
      accent = (pose === 'scuffle' ? 0.31 : pose === 'recoil' ? -0.22 : 0) * beat;
    }
    // Clip the visual lunge too; the root must not leave the physical body
    // on the other side of a counter, a scooter or another person's shoulders.
    const visual = accent ? movement.walk(player,-Math.sin(player.heading)*accent,-Math.cos(player.heading)*accent) : player;
    animatePedestrian({x:visual.x,z:visual.z,heading:player.heading,speed:player.speed},now,dt,motion,intensity,floorAt,fight);
  }
  function animatePedestrian(body, now, dt, motion, intensity, ground, fight) {
    pedestrian.group.position.set(body.x, ground(body.x, body.z), body.z);
    pedestrian.group.rotation.y = body.heading;
    const free = onFoot && !fight && rules.state.active?.phase!=='clash' && motion!=='scuffle' && motion!=='recoil';
    const meals = free ? orders().filter(item => item.status === 'delivering').length : 0;
    // Inventory comes from the saved mission steps, independent of which
    // destination is tracked. Meals always have first claim on both hands.
    const meds = free && meals<2 && carryingMedicine?.() ? 1 : 0;
    const rain = free && meals+meds<2 && carryingUmbrella?.() ? 1 : 0;
    if (meds) medicine ??= createMedicineBag();
    if (rain) umbrella ??= createFoldedUmbrella();
    const count=meals+meds+rain;
    pedestrian.update(now, { motion, intensity, speed:body.speed, carrying:count, floorAt:ground, fight });
    carried.forEach(({ grip, hand, meal, side }, index) => {
      const load=index<meals ? meal : index<meals+meds ? medicine : index<count ? umbrella : null;
      const changed=grip.children[0]!==load;
      if (!load) {
        if (grip.children.length) grip.clear();
        return;
      }
      const sign=side==='L' ? -1 : 1;
      if (changed) {
        grip.clear();
        grip.add(load);
        load.rotation.y=load===medicine ? sign*1.16 : 0;
        grip.rotation.x=0;
      }
      const priorZ=grip.position.z;
      hand.getWorldPosition(grip.position);
      pedestrian.group.worldToLocal(grip.position);
      const handSpeed = !changed && dt>0 ? (grip.position.z-priorZ)/dt : 0;
      grip.rotation.x += (THREE.MathUtils.clamp(handSpeed*.17,-.25,.25)-grip.rotation.x)*(1-Math.exp(-8*dt));
      grip.rotation.z=sign*(load===meal ? .09 : .19);
    });
  }
  function dialogueShot(position, target) {
    const active = rules.state.active;
    if (!active) return false;
    const actor = street.get(active.actorId);
    const gap = distance(player, actor), angle = angleTo(player, actor), sideX = Math.cos(angle) * frameSide, sideZ = -Math.sin(angle) * frameSide;
    const mx = (player.x + actor.x) * 0.5, mz = (player.z + actor.z) * 0.5;
    const clash=active.phase==='clash';
    if(!clash) {
      // Frame the real speaker just past the rider's shoulder. Keep the
      // eyes above the subtitle band even for a much shorter interlocutor.
      const height=(actor.heightCm??175)*.01;
      const dx=Math.sin(angle),dz=Math.cos(angle);
      const eye=floorAt(actor.x,actor.z)+height-.13;
      const distanceBack=THREE.MathUtils.clamp(gap+.58,1.96,2.6);
      const offset=Math.max(.87,.42*gap);
      position.set(actor.x+dx*distanceBack+sideX*offset,eye+.04+
        THREE.MathUtils.clamp(((pedestrian.measurements?.heightCm??175)*.01-height)*.4,-.15,.15),
        actor.z+dz*distanceBack+sideZ*offset);
      target.set(actor.x+dx*.12-sideX*.21,eye-.24,actor.z+dz*.12-sideZ*.21);
      return true;
    }
    const range = THREE.MathUtils.clamp(gap * .64 + .92, 1.92, 4.2);
    const shoulder=.84;
    const ground=floorAt(mx,mz);
    position.set(mx + sideX * range + Math.sin(angle) * shoulder, ground+1.56, mz + sideZ * range + Math.cos(angle) * shoulder);
    target.set(mx,ground+1.08,mz);
    return true;
  }
  function refresh(available, phoneOpen) {
    const active = rules.state.active;
    promptActor = available && !phoneOpen && !active && Math.abs(player.speed) <= 2.4 ? nearest() : null;
    street.setFocus(promptActor?.id || null);
    $('talk-prompt').hidden = !promptActor;
    if (promptActor) $('talk-label').textContent = `${roles[promptActor.role]} · ${promptActor.name}`;
    $('mount-label').textContent = onFoot ? `上车${parked && distance(player, parked) > 3.2 ? ' · ' + Math.ceil(distance(player, parked)) + ' m' : ''}` : '下车步行';
    $('street-reputation').textContent = `街区口碑 ${rules.state.reputation > 0 ? '+' : ''}${rules.state.reputation}`;
    syncPanel();
  }
  function redress(next) {
    const old=pedestrian;
    next.group.position.copy(old.group.position);
    next.group.quaternion.copy(old.group.quaternion);
    next.group.visible=old.group.visible;
    for (const item of carried) {
      item.hand=next.group.getObjectByName('finger3-1.'+item.side);
      next.group.add(item.grip);
    }
    (old.group.parent??scene).add(next.group);
    pedestrian=next;
    old.dispose();
  }
  return { reset, stand, toggleMount, startNearby, startHandoff, choose, update, refresh, dialogueShot, ridingContact,redress,
    reportIncident(id,kind) {
      const outcome=rules.recordIncident({id,kind,time:player.time,name:street.get(id)?.name});
      if(outcome)record(outcome);
    },
    get reputation(){return rules.state.reputation;},
    get avatar(){return pedestrian.group;}, animatePedestrian, stop, boardBike,
    get secondaryMotion() { return pedestrian.secondaryMotion; },
    get onFoot() { return onFoot; }, get parked() { return parked; }, get active() { return rules.state.active; } };
}
