import * as THREE from 'three';
import { propTypes, propColliders, propGeometry } from './prop-models.js';
import { planStreetProps } from './prop-layout.js';

const up = new THREE.Vector3(0, 1, 0);
const zero = { x: 0, y: 0, z: 0 };
const pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() });

// A foot or a rolling tyre catches the lip and flexes the cone. A vertical
// kinematic proxy only pushes the square base horizontally. Supply the missing
// lift and moment once, scaled by the solver impulse, then let Rapier settle it.
function catchConeLip(items, { a, b, impulse }) {
  if (a === 'world' || b === 'world' || !(impulse > 1.6)) return;
  const item = items.find((p) => p.id === a || p.id === b);
  if (item?.kind !== 'cone' || (a.startsWith('prop-') && b.startsWith('prop-'))) return;
  const { body, current, spec } = item;
  if (Math.hypot(current.q.x, current.q.z) > 0.15) return;
  const v = body.linvel(),
    speed = Math.hypot(v.x, v.z);
  if (speed < 0.85) return;
  const lift = Math.min(0.38 * impulse, spec.mass * (1.38 - v.y));
  if (lift > 0) body.applyImpulse({ x: 0, y: lift, z: 0 }, true);
  const moment = Math.min(0.29 * impulse, 1.25) / speed;
  body.applyTorqueImpulse({ x: v.z * moment, y: 0, z: -v.x * moment }, true);
}

// A soft footprint keeps props grounded when full-screen AO is disabled. All
// shadows share one texture and draw, even in the single-file offline build.
function contactShadows(count) {
  const n = 48,
    bytes = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = (((i % n) + 0.5) * 2) / n - 1,
      z = ((Math.floor(i / n) + 0.5) * 2) / n - 1;
    bytes[i * 4 + 3] = Math.round(115 * Math.max(0, 1 - x * x - z * z) ** 2);
  }
  const map = new THREE.DataTexture(bytes, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material, count);
}

function createBatches(scene, items) {
  const root = new THREE.Group();
  root.name = 'dynamic-street-props';
  scene.add(root);
  const shadows = contactShadows(items.length);
  root.add(shadows);
  for (const [kind, spec] of Object.entries(propTypes)) {
    const instances = items.filter((item) => item.kind === kind);
    if (!instances.length) continue;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: spec.roughness });
    const mesh = new THREE.InstancedMesh(propGeometry(kind), material, instances.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = kind;
    instances.forEach((item, slot) => Object.assign(item, { mesh, slot }));
    root.add(mesh);
  }
  for (const mesh of root.children) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Instances can roll outside their original local bounding spheres.
    mesh.frustumCulled = false;
  }
  return { root, shadows };
}

