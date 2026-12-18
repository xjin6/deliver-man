import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { createCharacter } from '../character-model.js';
import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';
import { createParticleSystem } from '../physics/secondary-constraints.js';

const positions = (actor, name) => actor.group.getObjectByName(name).geometry.attributes.position;
function excursion(a, b, filter = () => true) {
  const x = new Vector3(), y = new Vector3();
  let max = 0;
  for (let i=0; i<a.count; i++) {
    x.fromBufferAttribute(a,i);
    y.fromBufferAttribute(b,i);
    if (filter(y)) max = Math.max(max, x.distanceTo(y));
  }
  return max;
}

test('the actual batched scooter deforms the vest hem with speed and leaves shoulders attached', () => {
  const rider = createRider();
  batchRider(rider.group);
  const vest = positions(rider,'player-rain-vest'), rest = vest.clone();
  for (let frame=0; frame<70; frame++) rider.update(17,0,frame/60);
  assert.ok(excursion(vest,rest,p => p.y<.97 && p.z>0) > .015);
  assert.equal(excursion(vest,rest,p => p.y>1.12),0);
  for (let i=0; i<vest.count; i++) {
    const gap = (vest.getZ(i)-rest.getZ(i))*Math.sign(rest.getZ(i));
    assert.ok(gap >= -.00101 && gap <= .02601);
  }
  for (let frame=70; frame<140; frame++) rider.update(0,0,frame/60);
  assert.ok(excursion(vest,rest) < .011);
});

test('walking and running change the fabric, with no writes to other actors or upper panels', () => {
  const active = createCharacter({role:'player'}), other = createCharacter({role:'player'});
  const vest = positions(active,'player-rain-vest'), untouched = positions(other,'player-rain-vest');
  const rest = untouched.clone();
  let travel = 0;
  for (let frame=0; frame<105; frame++) {
    const speed = frame<50 ? 1.55 : 3.9;
    active.group.position.z -= speed/60;
    active.update(frame/60,{motion:'walk',speed});
    if (frame%10===0) travel = Math.max(travel,excursion(vest,rest));
  }
  assert.ok(travel > .01 && travel < .03);
  assert.equal(excursion(vest,rest,p=>p.y>=1.12),0);
  assert.deepEqual(untouched.array,rest.array);
  assert.equal(createCharacter({role:'guard'}).secondaryMotion,null);
});

test('turning the head swings the existing ponytail independently of the scalp, then settles', () => {
  const turning = createCharacter({role:'clerk'}), still = createCharacter({role:'clerk'});
  const hair = positions(turning,'clerk-hair'), baseline = positions(still,'clerk-hair');
  const rest = hair.clone();
  for (let i=0; i<=105; i++) {
    if (i>=30 && i<50) turning.group.rotation.y += i<40 ? .125 : -.125;
    turning.update(i/60,{motion:'talk'});
    still.update(i/60,{motion:'talk'});
    if (i===29) assert.deepEqual(hair.array,baseline.array);
    if (i===50) {
      // The two skeletons have the same heading again. Only inertia differs.
      assert.ok(excursion(hair,baseline,p=>p.y<1.35) > .055);
      assert.equal(excursion(hair,rest,p=>p.y>1.52),0);
    }
  }
  assert.ok(excursion(hair,baseline) < .015);
  assert.equal(turning.secondaryMotion.stats().hair.particles,30);
});

test('the posed ponytail clears the upper back at spawn and through a brisk turn', () => {
  const actor = createCharacter({role:'clerk'});
  const hair = actor.group.getObjectByName('clerk-hair');
  const chest = actor.group.getObjectByName('spine01');
  const transform = new Matrix4(), p = new Vector3();
  const original = hair.geometry.attributes.position.clone();
  let samples = 0;
  for (let i=0; i<72; i++) {
    actor.group.rotation.y = .7*Math.sin(i*.065);
    actor.group.position.z -= .03;
    actor.update(i/60,{motion:'walk',speed:1.8});
    if (i%6) continue;
    actor.group.updateMatrixWorld(true);
    transform.copy(chest.matrixWorld).invert().multiply(hair.matrixWorld);
    for (let k=0; k<original.count; k+=3) {
      if (original.getY(k)>1.40 || original.getZ(k)<.055) continue;
      hair.getVertexPosition(k,p).applyMatrix4(transform);
      if (p.y>.105) continue;
      samples++;
      assert.ok(p.z>.089, 'hair entered the shirt in the chest frame');
    }
  }
  assert.ok(samples>500);
});

