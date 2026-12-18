import { Quaternion, Vector3 } from 'three';

const up = new Vector3(0, 1, 0);
const zero = new Vector3();
// Bit 8 is the dynamic-object layer used by scenery, traffic and loose props.
// The extra membership bit identifies the ragdoll in physics queries.
const bodyGroups = ((8 | 32) << 16) | 0xffff;

// End points are bones in the posed skeleton. Half extents include the
// jacket and shoes in the bone's frame. Masses are in kg. Angular stops
// are [minimum X, maximum X, absolute Y, absolute Z] in radians.
const segments = [
  { name: 'root', mass: 10.2, box: [0.17, 0.113, 0.138], center: [0, 0.046, -0.064] },
  { name: 'spine03', mass: 8.2, box: [0.18, 0.117, 0.176], center: [0, 0.095, -0.052],
    spring: 210, limits: [-0.58, 0.32, 0.36, 0.31] },
  { name: 'spine01', mass: 15.4, box: [0.18, 0.115, 0.136], center: [0, 0.071, -0.059],
    spring: 235, limits: [-0.47, 0.3, 0.41, 0.28] },
  { name: 'neck01', mass: 1, end: 'head', radius: 0.048, spring: 170, limits: [-0.52, 0.55, 0.53, 0.32] },
  { name: 'head', mass: 4.4, box: [0.113, 0.133, 0.14], center: [0, 0.055, -0.015],
    spring: 140, limits: [-0.38, 0.45, 0.51, 0.33] },
];
for (const s of ['.L', '.R']) {
  segments.push(
    { name: 'upperarm01' + s, mass: 2.3, end: 'lowerarm01' + s, radius: 0.071,
      spring: 6, limits: [-1, 2.02, 1.14, 1.2] },
    { name: 'lowerarm01' + s, mass: 1.45, end: 'wrist' + s, radius: 0.049, hinge: 2.56 },
    { name: 'wrist' + s, mass: 0.6, end: 'finger3-1' + s, radius: 0.047,
      spring: 60, limits: [-0.84, 0.84, 0.58, 0.84] },
    { name: 'upperleg01' + s, mass: 7.6, end: 'lowerleg01' + s, radius: 0.087,
      spring: 15, limits: [-0.45, 2.01, 0.51, 0.68] },
    { name: 'lowerleg01' + s, mass: 3.6, end: 'foot' + s, radius: 0.066, hinge: 2.43 },
    { name: 'foot' + s, mass: 1.05, box: [0.062, 0.059, 0.132], center: [0, -0.029, -0.066],
      spring: 85, limits: [-0.58, 0.48, 0.31, 0.26] },
  );
}

export function touchesGround(world, colliders) {
  let grounded = false;
  for (const collider of colliders) {
    world.contactPairsWith(collider, (other) => {
      // Some storefront steps are part of the solid building, while other
      // pavements use the floor layer. Only an upward reaction is support.
      if (!(other.collisionGroups() & ((1 | 2) << 16))) return;
      world.contactPair(collider, other, (manifold, flipped) => {
        if (manifold.numSolverContacts() && manifold.normal().y * (flipped ? 1 : -1) > 0.5) grounded = true;
      });
    });
    if (grounded) break;
  }
  return grounded;
}

function shape(R, spec, rotation, direction, scale) {
  if (spec.box) {
    const center = new Vector3(...spec.center).multiplyScalar(scale).applyQuaternion(rotation);
    const edge = Math.min(...spec.box) * 0.75 * scale;
    const half = spec.box.map((n) => n * scale - edge);
    return R.ColliderDesc.roundCuboid(...half, edge).setTranslation(...center).setRotation(rotation);
  }
  const radius = spec.radius * scale;
  const half = direction.clone().multiplyScalar(0.5);
  return R.ColliderDesc.capsule(Math.max(0.01, half.length() - radius * 0.75), radius)
    .setTranslation(...half)
    .setRotation(new Quaternion().setFromUnitVectors(up, half.normalize()));
}

