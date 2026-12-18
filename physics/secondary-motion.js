import { Matrix4, Quaternion, Vector3 } from 'three';
import { secondaryStep } from './secondary-constraints.js';
import { jacketHem, ponytail, softPouch } from './secondary-surfaces.js';

// Coarse envelopes for the existing vest, ponytail and a soft lumbar pack.
// Only detailed characters receive solvers. A sleeping or newly visible NPC
// cannot accumulate an unbounded backlog of secondary simulation ticks.
export function createSecondaryMotion({ group, waist, head, chest, headRest, vest, hair }) {
  if (!hair && !vest) return null;
  const anchor = hair ? head : waist;
  const surfaces = hair ? { hair: ponytail(hair, headRest) }
    : { hem: jacketHem(vest), pouch: softPouch(waist) };
  const items = Object.values(surfaces);
  const offset = hair ? new Vector3(0,.042,.117) : new Vector3(0,0,.115);
  const here = new Vector3(), previous = new Vector3(), velocity = new Vector3();
  const lastVelocity = new Vector3(), force = new Vector3(), wind = new Vector3();
  const origin = new Vector3(), lastOrigin = new Vector3(), travel = new Vector3();
  const inverse = new Quaternion(), chestToHead = new Matrix4();
  let last, remainder = 0, measured = false;

  function reset() {
    last = undefined;
    measured = false;
    remainder = 0;
    for (const item of items) {
      item.system.reset();
      item.write(true);
    }
  }
  function update(time, ridingSpeed, floorHeight) {
    if (!Number.isFinite(time) || last === time) return;
    const dt = time - last;
    anchor.updateWorldMatrix(true, false);
    here.copy(offset).applyMatrix4(anchor.matrixWorld);
    origin.setFromMatrixPosition(group.matrixWorld);
    if (hair) {
      chestToHead.copy(anchor.matrixWorld).invert().multiply(chest.matrixWorld);
      surfaces.hair.prepare(chestToHead);
    }
    if (last === undefined || dt < 0 || dt > .2 || here.distanceTo(previous) > 1.2 + dt*28) {
      if (last !== undefined) reset();
      if (hair) {
        // Place long strands outside the back before measuring any velocity.
        surfaces.hair.system.reset(surfaces.hair.collide);
        surfaces.hair.write();
      }
      previous.copy(here);
      lastOrigin.copy(origin);
      last = time;
      return;
    }
    const ticks = Math.floor((remainder + dt + 1e-9) / secondaryStep);
    if (!ticks) return;
    remainder = Math.max(0,remainder + dt - ticks*secondaryStep);
    last = time;
    velocity.subVectors(here, previous);
    if (Number.isFinite(ridingSpeed)) {
      // Scooter world position is interpolated at render time. Keep the
      // suspension and lean but use simulation speed for forward travel.
      travel.set(0,0,-1).transformDirection(group.matrixWorld);
      velocity.sub(origin).add(lastOrigin).addScaledVector(travel, ridingSpeed*dt);
    }
    velocity.divideScalar(dt);
    previous.copy(here);
    lastOrigin.copy(origin);
    inverse.setFromRotationMatrix(chestToHead.extractRotation(anchor.matrixWorld)).invert();
    surfaces.pouch?.ground(floorHeight,inverse);
    force.subVectors(lastVelocity, velocity).multiplyScalar(measured ? 1/dt : 0).clampLength(0,44);
    force.y -= 9.81;
    force.applyQuaternion(inverse);
    lastVelocity.copy(velocity);
    measured = true;
    // A quiet world-space breeze plus travel through the air. Drag is
    // quadratic, limited for discontinuities in the driving or ragdoll pose.
    wind.set(1.9*Math.sin(time*2.1+origin.z*.13), .32*Math.sin(time*5.1),
      1.2*Math.cos(time*1.7+origin.x*.12)).sub(velocity).clampLength(0,16);
    wind.multiplyScalar(wind.length()).applyQuaternion(inverse);
    for (const item of items) {
      for (let n=0; n<Math.min(4,ticks); n++) item.system.step(force, wind, item.collide);
      item.write();
    }
  }
  function stats() {
    return Object.fromEntries(Object.entries(surfaces).map(([name,item]) => [name,item.system.stats()]));
  }
  return { update, reset, stats };
}
