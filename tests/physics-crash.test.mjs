import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Quaternion, Scene, Vector3 } from 'three';
import { createCharacter } from '../character-model.js';
import { createRider } from '../rider3d.js';
import { batchRider } from '../render-quality.js';
import { createCrash } from '../physics/crash.js';
import { createRagdoll } from '../physics/ragdoll.js';
import { scooterMass } from '../physics/scooter.js';
import { createPhysicsWorld, PHYSICS_DT } from '../physics/world.js';

const position = (mesh) => mesh.getWorldPosition(new Vector3());
const rotation = (mesh) => mesh.getWorldQuaternion(new Quaternion());
const counts = (w) => [w.bodies.len(), w.impulseJoints.len(), w.colliders.len()];

async function setup(t, boxes = []) {
  const physics = await createPhysicsWorld({ boxes });
  const scene = new Scene(), rider = createRider();
  batchRider(rider.group);
  scene.add(rider.group);
  const crash = createCrash({ physics, scene, rider });
  t.after(() => {
    crash.dispose();
    physics.dispose();
  });
  return { physics, scene, rider, crash, world: physics.world };
}

test('handoff keeps steering, yaw, suspension and the actual skinned pose, including mid-air recovery', async (t) => {
  const { physics, scene, rider, crash, world } = await setup(t);
  rider.setMounted(false);
  assert.equal(crash.start({ speed: 15 }), false);
  rider.setMounted(true);
  rider.group.position.set(24, 0, -30);
  rider.group.rotation.y = 2.9;
  rider.update(15, 0.2, 1, { lean: 0.12, pitch: 0.05, frontTravel: 0.003, heave: 0.04, wheelSteer: 0.15 });
  const baseline = counts(world);
  const character = rider.group.getObjectByName('character-player');
  const pelvis = character.getObjectByName('root');
  const saddle = character.parent;
  const skeleton = character.getObjectByName('player-skin').skeleton;
  const pose = [...skeleton.bones, rider.group.getObjectByName('front-wheel'), rider.group.getObjectByName('rear-wheel')]
    .map((bone) => ({ bone, point: position(bone), q: rotation(bone) }));
  function unchanged() {
    for (const { bone, point, q } of pose) {
      assert.ok(point.distanceTo(position(bone)) < 1e-5, bone.name);
      assert.ok(q.angleTo(rotation(bone)) < 1e-5, bone.name);
    }
  }
  for (const load of [0, 1, 2]) {
    assert.ok(crash.start({ speed: 16, load, side: -0.5 }));
    assert.equal(crash.start({ speed: 18 }), false);
    assert.equal(character.parent, scene);
    assert.equal(world.bodies.len(), 20);
    assert.equal(world.impulseJoints.len(), 18);
    let mass = 0;
    world.bodies.forEach((body) => { mass += body.mass(); });
    assert.ok(Math.abs(mass - scooterMass(load)) < 0.001);
    crash.render(0.5);
    unchanged();
    const initial = position(pelvis);
    physics.step();
    crash.afterStep(PHYSICS_DT);
    crash.render(0.5);
    assert.ok(position(pelvis).distanceTo(initial.lerp(crash.position, 0.5)) < 1e-5);
    assert.equal(crash.elapsed, PHYSICS_DT);
    crash.reset();
    crash.reset();
    assert.equal(crash.active, false);
    assert.equal(character.parent, saddle);
    assert.deepEqual(rider.group.rotation.toArray(), [0, 2.9, 0, 'XYZ']);
    assert.deepEqual(counts(world), baseline);
    unchanged();
  }
});

