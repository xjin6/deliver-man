import RAPIER from '@dimforge/rapier3d-compat';
import { Matrix4, Vector3 } from 'three';

export const PHYSICS_DT = 1 / 60;
const WALL = 1,
  FLOOR = 2,
  ACTOR = 4,
  PROP = 8;
const groups = (layer, mask) => (layer << 16) | mask;
const identity = { x: 0, y: 0, z: 0, w: 1 };
const yaw = (h) => ({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) });
const defaultBounds = { minX: -217, maxX: 217, minZ: -217, maxZ: 217 };
let ready;

// Consume the actual collision geometry, including nested landmark assemblies.
// Keeping an OSM outline as triangles leaves concavities and arches open.
function addMeshes(targets, add) {
  const vertex = new Vector3(),
    matrix = new Matrix4(),
    visited = new Set();
  for (const target of targets) {
    target.updateWorldMatrix(true, true);
    target.traverse((mesh) => {
      if (!mesh.isMesh || visited.has(mesh)) return;
      visited.add(mesh);
      const {
        attributes: { position },
        index,
        drawRange,
      } = mesh.geometry;
      if (!position) return;
      const start = drawRange.start,
        end = Math.min(index?.count ?? position.count, start + drawRange.count);
      if (end - start < 3) return;
      const indices = new Uint32Array(Math.floor((end - start) / 3) * 3);
      for (let i = 0; i < indices.length; i++) indices[i] = index ? index.getX(i + start) : i + start;
      for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(k, matrix);
          matrix.premultiply(mesh.matrixWorld);
        } else matrix.copy(mesh.matrixWorld);
        const vertices = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++) {
          vertex
            .fromBufferAttribute(position, i)
            .applyMatrix4(matrix)
            .toArray(vertices, i * 3);
        }
        const flags =
          RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED | RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES;
        add(RAPIER.ColliderDesc.trimesh(vertices, indices, flags));
      }
    });
  }
}

function installScenery(world, city, targets, boxes, bounds, water, floorY) {
  const fixed = (desc, layer = WALL) =>
    world.createCollider(
      desc.setCollisionGroups(groups(layer, PROP)).setFriction(layer === FLOOR ? 0.78 : 0.55),
    );
  const floor = (desc) => fixed(desc, FLOOR);
  const box = (x, y, z, w, h, d, layer) => {
    if (!(w > 0 && h > 0 && d > 0)) return;
    fixed(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z), layer);
  };
  const { minX, maxX, minZ, maxZ } = bounds;
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2;
  box(cx, floorY - 0.5, cz, maxX - minX + 2, 1, maxZ - minZ + 2, FLOOR);
  for (const { x, y, z, width, height, depth } of city.groundSlabs ?? []) {
    box(x, y, z, width, height, depth, FLOOR);
  }
  addMeshes(city.groundTargets ?? [], floor);
  for (const x of [minX - 0.5, maxX + 0.5]) box(x, 3, cz, 1, 8, maxZ - minZ + 2);
  for (const z of [minZ - 0.5, maxZ + 0.5]) box(cx, 3, z, maxX - minX + 2, 8, 1);
  // The shoreline follows each ring, including islands inside the water.
  for (const area of water)
    for (const ring of area.rings) {
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i],
          [x2, z2] = ring[(i + 1) % ring.length];
        const length = Math.hypot(x2 - x, z2 - z);
        if (length < 0.001) continue;
        fixed(
          RAPIER.ColliderDesc.cuboid(0.015, 4, length / 2)
            .setTranslation((x + x2) / 2, 3, (z + z2) / 2)
            .setRotation(yaw(Math.atan2(x2 - x, z2 - z))),
        );
      }
    }
  for (const { minX, maxX, minZ, maxZ, height = 2.2, minY = 0 } of boxes) {
    box((minX + maxX) / 2, minY + height / 2, (minZ + maxZ) / 2, maxX - minX, height, maxZ - minZ);
  }
  addMeshes(targets, fixed);
  // Populate Rapier's broad phase before spawn checks, before any bodies move.
  world.step();
}

function limit(v, max) {
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed > max) return { x: (v.x * max) / speed, y: (v.y * max) / speed, z: (v.z * max) / speed };
}

