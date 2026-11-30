import test from 'node:test';
import assert from 'node:assert/strict';
import { createDispatch } from '../dispatch.js';

const locations = [
  { id: 'r1', name: 'Alley Noodles', type: 'restaurant', x: 0, z: 0 },
  { id: 'r2', name: 'Fruit Tea Shop', type: 'restaurant', x: -60, z: 60 },
  { id: 'r3', name: 'Corner Bakery', type: 'restaurant', x: 120, z: -120 },
  { id: 'c1', name: 'Wutong Residence', type: 'customer', x: 0, z: -120 },
  { id: 'c2', name: 'Riverside Apartments', type: 'customer', x: 60, z: 60 },
  { id: 'c3', name: 'Starlight Tower', type: 'customer', x: -120, z: -180 },
  { id: 'c4', name: 'South Garden', type: 'customer', x: 120, z: 120 },
];
const rider = { x: -5.1, z: 0 };

function setup(now = 0) {
  const alerts = [];
  const dispatch = createDispatch({
    locations,
    routeDistance: (from, to) => Math.abs(from.x - to.x) + Math.abs(from.z - to.z),
    notify: (text, meta) => alerts.push({ text, ...meta }),
  });
  dispatch.reset(now);
  return { dispatch, state: dispatch.state, alerts };
}
function acceptFirst(dispatch, now) {
  const result = dispatch.accept(dispatch.state.offers[0].id, now);
  assert.equal(result.ok, true);
  return result.order;
}
function takeReadyOrder(dispatch, order, now) {
  assert.equal(dispatch.select(order.id).ok, true);
  const arrival = dispatch.interact(order.restaurantId, now);
  assert.equal(arrival.ok, true);
  assert.equal(arrival.action, 'ready');
  const pickup = dispatch.interact(order.restaurantId, now);
  assert.equal(pickup.ok, true);
  assert.equal(pickup.action, 'pickup');
  return pickup;
}

test('reset starts online with two optional orders, and acceptance starts the promise clock', () => {
  const { dispatch, state, alerts } = setup(20);
  assert.equal(state.orders.length, 0);
  assert.equal(state.offers.length, 2);
  assert.equal(state.online, true);
  assert.equal(alerts.length, 0);
  const offer = state.offers[0];
  assert.equal(offer.restaurantId, 'r1');
  assert.equal(offer.customerId, 'c1');
  assert.ok(offer.expiresAt - 20 >= 60);
  assert.ok(offer.items.every(item => item.name && item.qty > 0));
  assert.ok(offer.address.includes('Wutong Residence'));
  const accepted = dispatch.accept(offer.id, 45);
  assert.equal(accepted.ok, true);
  const order = accepted.order;
  assert.equal(order.acceptedAt, 45);
  assert.equal(order.readyAt, 45 + offer.prepSeconds);
  assert.equal(order.deadline, 45 + offer.deliverySeconds);
  assert.equal(order.status, 'toRestaurant');
  assert.equal(order.stage, 'toRestaurant');
  assert.match(order.pickupCode, /^\d{4}$/);
  assert.equal(state.selectedId, order.id);
  assert.equal(dispatch.selectedOrder(), order);
  assert.equal(dispatch.target().id, 'r1');
  assert.equal(dispatch.accept(offer.id, 45).ok, false);
  assert.equal(state.orders.length, 1);
});