test('boost-speed impact overturns a free chassis with spinning wheels and separates the rider before rest', async (t) => {
  const { physics, rider, crash } = await setup(t);
  rider.update(23, 0, 1);
  const character = rider.group.getObjectByName('character-player');
  const wheel = rider.group.getObjectByName('rear-wheel');
  const spin = wheel.quaternion.clone();
  const limbNames = ['head', 'wrist.L', 'wrist.R', 'foot.L', 'foot.R'];
  const extremities = limbNames.map((name) => character.getObjectByName(name));
  const limbs = extremities.map((bone) => bone.position.length());
  const impacts = new Set();
  let separation = 0, rotation = 0;
  assert.ok(crash.start({ speed: 23 }));
  for (let i = 0; i < 280; i++) {
    for (const { a, b, impulse } of physics.step()) {
      if (impulse > 0 && (a === 'world' || b === 'world')) impacts.add(a === 'world' ? b : a);
    }
    crash.afterStep();
    crash.render();
    separation = Math.max(separation, crash.position.distanceTo(crash.bikePosition));
    rotation = Math.max(rotation, wheel.quaternion.angleTo(spin));
    extremities.forEach((bone, index) => {
      const p = position(bone);
      assert.ok(p.y > -0.045, bone.name);
      assert.ok(Math.abs(p.distanceTo(position(bone.parent)) - limbs[index]) < 1e-5, bone.name);
    });
  }
  const stats = crash.stats();
  assert.ok(stats.maxTilt > 2, 'the bike crossed the horizontal plane');
  assert.ok(rotation > 2 && separation > 1.5);
  assert.equal(stats.ragdollBodies, 17);
  assert.equal(stats.ragdollJoints, 16);
  assert.equal(stats.wheelBodies, 2);
  assert.ok(impacts.has('wreck-bike') && impacts.has('wreck-rider'));
  assert.ok(stats.grounded && stats.position.y < 0.55);
  assert.ok(stats.riderSpeed < 0.4 && stats.bikeSpeed < 0.4);
});

test('continuous collision detection keeps the rider and scooter on the near side of a thin wall', async (t) => {
  const wall = { minX: -45, maxX: 45, minZ: -1.16, maxZ: -1.07, height: 5 };
  const { physics, rider, crash, world } = await setup(t, [wall]);
  const head = rider.group.getObjectByName('head');
  rider.update(23, 0, 1);
  assert.ok(crash.start({ speed: 23 }));
  for (let i = 0; i < 180; i++) {
    physics.step();
    crash.afterStep();
    crash.render();
    world.bodies.forEach((body) => {
      const p = body.worldCom();
      assert.ok(Number.isFinite(p.x + p.y + p.z));
      assert.ok(p.z > wall.minZ && p.y > -0.06);
    });
    assert.ok(position(head).z > wall.minZ);
  }
  assert.ok(crash.stats().maxTilt > 1.35);
});

test('a standing guard falls with physical knee and elbow stops and returns to the same nested rig', async (t) => {
  const physics = await createPhysicsWorld(), scene = new Scene(), parent = new Group();
  t.after(physics.dispose);
  scene.add(parent);
  parent.rotation.y = -1.36;
  parent.position.set(8, 0, 17);
  const guard = createCharacter({ role: 'guard', variant: 2 });
  parent.add(guard.group);
  guard.update(1, { motion: 'talk' });
  const baseline = counts(physics.world);
  const head = guard.group.getObjectByName('head'), before = position(head);
  const doll = createRagdoll({
    physics, scene, group: guard.group, id: 'guard',
    velocity: { x: 1, y: 1, z: 4 }, angularVelocity: { x: -2, y: -1, z: 0.1 },
  });
  const hinges = doll.parts.filter(({ joint }) => joint?.limitsEnabled?.());
  assert.equal(hinges.length, 4);
  assert.ok(hinges.every(({ joint }) => joint.limitsMin() < 0 && joint.limitsMax() > 0));
  for (let i = 0; i < 240; i++) {
    physics.step();
    doll.afterStep();
    doll.render();
    for (const { bone, body } of doll.parts) {
      const center = new Vector3().copy(body.translation());
      assert.ok(position(bone).distanceTo(center) < 0.075, bone.name);
    }
  }
  assert.ok(doll.grounded && position(head).y < 0.5);
  doll.dispose();
  doll.dispose();
  assert.equal(guard.group.parent, parent);
  assert.ok(position(head).distanceTo(before) < 1e-5);
  assert.deepEqual(counts(physics.world), baseline);
});
