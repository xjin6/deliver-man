// Dynamic bodies occupy a disc (a pedestrian) or a segment with round ends
// (a scooter or car). Streets/buildings keep their own static collision mesh.
const shapes = {
  person: { radius: 0.32, halfSegment: 0 },
  bike: { radius: 0.42, halfSegment: 0.61 },
  vehicle: { radius: 0.87, halfSegment: 1.25 },
};
const epsilon = 1e-8,
  skin = 0.002;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const length = (x, z) => Math.hypot(x, z);
const valid = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.z);
const cross = (x, z, u, v) => x * v - z * u;

function bodyAt(id, p, opts) {
  const kind = opts.kind || 'person',
    shape = shapes[kind] || shapes.person;
  const radius = opts.radius ?? shape.radius,
    halfSegment = opts.halfSegment ?? shape.halfSegment;
  const heading = opts.heading ?? p.heading ?? 0;
  const hx = Math.sin(heading) * halfSegment,
    hz = Math.cos(heading) * halfSegment;
  return {
    id,
    kind,
    x: p.x,
    z: p.z,
    radius,
    halfSegment,
    heading,
    ax: p.x - hx,
    az: p.z - hz,
    bx: p.x + hx,
    bz: p.z + hz,
    speed: opts.speed ?? p.speed ?? 0,
  };
}

function pointOnSegment(x, z, a, b, c, d) {
  const u = c - a,
    v = d - b,
    size = u * u + v * v;
  const t = size ? clamp(((x - a) * u + (z - b) * v) / size, 0, 1) : 0;
  return { x: a + t * u, z: b + t * v };
}

function segmentGap(a, b) {
  const u = a.bx - a.ax,
    v = a.bz - a.az,
    s = b.bx - b.ax,
    t = b.bz - b.az;
  const det = cross(u, v, s, t);
  if (Math.abs(det) > epsilon) {
    const ox = b.ax - a.ax,
      oz = b.az - a.az;
    const ta = cross(ox, oz, s, t) / det,
      tb = cross(ox, oz, u, v) / det;
    if (ta >= 0 && ta <= 1 && tb >= 0 && tb <= 1) return 0;
  }
  let best = Infinity;
  function endpoint(x, z, edge) {
    const p = pointOnSegment(x, z, edge.ax, edge.az, edge.bx, edge.bz);
    best = Math.min(best, length(x - p.x, z - p.z));
  }
  endpoint(a.ax, a.az, b);
  if (a.halfSegment) endpoint(a.bx, a.bz, b);
  endpoint(b.ax, b.az, a);
  if (b.halfSegment) endpoint(b.bx, b.bz, a);
  return best;
}

// Sweep a point against the two caps and parallel sides of an expanded segment.
// The reverse endpoint sweep below also covers broadside and oblique vehicle contact.
function sweepPoint(x, z, dx, dz, b, r, report) {
  const size = dx * dx + dz * dz;
  const cap = (sx, sz) => {
    const ox = x - sx,
      oz = z - sz,
      toward = ox * dx + oz * dz,
      c = ox * ox + oz * oz - r * r;
    if (toward >= 0 || size < epsilon) return;
    const disc = toward * toward - size * c;
    if (disc < 0) return;
    const time = c <= 0 ? 0 : c / (-toward + Math.sqrt(disc));
    if (time < 0 || time > 1) return;
    const nx = ox + dx * time,
      nz = oz + dz * time,
      n = length(nx, nz);
    if (n > epsilon) report(time, nx / n, nz / n);
  };
  cap(b.ax, b.az);
  if (!b.halfSegment) return;
  cap(b.bx, b.bz);
  const len = 2 * b.halfSegment,
    ax = (b.bx - b.ax) / len,
    az = (b.bz - b.az) / len;
  const ox = x - b.ax,
    oz = z - b.az;
  for (const sign of [-1, 1]) {
    const nx = -az * sign,
      nz = ax * sign;
    const travel = dx * nx + dz * nz,
      side = ox * nx + oz * nz;
    if (travel >= -epsilon || side < 0) continue;
    const time = Math.max(0, (r - side) / travel);
    const along = (ox + time * dx) * ax + (oz + time * dz) * az;
    if (time <= 1 && along >= 0 && along <= len) report(time, nx, nz);
  }
}

