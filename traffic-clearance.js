// Traffic meshes face +Z, while crowd movement uses −Z as its forward direction.
// Check each candidate pose before advancing the route clock, so a stopped car
// resumes where it yielded instead of jumping to catch up with its timetable.
export function createTrafficClearance(crowd, cars) {
  const entries = new Map(
    cars.map((car, i) => {
      const body = car.mesh.userData.vehicle,
        radius = body.width * 0.5 + 0.035;
      return [
        car,
        { id: 'traffic-' + i, kind: 'vehicle', radius, halfSegment: (body.length - body.width) * 0.5 + 0.09 },
      ];
    }),
  );
  function register() {
    for (const [car, shape] of entries) {
      crowd.set(shape.id, car.mesh.position, {
        ...shape,
        heading: car.mesh.rotation.y + Math.PI,
        speed: car.actual ?? car.speed,
      });
    }
  }
  function accept(car, next, yaw, speed) {
    const shape = entries.get(car),
      old = car.mesh.position,
      h0 = car.mesh.rotation.y;
    const delta = Math.atan2(Math.sin(yaw - h0), Math.cos(yaw - h0));
    const steps = Math.max(1, Math.ceil((Math.abs(delta) * shape.halfSegment) / 0.12));
    for (let i = 1; i <= steps; i++) {
      const progress = i / steps,
        last = (i - 1) / steps,
        heading = h0 + delta * progress + Math.PI;
      const from = { x: old.x + (next.x - old.x) * last, z: old.z + (next.z - old.z) * last };
      const end = { x: old.x + (next.x - old.x) * progress, z: old.z + (next.z - old.z) * progress };
      const options = { ...shape, heading, speed, slide: false };
      if (
        Math.abs(crowd.limitTurn(shape.id, from, h0 + delta * last + Math.PI, heading, options) - heading) >
        1e-5
      )
        return false;
      const motion = crowd.resolve(shape.id, from, end.x - from.x, end.z - from.z, options);
      if (
        motion.blocked ||
        Math.hypot(motion.x - end.x, motion.z - end.z) > 0.002 ||
        !crowd.canPlace(shape.id, end, options)
      )
        return false;
    }
    crowd.set(shape.id, next, { ...shape, heading: yaw + Math.PI, speed });
    return true;
  }
  return { register, accept };
}
