// East and south are positive in the local, metre-based coordinate system.
const point = (p) => ({ x: p[0], z: p[1] });
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const clamp01 = (n) => Math.max(0, Math.min(1, n));

export function projectSegment(p, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len2 = dx * dx + dz * dz;
  const t = len2 ? clamp01(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2) : 0;
  return { x: a.x + t * dx, z: a.z + t * dz, t };
}
function pointSegment2(px, pz, a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len2 = dx * dx + dz * dz;
  const t = len2 ? clamp01(((px - a.x) * dx + (pz - a.z) * dz) / len2) : 0;
  return (px - a.x - t * dx) ** 2 + (pz - a.z - t * dz) ** 2;
}
function inRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}
function inPolygon(x, z, polygon) {
  return inRing(x, z, polygon.rings[0]) && !polygon.rings.slice(1).some((ring) => inRing(x, z, ring));
}
function crosses(a, b, c, d) {
  const cross = (o, p, q) => (p.x - o.x) * (q.z - o.z) - (p.z - o.z) * (q.x - o.x);
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
}
function touches(a, b, c, d, r2) {
  return (
    crosses(a, b, c, d) ||
    pointSegment2(a.x, a.z, c, d) <= r2 ||
    pointSegment2(b.x, b.z, c, d) <= r2 ||
    pointSegment2(c.x, c.z, a, b) <= r2 ||
    pointSegment2(d.x, d.z, a, b) <= r2
  );
}

export function footprintOf(feature) {
  const rings = feature.rings
    .map((ring) => {
      const pts = ring.map(point);
      if (pts.length > 1 && distance(pts[0], pts.at(-1)) < 0.015) pts.pop();
      return pts.filter((p, i) => !i || distance(p, pts[i - 1]) > 0.015);
    })
    .filter((ring) => ring.length >= 3);
  if (!rings.length) return null;
  const outer = rings[0];
  return {
    feature,
    rings,
    minX: Math.min(...outer.map((p) => p.x)),
    maxX: Math.max(...outer.map((p) => p.x)),
    minZ: Math.min(...outer.map((p) => p.z)),
    maxZ: Math.max(...outer.map((p) => p.z)),
  };
}

export function makeFootprintIndex(polygons, bounds) {
  const cells = new Map(),
    pitch = 32;
  const key = (x, z) => x + ':' + z;
  for (const p of polygons) {
    for (let i = Math.floor(p.minX / pitch); i <= Math.floor(p.maxX / pitch); i++)
      for (let j = Math.floor(p.minZ / pitch); j <= Math.floor(p.maxZ / pitch); j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(p);
      }
  }
  function bounded(p, radius) {
    return (
      p.x >= bounds.minX + radius &&
      p.x <= bounds.maxX - radius &&
      p.z >= bounds.minZ + radius &&
      p.z <= bounds.maxZ - radius
    );
  }
  function clearSegment(a, b, radius = 0) {
    if (!bounded(a, radius) || !bounded(b, radius)) return false;
    const minX = Math.min(a.x, b.x) - radius,
      maxX = Math.max(a.x, b.x) + radius;
    const minZ = Math.min(a.z, b.z) - radius,
      maxZ = Math.max(a.z, b.z) + radius,
      r2 = Math.max(1e-8, radius * radius);
    const seen = new Set();
    for (let i = Math.floor(minX / pitch); i <= Math.floor(maxX / pitch); i++)
      for (let j = Math.floor(minZ / pitch); j <= Math.floor(maxZ / pitch); j++) {
        const candidates = cells.get(key(i, j));
        if (!candidates) continue;
        for (const p of candidates) {
          if (seen.has(p)) continue;
          seen.add(p);
          if (p.maxX < minX || p.minX > maxX || p.maxZ < minZ || p.minZ > maxZ) continue;
          if (inPolygon(a.x, a.z, p) || inPolygon(b.x, b.z, p)) return false;
          for (const ring of p.rings)
            for (let k = 0; k < ring.length; k++) {
              if (touches(a, b, ring[k], ring[(k + 1) % ring.length], r2)) return false;
            }
        }
      }
    return true;
  }
  return {
    clearSegment,
    freeAt(x, z, radius = 0.75) {
      const p = { x, z };
      return clearSegment(p, p, radius);
    },
  };
}

