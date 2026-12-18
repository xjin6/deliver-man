import { MathUtils, Quaternion, Vector3 } from 'three';
import { createRagdoll, touchesGround } from './ragdoll.js';
import { scooterMass } from './scooter.js';

const bikeGroups = ((8 | 16) << 16) | 0xffff;
const up = new Vector3(0, 1, 0);
const zero = new Vector3();
const tyreRadius = 0.289;

// Build in the actual chassis frame. This preserves the last suspension
// stroke, steering angle, lean, terrain height and any mesh modifications.
function releaseScooter(physics, group, speed, side, load, skid) {
  const { world, RAPIER: R } = physics;
  const chassis = group.getObjectByName('scooter-chassis');
  const q = chassis.getWorldQuaternion(new Quaternion());
  const p = chassis.getWorldPosition(new Vector3());
  const inverse = q.clone().invert();
  const velocity = new Vector3(0, 0, -(skid ? 0.88 : 0.59) * speed).applyQuaternion(group.quaternion);
  const colliders = [], tags = [];

  function dynamic(point) {
    return world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(...point)
        .setRotation(q)
        .setLinvel(...velocity)
        .setLinearDamping(0.24)
        .setAngularDamping(0.52)
        .setSoftCcdPrediction(0.22)
        .setAdditionalSolverIterations(4)
        .setCcdEnabled(true),
    );
  }
  function attach(body, desc, mass, grip = 0.55) {
    const c = world.createCollider(
      desc.setCollisionGroups(bikeGroups)
        .setMass(mass)
        .setFriction(grip)
        .setRestitution(0.09)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(490),
      body,
    );
    colliders.push(c);
    tags.push(physics.tagCollider(c, 'wreck-bike'));
  }

  const frame = dynamic(p);
  function box(mass, center, half, bevel) {
    const dims = half.map((n) => n - bevel);
    attach(frame, R.ColliderDesc.roundCuboid(...dims, bevel).setTranslation(...center), mass);
  }
  // Battery tray, motor, saddle, front fairing, cargo and handlebars. With
  // wheels and the 72.4 kg rider the mass matches the driving model.
  box(24, [0, 0.409, -0.01], [0.258, 0.052, 0.41], 0.032);
  box(24, [0, 0.645, 0.337], [0.242, 0.191, 0.315], 0.12);
  box(6, [0, 0.915, 0.191], [0.241, 0.071, 0.301], 0.061);
  box(8, [0, 0.832, -0.505], [0.215, 0.313, 0.129], 0.114);
  box(8.6 + scooterMass(load) - scooterMass(), [0, 1.293, 0.67], [0.31, 0.29, 0.27], 0.048);
  const bars = chassis.getObjectByName('scooter-handlebars');
  attach(frame, R.ColliderDesc.roundCuboid(0.31, 0.013, 0.02, 0.031)
    .setTranslation(...bars.position).setRotation(bars.quaternion), 3);

  // Independent wheel bodies retain their angular momentum. Each revolute
  // joint has its own axle direction, including the current steering angle.
  const wheels = ['front-wheel', 'rear-wheel'].map((name, i) => {
    const mesh = chassis.getObjectByName(name);
    const center = mesh.getWorldPosition(new Vector3());
    const anchor = center.clone().sub(p).applyQuaternion(inverse);
    const relative = mesh.getWorldQuaternion(new Quaternion()).premultiply(inverse);
    const axle = new Vector3(1, 0, 0).applyQuaternion(relative).normalize();
    const body = dynamic(center);
    attach(body, R.ColliderDesc.roundCylinder(0.018, tyreRadius - 0.046, 0.046)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min)
      .setRotation(new Quaternion().setFromUnitVectors(up, axle)), i ? 7 : 5, skid ? 0.26 : 0.97);
    // A strike brakes the front tyre while the unloaded rear spins freely.
    const rotationRate = -speed * (i || skid ? 1 : 0.54) / tyreRadius;
    body.setAngvel(axle.clone().applyQuaternion(q).multiplyScalar(rotationRate), true);
    const hinge = R.JointData.revolute(anchor, zero, axle);
    world.createImpulseJoint(hinge, frame, body, true).setContactsEnabled(false);
    return { mesh, body, relative, home: mesh.quaternion.clone(), current: q.clone(), previous: q.clone() };
  });

  // Resolve the initial strike at the tyre, below the centre of mass. The
  // lever arm turns part of the lost forward momentum into pitch and roll.
  // From here on, terrain and contacts alone determine the movements.
  const impulse = skid ? new Vector3(side * 0.074, 0, 0.025) : new Vector3(side * 0.093, 0.115, 0.39);
  impulse.multiplyScalar(speed * frame.mass()).applyQuaternion(group.quaternion);
  const point = wheels[0].mesh.getWorldPosition(new Vector3());
  // A wet low-side loses lateral grip at both tyres. Retain forward
  // momentum and apply the sideways reaction between the two contact patches.
  if (skid) point.lerp(wheels[1].mesh.getWorldPosition(new Vector3()), 0.5);
  point.y -= 0.21;
  frame.applyImpulseAtPoint(impulse, point, true);
  const previousP = p.clone(), previousQ = q.clone();
  // Preserve Euler yaw itself. A quaternion round trip can produce a yaw
  // combined with two half turns, breaking the next yaw-only driving update.
  const initial = { position: group.position.clone(), rotation: group.rotation.clone() };
  const transform = new Quaternion(), scratch = new Vector3();
  const chassisInverse = chassis.quaternion.clone().invert();
  let grounded = false;
  function afterStep() {
    previousP.copy(p);
    previousQ.copy(q);
    frame.translation(p);
    q.copy(frame.rotation()).normalize();
    for (const wheel of wheels) {
      wheel.previous.copy(wheel.current);
      wheel.current.copy(wheel.body.rotation()).normalize();
    }
    grounded = touchesGround(world, colliders);
  }
  function render(alpha) {
    group.quaternion.slerpQuaternions(previousQ, q, alpha).multiply(chassisInverse);
    group.position.lerpVectors(previousP, p, alpha)
      .sub(scratch.copy(chassis.position).applyQuaternion(group.quaternion));
    for (const wheel of wheels) {
      wheel.mesh.parent.getWorldQuaternion(transform).invert();
      wheel.mesh.quaternion.slerpQuaternions(wheel.previous, wheel.current, alpha)
        .multiply(wheel.relative).premultiply(transform);
    }
  }
  function dispose() {
    for (const untag of tags) untag();
    for (const wheel of wheels) {
      wheel.mesh.quaternion.copy(wheel.home);
      world.removeRigidBody(wheel.body);
    }
    world.removeRigidBody(frame);
    group.position.copy(initial.position);
    group.rotation.copy(initial.rotation);
    group.updateMatrixWorld(true);
  }
  return { frame, wheels, q, get grounded() { return grounded; }, afterStep, render, dispose };
}