function candidateInRange(a, b, dx = 0, dz = 0) {
  const reach = a.halfSegment + b.halfSegment + a.radius + b.radius + skin;
  return (
    b.x >= Math.min(a.x, a.x + dx) - reach &&
    b.x <= Math.max(a.x, a.x + dx) + reach &&
    b.z >= Math.min(a.z, a.z + dz) - reach &&
    b.z <= Math.max(a.z, a.z + dz) + reach
  );
}

export function createCrowd() {
  const bodies = new Map(),
    requested = new Map();
  const frameStart = new Map();
  let worldClear = () => true,
    contacts = 0,
    lastContact = null;
  function set(id, p, opts = {}) {
    if (!valid(p)) return;
    const body = bodyAt(id, p, opts),
      previous = frameStart.get(id);
    if (previous && previous.kind === body.kind && previous.halfSegment === body.halfSegment) {
      const dx = body.x - previous.x,
        dz = body.z - previous.z;
      const angle = Math.atan2(
        Math.sin(body.heading - previous.heading),
        Math.cos(body.heading - previous.heading),
      );
      if (dx * dx + dz * dz > 0.00000001 || (body.halfSegment && Math.abs(angle) > 0.0001)) {
        // Moving discs sweep a capsule. A turning vehicle's intermediate spines
        // fit inside the angular envelope around its midpoint orientation.
        const heading = body.halfSegment ? previous.heading + angle / 2 : Math.atan2(dx, dz);
        const ux = Math.sin(heading),
          uz = Math.cos(heading);
        body.swept = bodyAt(
          id,
          { x: (body.x + previous.x) / 2, z: (body.z + previous.z) / 2 },
          {
            kind: body.kind,
            heading,
            radius:
              body.radius +
              Math.abs(dx * uz - dz * ux) / 2 +
              body.halfSegment * Math.abs(Math.sin(angle / 2)),
            halfSegment: body.halfSegment + Math.abs(dx * ux + dz * uz) / 2,
          },
        );
      }
    }
    bodies.set(id, body);
  }
  function remove(id) {
    bodies.delete(id);
    frameStart.delete(id);
    requested.delete(id);
  }
  function reset() {
    bodies.clear();
    frameStart.clear();
    requested.clear();
    contacts = 0;
    lastContact = null;
  }
  function beginFrame() {
    frameStart.clear();
    for (const [id, body] of bodies) {
      body.swept = null;
      frameStart.set(id, body);
    }
  }
  function setPlayer(player, onFoot, parked) {
    set('player', player, { kind: onFoot ? 'person' : 'bike' });
    if (onFoot && parked) set('player-bike', parked, { kind: 'bike', speed: 0 });
    else remove('player-bike');
  }
  function each(id, opts, fn) {
    for (const b of bodies.values()) {
      if (b.id === id || opts.ignore?.includes(b.id)) continue;
      fn(b);
    }
  }
  function overlaps(a, opts) {
    let hit = null;
    each(a.id, opts, (b) => {
      if (!hit && candidateInRange(a, b) && segmentGap(a, b) < a.radius + b.radius - 1e-6) hit = b;
    });
    return hit;
  }
  function canPlace(id, p, opts = {}) {
    return valid(p) && !overlaps(bodyAt(id, p, opts), opts);
  }
  function limitTurn(id, p, fromHeading, toHeading, opts = {}) {
    const shape = bodyAt(id, p, { ...opts, heading: fromHeading });
    const delta = Math.atan2(Math.sin(toHeading - fromHeading), Math.cos(toHeading - fromHeading));
    if (!shape.halfSegment || Math.abs(delta) < epsilon) return toHeading;
    const nearby = [];
    each(id, opts, (other) => {
      const b = other.swept || other;
      if (length(b.x - p.x, b.z - p.z) <= shape.halfSegment + shape.radius + b.halfSegment + b.radius + skin)
        nearby.push(b);
    });
    if (!nearby.length) return toHeading;
    const clearance = (a) => Math.min(...nearby.map((b) => segmentGap(a, b) - b.radius - a.radius));
    const initial = clearance(shape);
    function safeFraction(from, to) {
      const mid = (from + to) / 2,
        angle = fromHeading + mid * delta;
      const current = bodyAt(id, p, { ...opts, heading: angle });
      // The midpoint capsule with this enlarged radius contains every point
      // swept through this angular interval, including the inside of a bus turn.
      const error = shape.halfSegment * 2 * Math.sin(Math.abs((to - from) * delta) / 4);
      if (clearance(current) > error) return to;
      if (error < 0.0005) {
        const end = bodyAt(id, p, { ...opts, heading: fromHeading + to * delta });
        const gap = clearance(end);
        return gap >= -0.00001 || (initial < 0 && gap > initial + epsilon) ? to : from;
      }
      const first = safeFraction(from, mid);
      return first < mid ? first : safeFraction(mid, to);
    }
    const fraction = safeFraction(0, 1);
    return fraction === 1 ? toHeading : fromHeading + fraction * delta;
  }
  function firstHit(a, dx, dz, opts) {
    let hit = null;
    each(a.id, opts, (other) => {
      const b = other.swept || other;
      if (!candidateInRange(a, b, dx, dz)) return;
      const r = a.radius + b.radius;
      function record(time, nx, nz) {
        if (dx * nx + dz * nz >= -epsilon || (hit && time >= hit.t)) return;
        hit = { id: b.id, kind: b.kind, t: time, nx, nz };
      }
      sweepPoint(a.ax, a.az, dx, dz, b, r, record);
      if (a.halfSegment) {
        sweepPoint(a.bx, a.bz, dx, dz, b, r, record);
        const inverse = (t, nx, nz) => record(t, -nx, -nz);
        sweepPoint(b.ax, b.az, -dx, -dz, a, r, inverse);
        if (b.halfSegment) sweepPoint(b.bx, b.bz, -dx, -dz, a, r, inverse);
      }
    });
    return hit;
  }
  function freeCorrection(start, end, a) {
    if (!worldClear(start, end, a.radius)) return false;
    if (!a.halfSegment) return true;
    const hx = a.bx - a.x,
      hz = a.bz - a.z;
    return [-1, 1].every((s) =>
      worldClear(
        { x: start.x + s * hx, z: start.z + s * hz },
        { x: end.x + s * hx, z: end.z + s * hz },
        a.radius,
      ),
    );
  }
  function separate(id, start, opts, other) {
    // Used only when a spawn, a mount transition, or a changing orientation has
    // already embedded this body. Prefer the least correction on the same side.
    const a = bodyAt(id, start, opts);
    const near = pointOnSegment(a.x, a.z, other.ax, other.az, other.bx, other.bz);
    const base =
      length(a.x - near.x, a.z - near.z) > 0.001 ? Math.atan2(a.z - near.z, a.x - near.x) : -other.heading;
    const limit = Math.min(3.6, a.radius + other.radius + 1);
    const initiallyOverlapping = [];
    each(id, opts, (b) => {
      if (candidateInRange(a, b) && segmentGap(a, b) < a.radius + b.radius) initiallyOverlapping.push(b.id);
    });
    const sweepOpts = { ...opts, ignore: [...(opts.ignore || []), ...initiallyOverlapping] };
    for (let d = 0.1; d <= limit + 0.1; d += 0.1)
      for (const az of [0, 0.45, -0.45, 0.9, -0.9, 1.57, -1.57, 2.4, -2.4, Math.PI]) {
        const to = { x: a.x + Math.cos(base + az) * d, z: a.z + Math.sin(base + az) * d };
        if (
          canPlace(id, to, opts) &&
          freeCorrection(start, to, a) &&
          !firstHit(a, to.x - a.x, to.z - a.z, sweepOpts)
        )
          return to;
      }
    return null;
  }
  function resolve(id, position, dx, dz, opts = {}) {
    opts = { ...opts, heading: opts.heading ?? position.heading ?? 0 };
    let current = { x: position.x, z: position.z },
      a = bodyAt(id, current, opts);
    const embedded = overlaps(a, opts);
    if (embedded) {
      current = separate(id, current, opts, embedded) || current;
      a = bodyAt(id, current, opts);
    }
    let remainingX = dx,
      remainingZ = dz,
      hit = null;
    for (let i = 0; i < 3 && length(remainingX, remainingZ) > epsilon; i++) {
      const contact = firstHit(a, remainingX, remainingZ, opts);
      if (!contact) {
        const end = { x: current.x + remainingX, z: current.z + remainingZ };
        if ((!hit && !embedded) || freeCorrection(current, end, a)) current = end;
        break;
      }
      hit ??= contact;
      const f = Math.max(0, contact.t - skin / length(remainingX, remainingZ));
      const end = { x: current.x + remainingX * f, z: current.z + remainingZ * f };
      if (i && !freeCorrection(current, end, a)) break;
      current = end;
      a = bodyAt(id, current, opts);
      if (opts.slide === false) break;
      const inward = remainingX * contact.nx + remainingZ * contact.nz;
      remainingX = (remainingX - contact.nx * inward) * (1 - f);
      remainingZ = (remainingZ - contact.nz * inward) * (1 - f);
    }
    if (hit) {
      contacts++;
      lastContact = { id, other: hit.id };
      if (hit.kind === 'person' && a.kind !== 'person') requested.set(hit.id, id);
    }
    return { ...current, blocked: !!hit, hitId: hit?.id ?? null };
  }
  function stepToward(id, from, to, step) {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      dist = length(dx, dz);
    if (dist < 0.01 || step <= 0) return { x: from.x, z: from.z, blocked: false };
    const amount = Math.min(step, dist),
      anticipation = Math.min(dist, Math.max(amount, 0.65));
    const a = bodyAt(id, from, {}),
      forwardX = dx / dist,
      forwardZ = dz / dist;
    for (const angle of [0, 0.45, -0.45, 0.88, -0.88, 1.3, -1.3]) {
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const vx = forwardX * c - forwardZ * s,
        vz = forwardX * s + forwardZ * c;
      if (firstHit(a, vx * anticipation, vz * anticipation, {})) continue;
      const desired = { x: from.x + vx * amount, z: from.z + vz * amount };
      if (!worldClear(from, desired, a.radius)) continue;
      const moved = resolve(id, from, vx * amount, vz * amount);
      if (worldClear(from, moved, a.radius)) return moved;
    }
    return { x: from.x, z: from.z, blocked: true };
  }
  function giveWay(id, point, step) {
    const a = bodyAt(id, point, {});
    let threat = null,
      score = Infinity;
    for (const b of bodies.values()) {
      if (b.id === id || b.kind === 'person') continue;
      const requestedBy = requested.get(id) === b.id;
      if (!requestedBy && Math.abs(b.speed) < 0.2) continue;
      const dx = a.x - b.x,
        dz = a.z - b.z;
      const sign = b.speed < 0 ? -1 : 1,
        fx = -Math.sin(b.heading) * sign,
        fz = -Math.cos(b.heading) * sign;
      const ahead = dx * fx + dz * fz,
        side = dx * fz - dz * fx;
      const clearance = a.radius + b.radius + 0.32;
      if (requestedBy) {
        if (Math.abs(ahead) > b.halfSegment + 1.5 || Math.abs(side) > clearance) continue;
      } else if (
        ahead < -b.halfSegment - 0.2 ||
        ahead > b.halfSegment + Math.min(5, 0.6 * Math.abs(b.speed) + 1) ||
        Math.abs(side) > clearance
      )
        continue;
      const d = length(dx, dz);
      if (d < score) {
        score = d;
        threat = { b, nx: fz * (side >= 0 ? 1 : -1), nz: -fx * (side >= 0 ? 1 : -1) };
      }
    }
    if (!threat) {
      requested.delete(id);
      return null;
    }
    for (const side of [1, -1]) {
      const dx = threat.nx * step * side,
        dz = threat.nz * step * side;
      const end = { x: point.x + dx, z: point.z + dz };
      if (!worldClear(point, end, a.radius)) continue;
      const safe = resolve(id, point, dx, dz);
      if (length(safe.x - point.x, safe.z - point.z) > 0.005) return safe;
    }
    return null;
  }
  return {
    set,
    remove,
    reset,
    beginFrame,
    setPlayer,
    resolve,
    canPlace,
    limitTurn,
    stepToward,
    giveWay,
    setWorldClear(fn) {
      worldClear = fn;
    },
    staticClear(a, b, r) {
      return worldClear(a, b, r);
    },
    snapshot: () =>
      Array.from(bodies.values(), ({ id, kind, x, z, radius, halfSegment, heading }) => ({
        id,
        kind,
        x,
        z,
        radius,
        halfSegment,
        heading,
      })),
    stats: () => ({ bodies: bodies.size, contacts, lastContact }),
  };
}
