import { MathUtils, Quaternion, Vector3 } from 'three';
import { PHYSICS_DT } from './world.js';
import { scooterMass } from './scooter.js';
import { BAY, offset, planDestruction } from './destruction-layout.js';
import { buildPanel, createPanelBatch } from './destruction-models.js';

const WALL = 1, PROP = 8;
const up = new Vector3(0, 1, 0);
const strength = { fence: 49, shed: 64, hoarding: 72 }; // attachment shear impulse, N·s
const MAX_DEBRIS = 56;

// Project to the nearest point on the standing section at rider height. The
// overhanging roof participates in the 3D physics, not in pedestrian routing.
function closest(panel, p) {
  const dx = p.x - panel.x, dz = p.z - panel.z;
  const u = MathUtils.clamp(dx * panel.c - dz * panel.s, -0.84, 0.84);
  const v = MathUtils.clamp(dx * panel.s + dz * panel.c, -0.07, 0.165);
  return offset(panel, u, v);
}

function intersects(panel, a, b, r) {
  const x = a.x - panel.x, z = a.z - panel.z;
  const dx = b.x - a.x, dz = b.z - a.z;
  if (Math.abs(x) > Math.abs(dx) + 1 + r || Math.abs(z) > Math.abs(dz) + 1 + r) return false;
  const { c, s } = panel;
  let near = 0, far = 1;
  for (const [origin, delta, lo, hi] of [
    [x * c - z * s, dx * c - dz * s, -0.84 - r, 0.84 + r],
    [x * s + z * c, dx * s + dz * c, -0.07 - r, 0.165 + r],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (origin < lo || origin > hi) return false;
    } else {
      const t1 = (lo - origin) / delta, t2 = (hi - origin) / delta;
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
      if (near > far) return false;
    }
  }
  return true;
}

function makePanels(rows) {
  const panels = new Map();
  for (const [rowIndex, row] of rows.entries()) {
    const { heading, kind, floor } = row;
    const rotation = new Quaternion().setFromAxisAngle(up, heading);
    let left = null;
    for (let i = 0; i < row.count; i++) {
      const center = offset(row, (i - (row.count - 1) / 2) * BAY);
      const parts = buildPanel(kind, i);
      for (const part of parts) {
        const p = offset({ ...center, heading }, part.x, part.z);
        part.home = new Vector3(p.x, floor + part.y, p.z);
      }
      const panel = {
        id: 'panel-' + panels.size, row: rowIndex, ...center, heading, floor, kind,
        s: Math.sin(heading), c: Math.cos(heading), rotation, parts, left,
      };
      panels.set(panel.id, panel);
      if (left) left.right = panel;
      left = panel;
    }
  }
  return panels;
}

