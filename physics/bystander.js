import { Vector3 } from 'three';
import { createRagdoll } from './ragdoll.js';

const identity = { x: 0, y: 0, z: 0, w: 1 };
const radius = 0.34;
const isHazard = (id) => id === 'wreck-bike' || id.startsWith('debris-') || id.startsWith('fitting-');

// The standing capsule remains a crowd reservation, but the caller omits
// its kinematic proxy while the articulated body has physical ownership.
export function createBystanderFalls({ physics, scene, street, crowd }) {
  const { world, RAPIER: R } = physics;
  const active = new Map();
  const standing = new R.Capsule(0.54, radius);
  let count = 0, last = null;

  function start(hit, id, hazard) {
    if (active.has(id)) return;
    const target = street.beginFall(id);
    if (!target) return;
    const { actor, model } = target;
    const origin = { x: actor.x, z: actor.z };
    const away = new Vector3(actor.x - hit.x, 0, actor.z - hit.z);
    if (away.lengthSq() < 1e-6) model.group.getWorldDirection(away);
    away.normalize();
    // The proxy absorbed the first impulse as an infinite-mass actor.
    // Supply that response once to the body released at the current pose.
    const speed = Math.min(5.6, hit.impulse / 72.4);
    const height = Math.max(0, Math.min(1.7, hit.y - physics.floorAt(actor.x, actor.z)));
    const spin = Math.min(4.5, 0.9 + speed * (0.5 + 0.35 * height));
    const angularVelocity = new Vector3(away.z * spin, 0, -away.x * spin);
    const velocity = away.multiplyScalar(speed);
    velocity.y = speed * 0.11;
    const doll = createRagdoll({ physics, scene, group: model.group, id: 'fallen-' + id, velocity, angularVelocity });
    const bodies = new Set(doll.parts.map((part) => part.body.handle));
    active.set(id, { actor, model, doll, bodies, origin, age: 0, nextAttempt: 3 });
    count++;
    last = { id, hazard, impulse: hit.impulse };
  }

  function findFooting({ doll, actor, origin, bodies }) {
    // Test the actual upright volume, ignoring only this person's own limbs.
    // The empty pavement next to a fallen person may now hold the scooter.
    const other = (collider) => !bodies.has(collider.parent()?.handle);
    for (const base of [doll.position, origin]) {
      for (const r of [0, 0.48, 0.95, 1.45, 2.1]) {
        for (let i = 0; i < (r ? 12 : 1); i++) {
          const angle = i * Math.PI / 6;
          const x = base.x + Math.sin(angle) * r, z = base.z + Math.cos(angle) * r;
          const point = { x, z };
          if (!crowd.canPlace(actor.id, point, { radius }) ||
              !crowd.staticClear(point, point, radius) || !crowd.staticClear(base, point, 0)) continue;
          const center = { x, y: physics.floorAt(x, z) + 0.9, z };
          const wallsAndLooseBodies = (8 << 16) | (1 | 8);
          if (!world.intersectionWithShape(center, identity, standing, undefined, wallsAndLooseBodies,
            undefined, undefined, other)) return point;
        }
      }
    }
  }

  function restore(fall, point) {
    fall.doll.dispose();
    active.delete(fall.actor.id);
    street.finishFall(fall.actor.id, point);
  }
  function afterStep(contacts, dt) {
    for (const fall of active.values()) {
      const { actor, doll } = fall;
      doll.afterStep();
      actor.x = doll.position.x;
      actor.z = doll.position.z;
      crowd.set(actor.id, actor, { radius: 0.56 });
      fall.age += dt;
      if (fall.age + 1e-6 < fall.nextAttempt || (!doll.grounded && fall.age < 4)) continue;
      const point = findFooting(fall);
      if (point) restore(fall, point);
      else fall.nextAttempt = fall.age + 0.25;
    }
    for (const hit of contacts) {
      // Exclude ordinary foot traffic, street props and light brushes.
      if (hit.impulse < 28 || !Number.isFinite(hit.impulse + hit.x + hit.y + hit.z)) continue;
      if (isHazard(hit.a)) start(hit, hit.b, hit.a);
      else if (isHazard(hit.b)) start(hit, hit.a, hit.b);
    }
  }
  function render(alpha, time) {
    for (const { doll, model } of active.values()) {
      doll.render(alpha);
      model.secondaryMotion?.update(time);
    }
  }
  function reset() {
    for (const fall of active.values()) restore(fall, fall.origin);
    count = 0;
    last = null;
  }
  function stats() {
    return { active: active.size, count, ids: [...active.keys()], last: last && { ...last } };
  }
  return { afterStep, render, has: (id) => active.has(id), stats, reset, dispose: reset };
}
