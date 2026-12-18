import { CITY } from '../city3d.js';
import { distance, projectSegment } from '../real-maps/navigation.js';

function offset(p, side, forward) {
  const c = Math.cos(p.heading),
    s = Math.sin(p.heading);
  return { x: p.x + c * side - s * forward, z: p.z - s * side - c * forward, heading: p.heading };
}

function gridRoad(p) {
  const nearest = (v) => CITY.roads.reduce((a, b) => (Math.abs(a - v) < Math.abs(b - v) ? a : b));
  const x = nearest(p.x),
    z = nearest(p.z);
  return Math.abs(x - p.x) < Math.abs(z - p.z) ? { x, z: p.z } : { x: p.x, z };
}

// Plan once against the same collision/clearance queries as the player. Loose
// objects deliberately do not become permanent walls on the navigation graph.
export function planStreetProps({ city, physics, freeAt, crowd, spawn, exploreSpawn }) {
  const first = city.locations.find((p) => p.id === 'r1');
  spawn ??= city.spawn ?? { x: first.x - 5.1, z: first.z, heading: 0 };
  exploreSpawn ??= city.exploreSpawn ?? { x: 196, z: 96, heading: 0 };
  const sites = city.locations.map((p) => {
    const road = p.roadPoint ?? gridRoad(p);
    const n = p.approach ?? { x: road.x - p.x, z: road.z - p.z };
    return { ...p, road, heading: Math.atan2(n.x, n.z) };
  });
  const actors = crowd.snapshot().filter((p) => p.id !== 'player' && p.id !== 'player-bike');
  const paths = [...(city.walkerPaths ?? [])];
  for (const door of city.streetscape?.entrances ?? []) paths.push({a:door.front, b:door});
  for (const site of sites) {
    // The clerk and guard walk between the door and the fixture on its left.
    paths.push({ a: offset(site, 0.55, -1.13), b: offset(site, -4.4, -0.87) });
  }
  for (const courier of city.couriers ?? []) {
    let a = courier;
    for (const [x, z] of courier.route) {
      const b = { x, z };
      paths.push({ a, b });
      a = b;
    }
  }
  const placements = [];
  function place(kind, p, origin = null) {
    if (!freeAt(p.x, p.z, 0.68) || distance(p, spawn) < 1.9 || distance(p, exploreSpawn) < 1.9) return false;
    if (placements.some((q) => distance(p, q) < 0.93)) return false;
    if (actors.some((a) => distance(p, a) < a.radius + a.halfSegment + 0.84)) return false;
    if (sites.some((s) => distance(p, s) < 2.1 || distance(p, projectSegment(p, s, s.road)) < 1.65))
      return false;
    if (paths.some(({ a, b }) => distance(p, projectSegment(p, a, b)) < 0.9)) return false;
    if (origin && !crowd.staticClear(origin, p, 0.38)) return false;
    if (city.real) {
      const near = city.nearestRoad(p);
      if (!near || near.distance < (near.road.width || 5) / 2 + 0.26) return false;
    } else if (p.x < 188) {
      // A marker by the edge of the starting road is outside the car lanes.
      const margin = origin === spawn ? -1.05 : 0.51;
      if (distance(p, gridRoad(p)) < CITY.roadHalf + margin) return false;
    } else if (p.x > 210) return false;
    // Never start a sleeping body straddling a raised path or kerb.
    const floor = physics.floorAt(p.x, p.z);
    const index = placements.length,
      heading = p.heading + Math.sin(index * 13.7 + 1) * 0.21;
    const halfWidth = kind === 'parcel' ? 0.275 : 0.21;
    for (const x of [-halfWidth, halfWidth])
      for (const z of [-0.21, 0.21]) {
        const q = offset({ ...p, heading }, x, z);
        if (Math.abs(physics.floorAt(q.x, q.z) - floor) > 0.004) return false;
      }
    placements.push({ id: 'prop-' + index, kind, x: p.x, z: p.z, heading, floor });
    return true;
  }
  // On the different Beijing building layers the same shop may be set back
  // by several metres. Search outwards from the kerb, keeping the door clear.
  if (city.real) {
    const work = [2.65, 3.55, 4.28, 4.85, 5.1].flatMap((d) =>
      [2.38, 2.7, -2.4].map((x) => offset(spawn, x, d)),
    );
    work.some((p) => place('stool', p, spawn));
    // Allow for the first step around the parked bike on a diagonal approach.
    const walk = [4.02, 3.73, 3.25, 4.42, 4.85].flatMap((d) =>
      [-2.45, 1.03 - d, -1.64, d + 1.03].map((x) => offset(exploreSpawn, x, d)),
    );
    walk.some((p) => place('cone', p, exploreSpawn));
  } else {
    place('cone', offset(spawn, 0.24, 3.3), spawn);
    place('cone', offset(exploreSpawn, 0.88, 6), exploreSpawn);
    place('parcel', offset(exploreSpawn, -1.51, 2.54), exploreSpawn);
    place('stool', offset(exploreSpawn, -2.63, 2.44), exploreSpawn);
  }
  for (const site of sites) {
    const shop = site.type === 'restaurant';
    for (const side of [1, -1]) {
      // Parcel drop-offs and outdoor seats, with an open aisle between them.
      for (const d of [6.24, 7.62, 9.18, 10.68, 12.4]) {
        const p = offset(site, side * d, 0.52);
        if (!place(shop && side > 0 ? 'stool' : 'parcel', p)) continue;
        place(shop ? 'stool' : 'cone', offset(site, side * (d + 1.06), -0.09));
        break;
      }
    }
    const setback = distance(site, site.road);
    const width = city.real ? (city.nearestRoad(site.road).road.width || 5) / 2 : CITY.roadHalf;
    for (const side of [4.4, -5.7, 8.5, -9.1, 11.2]) {
      if (place('cone', offset(site, side, width + 0.8 - setback))) break;
    }
  }
  return placements;
}
