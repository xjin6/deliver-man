// Route guidance and manual controls both issue a speed and steering request.
// The scooter integrates tyre forces and suspension. Only the accepted motion
// is committed to the player, crowd and next physics step.
import { createScooterPhysics, scooterMass } from './scooter.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const direction = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);

export function signalAhead(state, signal) {
  if (!signal) return null;
  const vertical = Math.abs(Math.cos(state.heading)) > Math.abs(Math.sin(state.heading));
  const delta = vertical ? state.z - signal.z : state.x - signal.x;
  const forward = vertical ? -Math.cos(state.heading) : -Math.sin(state.heading);
  const lateral = vertical ? Math.abs(state.x - signal.x) : Math.abs(state.z - signal.z);
  if (delta * forward >= 0 || lateral >= 9 || Math.abs(delta) <= 8) return null;
  return {
    phase: vertical ? signal.northSouth : signal.eastWest,
    secondsLeft: vertical ? signal.northSouthSeconds : signal.eastWestSeconds,
    distance: Math.abs(delta),
    stopOffset: signal.stopOffset,
  };
}

function followRoute(state, destination, visible, actors) {
  const route = state.autopath;
  while (route?.length && gap(state, route[0]) < 0.08) route.shift();
  const distance = destination ? gap(state, destination) : Infinity;
  if (!route?.length || !destination || (distance < 4.55 && visible(destination))) {
    state.cruise = false;
    state.speed = state.steer = 0;
    return { steering: 0, desiredSpeed: 0 };
  }
  const point = route[0],
    heading = direction(state, point);
  const error = wrap(heading - state.heading);
  const steering = clamp(error * 1.7, -1, 1);
  let desiredSpeed = Math.abs(error) > 1.1 ? 0 : Math.abs(error) > 0.4 ? 6 : 13;
  // The planned corridor can be narrow at a shop, even on the grid map.
  // Follow its centreline while the newly mounted scooter finishes turning.
  // Keep a walking pace near people. The full bike sweep still gates travel.
  const turn = route[1] ? Math.abs(wrap(direction(point, route[1]) - heading)) : 0;
  const cornerSpeed = !route[1] ? 0 : turn > 0.8 ? 1.5 : turn > 0.3 ? 5 : 13;
  desiredSpeed = Math.min(desiredSpeed, Math.sqrt(cornerSpeed ** 2 + 14 * gap(state, point)));
  for (const actor of actors) {
    const distance = gap(actor, state);
    if (distance < 18)
      desiredSpeed = Math.min(desiredSpeed, Math.sqrt(2.05 ** 2 + 12 * Math.max(0, distance - 4.8)));
  }
  if (distance < 21 && visible(destination)) {
    desiredSpeed = Math.min(desiredSpeed, Math.sqrt(10 * Math.max(0, distance - 4.25)));
  }
  if (state.signal && state.signal.phase !== 'green') {
    const remaining = state.signal.distance - state.signal.stopOffset;
    desiredSpeed = remaining < 0.8 ? 0 : Math.min(desiredSpeed, Math.sqrt(10 * remaining));
  }
  return { steering, desiredSpeed, guide: point };
}

function command(keys, touches, phoneOpen) {
  if (phoneOpen) return { steering: 0, throttle: false, brake: true, boost: false, hold: true };
  const touch = [...touches.values()];
  const pressed = (key, arrow, button) => keys.has(key) || keys.has(arrow) || touch.includes(button);
  const left = pressed('a', 'arrowleft', 'left'),
    right = pressed('d', 'arrowright', 'right');
  return {
    steering: Number(left) - Number(right),
    throttle: pressed('w', 'arrowup', 'throttle'),
    brake: pressed('s', 'arrowdown', 'brake') || keys.has(' '),
    boost: keys.has('shift') || touch.includes('boost'),
    hold: keys.has(' '),
  };
}

