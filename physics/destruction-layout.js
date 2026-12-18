import { CITY } from '../city3d.js';
import { distance, projectSegment } from '../real-maps/navigation.js';

export const BAY = 1.7;

// Local +X follows the line of panels. Local +Z faces out towards the road.
export function offset(site, along, out = 0) {
  const c = Math.cos(site.heading), s = Math.sin(site.heading);
  return { x: site.x + c * along + s * out, z: site.z - s * along + c * out };
}

function gridRoad(p) {
  const nearest = (v) => CITY.roads.reduce((a, b) => Math.abs(a - v) < Math.abs(b - v) ? a : b);
  const x = nearest(p.x), z = nearest(p.z);
  const point = Math.abs(x - p.x) < Math.abs(z - p.z)
    ? { x, z: p.z, heading: 0 } : { x: p.x, z, heading: Math.PI / 2 };
  return { ...point, distance: distance(point, p), road: { width: CITY.roadHalf * 2 } };
}

// Temporary construction occupies the verge, never the road network. Check
// the entire footprint including both ends, the roof overhang and door paths.
export function planDestruction({ city, physics, freeAt, crowd, streetProps }) {
  const rows = [];
  const nearest = city.nearestRoad ?? gridRoad;
  const shop = city.locations.find((s) => s.id === 'r1');
  const spawn = city.spawn ?? { x: shop.x - 5.1, z: shop.z };
  const coast = city.exploreSpawn ?? { x: 196, z: 96 };
  const sites = [coast, spawn, ...city.locations];
  const keepClear = [...(city.walkerPaths ?? [])];
  for (const door of city.streetscape?.entrances ?? []) keepClear.push({a:door.front, b:door});
  for (const site of city.locations) keepClear.push({ a: site, b: site.roadPoint ?? nearest(site) });
  for (const courier of city.couriers ?? []) {
    let a = courier;
    for (const [x, z] of courier.route) {
      const b = { x, z };
      keepClear.push({ a, b });
      a = b;
    }
  }
  const actors = crowd.snapshot(), props = streetProps.items;
  function place(center, heading, kind, count) {
    if (rows.some((other) => distance(center, other) < 10)) return false;
    const row = { ...center, heading, kind, count };
    const floor = physics.floorAt(row.x, row.z);
    const clearance = kind === 'shed' ? 1 : 0.58;
    for (let i = -2 * count; i <= 2 * count; i++) {
      const p = offset(row, i * BAY / 4);
      if (!freeAt(p.x, p.z, clearance) || Math.abs(physics.floorAt(p.x, p.z) - floor) > 0.055) return false;
      if (sites.some((s) => distance(s, p) < 6.5)) return false;
      if (actors.some((a) => distance(a, p) < a.radius + a.halfSegment + 1.25)) return false;
      if (props.some((item) => distance(item.home, p) < 1.25)) return false;
      if (keepClear.some(({ a, b }) => distance(p, projectSegment(p, a, b)) < 1.85)) return false;
      const road = nearest(p);
      if (road.distance < (road.road.width || 5) / 2 + clearance + 0.55) return false;
    }
    rows.push({ ...row, floor });
    return true;
  }

  if (!city.real) {
    // The first canopy is 7.5 m beyond the practice cone. Leave the main
    // promenade at x=200 and the cross streets at z=60/120 completely open.
    place({ x: 195.15, z: 82.5 }, 0, 'shed', 4);
    place({ x: 195.15, z: 70.1 }, 0, 'fence', 4);
    place({ x: 195.15, z: 40 }, 0, 'hoarding', 4);
  }

  // Follow the local tangent on each district's own connected roads, even
  // for alternative building footprints whose shop positions differ.
  for (const along of [14, -14, 23, -23, 32, -32, 45, -45]) {
    for (const site of sites) {
      const road = nearest(offset(nearest(site), 0, along));
      const width = (road.road.width || 5) / 2;
      const kind = ['shed', 'hoarding', 'fence'][rows.length % 3];
      for (const side of [-1, 1]) {
        const heading = road.heading - side * Math.PI / 2;
        const center = offset(road, side * (width + 2.2));
        if (!city.real && center.x >= 188) continue;
        if (place(center, heading, kind, 3)) break;
      }
      if (rows.length >= 12) return rows;
    }
  }
  return rows;
}
