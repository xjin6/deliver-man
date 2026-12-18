// Distances in metres, angles in radians. Positive yaw and roll both mean
// turning left for this model (local forward -Z). Only the movement layer
// commits the sweep, so every step starts from its accepted pose and speed.
export const FRONT_AXLE = 0.71;
export const REAR_AXLE = -0.67;
const WHEELBASE = FRONT_AXLE - REAR_AXLE;
const MASS = 158; // bike, battery and rider, kg
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export function scooterMass(load = 0,riderKg = 70) {
  return MASS - 70 + clamp(finite(riderKg,70),43,130) + 7 * clamp(finite(load), 0, 2);
}

function spring() {
  return { position: 0, velocity: 0 };
}

function integrate(body, target, frequency, damping, dt) {
  const restoring = frequency * frequency * (target - body.position);
  body.velocity += (restoring - 2 * damping * frequency * body.velocity) * dt;
  body.position += body.velocity * dt;
}

// Each wheel follows the road. The sprung mass can lag behind the wheel
// until the suspension reaches its compression or extension stop.
function suspend(axle, road, loadOffset, frequency, dt) {
  integrate(axle, road + loadOffset, frequency, 0.58, dt);
  const y = clamp(axle.position, road - 0.087, road + 0.065);
  if (y !== axle.position) {
    axle.position = y;
    axle.velocity = 0;
  }
  return road - y;
}