function accessory(R, part, bones, scale) {
  const { name } = part.bone;
  if (name === 'spine03' && part.bone.getObjectByName('player-soft-pouch')) {
    const center = new Vector3(0, 0.004, 0.158).multiplyScalar(scale).applyQuaternion(part.initial);
    return R.ColliderDesc.roundCuboid(0.084, 0.035, 0.018, 0.018)
      .setTranslation(...center).setRotation(part.initial);
  }
  if (name.startsWith('wrist')) {
    // Gripped and open hands have substantially different fingertip positions.
    const end = (digit) => bones.get('finger' + digit + '-3' + name.slice(-2))
      .getWorldPosition(new Vector3()).sub(part.origin);
    const thumb = end(1), pinky = end(5);
    const center = thumb.clone().add(pinky).multiplyScalar(0.5).lerp(end(3), 0.33);
    const axis = pinky.sub(thumb);
    return R.ColliderDesc.capsule(axis.length() * 0.39, 0.044 * scale)
      .setTranslation(...center).setRotation(new Quaternion().setFromUnitVectors(up, axis.normalize()));
  }
}

function connect(physics, parent, part, spec) {
  const { world, RAPIER: R } = physics;
  const anchor = part.origin.clone().sub(parent.origin);
  let joint;
  if (spec.hinge) {
    // Positive rotation about the live bend plane increases flexion. Bounds
    // are relative to the angle already present on the pedals or handlebars.
    const bend = anchor.angleTo(part.direction);
    const axis = anchor.clone().cross(part.direction);
    if (axis.lengthSq() < 1e-10) axis.set(-1, 0, 0).applyQuaternion(parent.initial);
    const desc = R.JointData.revolute(anchor, zero, axis.normalize());
    joint = world.createImpulseJoint(desc, parent.body, part.body, true);
    joint.setLimits(-bend, spec.hinge - bend);
    joint.configureMotorPosition(0.45 - bend, 9, 2.4);
  } else {
    const desc = R.JointData.spherical(anchor, zero);
    joint = world.createImpulseJoint(desc, parent.body, part.body, true);
    // Passive angular springs hold the spine more firmly than shoulders or
    // hips. Restoring to the bind frame lets limbs uncurl after an ejection.
    joint.setFrameX1(parent.initial);
    joint.setFrameX2(part.initial);
    // Per-axis stops use the public raw set because Rapier 0.21 exposes
    // setLimits only for single-axis joints in its high-level JS wrappers.
    const raw = world.impulseJoints.raw;
    const [minX, maxX, y, z] = spec.limits;
    const { AngX, AngY, AngZ } = R.JointAxis;
    for (const [axis, lo, hi] of [[AngX, minX, maxX], [AngY, -y, y], [AngZ, -z, z]]) {
      raw.jointSetLimits(joint.handle, axis, lo, hi);
      raw.jointConfigureMotorPosition(joint.handle, axis, 0, spec.spring, 1.15 * Math.sqrt(spec.spring));
    }
  }
  joint.setContactsEnabled(false);
  return joint;
}