export function createStreetProps(options) {
  const { scene, physics, city } = options;
  const { RAPIER: R, world, floorAt } = physics;
  const bounds = city.bounds ?? { minX: -217, maxX: 211, minZ: -217, maxZ: 217 };
  const items = planStreetProps(options).map(({ id, kind, x, z, heading, floor }, index) => {
    const spec = propTypes[kind];
    const home = { x, y: floor + spec.height / 2, z };
    const orientation = new THREE.Quaternion().setFromAxisAngle(up, heading);
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, home.y, z)
        .setRotation(orientation)
        .setLinearDamping(0.21)
        .setAngularDamping(spec.damping)
        .setCcdEnabled(true)
        .setCanSleep(true),
    );
    const colliders = propColliders(R, kind).map((desc) =>
      world.createCollider(desc.setFriction(spec.friction).setRestitution(spec.restitution), body),
    );
    // A wheel rolls over the thin rubber flange. If it pushes against both
    // the flange and taper, the two contacts pin the cone upright. Keep the
    // weighted foot on pavement while actors push on the smoother PVC shell.
    const flexibleBase = kind === 'cone' ? colliders[0] : null;
    if (flexibleBase) {
      colliders[1].setFriction(0.32);
      colliders[1].setFrictionCombineRule(R.CoefficientCombineRule.Min);
    }
    const unregister = physics.registerProp({ id, kind, body, colliders, flexibleBase });
    return { id, kind, index, spec, body, home, orientation, unregister, previous: pose(), current: pose() };
  });
  const { root, shadows } = createBatches(scene, items);
  const transform = new THREE.Object3D(),
    axis = new THREE.Vector3();
  let recoveries = 0;

  function restore(item) {
    const { body, home, orientation, previous, current } = item;
    body.resetForces(false);
    body.resetTorques(false);
    body.setLinvel(zero, false);
    body.setAngvel(zero, false);
    body.setTranslation(home, false);
    body.setRotation(orientation, false);
    // New or teleported colliders need one awake step to establish contacts
    // before Rapier can put the body to sleep on the correct surface.
    body.wakeUp();
    previous.p.copy(home);
    current.p.copy(home);
    previous.q.copy(orientation);
    current.q.copy(orientation);
    item.sleeping = false;
    item.dirty = true;
  }

  function afterStep(contacts = []) {
    for (const hit of contacts) catchConeLip(items, hit);
    for (const item of items) {
      const { body, previous, current } = item;
      const sleeping = body.isSleeping();
      if (sleeping && item.sleeping) continue;
      const p = body.translation(),
        q = body.rotation();
      if (
        !Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w) ||
        p.x < bounds.minX ||
        p.x > bounds.maxX ||
        p.z < bounds.minZ ||
        p.z > bounds.maxZ ||
        p.y < physics.floorY - 1 ||
        p.y > 30
      ) {
        restore(item);
        recoveries++;
        continue;
      }
      previous.p.copy(current.p);
      previous.q.copy(current.q);
      current.p.copy(p);
      current.q.copy(q);
      item.sleeping = sleeping;
      item.dirty = true;
    }
  }

  function render(alpha = 1) {
    let changed = false;
    for (const item of items) {
      if (!item.dirty) continue;
      const { previous, current, mesh, slot, spec } = item;
      const t = item.sleeping ? 1 : THREE.MathUtils.clamp(alpha, 0, 1);
      const p = transform.position.lerpVectors(previous.p, current.p, t);
      transform.quaternion.slerpQuaternions(previous.q, current.q, t);
      transform.scale.setScalar(1);
      transform.updateMatrix();
      mesh.setMatrixAt(slot, transform.matrix);
      mesh.instanceMatrix.needsUpdate = true;

      // Extend the shadow along the axis of a fallen cone, and shrink it in
      // flight. The ground stays horizontal even when the body is rolling.
      axis.copy(up).applyQuaternion(transform.quaternion);
      const floor = floorAt(p.x, p.z);
      const reach = spec.height * Math.hypot(axis.x, axis.z);
      const size = Math.max(0, 1 - Math.max(0, p.y - floor - spec.height * 0.5) * 1.4);
      p.y = floor + 0.006;
      transform.rotation.set(0, Math.atan2(axis.x, axis.z), 0);
      transform.scale.set(0.91 * size, 1, (0.94 + reach * 0.58) * size);
      transform.updateMatrix();
      shadows.setMatrixAt(item.index, transform.matrix);
      item.dirty = !item.sleeping;
      changed = true;
    }
    if (changed) shadows.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    recoveries = 0;
    for (const item of items) restore(item);
    render();
  }
  function snapshot() {
    return items.map(({ id, kind, body, home, spec }) => {
      const velocity = body.linvel();
      return {
        id,
        kind,
        ...body.translation(),
        rotation: { ...body.rotation() },
        home: { ...home },
        velocity: { ...velocity },
        angularVelocity: { ...body.angvel() },
        speed: Math.hypot(velocity.x, velocity.y, velocity.z),
        sleeping: body.isSleeping(),
        mass: body.mass(),
        friction: spec.friction,
        restitution: spec.restitution,
        height: spec.height,
      };
    });
  }
  function stats() {
    return {
      count: items.length,
      sleeping: items.filter((item) => item.body.isSleeping()).length,
      recoveries,
    };
  }
  function dispose() {
    for (const item of items) {
      item.unregister();
      world.removeRigidBody(item.body);
    }
    items.length = 0;
    root.removeFromParent();
    for (const mesh of root.children) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    root.clear();
  }
  reset();
  return { items, afterStep, render, reset, snapshot, stats, dispose };
}