export function createScooterPhysics() {
  const pose = {};
  const front = spring(),
    rear = spring(),
    roll = spring();
  let grounded = false;

  function reset() {
    grounded = false;
    for (const body of [front, rear, roll]) body.position = body.velocity = 0;
    Object.assign(pose, {
      acceleration: 0,
      yawRate: 0,
      slip: 0,
      braking: 0,
      wheelSteer: 0,
      impact: 0,
      lean: 0,
      pitch: 0,
      heave: 0,
      frontTravel: 0,
      rearTravel: 0,
    });
  }

  // The caller resolves the collision velocity. Convert just the lost energy
  // into a short kick to the forks and a signed roll from a glancing blow.
  function impact(deltaSpeed, side = 0) {
    const strength = 1 - Math.exp(-((finite(deltaSpeed) / 9) ** 2));
    const lateral = clamp(finite(side), -1, 1);
    const dive = strength * (1 - 0.7 * Math.abs(lateral));
    pose.impact = Math.max(pose.impact, strength);
    front.velocity = Math.max(-2.6, front.velocity - 2.25 * dive);
    rear.velocity = Math.min(1.5, rear.velocity + 1.2 * dive);
    roll.velocity = clamp(roll.velocity - 3.4 * lateral * strength, -4, 4);
    pose.slip *= 1 - strength;
  }

  function step(dt, input = {}) {
    let speed = finite(input.speed);
    let steer = clamp(finite(input.steer), -1, 1);
    let heading = finite(input.heading);
    let dx = 0,
      dz = 0;
    const steering = clamp(finite(input.steering), -1, 1);
    const grip = clamp(finite(input.grip, 1), 0.4, 1);
    const load = clamp(finite(input.load), 0, 2);
    const kg=clamp(finite(input.riderKg,70),43,130);
    const massRatio = MASS / scooterMass(load,kg);
    // The rider loads both springs, closer to the rear axle. Preload is
    // calibrated at 70 kg, so existing bikes keep their original ride height.
    const sag=(kg-70)*9.81;
    const desired = clamp(finite(input.desiredSpeed), -5, 23);
    const { brake, cruise, groundAt } = input;
    const duration = clamp(finite(dt), 0, 0.1);
    const steps = Math.ceil(duration * 120);
    const h = duration / Math.max(steps, 1);
    const x = finite(input.x),
      z = finite(input.z);
    for (let i = 0; i < steps; i++) {
      const previous = speed;
      const v = Math.abs(previous);
      const changingDirection = previous * desired < 0;
      const slowing = changingDirection || v > Math.abs(desired);
      const hardBrake = slowing && (brake || changingDirection || cruise);
      // At speed the motor has less torque available. Releasing the throttle
      // gives regenerative braking plus air resistance, not full lever force.
      const drive = desired < 0 ? 4.3 : 7.6 - 0.008 * v * v;
      const coast = 3.25 + 0.008 * v * v;
      const decel = hardBrake ? 12.5 * grip * grip : coast;
      // Ease motor torque as the rear tyre slides. Scrubbing across the
      // contact patch also dissipates energy on a sustained tight turn.
      const priorSlip = cruise ? 0 : pose.slip;
      const traction = clamp((0.16 - Math.abs(priorSlip)) / 0.09, 0, 1);
      const scrub = Math.abs(previous * pose.yawRate * Math.sin(priorSlip));
      const rate = (slowing ? decel : drive * grip * traction) * massRatio;
      const target = changingDirection ? 0 : desired;
      speed += clamp(target - speed, -rate * h, rate * h);
      speed -= Math.sign(speed) * Math.min(Math.abs(speed), scrub * h);
      if (!desired && Math.abs(speed) < 0.025) speed = 0;

      steer = damp(steer, steering, cruise ? 9 : 12, h);
      const velocity = (previous + speed) * 0.5;
      const magnitude = Math.abs(velocity);
      const acceleration = (speed - previous) / h;
      const wheelLimit = Math.min(0.47, Math.atan(2.65 / Math.max(magnitude, 0.01)));
      pose.wheelSteer = steer * wheelLimit;
      if (cruise) {
        // The navigator turns in place at tight street junctions. It owns
        // path tracking and must not inherit drift from a previous turn.
        pose.yawRate = steer * (0.8 + Math.min(magnitude / 10, 1)) * grip;
        pose.slip = 0;
      } else {
        // Bicycle steering, with a shared longitudinal/lateral grip budget.
        // As the tyre saturates, velocity trails the chassis direction.
        const demand = (velocity * velocity * Math.tan(pose.wheelSteer)) / WHEELBASE;
        const limit = 12.5 * grip * grip * massRatio;
        const used = Math.min(Math.abs(acceleration) / limit, 0.94);
        const available = limit * Math.sqrt(1 - used * used);
        const lateral = clamp(demand, -available, available);
        pose.yawRate = magnitude > 0.001 ? lateral / velocity : 0;
        const excess = Math.sign(velocity) * (demand - lateral);
        const slip = clamp(0.036 * pose.yawRate + excess * 0.009, -0.25, 0.25);
        const change = damp(priorSlip, slip, 14 * grip, h) - priorSlip;
        // The velocity vector lags a turn but never initially veers the
        // opposite way. Allow free recovery as the handlebars straighten.
        const lag =
          change * pose.yawRate > 0 && Math.abs(change) > Math.abs(pose.yawRate * h * 0.72)
            ? pose.yawRate * h * 0.72
            : change;
        pose.slip = magnitude < 0.15 ? 0 : priorSlip + lag;
      }
      const yaw = pose.yawRate * h;
      const course = heading + 0.5 * (yaw - priorSlip - pose.slip);
      dx -= Math.sin(course) * velocity * h;
      dz -= Math.cos(course) * velocity * h;
      heading += yaw;

      const sin = Math.sin(heading),
        cos = Math.cos(heading);
      const frontRoad = finite(groundAt?.(x + dx - FRONT_AXLE * sin, z + dz - FRONT_AXLE * cos));
      const rearRoad = finite(groundAt?.(x + dx - REAR_AXLE * sin, z + dz - REAR_AXLE * cos));
      if (!grounded) {
        front.position = frontRoad;
        rear.position = rearRoad;
        grounded = true;
      }
      const transfer = clamp(acceleration, -13, 9);
      pose.frontTravel = suspend(front, frontRoad, 0.004 * transfer - load * 0.001 - sag*.39/21000, 20, h);
      pose.rearTravel = suspend(
        rear,
        rearRoad,
        -0.003 * transfer - load * 0.006 - sag*.61/18500,
        18 * Math.sqrt(massRatio),
        h,
      );
      pose.pitch = Math.asin(clamp((front.position - rear.position) / WHEELBASE, -0.25, 0.25));
      pose.heave = (FRONT_AXLE * rear.position - REAR_AXLE * front.position) / WHEELBASE;
      const bank = clamp(0.48 * Math.atan((velocity * pose.yawRate) / 9.81), -0.34, 0.34);
      integrate(roll, bank, 13, 0.76, h);
      pose.lean = clamp(roll.position, -0.39, 0.39);
      pose.acceleration = damp(pose.acceleration, transfer, 13, h);
      pose.braking = damp(pose.braking, (brake && desired === 0) || hardBrake ? 1 : 0, 24, h);
      pose.impact *= Math.exp(-8 * h);
    }
    return { speed, steer, heading, dx, dz };
  }

  reset();
  return { step, impact, reset, pose };
}