export function createDestruction(options) {
  const { scene, physics, runtime } = options;
  const { world, RAPIER: R } = physics;
  const rows = options.rows ?? planDestruction(options);
  const panels = makePanels(rows);
  const batch = createPanelBatch(scene, [...panels.values()]);
  const debris = new Set(), links = new Set();
  let broken = 0, cascades = 0, discarded = 0;
  const box = (part) => R.ColliderDesc.cuboid(part.w / 2, part.h / 2, part.d / 2)
    .setFriction(0.69).setRestitution(0.12).setMass(part.mass);

  // Intact sections are fixed compounds. Their actual colliders block shape
  // casts, cameras and runaway bodies. There are no permanent navigation boxes.
  function install(panel) {
    panel.fixed = world.createRigidBody(R.RigidBodyDesc.fixed()
      .setTranslation(panel.x, panel.floor, panel.z).setRotation(panel.rotation));
    panel.untag = panel.parts.map((part) => {
      batch.place(part, part.home, panel.rotation);
      const desc = box(part).setTranslation(part.x, part.y, part.z)
        .setCollisionGroups((WALL << 16) | PROP)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(90);
      return physics.tagCollider(world.createCollider(desc, panel.fixed), panel.id);
    });
  }
  function uninstall(panel) {
    for (const untag of panel.untag) untag();
    world.removeRigidBody(panel.fixed);
    panel.fixed = null;
  }
  function remove(item) {
    item.unregister();
    world.removeRigidBody(item.body);
    debris.delete(item);
    batch.place(item.part, null);
  }
  function reserve(count) {
    while (debris.size + count > MAX_DEBRIS) {
      // Keep recent motion visible. Recycle the oldest settled pieces first.
      const item = [...debris].find((p) => p.body.isSleeping()) ?? debris.values().next().value;
      remove(item);
      discarded++;
    }
  }
  function release(panel, part, index, hit, direction, impulse) {
    const { home, mass } = part;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(home.x, home.y, home.z).setRotation(panel.rotation)
      .setLinearDamping(0.26).setAngularDamping(0.66).setCcdEnabled(true));
    const id = 'debris-' + panel.id + '-' + index;
    const unregister = physics.registerProp({ id, body, colliders: [world.createCollider(box(part), body)] });
    const item = {
      id, body, part, unregister, p: home.clone(), prev: home.clone(),
      q: panel.rotation.clone(), prior: panel.rotation.clone(), dirty: true,
    };
    debris.add(item);
    // The support nearest the wheel takes the largest load. Transfer it off
    // centre so angular momentum follows the impact point and inertia tensor.
    const delta = new Vector3(hit.x, hit.y, hit.z).sub(home);
    const force = mass * impulse / (18 + 9 * delta.length());
    const spread = part.x * 0.33 + (index % 2 ? 0.08 : -0.08);
    const push = {
      x: force * (direction.x + panel.c * spread),
      y: force * (0.24 - 0.1 * part.y),
      z: force * (direction.z - panel.s * spread),
    };
    const point = delta.multiplyScalar(0.23).add(home);
    body.applyImpulseAtPoint(push, point, true);
    return item;
  }

  function fracture(panel, hit, direction, incoming, propagated = false) {
    if (!panel.fixed || !Number.isFinite(incoming) || incoming < strength[panel.kind]) return false;
    const impulse = Math.min(245, incoming);
    uninstall(panel);
    reserve(panel.parts.length);
    const pieces = panel.parts.map((part, i) => release(panel, part, i, hit, direction, impulse));
    broken++;
    if (propagated) cascades++;
    // One surviving pin per neighbour: a sagging canopy or rail swings from
    // it until the fastener pulls out. The downward load then transfers to the
    // next bay. Weak blows stop locally, stronger ones unzip a whole row.
    for (const side of [-1, 1]) {
      const neighbour = side < 0 ? panel.left : panel.right;
      if (!neighbour?.fixed) continue;
      const piece = pieces.at(side > 0 ? -1 : panel.kind === 'hoarding' ? -3 : -2);
      const { part } = piece;
      const joint = world.createImpulseJoint(R.JointData.spherical(
        { x: side * BAY / 2 - part.x, y: 0, z: 0 },
        { x: -side * BAY / 2, y: part.y, z: part.z },
      ), piece.body, neighbour.fixed, true);
      joint.setContactsEnabled(false);
      const point = offset(panel, side * BAY / 2, part.z);
      links.add({
        piece, joint, neighbour, direction, impulse: impulse * 0.69, age: 0,
        hit: { ...point, y: panel.floor + part.y },
      });
    }
    runtime?.impact('scrape', panel, { level: Math.min(1, impulse / 185), point: hit });
    return true;
  }

  function clearSegment(a, b, radius = 0) {
    for (const panel of panels.values()) {
      if (panel.fixed && intersects(panel, a, b, radius)) return false;
    }
    return true;
  }
  // The controlled scooter uses swept movement, so its stopped proxy has no
  // solver impulse. Convert the speed lost along the wall normal into a load
  // on the nearest support, transferring a tenth of the rider's momentum.
  function impact(state, lost, normal) {
    const impulse = scooterMass() * lost * 0.1;
    const heading = state.heading ?? 0;
    const s = Math.sin(heading), c = Math.cos(heading);
    // Use the same three stations as the riding sweep. A nearby parallel
    // wall must not break just because the front touched a different object.
    let section, point, best = 0.44 + lost * PHYSICS_DT;
    for (const panel of panels.values()) {
      if (!panel.fixed) continue;
      for (const along of [-0.61, 0, 0.61]) {
        const p = { x: state.x + s * along, z: state.z + c * along };
        const hit = closest(panel, p);
        const distance = Math.hypot(hit.x - p.x, hit.z - p.z);
        if (distance >= best) continue;
        if (normal && (p.x - hit.x) * normal.x + (p.z - hit.z) * normal.z < distance * 0.65) continue;
        best = distance;
        point = { ...hit, y: panel.floor + 0.65 };
        section = panel;
      }
    }
    if (!section) return false;
    const nx = normal?.x ?? state.x - point.x, nz = normal?.z ?? state.z - point.z;
    const len = Math.hypot(nx, nz);
    if (len < 1e-6) return false;
    return fracture(section, point, { x: -nx / len, z: -nz / len }, impulse);
  }

  function afterStep(contacts = [], dt = PHYSICS_DT) {
    for (const hit of contacts) {
      const panel = panels.get(hit.a) ?? panels.get(hit.b);
      if (!panel?.fixed) continue;
      // A swinging beam can strike the next bay before its pin tears out.
      // Keep the larger of the transferred and measured loads, never add both.
      const link = [...links].find((l) => l.neighbour === panel && l.joint.isValid());
      const side = (hit.x - panel.x) * panel.s + (hit.z - panel.z) * panel.c >= 0.116 ? -1 : 1;
      const direction = link?.direction ?? { x: side * panel.s, z: side * panel.c };
      if (hit.impulse >= strength[panel.kind])
        fracture(panel, hit, direction, Math.max(hit.impulse, link?.impulse ?? 0), !!link);
    }
    for (const item of debris) {
      const { body, prev, prior, p, q } = item;
      const sleeping = body.isSleeping();
      if (sleeping && item.sleeping) continue;
      prev.copy(p);
      prior.copy(q);
      p.copy(body.translation());
      q.copy(body.rotation());
      item.sleeping = sleeping;
      item.dirty = true;
      if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w) || p.y < physics.floorY - 2) remove(item);
    }
    for (const link of [...links]) {
      if (!link.joint.isValid()) {
        links.delete(link);
        continue;
      }
      link.age += dt;
      const deflection = link.piece.p.distanceTo(link.piece.part.home);
      if (link.age < 0.42 && deflection < 0.36) continue;
      world.removeImpulseJoint(link.joint, true);
      links.delete(link);
      fracture(link.neighbour, link.hit, link.direction, link.impulse, true);
    }
  }
  const position = new Vector3(), rotation = new Quaternion();
  function render(alpha = 1) {
    for (const item of debris) {
      if (!item.dirty) continue;
      const t = item.sleeping ? 1 : MathUtils.clamp(alpha, 0, 1);
      position.lerpVectors(item.prev, item.p, t);
      rotation.slerpQuaternions(item.prior, item.q, t);
      batch.place(item.part, position, rotation);
      item.dirty = !item.sleeping;
    }
  }
  function reset() {
    for (const item of debris) remove(item);
    links.clear();
    for (const panel of panels.values()) if (!panel.fixed) install(panel);
    broken = cascades = discarded = 0;
  }
  function dispose() {
    for (const item of debris) remove(item);
    links.clear();
    for (const panel of panels.values()) if (panel.fixed) uninstall(panel);
    panels.clear();
    batch.dispose();
  }
  function stats() {
    return {
      rows: rows.length, panels: panels.size, broken, cascades, links: links.size,
      debris: debris.size, active: [...debris].filter((p) => !p.body.isSleeping()).length,
      limit: MAX_DEBRIS, discarded,
    };
  }
  function snapshot() {
    return {
      panels: [...panels.values()].map(({ id, row, kind, x, z, floor, heading, fixed }) =>
        ({ id, row, kind, x, z, floor, heading, broken: !fixed })),
      debris: [...debris].map(({ body, id, part, p, q }) => ({
        id, kind: part.name, ...p, rotation: { x: q.x, y: q.y, z: q.z, w: q.w },
        velocity: { ...body.linvel() }, sleeping: body.isSleeping(),
      })),
    };
  }
  reset();
  return { impact, afterStep, clearSegment, render, reset, dispose, stats, snapshot, get broken() { return broken; } };
}
