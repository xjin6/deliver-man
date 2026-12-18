import * as THREE from 'three';
import { createVehicle } from '../vehicles.js';
import { distance, footprintOf, makeFootprintIndex, makeStreetNetwork } from './navigation.js';
import { createDistrictArt } from './district-art.js';
import { placeServices, streetActivity } from './places.js';

function boxAt(x, z, rx, rz, height) {
  return { minX: x - rx, maxX: x + rx, minZ: z - rz, maxZ: z + rz, height };
}
function polygonBox(box, i) {
  return footprintOf({
    id: 'street-prop-' + i,
    rings: [
      [
        [box.minX, box.minZ],
        [box.maxX, box.minZ],
        [box.maxX, box.maxZ],
        [box.minX, box.maxZ],
      ],
    ],
  });
}

function trafficStrips(network, sites, index, minWidth) {
  const eligible = network.edges.filter(
    (e) => (e.road.width || 0) >= minWidth && !/footway|path|steps|pedestrian/.test(e.road.kind)
  );
  const links = new Map();
  for (const e of eligible) {
    for (const n of [e.u, e.v]) {
      if (!links.has(n.id)) links.set(n.id, []);
      links.get(n.id).push(e);
    }
  }
  const seen = new Set(),
    routes = [];
  function extend(nodes, ends, reverse) {
    let tail = nodes.at(-1),
      before = nodes.at(-2);
    for (let i = 0; i < 38; i++) {
      const backwards = Math.atan2(tail.x - before.x, tail.z - before.z);
      const choices = (links.get(tail.id) || [])
        .filter((e) => !seen.has(e) && (e.road.name || e.road.id) === (ends.road.name || ends.road.id))
        .map((e) => {
          const n = e.u === tail ? e.v : e.u,
            delta = Math.atan2(n.x - tail.x, n.z - tail.z) - backwards;
          return { e, n, turn: Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) };
        })
        .filter((c) => c.turn < 0.88)
        .sort((a, b) => a.turn - b.turn);
      if (!choices.length) break;
      const { e, n } = choices[0];
      seen.add(e);
      nodes.push(n);
      before = tail;
      tail = n;
    }
    if (reverse) nodes.reverse();
  }
  for (const e of eligible) {
    if (seen.has(e)) continue;
    seen.add(e);
    const nodes = [e.u, e.v];
    extend(nodes, e, true);
    extend(nodes, e, false);
    const legs = [];
    let total = 0;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        len = distance(a, b);
      if (len < 0.2) continue;
      const nx = -(b.z - a.z) / len,
        nz = (b.x - a.x) / len,
        lane = Math.min(3.2, Math.max(2.3, (e.road.width || 8) / 2 - 1.05));
      const safe = [-1, 1].every((s) =>
        index.clearSegment(
          { x: a.x + nx * lane * s, z: a.z + nz * lane * s },
          { x: b.x + nx * lane * s, z: b.z + nz * lane * s },
          0.94
        )
      );
      if (!safe) {
        if (total > 40) routes.push({ legs: legs.slice(), total });
        legs.length = 0;
        total = 0;
        continue;
      }
      legs.push({ a, b, len, start: total, nx, nz, lane });
      total += len;
    }
    if (total > 40) routes.push({ legs, total });
  }
  const nearStart = (route) => Math.min(...route.legs.map((l) => distance(l.a, sites[0])));
  return routes.sort(
    (a, b) => b.total - Math.max(0, 40 - nearStart(b)) - (a.total - Math.max(0, 40 - nearStart(a)))
  );
}
function realTraffic(root, network, sites, index, city) {
  const strips = trafficStrips(network, sites, index, city === 'guangzhou' ? 6 : 7.4).slice(0, 4);
  const cars = strips.map((strip, i) => {
    const model = createVehicle({
      variant: ['sedan', 'taxi', 'van', 'suv'][i],
      color: ['#6d8d94', '#b4a265', '#e1dfd3', '#778b7b'][i],
    });
    root.add(model.group);
    return {
      mesh: model.group,
      model,
      strip,
      speed: 5.5 + i * 0.62,
      phase: strip.total * (0.2 + i * 0.19),
      actual: 5.5,
    };
  });
  const nextPosition = new THREE.Vector3();
  function update(time, dt, player, trafficGuard = null) {
    const delta = Math.min(0.1, Math.max(0, dt || 0));
    for (const c of cars) {
      if (c.manual) continue;
      // Drivers give a courier crossing their lane time to pass. Endpoints
      // reverse onto the opposite lane of the same extracted street.
      const near = player ? distance(c.mesh.position, player) : Infinity;
      const desired = c.yielding ? 0 : near < 9 ? c.speed * .34 : c.speed;
      c.actual = THREE.MathUtils.damp(c.actual, desired, c.yielding ? 5 : 3, delta);
      const nextPhase = (c.phase + c.actual * delta) % (2 * c.strip.total);
      const forward = nextPhase < c.strip.total,
        s = forward ? nextPhase : 2 * c.strip.total - nextPhase;
      const leg = c.strip.legs.find((l) => s <= l.start + l.len) || c.strip.legs.at(-1);
      const t = THREE.MathUtils.clamp((s - leg.start) / leg.len, 0, 1),
        side = forward ? 1 : -1;
      const offset = side * leg.lane * Math.min(1, Math.max(0, s) / 5, Math.max(0, c.strip.total - s) / 5);
      nextPosition.set(
        THREE.MathUtils.lerp(leg.a.x, leg.b.x, t) + leg.nx * offset,
        0.052,
        THREE.MathUtils.lerp(leg.a.z, leg.b.z, t) + leg.nz * offset
      );
      const heading = Math.atan2((leg.b.x - leg.a.x) * side, (leg.b.z - leg.a.z) * side);
      const diff = heading - c.mesh.rotation.y;
      const yaw=c.mesh.rotation.y + Math.atan2(Math.sin(diff), Math.cos(diff)) * (delta ? 1 - Math.exp(-7 * delta) : 1);
      if (trafficGuard && !trafficGuard.accept(c,nextPosition,yaw,c.actual)) { c.actual=0; c.model.update(0,delta); continue; }
      c.phase=nextPhase; c.mesh.position.copy(nextPosition); c.mesh.rotation.y=yaw;
      c.model.update(c.actual, delta);
    }
  }
  update(0, 0);
  return { cars, update };
}