export function createDriving({
  movement,
  groundAt,
  roadDistance,
  life,
  street,
  lineClear,
  onImpact,
  riderWeight=()=>70,
}) {
  const scooter = createScooterPhysics();
  function reset(state) {
    scooter.reset();
    scooter.step(1 / 60, { x: state.x, z: state.z, heading: state.heading, groundAt, riderKg:riderWeight() });
  }
  function update(state, dt, { keys, touches, phoneOpen, destination, load }) {
    const input = command(keys, touches, phoneOpen);
    if (input.throttle || input.brake || input.steering) state.cruise = false;
    state.signal = signalAhead(state, life.signalAt(state.x, state.z));
    const request = state.cruise ? followRoute(state, destination, lineClear, street.actors) : input;
    let desiredSpeed = request.desiredSpeed ?? (input.throttle ? (input.boost ? 23 : 16.5) : 0);
    if (input.brake) desiredSpeed = input.hold || state.speed > 0.4 ? 0 : -5;
    if (roadDistance(state) > 10) desiredSpeed = clamp(desiredSpeed, -4, 9);
    if (state.time < state.bumpUntil) desiredSpeed *= 0.35;
    const grip = life.weather.grip ?? 1;
    const next = scooter.step(dt, {
      x: state.x,
      z: state.z,
      heading: state.heading,
      speed: state.speed,
      steer: state.steer,
      steering: request.steering,
      desiredSpeed: desiredSpeed * (0.8 + 0.2 * grip),
      brake: input.brake,
      grip,
      load,
      riderKg:riderWeight(),
      cruise: state.cruise,
      groundAt,
    });
    if (request.guide) {
      const d = gap(request.guide, state);
      const fraction = d ? Math.min(1, (Math.max(0, next.speed) * dt) / d) : 0;
      next.dx = (request.guide.x - state.x) * fraction;
      next.dz = (request.guide.z - state.z) * fraction;
    }
    let travel = movement.ride(state, next.dx, next.dz, next.heading);
    let impact = null;
    state.speed = next.speed;
    state.steer = next.steer;
    if (travel.blocked) {
      const { normal, hitId, dynamic } = travel;
      const assisted = state.cruise;
      const speed = Math.abs(next.speed);
      let side = 0,
        lost = speed;
      // A glancing hit dissipates its normal velocity. Test tangential travel
      // with the full wheelbase, including both ends and any turning sweep.
      if (!travel.dynamic && travel.normal && !state.cruise && speed > 0.3) {
        const { x: nx, z: nz } = travel.normal;
        const normalTravel = next.dx * nx + next.dz * nz;
        const tx = next.dx - normalTravel * nx,
          tz = next.dz - normalTravel * nz;
        const ratio = Math.hypot(tx, tz) / Math.max(0.00001, Math.hypot(next.dx, next.dz));
        side = nx * Math.cos(next.heading) - nz * Math.sin(next.heading);
        if (ratio > 0.36 && normalTravel < 0) {
          const slide = movement.ride(state, tx * 0.86, tz * 0.86, state.heading);
          if (!slide.blocked) {
            travel = slide;
            lost = speed * (1 - 0.86 * ratio);
          }
        }
      }
      state.speed = Math.sign(next.speed) * Math.max(0, speed - lost);
      if (!dynamic) state.cruise = false;
      if (lost > 0.35) {
        scooter.impact(lost, side);
        impact = { lost, kind:dynamic ? 'traffic' : 'wall', normal, side, hitId, assisted,
          speed, reverse:next.speed<0 };
      }
    }
    state.x = travel.x;
    state.z = travel.z;
    state.heading = travel.heading;
    if (impact) onImpact(state,impact.lost,impact.kind,impact);
  }
  function propContact(state, impulse, side, load) {
    // Kinematic actors push dynamic bodies unidirectionally in Rapier. Feed
    // back the measured impulse once, in N·s / kg, without reversing the bike.
    const lost = Math.min(Math.abs(state.speed) * 0.42, impulse / scooterMass(load,riderWeight()));
    state.speed -= Math.sign(state.speed) * lost;
    scooter.impact(Math.min(6, Math.sqrt(impulse) * 0.72), side);
  }
  return { reset, update, propContact, pose: scooter.pose };
}
