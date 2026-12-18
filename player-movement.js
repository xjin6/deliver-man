// The scooter mesh is about 2.05 m long and 0.87 m across its handlebars.
// Test both ends while turning: projecting only the centre into the next
// frame lets the front wheel turn through a bollard or a nearby pedestrian.
const footShape = { kind: 'person', radius: 0.32 };
const bikeShape = { kind: 'bike', radius: 0.42, halfSegment: 0.61 };
const bikeStations = [-0.61, 0, 0.61];
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.003;
const station = (p, along) => ({
  x: p.x + Math.sin(p.heading) * along,
  z: p.z + Math.cos(p.heading) * along,
});

// Prevent a close-up from putting the camera's near plane inside a bystander.
// Someone who merely walks across the shot can still be seen crossing it.
export function keepLensOutsidePeople(origin, eye, bodies) {
  for (const body of bodies) {
    if (body.id === 'player' || body.kind !== 'person') continue;
    const r = body.radius + 0.14;
    if (eye.y < 0.1 || eye.y > 1.99 || Math.hypot(eye.x - body.x, eye.z - body.z) > r) continue;
    const dx = eye.x - origin.x,
      dz = eye.z - origin.z,
      ox = origin.x - body.x,
      oz = origin.z - body.z;
    const a = dx * dx + dz * dz,
      b = ox * dx + oz * dz,
      c = ox * ox + oz * oz - r * r;
    if (a < 1e-8 || c <= 0) continue;
    const discriminant = b * b - a * c;
    if (discriminant < 0) continue;
    const t = Math.max(0, (-b - Math.sqrt(discriminant)) / a - 0.008);
    if (t < 1) eye.lerpVectors(origin, eye, t);
  }
}

export function createPlayerMovement(runtime, crowd, freeAt, clearOfProps = () => true) {
  function walk(from, dx, dz, ignore) {
    const world = runtime.move(from, dx, dz, { radius: footShape.radius, height: 1.75 });
    const result = crowd.resolve('player', from, world.x - from.x, world.z - from.z, {
      ...footShape,
      ignore,
    });
    if (!freeAt(result.x, result.z, footShape.radius - 0.005)) return { ...from, blocked: true };
    return { ...result, blocked: result.blocked || world.blocked };
  }
  function fitsBike(p, ignore) {
    return (
      bikeStations.every((s) => {
        const a = station(p, s);
        return freeAt(a.x, a.z, bikeShape.radius);
      }) && crowd.canPlace('player', p, { ...bikeShape, heading: p.heading, ignore })
      && clearOfProps(p.x,p.z,bikeShape.radius,1.08,p.heading,bikeShape.halfSegment)
    );
  }
  function testBikeStep(from, to) {
    for (const s of bikeStations) {
      const a = station(from, s),
        b = station(to, s);
      const end = runtime.move(a, b.x - a.x, b.z - a.z, { radius: bikeShape.radius, height: 1.76 });
      if (!near(end, b) || !freeAt(b.x,b.z,bikeShape.radius-.005)) return {blocked:true, normal:end.normal};
    }
    // Rotation is sampled independently of translation. Keep the centreline
    // clear at its old and new angle; cap rotation increments below a shoulder width.
    const yaw = angleDelta(from.heading, to.heading),
      count = Math.max(1, Math.ceil(Math.abs(yaw) / 0.09));
    for (let i = 1; i <= count; i++) {
      const t = i / count,
        prior = (i - 1) / count,
        h = from.heading + yaw * t;
      const a = { x: from.x + (to.x - from.x) * prior, z: from.z + (to.z - from.z) * prior };
      const b = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
      const options = { ...bikeShape, heading: h, slide: false };
      const allowed = crowd.limitTurn('player', a, from.heading + yaw * prior, h, options);
      if (Math.abs(allowed - h) > 1e-5) return { blocked: true, dynamic: true };
      if (!crowd.canPlace('player', a, options)) return { blocked: true, dynamic: true };
      const dynamic = crowd.resolve('player', a, b.x - a.x, b.z - a.z, options);
      if (dynamic.blocked || !near(dynamic, b)) return { blocked: true, dynamic: true, hitId: dynamic.hitId };
    }
    return { blocked: false };
  }
  function ride(from, dx, dz, heading) {
    const yaw = angleDelta(from.heading, heading);
    if (Math.abs(dx) + Math.abs(dz) + Math.abs(yaw) < 1e-8) return { ...from, blocked: false };
    const target = (f) => ({ x: from.x + dx * f, z: from.z + dz * f, heading: from.heading + yaw * f });
    const end = target(1),
      contact = testBikeStep(from, end);
    if (!contact.blocked) return { ...end, blocked: false };
    let low = 0,
      high = 1;
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) * 0.5;
      if (testBikeStep(from, target(mid)).blocked) high = mid;
      else low = mid;
    }
    return { ...target(low), ...contact };
  }
  function dismountPoint(bike, toward = null) {
    const c = Math.cos(bike.heading),
      s = Math.sin(bike.heading);
    const positions = [
      [1.03, 0],
      [-1.03, 0],
      [0.9, 0.65],
      [-0.9, 0.65],
      [0.9, -0.65],
      [-0.9, -0.65],
      [0, 1.52],
      [0, -1.52],
    ];
    const spots = positions.map(([side, along]) => ({
      x: bike.x + c * side + s * along,
      z: bike.z - s * side + c * along,
      side,
    }));
    if (toward) {
      const score = (p) => Math.hypot(p.x - toward.x, p.z - toward.z) + (p.side === 0 ? 1 : 0);
      spots.sort((a, b) => score(a) - score(b));
    }
    for (const p of spots) {
      if (!freeAt(p.x, p.z, 0.32) || !crowd.canPlace('player', p, footShape) ||
          !clearOfProps(p.x,p.z,footShape.radius,1.75)) continue;
      if (near(walk(bike, p.x - bike.x, p.z - bike.z), p)) return p;
    }
    return null;
  }
  function canRemount(player, bike) {
    const ignore = ['player-bike'];
    if (!fitsBike(bike, ignore)) return false;
    return near(walk(player, bike.x - player.x, bike.z - player.z, ignore), bike);
  }
  function safeParking(nearby, ignore) {
    if (fitsBike(nearby, ignore)) return nearby;
    for (const r of [0.65, 1.25, 2.1, 3.3, 4.8, 7.2])
      for (let i = 0; i < 12; i++) {
        const a = nearby.heading + (i * Math.PI) / 6,
          p = { x: nearby.x + r * Math.cos(a), z: nearby.z + r * Math.sin(a), heading: nearby.heading };
        if (fitsBike(p, ignore)) return p;
      }
    return null;
  }
  return { walk, ride, fitsBike, dismountPoint, canRemount, safeParking };
}