// Keep OSM connectivity at the original vertices. Subdivision makes it possible
// to attach short doorstep paths and stop safely before clipped map boundaries.
export function makeStreetNetwork(roads, index) {
  const nodes = [],
    edges = [],
    ids = new Map(),
    pairs = new Set();
  function add(p) {
    const label = Math.round(p.x * 10) + ':' + Math.round(p.z * 10);
    if (!ids.has(label)) {
      ids.set(label, nodes.length);
      nodes.push({ ...p, id: nodes.length, links: [] });
    }
    return nodes[ids.get(label)];
  }
  for (const road of roads) {
    if (
      /^(motorway|trunk)(_|$)|^steps$|^construction$|^proposed$/.test(road.kind) ||
      ['no', 'private', 'dismount'].includes(road.bicycle) ||
      ['no', 'private'].includes(road.access) ||
      Number(road.layer || 0) !== 0 ||
      road.tunnel === 'yes'
    )
      continue;
    for (let i = 1; i < road.points.length; i++) {
      const start = point(road.points[i - 1]),
        end = point(road.points[i]);
      const len = distance(start, end),
        parts = Math.ceil(len / 10);
      for (let k = 0; k < parts; k++) {
        const a = lerp(start, end, k / parts),
          b = lerp(start, end, (k + 1) / parts);
        if (distance(a, b) < 0.15 || !index.clearSegment(a, b, 1.08)) continue;
        const u = add(a),
          v = add(b),
          label = u.id < v.id ? u.id + ':' + v.id : v.id + ':' + u.id;
        if (u === v || pairs.has(label)) continue;
        pairs.add(label);
        const edge = { u, v, road, length: distance(u, v) };
        edges.push(edge);
        u.links.push({ next: v, cost: edge.length });
        v.links.push({ next: u, cost: edge.length });
      }
    }
  }
  // Delivery objects all use the same connected road system, even when the
  // extract includes a gated path or a separate road across water.
  const visited = new Set();
  let component = [];
  for (const n of nodes) {
    if (visited.has(n.id)) continue;
    const queue = [n];
    visited.add(n.id);
    for (let i = 0; i < queue.length; i++)
      for (const { next } of queue[i].links)
        if (!visited.has(next.id)) {
          visited.add(next.id);
          queue.push(next);
        }
    if (queue.length > component.length) component = queue;
  }
  const mainNodes = new Set(component.map((n) => n.id));
  const networkEdges = edges.filter((e) => mainNodes.has(e.u.id));
  if (!networkEdges.length) throw Error('No connected streets are available within this district.');
  function nearestRoad(p, visible = false, visibilityIndex = index) {
    let best = null,
      dist = Infinity;
    for (const edge of networkEdges) {
      const q = projectSegment(p, edge.u, edge.v),
        d = distance(p, q);
      if (d >= dist || (visible && !visibilityIndex.clearSegment(p, q, 0.78))) continue;
      dist = d;
      best = {
        ...q,
        distance: d,
        heading: Math.atan2(edge.u.x - edge.v.x, edge.u.z - edge.v.z),
        edge,
        road: edge.road,
      };
    }
    return best;
  }
  function route(from, to, visibilityIndex = index) {
    if (!from || !to) return [];
    const s = nearestRoad(from, true, visibilityIndex),
      e = nearestRoad(to, true, visibilityIndex);
    if (!s || !e) return [];
    let roadPoints;
    if (s.edge === e.edge) roadPoints = [s, e];
    else {
      const cost = new Float64Array(nodes.length).fill(Infinity),
        previous = new Int32Array(nodes.length).fill(-1);
      const pending = [];
      function push(id, value) {
        let i = pending.length;
        pending.push({ id, value });
        while (i) {
          const parent = (i - 1) >> 1;
          if (pending[parent].value <= value) break;
          pending[i] = pending[parent];
          i = parent;
        }
        pending[i] = { id, value };
      }
      function pop() {
        const top = pending[0],
          last = pending.pop();
        if (pending.length) {
          let i = 0;
          while (i * 2 + 1 < pending.length) {
            let child = i * 2 + 1;
            if (child + 1 < pending.length && pending[child + 1].value < pending[child].value) child++;
            if (pending[child].value >= last.value) break;
            pending[i] = pending[child];
            i = child;
          }
          pending[i] = last;
        }
        return top;
      }
      for (const n of [s.edge.u, s.edge.v]) {
        cost[n.id] = distance(s, n);
        push(n.id, cost[n.id]);
      }
      let endId = -1,
        endCost = Infinity;
      while (pending.length) {
        const entry = pop(),
          n = nodes[entry.id];
        if (entry.value !== cost[n.id]) continue;
        if (entry.value >= endCost) break;
        if (n === e.edge.u || n === e.edge.v) {
          const total = entry.value + distance(n, e);
          if (total < endCost) {
            endCost = total;
            endId = n.id;
          }
        }
        for (const { next, cost: step } of n.links) {
          const value = entry.value + step;
          if (value >= cost[next.id]) continue;
          cost[next.id] = value;
          previous[next.id] = n.id;
          push(next.id, value);
        }
      }
      if (endId < 0) return [];
      const path = [];
      for (let i = endId; i >= 0; i = previous[i]) path.push(nodes[i]);
      roadPoints = [s, ...path.reverse(), e];
    }
    const points = [from, ...roadPoints, to];
    return points.filter((p, i) => !i || distance(p, points[i - 1]) > 0.03).map((p) => ({ x: p.x, z: p.z }));
  }
  return { nearestRoad, route, edges: networkEdges, nodes: component };
}