function actorShape(radius, halfHeight, halfSegment) {
  if (!halfSegment) return new RAPIER.Cylinder(halfHeight, radius);
  const edge = Math.min(radius * 0.75, halfHeight * 0.75, 0.32);
  return new RAPIER.RoundCuboid(radius - edge, halfHeight - edge, halfSegment + radius - edge, edge);
}

// Call once per district. The compat package embeds WASM, including in the
// single-file offline build. Share its initialization across new worlds.
export async function createPhysicsWorld({
  city = {},
  targets = city.collisionTargets ?? [],
  boxes = city.colliders ?? [],
  bounds = city.bounds ?? defaultBounds,
  water = city.water ?? [],
  floorY = city.floorY ?? 0,
  sensors = [],
} = {}) {
  await (ready ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = PHYSICS_DT;
  world.maxCcdSubsteps = 3;
  installScenery(world, city, targets, boxes, bounds, water, floorY);
  const staticTargets = world.colliders.len();
  const events = new RAPIER.EventQueue(true),
    zones = new Map();
  const actors = new Map(),
    props = new Map(),
    owners = new Map(),
    recent = new Map();
  let steps = 0,
    contacts = 0,
    lastContact = null,
    probes = 0,
    blockedMoves = 0,
    disposed = false;

  for (const { id, x, z, radius = 6.2 } of sensors) {
    const desc = RAPIER.ColliderDesc.cylinder(2, radius)
      .setSensor(true)
      .setTranslation(x, 0, z)
      .setCollisionGroups(0);
    zones.set(id, world.createCollider(desc));
  }
  // Check the actor centre rather than the nose of a scooter. This also works
  // between input events and a fixed tick, including immediately after reset.
  function inRange(id, actorId = 'player', position = actors.get(actorId)) {
    return !!position && !!zones.get(id)?.containsPoint({ x: position.x, y: 0, z: position.z });
  }
  const down = new RAPIER.Ray({ x: 0, y: floorY + 1, z: 0 }, { x: 0, y: -1, z: 0 });
  function floorAt(x, z) {
    down.origin.x = x;
    down.origin.z = z;
    const hit = world.castRay(down, 2, true, undefined, groups(PROP, FLOOR));
    return hit ? down.origin.y - hit.timeOfImpact : floorY;
  }
  // Only for instantaneous placement (dismounting, parking or recovering).
  // On restart a prop may already have moved home but the broad phase still
  // describes the previous tick. Check its actual parts without stepping time.
  function clearOfProps(x, z, radius = 0.32, height = 1.75, heading = 0, halfSegment = 0) {
    if (!props.size) return true;
    world.propagateModifiedBodyPositionsToColliders();
    const half = height / 2;
    const shape = actorShape(radius, half, halfSegment);
    const center = { x, y: floorAt(x, z) + half, z };
    const rotation = halfSegment ? yaw(heading) : identity;
    for (const { colliders } of props.values()) {
      for (const c of colliders) if (c.intersectsShape(shape, center, rotation)) return false;
    }
    return true;
  }
  // A horizontal capsule sweep ignores walkable surfaces and props. The
  // latter receive their impulse from the final accepted actor motion below.
  function queryPath(from, to, radius = 0.32, height = 1.75) {
    probes++;
    const r = Math.min(radius, height / 2);
    const shape = new RAPIER.Capsule(height / 2 - r, r);
    const p = { x: from.x, y: (from.y ?? floorAt(from.x, from.z)) + height / 2, z: from.z };
    const d = { x: to.x - from.x, y: 0, z: to.z - from.z };
    let normal = null;
    for (let pass = 0; pass < 3; pass++) {
      const length = Math.hypot(d.x, d.z);
      if (length < 1e-7) break;
      const hit = world.castShape(p, identity, d, shape, 0, 1, false, undefined, groups(PROP, WALL));
      const travel = hit ? Math.max(0, hit.time_of_impact - 0.001 / length) : 1;
      p.x += d.x * travel;
      p.z += d.z * travel;
      if (!hit) break;
      const n = hit.normal1;
      normal ??= { x: n.x, y: n.y, z: n.z };
      const horizontal = n.x * n.x + n.z * n.z;
      if (horizontal < 1e-6) break;
      const inward = (d.x * n.x + d.z * n.z) / horizontal;
      d.x = (d.x - inward * n.x) * (1 - travel);
      d.z = (d.z - inward * n.z) * (1 - travel);
    }
    if (normal) blockedMoves++;
    return { x: p.x, z: p.z, blocked: !!normal, normal };
  }
  function queryCamera(origin, desired, radius = 0.13) {
    const d = { x: desired.x - origin.x, y: desired.y - origin.y, z: desired.z - origin.z };
    const hit = world.castShape(
      origin,
      identity,
      d,
      new RAPIER.Ball(radius),
      0,
      1,
      false,
      undefined,
      groups(PROP, WALL | FLOOR),
    );
    if (hit) {
      desired.x = origin.x + d.x * hit.time_of_impact;
      desired.y = origin.y + d.y * hit.time_of_impact;
      desired.z = origin.z + d.z * hit.time_of_impact;
    }
    return desired;
  }

  function dropActor(actor) {
    owners.delete(actor.collider.handle);
    world.removeRigidBody(actor.body);
    actors.delete(actor.id);
    for (const key of recent.keys()) {
      if (key.startsWith(actor.id + '|') || key.endsWith('|' + actor.id)) recent.delete(key);
    }
  }
  // A recovery can move just a few centimetres. Recreate the proxy so even
  // that short correction carries no velocity or old solver contacts.
  function teleport(id, { x, z, heading = 0 }) {
    const actor = actors.get(id);
    if (!actor) return;
    const { kind, radius, halfSegment } = actor;
    dropActor(actor);
    syncActor({ id, kind, radius, halfSegment, x, z, heading });
  }
  function syncActor({ id, x, z, kind, radius, halfSegment = 0, heading = 0 }) {
    if (!Number.isFinite(x + z + heading) || !(radius > 0)) return;
    const angle = halfSegment ? heading : 0;
    const maxTravel = (halfSegment ? 26 : 9) * PHYSICS_DT;
    const halfHeight = kind === 'person' ? 0.875 : kind === 'vehicle' ? 0.74 : 0.54;
    const y = floorAt(x, z) + halfHeight;
    let actor = actors.get(id);
    if (!actor || actor.kind !== kind || actor.radius !== radius || actor.halfSegment !== halfSegment) {
      if (actor) dropActor(actor);
      // At top speed a scooter covers nearly 40 cm per tick. Predict the
      // first contact before a light, sleeping object is deeply overlapped.
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setSoftCcdPrediction(maxTravel)
          .setTranslation(x, y, z)
          .setRotation(yaw(angle)),
      );
      const desc = new RAPIER.ColliderDesc(actorShape(radius, halfHeight, halfSegment));
      const collider = world.createCollider(desc.setCollisionGroups(groups(ACTOR, PROP)), body);
      actor = { id, kind, body, collider, radius, halfSegment, x, y, z, angle };
      actors.set(id, actor);
      owners.set(collider.handle, id);
    }
    // Repositioning a rider or a turning traffic route must not sweep a
    // 100 m path in one tick. Avoid artificial vertical speed at curb edges.
    const jump = Math.hypot(x - actor.x, z - actor.z) > maxTravel;
    const turn = angle - actor.angle;
    if (jump || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.25) {
      actor.body.setTranslation({ x, y, z }, false);
      actor.body.setRotation(yaw(angle), false);
    } else if (Math.abs(y - actor.y) > 0.01) {
      actor.body.setTranslation({ x: actor.x, y, z: actor.z }, false);
    }
    actor.body.setNextKinematicTranslation({ x, y, z });
    if (halfSegment) actor.body.setNextKinematicRotation(yaw(angle));
    Object.assign(actor, { x, y, z, angle, seen: steps });
  }
  function syncActors(snapshot) {
    for (const pose of snapshot) syncActor(pose);
    for (const actor of actors.values()) if (actor.seen !== steps) dropActor(actor);
  }
  function tagCollider(collider, id) {
    const handle = collider.handle;
    owners.set(handle, id);
    return () => {
      if (owners.get(handle) === id) owners.delete(handle);
      for (const key of recent.keys()) {
        if (key.startsWith(id + '|') || key.endsWith('|' + id)) recent.delete(key);
      }
    };
  }

  // A prop owns its visuals, body and reset pose. This registry only binds
  // the collider handles to one stable gameplay id, even for compound shapes.
  function registerProp({ id, body, colliders, flexibleBase = null }) {
    props.set(id, { body, colliders });
    for (const c of colliders) {
      owners.set(c.handle, id);
      // A flexible cone skirt can fold under a wheel. Keep its weight and
      // floor contact while allowing the wheel to push on the tapered shell.
      c.setCollisionGroups(groups(PROP, PROP | WALL | FLOOR | (c === flexibleBase ? 0 : ACTOR)));
      c.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      c.setContactForceEventThreshold(Math.max(12, body.mass() * 14));
    }
    return () => {
      for (const c of colliders) owners.delete(c.handle);
      props.delete(id);
    };
  }

  function step(snapshot = []) {
    steps++;
    syncActors(snapshot);
    world.step(events);
    const impacts = new Map(),
      seen = new Set();
    for (const [key, tick] of recent) if (steps - tick >= 12) recent.delete(key);
    events.drainContactForceEvents((event) => {
      const ca = event.collider1(),
        cb = event.collider2();
      const a = owners.get(ca) ?? 'world',
        b = owners.get(cb) ?? 'world';
      if (a === b) return;
      // A tyre may stay on the pavement while the bars, bodywork and cargo
      // strike it in succession. Cool down each of those contacts separately.
      // Keep the single owner-pair impulse for ordinary compound street props.
      const key = a === 'world' && !props.has(b) ? b + '|world#' + cb
        : b === 'world' && !props.has(a) ? a + '|world#' + ca
        : a < b ? a + '|' + b : b + '|' + a;
      if (recent.has(key)) {
        recent.set(key, steps);
        return;
      }
      // Compound props have multiple colliders. Sum their solver impulses
      // once per body pair, ignoring repeated force events from CCD substeps.
      const pair = ca < cb ? ca + ':' + cb : cb + ':' + ca;
      if (seen.has(pair)) return;
      seen.add(pair);
      let point,
        impulse = 0;
      world.contactPair(world.getCollider(ca), world.getCollider(cb), (manifold) => {
        if (!point && manifold.numSolverContacts()) point = manifold.solverContactPoint(0);
        for (let i = 0; i < manifold.numContacts(); i++) impulse += manifold.contactImpulse(i);
      });
      if (!impulse) impulse = event.totalForceMagnitude() * PHYSICS_DT;
      const previous = impacts.get(key);
      if (previous) {
        previous.impulse += impulse;
        return;
      }
      point ??= (props.get(a) ?? props.get(b))?.body.translation();
      if (!point) return;
      lastContact = { a, b, x: point.x, y: point.y, z: point.z, impulse };
      impacts.set(key, lastContact);
      contacts++;
    });
    for (const key of impacts.keys()) recent.set(key, steps);
    // A kinematic vehicle has effectively infinite mass. Bound the exceptional
    // case of a light prop wedged between two vehicles or pinned against a wall.
    for (const { body } of props.values()) {
      if (body.isSleeping()) continue;
      const velocity = limit(body.linvel(), 24),
        spin = limit(body.angvel(), 36);
      if (velocity) body.setLinvel(velocity, false);
      if (spin) body.setAngvel(spin, false);
    }
    return Array.from(impacts.values());
  }
  function stats() {
    let sleepingBodies = 0;
    for (const { body } of props.values()) if (body.isSleeping()) sleepingBodies++;
    return {
      engine: 'Rapier ' + RAPIER.version(),
      steps,
      contacts,
      lastContact,
      probes,
      blockedMoves,
      actors: actors.size,
      props: props.size,
      sensors: zones.size,
      staticTargets,
      sleepingBodies,
      activeBodies: props.size - sleepingBodies,
    };
  }
  function reset(snapshot = []) {
    for (const actor of actors.values()) dropActor(actor);
    recent.clear();
    events.clear();
    steps = contacts = probes = blockedMoves = 0;
    lastContact = null;
    syncActors(snapshot);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    actors.clear();
    props.clear();
    owners.clear();
    zones.clear();
    recent.clear();
    events.free();
    world.free();
  }
  return {
    RAPIER,
    world,
    floorY,
    floorAt,
    inRange,
    clearOfProps,
    teleport,
    queryPath,
    queryCamera,
    tagCollider,
    registerProp,
    step,
    stats,
    reset,
    dispose,
  };
}