export function createRealDistrict(scene, data) {
  const root = new THREE.Group();
  root.name = data.city + ' · ' + data.district;
  scene.add(root);
  const bounds = { minX: -data.width / 2, maxX: data.width / 2, minZ: -data.depth / 2, maxZ: data.depth / 2 };
  const polygons = data.buildings.map(footprintOf).filter(Boolean);
  // Bridges and open roof canopies should not become sealed buildings.
  const solid = polygons.filter((p) => !['bridge', 'roof'].includes(p.feature.kind));
  const water = (data.water || []).map(footprintOf).filter(Boolean);
  const index = makeFootprintIndex([...solid, ...water], bounds);
  const network = makeStreetNetwork(data.roads, index);
  const serviceBuildings = solid.filter((p) => data.id !== 'guangzhou' || p.feature.id !== 'way/509641361:0');
  const locations = placeServices(data, serviceBuildings, network, index);
  const activity = streetActivity(locations, network, index);
  const { street, collisionTargets, groundTargets, floorY, buildingFootprints, fixtureFootprints, streetSolids, landmarks } = createDistrictArt(
    root,
    data,
    solid,
    locations,
    network,
    index,
    activity
  );
  const colliders = streetSolids.map((p) => boxAt(p.x, p.z, p.r, p.r, p.height ?? (p.r > 0.2 ? 4.7 : 5.4)));
  const allIndex = makeFootprintIndex([...buildingFootprints, ...water, ...fixtureFootprints, ...colliders.map(polygonBox)], bounds);
  const streetscape=street.finish(locations,p=>{
    const road=network.nearestRoad(p), n=p.approach;
    const sill={x:p.front.x+n.x*.48,z:p.front.z+n.z*.48};
    return road.distance < 25 && (road.x-p.x)*n.x+(road.z-p.z)*n.z>.12 &&
      allIndex.freeAt(p.x,p.z,.92) && allIndex.clearSegment(sill,p,.43) && allIndex.clearSegment(p,road,.77);
  });
  const traffic = realTraffic(root, network, locations, index, data.id);
  function route(from, to) {
    if (!from || !to) return [];
    if (distance(from, to) < 5.5 && allIndex.clearSegment(from, to, 0.78))
      return [
        { x: from.x, z: from.z },
        { x: to.x, z: to.z },
      ];
    return network.route(from, to, allIndex);
  }
  function districtAt(x, z) {
    const edge = network.nearestRoad({ x, z });
    return edge && edge.distance < 13 && edge.road.name ? edge.road.name : data.district;
  }
  return {
    root,
    streetscape,
    region: data.id,
    real: true,
    data,
    locations,
    landmarks,
    colliders,
    collisionTargets,
    groundTargets,
    floorY,
    bounds,
    roads: data.roads,
    footprints: data.buildings,
    water: data.water || [],
    parks: data.parks || [],
    districts: [],
    districtAt,
    traffic: traffic.cars,
    update: traffic.update,
    route,
    nearestRoad: network.nearestRoad,
    groundHeight: () => 0.075,
    freeAt: allIndex.freeAt,
    clearSegment: allIndex.clearSegment,
    ...activity,
  };
}
