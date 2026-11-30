import { distance, projectSegment } from './navigation.js';

export const characterOfDistrict = {
  beijing: {
    shops: ['Jinsong Noodles', 'Locust Tree Tea', 'Corner Pastries'],
    homes: ['Redbrick West Gate', 'Green Lane Gate', 'Neighborhood Desk', 'Locust Tree Court'],
  },
  shanghai: {
    shops: ['New Village Noodles', 'Osmanthus Tearoom', 'New Village Bakery'],
    homes: ['Red Tile Lane', 'Plane Tree Court', 'Village Desk', 'Osmanthus Court'],
  },
  guangzhou: {
    shops: ['Banyan Wonton Noodles', 'Shamian Herbal Tea', 'Riverbank Bakery'],
    homes: ['Garden Apartments', 'Shade Lane Gate', 'Riverside Desk', 'Banyan Court'],
  },
};

const plus = (p, n, d) => ({ x: p.x + n.x * d, z: p.z + n.z * d });
const toward = (a, b) => {
  const d = distance(a, b) || 1;
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
};
const tangent = (n) => ({ x: -n.z, z: n.x });
export function offsetAt(site, outward, along) {
  return plus(plus(site, site.approach, outward), tangent(site.approach), along);
}
function furnishingSpace(site, index) {
  // These are also the offsets used for the shop shelf, guard desk and staff patrol.
  return [
    [0.8, 1],
    [-0.25, 4.35],
    [1.2, 4.6],
    [1.2, -1],
    [3.1, 0],
  ].every(([out, side]) => {
    const p = offsetAt(site, out, side);
    return index.freeAt(p.x, p.z, 0.9);
  });
}
function facadeSites(footprints, network, index) {
  const found = [];
  for (const building of footprints) {
    if (['roof', 'bridge', 'parking', 'garage', 'garages', 'shed'].includes(building.feature.kind)) continue;
    const ring = building.rings[0];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length],
        length = distance(a, b);
      if (length < 7.7) continue;
      const dx = (b.x - a.x) / length,
        dz = (b.z - a.z) / length;
      for (const fraction of length > 24 ? [0.26, 0.63] : [0.5]) {
        const front = { x: a.x + (b.x - a.x) * fraction, z: a.z + (b.z - a.z) * fraction };
        for (const sign of [-1, 1]) {
          const n = { x: -dz * sign, z: dx * sign },
            service = plus(front, n, 2.95);
          const site = { ...service, front, approach: n, buildingId: building.feature.id };
          if (
            !index.freeAt(service.x, service.z, 0.95) ||
            !index.freeAt(front.x + n.x * 0.5, front.z + n.z * 0.5, 0.18) ||
            !furnishingSpace(site, index)
          )
            continue;
          const road = network.nearestRoad(service);
          if (!road || road.distance > 35 || road.distance < 2 || !index.clearSegment(service, road, 0.98))
            continue;
          const toRoad = toward(service, road),
            dot = n.x * toRoad.x + n.z * toRoad.z;
          if (dot < 0.55 || road.road.kind === 'steps') continue;
          // A service frontage should not place a pedestrian in a travel lane.
          const width = road.road.width || 5;
          const score =
            Math.abs(road.distance - (width / 2 + 2)) * 0.65 + (1 - dot) * 6 + (width < 3.2 ? 6 : 0);
          found.push({
            ...site,
            roadPoint: { x: road.x, z: road.z },
            roadName: road.road.name,
            score,
            fallback: false,
          });
        }
      }
    }
  }
  return found;
}
function vergeSites(network, index, footprints) {
  const found = [];
  for (const { u, v, road } of network.edges) {
    const lanePoint = { x: (u.x + v.x) / 2, z: (u.z + v.z) / 2 };
    const d = toward(u, v);
    for (const sign of [-1, 1]) {
      const n = { x: -d.z * sign, z: d.x * sign };
      const service = plus(lanePoint, n, -((road.width || 5) / 2 + 1.6));
      const front = plus(service, n, -3);
      const site = {
        ...service,
        front,
        approach: n,
        buildingId: null,
        roadPoint: lanePoint,
        roadName: road.name,
        score: 24,
        fallback: true,
      };
      if (!index.clearSegment(lanePoint, front, 1.05) || !furnishingSpace(site, index)) continue;
      if (
        ![-3.4, 0, 3.4].every((k) => {
          const p = offsetAt(site, -4.4, k);
          return index.freeAt(p.x, p.z, 1.2);
        })
      )
        continue;
      const actual = network.nearestRoad(front);
      if (actual.distance < (actual.road.width || 5) / 2 + 1) continue;
      site.score += Math.min(
        16,
        Math.min(
          ...footprints.map((b) =>
            Math.hypot(
              Math.max(0, b.minX - front.x, front.x - b.maxX),
              Math.max(0, b.minZ - front.z, front.z - b.maxZ)
            )
          )
        ) * 0.25
      );
      found.push(site);
    }
  }
  return found;
}
export function placeServices(data, footprints, network, index) {
  const style = characterOfDistrict[data.id];
  const candidates = [...facadeSites(footprints, network, index), ...vergeSites(network, index, footprints)];
  if (candidates.length < 7) throw Error('This district has too few clear handoff points.');
  // Pick distinct frontages reachable from the same road network. Prefer a short
  // first order, then distribute the other stops over the playable district.
  const selected = [];
  const centerRoad = network.nearestRoad({ x: 0, z: 0 });
  const used = new Set();
  function choose(id, name, restaurant, targetDistance) {
    const origin = selected[0] || centerRoad;
    const list = candidates
      .map((site) => {
        const spacing = selected.length ? Math.min(...selected.map((p) => distance(site, p))) : 100;
        const reusesFacade = site.buildingId && used.has(site.buildingId);
        const dx = site.x - origin.x,
          dz = site.z - origin.z;
        const away = !selected.length
          ? 0.028 * distance(centerRoad, site)
          : 0.2 * Math.abs(Math.hypot(dx, dz) - targetDistance);
        return {
          site,
          score: site.score + away + Math.max(0, 53 - spacing) * 2 + (reusesFacade ? 42 : 0),
          spacing,
        };
      })
      .filter((e) => e.spacing >= 14)
      .sort((a, b) => a.score - b.score);
    const site = list[0]?.site;
    if (!site) throw Error('There is not enough room for separate pickup and drop-off stops.');
    const p = {
      ...site,
      id,
      name,
      label: name,
      type: restaurant ? 'restaurant' : 'customer',
      color: restaurant ? '#df9f69' : '#8ebaaa',
    };
    selected.push(p);
    if (site.buildingId) used.add(site.buildingId);
    return p;
  }
  const span = Math.min(data.width, data.depth);
  choose('r1', style.shops[0], true, 0);
  choose('c1', style.homes[0], false, Math.min(106, span * 0.3));
  choose('r2', style.shops[1], true, span * 0.49);
  choose('c2', style.homes[1], false, span * 0.37);
  choose('r3', style.shops[2], true, span * 0.63);
  choose('c3', style.homes[2], false, span * 0.57);
  choose('c4', style.homes[3], false, span * 0.7);
  selected.sort(
    (a, b) =>
      ['r1', 'r2', 'r3', 'c1', 'c2', 'c3', 'c4'].indexOf(a.id) -
      ['r1', 'r2', 'r3', 'c1', 'c2', 'c3', 'c4'].indexOf(b.id)
  );
  return selected;
}

