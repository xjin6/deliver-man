import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncounters } from '../encounters.js';
import { createDispatch } from '../dispatch.js';

const clerk = { id: 'clerk-r1', name: 'Zhou', role: 'clerk', locationId: 'r1', placeName: 'Alley Noodles' };
const guard = { id: 'guard-c1', name: 'Zheng', role: 'guard', locationId: 'c1', placeName: 'Wutong Residence' };
const courier = { id: 'rider-bay', name: 'Hai', role: 'courier', placeName: 'East Bay' };
const locations = [
  { id: 'r1', name: 'Alley Noodles', type: 'restaurant', x: 0, z: 0 },
  { id: 'c1', name: 'Wutong Residence', type: 'customer', x: 0, z: 50 },
];

test('store and gate encounters follow a real order and leave pickup and payment to dispatch', () => {
  const street = createEncounters(), dispatch = createDispatch({ locations });
  dispatch.reset();
  const { order } = dispatch.accept(dispatch.state.offers[0].id, 1);
  const delivery = { order, automatic: true };
  assert.equal(street.available(guard, 1, delivery), false);
  dispatch.interact('r1', 10);
  assert.equal(order.status, 'ready');
  assert.equal(street.start(clerk, 10, delivery).ok, true);
  assert.ok(street.state.active.choices[0].label.includes(order.pickupCode));
  assert.equal(street.state.active.orderId, order.id);
  assert.equal(street.choose('talk', 11).outcome.reputationDelta, 1);
  assert.equal(street.available(clerk, 300, delivery), false);
  assert.equal(dispatch.state.bagCount, 0);
  assert.equal(dispatch.interact('r1', 12).action, 'pickup');
  assert.equal(street.available(clerk, 300, delivery), false);
  assert.equal(street.start(guard, 30, delivery).ok, true);
  assert.ok(street.state.active.choices[0].label.includes(order.customerName));
  assert.equal(street.choose('leave', 31).outcome.kind, 'leave');
  assert.equal(dispatch.interact('c1', 32).action, 'delivered');
  assert.equal(dispatch.state.delivered, 1);
  assert.ok(dispatch.state.money > 0);
  assert.equal(street.available(guard, 300, delivery), false);
});

test('a courier encounter can be walked away from with no work or reputational penalty', () => {
  const street = createEncounters();
  street.start(courier, 0);
  const firstStory = street.state.active.title;
  assert.equal(street.start(guard, 1).ok, false);
  assert.equal(street.choose('push', 1).ok, false);
  assert.equal(street.choose('leave', 2).outcome.reputationDelta, 0);
  assert.equal(street.state.active, null);
  assert.equal(street.available(courier, 10), false);
  assert.equal(street.available(guard, 10), true);
  street.start(courier, 40);
  assert.notEqual(street.state.active.title, firstStory);
});

test('a fight accepts opposing inputs, resolves within five exchanges and applies its consequence once', () => {
  for (const win of [true, false]) {
    const street = createEncounters();
    street.start(courier, 1);
    street.choose('clash', 2);
    assert.equal(street.state.active.phase, 'clash');
    let result;
    for (let i = 0; i < 5 && street.state.active; i++) {
      const needsBrace = street.state.active.cue === 'They press forward';
      result = street.choose(needsBrace === win ? 'brace' : 'push', 3 + i);
    }
    assert.equal(result.outcome.title, win ? 'They back away' : 'Forced back');
    assert.equal(street.state.reputation, -2);
    assert.equal(street.relation(courier.id), -2);
    assert.equal(street.choose('push', 8).ok, false);
    assert.equal(street.state.history.length, 1);
    street.start(guard, 9);
    assert.match(street.state.active.line, /heard about that scuffle/);
  }
});

test('a fight can end by leaving or timing out even if no key is pressed', () => {
  for (const exit of ['leave', 'wait', 'late input']) {
    const street = createEncounters();
    street.start(guard, 1);
    street.choose('clash', 2);
    assert.equal(street.tick(3).outcome, undefined);
    const result = exit === 'wait' ? street.tick(20) : street.choose(exit === 'leave' ? 'leave' : 'push', exit === 'leave' ? 3 : 20);
    assert.equal(result.outcome.kind, 'clash');
    assert.equal(street.state.reputation, -1);
    assert.equal(street.state.active, null);
    assert.equal(street.tick(21).outcome, undefined);
  }
});

test('staff remember a previous fight and an untrusted courier has to verify a new order', () => {
  const street = createEncounters();
  street.start(clerk, 0);
  street.choose('clash', 1);
  street.choose('leave', 2);
  const order = { id: 'new-order', status: 'ready', restaurantId: 'r1', pickupCode: '2580' };
  street.start(clerk, 130, { order, automatic: true });
  assert.match(street.state.active.line, /what happened last time/);
  assert.equal(street.choose('talk', 131).outcome, undefined);
  assert.equal(street.choose('confirm', 132).outcome.kind, 'peace');
  assert.equal(street.relation(clerk.id), 0);
});

test('trusted contacts waive delivery checks and can still be visited in free roam', () => {
  const street = createEncounters();
  const order = { id: 'new-order', status: 'delivering', customerId: 'c1', customerName: 'Ms. Lin' };
  for (const t of [0, 100]) {
    street.start(guard, t);
    street.choose('talk', t + 1);
  }
  assert.equal(street.relation(guard.id), 2);
  assert.equal(street.available(guard, 200, { order, automatic: true }), false);
  assert.equal(street.start(guard, 200, { order }).ok, true);
  assert.equal(street.state.active.relationship, 'Trusted');
  street.reset();
  assert.equal(street.state.active, null);
  assert.equal(street.state.reputation, 0);
  assert.equal(street.state.history.length, 0);
  assert.equal(street.available(guard, 0, { order, automatic: true }), true);
});

test('a near miss gets a role-specific complaint and apology without claiming a delivery handoff', () => {
  const street = createEncounters(), stories = new Set();
  for (const actor of [courier, guard, clerk]) {
    const order = { id: 'ongoing', status: 'ready', restaurantId: 'r1', pickupCode: '2580' };
    assert.ok(street.start(actor, 10, { order, incident: 'nearMiss' }).ok);
    const a = street.state.active;
    stories.add(a.title);
    assert.equal(a.orderId, null);
    assert.match(a.choices[0].label, /Apologize/);
    assert.deepEqual(a.choices.map(choice => choice.id), ['talk', 'clash', 'leave']);
    assert.equal(street.choose('talk', 12).outcome.kind, 'peace');
    assert.equal(street.available(actor, 13, { incident: 'nearMiss' }), false);
  }
  assert.equal(stories.size, 3);
  assert.ok(street.available(clerk, 100, { order: { id: 'ongoing', status: 'ready', restaurantId: 'r1' }, automatic: true }));
});