// Stop the character's ordinary pose writer while this controller is live.
// The same controller works for a seated player and a standing pedestrian.
export function createRagdoll({ physics, scene, group, velocity = zero, angularVelocity = zero, id = 'wreck-rider' }) {
  const { world, RAPIER: R } = physics;
  group.updateWorldMatrix(true, true);
  const bones = new Map();
  group.traverse((node) => {
    if (node.isBone) bones.set(node.name, node);
  });
  for (const { name, end } of segments) {
    if (!bones.has(name) || (end && !bones.has(end))) throw new Error('Missing ragdoll bone for ' + name);
  }
  const home = {
    parent: group.parent,
    position: group.position.clone(),
    quaternion: group.quaternion.clone(),
    scale: group.scale.clone(),
  };
  if (group.parent !== scene) scene.attach(group);
  const scale = group.getWorldScale(new Vector3()).y;
  const root = bones.get('root');
  const frame = root.parent.getWorldQuaternion(new Quaternion());
  const position = root.getWorldPosition(new Vector3());
  const previous = position.clone();
  const offset = group.getWorldPosition(new Vector3()).sub(position);
  const byBone = new Map(), parts = [], colliders = [], tags = [];
  function attach(body, desc, mass) {
    const collider = world.createCollider(
      desc.setMass(mass)
        .setFriction(0.65)
        .setRestitution(0.03)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(185)
        .setCollisionGroups(bodyGroups),
      body,
    );
    tags.push(physics.tagCollider(collider, id));
    colliders.push(collider);
  }
  let disposed = false, grounded = false;
  for (const spec of segments) {
    const bone = bones.get(spec.name);
    const origin = bone.getWorldPosition(new Vector3());
    const initial = bone.getWorldQuaternion(new Quaternion());
    const direction = spec.end && bones.get(spec.end).getWorldPosition(new Vector3()).sub(origin);
    // All body frames start world-aligned, at the corresponding joint.
    // The solver therefore returns rotations relative to the actual pose.
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(...origin)
        .setAngularDamping(1.3)
        .setLinearDamping(0.35)
        .setSoftCcdPrediction(0.19)
        .setAdditionalSolverIterations(10)
        .setAdditionalPgsIterations(2)
        .setCcdEnabled(true),
    );
    const extra = accessory(R, { bone, initial, origin }, bones, scale);
    attach(body, shape(R, spec, initial, direction, scale), spec.mass - (extra ? 0.2 : 0));
    if (extra) attach(body, extra, 0.2);
    // Match the initial velocity at each common anchor to avoid a spurious
    // impulse from giving every centre of mass the same linear velocity.
    const radial = new Vector3().copy(body.worldCom()).sub(position);
    body.setLinvel(radial.crossVectors(angularVelocity, radial).add(velocity), true);
    body.setAngvel(angularVelocity, true);
    const parent = byBone.get(bone.parent);
    const part = {
      bone, body, origin, initial, direction, parent,
      local: bone.quaternion.clone(),
      current: new Quaternion(),
      previous: new Quaternion(),
      absolute: new Quaternion(),
    };
    if (parent) part.joint = connect(physics, parent, part, spec);
    byBone.set(bone, part);
    parts.push(part);
  }

  function afterStep() {
    if (disposed) return;
    previous.copy(position);
    parts[0].body.translation(position);
    for (const part of parts) {
      part.previous.copy(part.current);
      part.current.copy(part.body.rotation()).normalize();
    }
    grounded = touchesGround(world, colliders);
  }
  function render(alpha = 1) {
    if (disposed) return;
    // Translate the skinned mesh group along with its pelvis, keeping Three's
    // culling bounds on the fallen figure. Only rotate child bones so no solver
    // drift can stretch a limb or introduce a discontinuity at a skin seam.
    scene.worldToLocal(group.position.lerpVectors(previous, position, alpha).add(offset));
    for (const part of parts) {
      part.absolute.slerpQuaternions(part.previous, part.current, alpha).multiply(part.initial);
      part.bone.quaternion.copy(part.parent?.absolute ?? frame).invert().multiply(part.absolute);
    }
    group.updateMatrixWorld(true);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const untag of tags) untag();
    for (const part of parts) {
      part.bone.quaternion.copy(part.local);
      // Removing a body also removes its colliders and attached joints.
      world.removeRigidBody(part.body);
    }
    if (home.parent !== group.parent) {
      group.removeFromParent();
      home.parent?.add(group);
    }
    group.position.copy(home.position);
    group.quaternion.copy(home.quaternion);
    group.scale.copy(home.scale);
    group.updateWorldMatrix(true, true);
  }
  return { position, parts, get grounded() { return grounded; }, afterStep, render, dispose };
}