export function streetActivity(locations, network, index) {
  function startingAt(p) {
    const out = offsetAt(p, 3.1, 0);
    return { ...out, heading: Math.atan2(p.approach.x, p.approach.z) };
  }
  function makeCourier(place, id, name) {
    const berth = (actor, bike, end) => {
      if (!index.clearSegment(actor, bike, 1.05) || !index.clearSegment(actor, end, 0.55)) return null;
      const points = [actor, bike, end],
        rack = offsetAt(place, -0.24, 4.25);
      if (
        points.some((p) => {
          const road = network.nearestRoad(p);
          return (
            road.distance < Math.max(2.85, road.road.width * 0.38) ||
            distance(p, rack) < 2.05 ||
            locations.some((s) => distance(p, projectSegment(p, s, s.roadPoint)) < 2.8)
          );
        })
      )
        return null;
      return {
        id,
        name,
        placeName: place.name + ' curbside',
        x: actor.x,
        z: actor.z,
        bikeX: bike.x,
        bikeZ: bike.z,
        heading: Math.atan2(-place.approach.z, place.approach.x),
        route: [
          [end.x, end.z],
          [actor.x, actor.z],
        ],
      };
    };
    for (const along of [-5, -8, 6.6, -11, 10, -16, 16])
      for (const out of [0.4, -0.5, -1.35, 1.4, 3.8]) {
        const side = Math.sign(along);
        const found = berth(
          offsetAt(place, out, along),
          offsetAt(place, out, along + side * 2.7),
          offsetAt(place, out, along + side * 1.35)
        );
        if (found) return found;
      }
    // Narrow frontages can leave no safe place to stop on this side of the
    // road. Use a clear roadside berth nearby, including the opposite verge.
    const nearby = [...network.edges].sort((a, b) => distance(a.u, place) - distance(b.u, place));
    for (const e of nearby)
      for (const side of [-1, 1]) {
        const t = toward(e.u, e.v),
          n = { x: -t.z * side, z: t.x * side },
          anchor = plus(e.u, n, e.road.width * 0.5 + 2.2);
        const found = berth(anchor, plus(anchor, t, 3.0), plus(anchor, t, -1.9));
        if (found) return found;
      }
    throw Error('No clear parking spot for the other courier.');
  }
  const first = locations[0],
    tea = locations[1],
    last = locations[4];
  const couriers = [makeCourier(first, 'rider-market', 'Jun'), makeCourier(last, 'rider-bay', 'Hai')];
  const walkerPaths = [];
  for (const place of locations) {
    for (const [out, along, end] of [
      [1, -10, -3],
      [2, 5, 12],
      [2, -5, -1],
      [1.2, -1.4, 3.7],
    ]) {
      const a = offsetAt(place, out, along),
        b = offsetAt(place, out, end);
      if (index.clearSegment(a, b, 0.4)) {
        walkerPaths.push({ a, b });
        break;
      }
    }
  }
  const start = network.nearestRoad(tea, true);
  const far = network.nodes
    .filter((n) => distance(n, start) > 28 && distance(n, start) < 56)
    .sort((a, b) => distance(a, start) - distance(b, start));
  const destination =
    far[0] || network.nodes.reduce((a, b) => (distance(a, start) > distance(b, start) ? a : b));
  const mobileRoute = { stop: { x: start.x, z: start.z }, points: network.route(start, destination) };
  let exploreSpawn = startingAt(last);
  const companion = couriers[1];
  if (distance(exploreSpawn, companion) > 4.4) {
    for (const approach of [
      last.approach,
      tangent(last.approach),
      { x: -last.approach.x, z: -last.approach.z },
    ]) {
      const p = plus(companion, approach, 3.5);
      if (!index.freeAt(p.x, p.z, 0.9) || distance(p, { x: companion.bikeX, z: companion.bikeZ }) < 2.3)
        continue;
      exploreSpawn = { ...p, heading: Math.atan2(approach.x, approach.z) };
      break;
    }
  }
  return { spawn: startingAt(first), exploreSpawn, couriers, walkerPaths, mobileRoute };
}
