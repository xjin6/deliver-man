import { Vector3 } from 'three';

export const secondaryStep = 1 / 60;
const dt2 = secondaryStep * secondaryStep;
const delta = new Vector3(), ab = new Vector3(), ac = new Vector3(), ad = new Vector3();
const ga = new Vector3(), gb = new Vector3(), gc = new Vector3(), gd = new Vector3();

// Local metres. The character moves the attachment frame. Massless pins
// stay sewn to that frame, and the moving points respond to its acceleration.
export function createParticleSystem({ damping, stiffness, drag, iterations }) {
  const points = [], links = [], cells = [];
  const retention = Math.exp(-damping * secondaryStep);
  function point(x, y, z, pinned = false, exposure = 1) {
    const rest = new Vector3(x, y, z);
    const node = { rest, p: rest.clone(), previous: rest.clone(), weight: pinned ? 0 : 1, exposure };
    points.push(node);
    return node;
  }
  function link(a, b, strength = 1) {
    if (!a.weight && !b.weight) return;
    links.push({ a, b, length: a.rest.distanceTo(b.rest), factor: strength / (a.weight + b.weight) });
  }

  // Six times the signed volume. Keeping the sign also resists an inversion.
  function determinant(a, b, c, d) {
    ab.subVectors(b.p, a.p);
    ac.subVectors(c.p, a.p);
    ad.subVectors(d.p, a.p);
    return ab.dot(gb.crossVectors(ac, ad));
  }
  function tetrahedron(a, b, c, d) {
    cells.push({ a, b, c, d, reference: determinant(a, b, c, d) });
  }
  function projectVolume({ a, b, c, d, reference }) {
    const error = determinant(a, b, c, d) - reference;
    // gb is the derivative with respect to the second vertex.
    gc.crossVectors(ad, ab);
    gd.crossVectors(ab, ac);
    ga.copy(gb).add(gc).add(gd).negate();
    const norm = a.weight * ga.lengthSq() + b.weight * gb.lengthSq()
      + c.weight * gc.lengthSq() + d.weight * gd.lengthSq();
    if (norm < 1e-15) return;
    const correction = -.91 * error / norm;
    a.p.addScaledVector(ga, correction * a.weight);
    b.p.addScaledVector(gb, correction * b.weight);
    c.p.addScaledVector(gc, correction * c.weight);
    d.p.addScaledVector(gd, correction * d.weight);
  }
  function step(force, wind, collide) {
    for (const { p, previous, weight, rest, exposure } of points) {
      if (!weight) continue;
      // Damped position Verlet with a restoring force for the cut of the
      // garment or the preferred curvature of a lock of hair.
      delta.subVectors(p, previous).multiplyScalar(retention);
      previous.copy(p);
      p.lerp(rest, stiffness * dt2).add(delta)
        .addScaledVector(force, dt2).addScaledVector(wind, drag * exposure * dt2);
    }
    let compressed = false;
    for (let pass = 0; pass < iterations; pass++) {
      for (const { a, b, length, factor } of links) {
        delta.subVectors(b.p, a.p);
        const distance = delta.length();
        if (distance < 1e-8) continue;
        const amount = (1 - length / distance) * factor;
        a.p.addScaledVector(delta, amount * a.weight);
        b.p.addScaledVector(delta, -amount * b.weight);
      }
      for (const cell of cells) projectVolume(cell);
      for (const node of points) if (node.weight && collide(node)) compressed = true;
    }
    // A load can flatten the face of a soft body against the road. Let
    // the neighbouring cells expand sideways before the next tick.
    if (compressed && cells.length) for (let pass=0; pass<5; pass++) {
      for (const cell of cells) projectVolume(cell);
      for (const node of points) if (node.weight) collide(node);
    }
  }
  function reset(collide) {
    for (const node of points) {
      node.p.copy(node.rest);
      if (node.weight && collide) collide(node);
      node.previous.copy(node.p);
    }
  }
  function stats() {
    let volume = 0, restVolume = 0, excursion = 0;
    for (const { a, b, c, d, reference } of cells) {
      volume += Math.sign(reference) * determinant(a,b,c,d) / 6;
      restVolume += Math.abs(reference) / 6;
    }
    for (const { p, rest } of points) excursion = Math.max(excursion, p.distanceTo(rest));
    return { particles: points.length, links: links.length, cells: cells.length, volume, restVolume, excursion };
  }
  return { point, link, tetrahedron, step, reset, stats };
}