test('pouch lattice deforms under braking and external bone motion while retaining its contents', () => {
  const rider = createRider();
  batchRider(rider.group);
  const pouch = positions(rider,'player-soft-pouch');
  const rest = pouch.clone(), waist = rider.group.getObjectByName('spine03');
  let error = 0, inMotion;
  for (let i=0; i<120; i++) {
    if (i<90) rider.update(i<70 ? 17 : 0,0,i/60,{lean:.4*Math.sin(i/21),impact:i===70 ? 1 : 0});
    else {
      // During a fall the skeleton is driven by the joint solver.
      waist.rotation.z += .09;
      const rotation = waist.quaternion.clone();
      rider.secondaryMotion.update(i/60);
      assert.ok(rotation.equals(waist.quaternion));
    }
    const stats = rider.secondaryMotion.stats().pouch;
    assert.equal(stats.cells,36);
    error = Math.max(error,Math.abs(1-stats.volume/stats.restVolume));
    if (i===69) inMotion = pouch.clone();
    if (i===72) assert.ok(excursion(pouch,inMotion) > .003);
  }
  assert.ok(error < .02);
  assert.ok(excursion(pouch,rest) > .006);
  assert.ok(excursion(pouch,rest,p=>p.y>.012 && p.z<-.039) < 1e-7);
});

test('volume projection restores a compressed cell with a fixed base', () => {
  const system = createParticleSystem({damping:6,stiffness:0,drag:0,iterations:5});
  const a = system.point(0,0,0,true), b = system.point(1,0,0,true), c = system.point(0,1,0,true);
  const d = system.point(0,0,1);
  system.tetrahedron(a,b,c,d);
  d.p.z = d.previous.z = .46;
  const zero = new Vector3();
  system.step(zero,zero,()=>{});
  assert.ok(Math.abs(d.p.z-1)<.00001);
  assert.ok(a.p.equals(a.rest) && b.p.equals(b.rest) && c.p.equals(c.rest));
});

test('a supine rider compresses the pocket against the road and it springs back when lifted', () => {
  const actor = createCharacter({role:'player'});
  actor.group.getObjectByName('root').quaternion.identity();
  const waist = actor.group.getObjectByName('spine03');
  const pouch = waist.getObjectByName('player-soft-pouch');
  const vertex = new Vector3();
  waist.quaternion.identity();
  actor.group.rotation.x = Math.PI/2;
  const waistY = waist.getWorldPosition(vertex).y;
  actor.secondaryMotion.reset();
  for (let i=0; i<=85; i++) {
    // Press the outside pocket a centimetre into the contact plane, then
    // lift it clear. No rigid body or authored animation drives its shape.
    actor.group.position.y = .220-waistY-Math.max(0,Math.min(i,17,54-i))*.001;
    actor.secondaryMotion.update(i/60,undefined,0);
    actor.group.updateMatrixWorld(true);
    const stats = actor.secondaryMotion.stats().pouch;
    if (i===30) assert.ok(stats.excursion>.010);
    if (i===85) {
      // The filled pack still sags under gravity after leaving the road.
      assert.ok(stats.excursion<.008);
      assert.ok(Math.abs(stats.volume/stats.restVolume-1)<.001);
    }
    assert.ok(Math.abs(stats.volume/stats.restVolume-1)<.065);
    const position = pouch.geometry.attributes.position;
    for (let j=0; j<position.count; j++) {
      vertex.fromBufferAttribute(position,j).applyMatrix4(pouch.matrixWorld);
      assert.ok(vertex.y>=-.0001);
    }
  }
});

test('paused time, remounts, teleports and long frames cannot store launch energy', () => {
  const actor = createCharacter({role:'player',seated:true});
  const vest = positions(actor,'player-rain-vest'), rest = vest.clone();
  for (let i=0; i<=60; i++) actor.update(i/60,{speed:21});
  const moving = vest.clone();
  assert.ok(excursion(moving,rest) > .015);
  for (let i=0; i<20; i++) actor.secondaryMotion.update(1,0);
  assert.deepEqual(vest.array,moving.array);
  actor.secondaryMotion.update(99,0);
  assert.deepEqual(vest.array,rest.array);
  actor.secondaryMotion.update(99.02,17);
  actor.group.position.x += 34;
  actor.secondaryMotion.update(99.04,17);
  assert.deepEqual(vest.array,rest.array);
  actor.secondaryMotion.update(99.06,17);
  actor.secondaryMotion.update(0,0);
  assert.deepEqual(vest.array,rest.array);
  actor.secondaryMotion.reset();
  assert.equal(actor.secondaryMotion.stats().pouch.excursion,0);
});