// The caller owns impact thresholds, the driving lockout and the choice of
// a safe recovery site. No free bodies or constraints exist between crashes.
export function createCrash({ physics, scene, rider }) {
  const position = new Vector3(), bikePosition = new Vector3(), axis = new Vector3();
  let bike, ragdoll, elapsed = 0, speed = 0, tilt = 0, maxTilt = 0;

  function start({ speed: impactSpeed, side = 0, load = 0, kind } = {}) {
    const { group } = rider;
    const character = group.getObjectByName('character-player');
    if (bike || !character?.visible || !Number.isFinite(impactSpeed) || impactSpeed <= 0) return false;
    speed = Math.min(impactSpeed, 26);
    const lean = group.getObjectByName('scooter-chassis').rotation.z;
    if (!Number.isFinite(side)) side = 0;
    const frontal = kind === 'wall' && Math.abs(side) < 0.2;
    const direction = Math.sign(frontal ? lean : side || lean) || 1;
    side = direction * (0.62 + 0.38 * Math.min(1, Math.abs(side)));
    // The unrestrained upper body carries more forward momentum than the
    // decelerating bike. Start every joint at its current animated location.
    const skid = kind === 'skid';
    const velocity = new Vector3(side * 0.17, 0.165, -0.67);
    // At a solid frontage the front end stops short, directing the rider
    // across the bars instead of wedging them in the closing gap.
    if (kind === 'wall') velocity.set(side * 0.43, 0.165, -0.54);
    if (skid) velocity.set(-side * 0.11, 0.015, -0.77);
    const angularVelocity = skid ? new Vector3(-0.015, 0, side * 0.14) : new Vector3(-0.2, side * 0.038, -side * 0.08);
    velocity.multiplyScalar(speed).applyQuaternion(group.quaternion);
    angularVelocity.multiplyScalar(speed).applyQuaternion(group.quaternion);
    ragdoll = createRagdoll({ physics, scene, group: character, velocity, angularVelocity });
    // Opposing reactions separate the chassis and rider in a head-on hit.
    // A glancing strike deflects both in the direction of the wall normal.
    bike = releaseScooter(physics, group, speed, frontal ? -side : side, load, skid);
    position.copy(ragdoll.position);
    bike.frame.worldCom(bikePosition);
    return true;
  }
  function afterStep(dt = physics.world.timestep) {
    if (!bike) return;
    elapsed += dt;
    bike.afterStep();
    ragdoll.afterStep();
    position.copy(ragdoll.position);
    bike.frame.worldCom(bikePosition);
    tilt = Math.acos(MathUtils.clamp(axis.copy(up).applyQuaternion(bike.q).y, -1, 1));
    maxTilt = Math.max(tilt, maxTilt);
  }
  function render(alpha = 1) {
    bike?.render(alpha);
    ragdoll?.render(alpha);
  }
  function reset() {
    if (!bike) return;
    bike.dispose();
    ragdoll.dispose();
    bike = ragdoll = null;
    elapsed = speed = tilt = maxTilt = 0;
    position.setScalar(0);
    bikePosition.setScalar(0);
  }
  function stats() {
    return {
      active: !!bike, elapsed, speed, tilt, maxTilt,
      grounded: !!(bike?.grounded && ragdoll?.grounded),
      riderGrounded: !!ragdoll?.grounded, bikeGrounded: !!bike?.grounded,
      riderSpeed: ragdoll ? axis.copy(ragdoll.parts[0].body.linvel()).length() : 0,
      bikeSpeed: bike ? axis.copy(bike.frame.linvel()).length() : 0,
      ragdollBodies: ragdoll?.parts.length ?? 0,
      ragdollJoints: ragdoll ? ragdoll.parts.length - 1 : 0,
      wheelBodies: bike?.wheels.length ?? 0,
      position: position.clone(), bikePosition: bikePosition.clone(),
    };
  }
  return {
    get active() { return !!bike; },
    get elapsed() { return elapsed; },
    get maxTilt() { return maxTilt; },
    get riderGrounded() { return !!ragdoll?.grounded; },
    syncBike() { bike?.render(1); },
    position, bikePosition, start, afterStep, render, stats, reset, dispose: reset,
  };
}
