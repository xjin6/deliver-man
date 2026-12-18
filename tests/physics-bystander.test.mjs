import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createEncounterWorld } from '../encounter-world.js';
import { createCrowd } from '../crowd-collision.js';
import { createPhysicsWorld, PHYSICS_DT as dt } from '../physics/world.js';
import { createBystanderFalls } from '../physics/bystander.js';

async function setup(t) {
  const scene = new Scene(), crowd = createCrowd();
  const street = createEncounterWorld(scene, { crowd, locations: [
    { id: 'r1', type: 'restaurant', name: 'Shop', x: 2, z: 1, approach: { x: 0, z: 1 } },
    { id: 'c1', type: 'customer', name: 'Gate', x: -7, z: 0, approach: { x: 0, z: 1 } },
    { id: 'r2', type: 'restaurant', name: 'Tea', x: -52, z: 82, approach: { x: -1, z: 0 } },
  ] });
  const physics = await createPhysicsWorld({ boxes: street.colliders });
  const falls = createBystanderFalls({ physics, scene, street, crowd });
  const { RAPIER: R, world } = physics;
  const observer = { x: 0, z: 5, speed: 0 };
  let time = 0;
  function step() {
    time += dt;
    crowd.beginFrame();
    street.update(time, dt, observer);
    const contacts = physics.step(crowd.snapshot().filter(({ id }) => !falls.has(id)));
    falls.afterStep(contacts, dt);
    falls.render(1, time);
    return contacts;
  }
  function debris(id, actor) {
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(actor.x, 0.95, actor.z + 1.7).setLinvel(0, 0, -11).setCcdEnabled(true));
    const c = world.createCollider(R.ColliderDesc.cuboid(0.25, 0.32, 0.2).setMass(10), body);
    const unregister = physics.registerProp({ id, body, colliders: [c] });
    return () => {
      unregister();
      world.removeRigidBody(body);
    };
  }
  t.after(() => {
    falls.dispose();
    physics.dispose();
  });
  step();
  return { scene, crowd, street, physics, falls, world, observer, step, debris };
}

test('a measured debris impact transfers a clerk to the solver, then restores conversation in a clear space', async (t) => {
  const { scene, street, crowd, falls, world, step, debris } = await setup(t);
  const clerk = street.get('clerk-r1'), rig = scene.getObjectByName(clerk.id);
  const parent = rig.parent, head = rig.getObjectByName('head');
  const baseline = [world.bodies.len(), world.colliders.len()];
  const remove = debris('debris-panel-1', clerk);
  for (let i = 0; i < 18 && !falls.has(clerk.id); i++) step();
  assert.ok(falls.has(clerk.id) && clerk.fallen);
  assert.equal(falls.stats().last.hazard, 'debris-panel-1');
  assert.ok(falls.stats().last.impulse > 40);
  assert.equal(world.impulseJoints.len(), 16);
  assert.equal(rig.parent, scene);
  remove();
  for (let i = 0; i < 140; i++) {
    street.react(clerk.id, 'talk', 1);
    step();
    assert.equal(street.nearest(clerk, 1, (a) => a.id === clerk.id), null);
  }
  assert.ok(head.getWorldPosition(new Vector3()).y < 0.45);
  const down = { x: clerk.x, z: clerk.z };
  // Reserve the exact landing spot. The NPC must not stand inside the player.
  crowd.set('player', down, { kind: 'person', radius: 0.45 });
  for (let i = 0; i < 48; i++) step();
  assert.equal(falls.has(clerk.id), false);
  assert.equal(rig.parent, parent);
  assert.ok(head.getWorldPosition(new Vector3()).y > 1.4);
  assert.ok(Math.hypot(clerk.x - down.x, clerk.z - down.z) > 0.76);
  assert.equal(street.nearest(clerk, 1)?.id, clerk.id);
  assert.equal(world.impulseJoints.len(), 0);
  crowd.remove('player');
  step();
  assert.deepEqual([world.bodies.len(), world.colliders.len()], baseline);
});

test('a guard and waiting courier fall independently, skip duplicate hits and release every joint on restart', async (t) => {
  const { scene, street, falls, world, step, debris } = await setup(t);
  const guard = street.get('guard-c1'), courier = street.get('rider-market');
  const baseline = world.bodies.len();
  const clean = [debris('wreck-bike', guard), debris('fitting-3', courier)];
  for (let i = 0; i < 45; i++) step();
  assert.deepEqual(new Set(falls.stats().ids), new Set([guard.id, courier.id]));
  assert.equal(world.impulseJoints.len(), 32);
  falls.afterStep([{ a: guard.id, b: 'wreck-bike', x: guard.x, y: 1, z: guard.z, impulse: 200 }], dt);
  assert.equal(falls.stats().count, 2);
  clean.forEach((fn) => fn());
  falls.reset();
  falls.reset();
  step();
  assert.equal(world.bodies.len(), baseline);
  assert.equal(world.impulseJoints.len(), 0);
  assert.equal(falls.stats().count, 0);
  for (const actor of [guard, courier]) {
    assert.equal(scene.getObjectByName(actor.id).parent.name, 'encounter-characters');
    assert.equal(street.nearest(actor, 1)?.id, actor.id);
  }
});

test('light contacts, normal street objects, active speakers and the delivery loop stay under gameplay control', async (t) => {
  const { street, world, observer, step, falls } = await setup(t);
  const clerk = street.get('clerk-r1');
  const hit = { a: clerk.id, b: 'wreck-bike', x: clerk.x, y: 1, z: clerk.z, impulse: 120 };
  falls.afterStep([{ ...hit, impulse: 3 }, { ...hit, b: 'prop-1' }], dt);
  street.update(1, dt, observer, { actorId: clerk.id, phase: 'dialogue' });
  falls.afterStep([hit], dt);
  const loop = street.get('rider-loop');
  observer.x = loop.x;
  observer.z = loop.z;
  assert.equal(street.flagDown(observer)?.id, loop.id);
  step();
  assert.equal(loop.mounted, false);
  falls.afterStep([{ ...hit, a: loop.id, x: loop.x, z: loop.z }], dt);
  assert.equal(falls.stats().count, 0);
  assert.equal(world.impulseJoints.len(), 0);
});