test('early arrival waits, preparation notifies once, and pickup changes the actual target', () => {
  const { dispatch, state } = setup();
  const order = acceptFirst(dispatch, 0);
  const arrived = dispatch.interact('r1', 1);
  assert.equal(arrived.action, 'waiting');
  assert.equal(order.status, 'waiting');
  assert.equal(state.bagCount, 0);
  assert.equal(dispatch.interact('r1', 2).code, 'PREPARING');
  assert.equal(dispatch.interact('c1', 2).code, 'NO_ORDER');
  dispatch.tick(order.readyAt, rider);
  assert.equal(order.status, 'ready');
  const prepared = state.messages.filter(entry => entry.type === 'merchant' && entry.text.includes('is ready'));
  assert.equal(prepared.length, 1);
  for (let i = 0; i < 20; i++) dispatch.tick(order.readyAt + i / 100, rider);
  assert.equal(state.messages.filter(entry => entry.type === 'merchant' && entry.text.includes('is ready')).length, 1);
  const picked = dispatch.interact('r1', order.readyAt + 1);
  assert.equal(picked.action, 'pickup');
  assert.equal(state.bagCount, 1);
  assert.equal(order.status, 'delivering');
  assert.equal(dispatch.target().id, 'c1');
  dispatch.tick(order.pickedAt + 14, rider);
  const count = state.messages.length;
  dispatch.tick(order.pickedAt + 15, rider);
  dispatch.tick(order.pickedAt + 16, rider);
  assert.equal(state.messages.length, count);
  assert.equal(state.messages.filter(entry => entry.type === 'customer' && entry.text.includes('picked up the food')).length, 1);
});

test('three accepted orders fit the task list but only two meals fit the bag', () => {
  const { dispatch, state } = setup();
  const first = acceptFirst(dispatch, 0);
  const second = acceptFirst(dispatch, 0);
  dispatch.tick(5, rider);
  assert.equal(state.offers.length, 2);
  const forbiddenFourthId = state.offers[1].id;
  const third = acceptFirst(dispatch, 5);
  assert.equal(state.orders.length, 3);
  assert.equal(dispatch.accept(forbiddenFourthId, 5).code, 'ORDER_LIMIT');
  takeReadyOrder(dispatch, first, 20);
  takeReadyOrder(dispatch, second, 20);
  dispatch.select(third.id);
  assert.equal(dispatch.interact(third.restaurantId, 20).action, 'ready');
  const full = dispatch.interact(third.restaurantId, 20);
  assert.equal(full.code, 'BAG_FULL');
  assert.equal(state.bagCount, 2);
  assert.equal(third.status, 'ready');
  dispatch.select(first.id);
  assert.equal(dispatch.interact(first.customerId, 22).action, 'delivered');
  assert.equal(state.bagCount, 1);
  dispatch.select(third.id);
  assert.equal(dispatch.interact(third.restaurantId, 23).action, 'pickup');
  assert.equal(state.bagCount, 2);
});

test('delivery is settled exactly once and kept in history', () => {
  const { dispatch, state } = setup();
  const order = acceptFirst(dispatch, 0);
  takeReadyOrder(dispatch, order, 10);
  const result = dispatch.interact('c1', 40);
  assert.equal(result.action, 'delivered');
  assert.equal(result.earned, order.fee + order.tip);
  assert.equal(state.money, result.earned);
  assert.equal(state.delivered, 1);
  assert.equal(state.rating, 5);
  assert.equal(state.completed[0], order);
  assert.equal(order.status, 'completed');
  assert.equal(order.completedAt, 40);
  assert.equal(state.orders.length, 0);
  assert.equal(state.bagCount, 0);
  assert.equal(dispatch.target(), null);
  const messageCount = state.messages.filter(entry => entry.orderId === order.id).length;
  assert.equal(dispatch.interact('c1', 41).code, 'NO_ORDER');
  dispatch.tick(42, rider);
  assert.equal(state.money, result.earned);
  assert.equal(state.delivered, 1);
  assert.equal(state.completed.length, 1);
  assert.equal(state.messages.filter(entry => entry.orderId === order.id).length, messageCount);
});

test('a late meal remains deliverable, with the full fee and a smaller tip', () => {
  const { dispatch, state } = setup();
  const order = acceptFirst(dispatch, 0);
  takeReadyOrder(dispatch, order, 12);
  const lateTime = order.deadline + 30;
  dispatch.tick(lateTime, rider);
  assert.equal(order.status, 'delivering');
  const result = dispatch.interact(order.customerId, lateTime);
  assert.equal(result.ok, true);
  assert.equal(result.onTime, false);
  assert.equal(order.lateSeconds, 30);
  assert.ok(order.actualTip < order.tip && order.actualTip > 0);
  assert.equal(result.earned, order.fee + order.actualTip);
  assert.equal(state.rating, 4.5);
});

test('going offline stops new offers while active meals can still be delivered', () => {
  const { dispatch, state } = setup();
  const order = acceptFirst(dispatch, 0);
  const otherId = state.offers[0].id;
  assert.equal(dispatch.toggleOnline(1).online, false);
  assert.equal(state.offers.length, 0);
  assert.equal(dispatch.accept(otherId, 1).code, 'OFFLINE');
  takeReadyOrder(dispatch, order, 12);
  dispatch.tick(100, rider);
  assert.equal(state.offers.length, 0);
  assert.equal(dispatch.interact(order.customerId, 101).action, 'delivered');
  dispatch.tick(150, rider);
  assert.equal(state.offers.length, 0);
  assert.equal(state.delivered, 1);
  assert.equal(dispatch.toggleOnline(151).online, true);
  assert.equal(state.offers.length, 2);
});

test('expired offers cannot be accepted; declining an offer has no rating or income penalty', () => {
  const { dispatch, state } = setup();
  const first = state.offers[0];
  assert.equal(dispatch.accept(first.id, first.expiresAt).code, 'OFFER_EXPIRED');
  assert.equal(state.orders.length, 0);
  assert.equal(state.money, 0);
  assert.equal(state.rating, 5);
  const otherId = state.offers[0].id;
  assert.equal(dispatch.decline(otherId, first.expiresAt).ok, true);
  assert.equal(state.offers.length, 0);
  dispatch.tick(first.expiresAt + 3, rider);
  assert.equal(state.offers.length, 0);
  dispatch.tick(first.expiresAt + 4, rider);
  assert.equal(state.offers.length, 2);
  assert.equal(state.delivered, 0);
  assert.equal(state.money, 0);
  assert.equal(state.rating, 5);
});

test('reset clears gameplay and one-shot flags, and messages can be marked read', () => {
  const { dispatch, state } = setup();
  const first = acceptFirst(dispatch, 0);
  dispatch.interact('r1', 1);
  dispatch.tick(first.readyAt, rider);
  const prepared = state.messages.find(entry => entry.type === 'merchant' && entry.text.includes('is ready'));
  assert.equal(dispatch.markMessageRead(prepared.id).ok, true);
  assert.equal(prepared.read, true);
  const ordersArray = state.orders;
  dispatch.reset(100);
  assert.equal(dispatch.state, state);
  assert.equal(state.orders, ordersArray);
  assert.equal(state.orders.length, 0);
  assert.equal(state.completed.length, 0);
  assert.equal(state.money, 0);
  assert.equal(state.delivered, 0);
  assert.equal(state.bagCount, 0);
  assert.equal(state.selectedId, null);
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].read, false);
  assert.equal(state.now, 100);
  const next = acceptFirst(dispatch, 100);
  dispatch.interact('r1', 101);
  dispatch.tick(next.readyAt, rider);
  dispatch.tick(next.readyAt + 1, rider);
  assert.equal(state.messages.filter(entry => entry.type === 'merchant' && entry.text.includes('is ready')).length, 1);
});

test('merchant-to-customer route distances are cached while pickup distances follow the rider', () => {
  const calls = [];
  const dispatch = createDispatch({ locations, routeDistance: (from, to) => {
    calls.push({ from: from.id, to: to.id });
    return Math.abs(from.x - to.x) + Math.abs(from.z - to.z);
  } });
  dispatch.reset(0);
  dispatch.tick(0, { x: -5, z: 0 });
  assert.equal(dispatch.state.offers[0].pickupDistance, 5);
  dispatch.tick(1, { x: -25, z: 0 });
  assert.equal(dispatch.state.offers[0].pickupDistance, 25);
  assert.equal(calls.filter(call => call.from?.startsWith('r') && call.to?.startsWith('c')).length, 2);
});
