/** Pure delivery state machine. All time values are seconds on the game clock. */
export function createDispatch({ locations = [], routeDistance, notify, menu = null } = {}) {
  const places = Array.isArray(locations) ? locations : Object.values(locations);
  const byId = new Map(places.map(location => [location.id, location]));
  const restaurants = places.filter(location => location.type === 'restaurant');
  const customers = places.filter(location => location.type === 'customer');
  const state = {
    orders: [], offers: [], messages: [], completed: [], online: true,
    money: 0, delivered: 0, rating: 5, selectedId: null, now: 0,
    get bagCount() { return this.orders.filter(order => order.status === 'delivering').length; },
  };
  let clock = 0;
  let offerSerial = 0;
  let orderSerial = 0;
  let messageSerial = 0;
  let recipeIndex = 0;
  let nextOfferAt = 0;
  let lastDistanceAt = -Infinity;
  let lastRider = null;
  let ratingTotal = 0;
  const events = new Map();

  const recipes = [
    { restaurantId: 'r1', customerId: 'c1', title: 'Hot from the wok: tomato beef noodles', items: [{ name: 'Tomato beef noodles', qty: 1 }, { name: 'Braised egg', qty: 1 }], fee: 8, tip: 2, prepSeconds: 8, deliverySeconds: 180, customerName: 'Ms. Lin', unit: 'Building 3, Entrance 1', note: 'No cilantro, please. Keep the soup level and message me at the main gate. I will come down.' },
    { restaurantId: 'r1', customerId: 'c2', title: 'A second order: scallion oil noodles', items: [{ name: 'Scallion oil noodles', qty: 1 }, { name: 'Iced soy milk', qty: 1 }], fee: 9, tip: 2.5, prepSeconds: 10, deliverySeconds: 210, customerName: 'Mr. Chen', unit: 'Building 2, ground-floor lobby', note: 'One set of utensils, please. You can leave everything on the shelf by the entrance.' },
    { restaurantId: 'r2', customerId: 'c1', title: 'Afternoon break: fresh lemon tea', items: [{ name: 'Freshly shaken lemon tea', qty: 2 }], fee: 7.5, tip: 1.5, prepSeconds: 6, deliverySeconds: 170, customerName: 'Ms. Zhou', unit: 'Building 5, main entrance', note: 'Light ice in both cups. Use the blue shelf by the entry buzzer and let me know when they arrive.' },
    { restaurantId: 'r3', customerId: 'c3', title: 'Fresh from the oven: croissant set', items: [{ name: 'Butter croissant', qty: 2 }, { name: 'Hot latte', qty: 1 }], fee: 11, tip: 3, prepSeconds: 12, deliverySeconds: 220, customerName: 'Mr. Wang', unit: 'Block A, ground-floor reception', note: 'Mind the coffee. The front desk can take it if you give them my name.' },
    { restaurantId: 'r2', customerId: 'c2', title: 'Tea for two: jasmine milk tea', items: [{ name: 'Jasmine milk tea', qty: 1 }, { name: 'Mango pomelo sago', qty: 1 }], fee: 8.5, tip: 2, prepSeconds: 9, deliverySeconds: 160, customerName: 'Ms. Zhao', unit: 'Building 1, east gate', note: 'Less sugar in the milk tea, please. I will meet you at the east gate.' },
    { restaurantId: 'r3', customerId: 'c4', title: 'Something for the family: cranberry rolls', items: [{ name: 'Soft cranberry roll', qty: 2 }, { name: 'Egg tart', qty: 2 }], fee: 10, tip: 2.5, prepSeconds: 7, deliverySeconds: 200, customerName: 'Mr. Wu', unit: 'Building 6, entrance', note: 'These are for the kids. Please keep the bag flat; I will meet you outside.' },
    { restaurantId: 'r1', customerId: 'c4', title: 'A warm dinner: braised beef noodles', items: [{ name: 'Braised beef noodles', qty: 1 }], fee: 10.5, tip: 2, prepSeconds: 11, deliverySeconds: 190, customerName: 'Ms. Sun', unit: 'Courtyard 2, main gate', note: 'Mild spice, please. Head for the main gate and I will come down.' },
  ];

  const success = extra => ({ ok: true, reason: '', ...extra });
  const failure = (code, reason, extra = {}) => ({ ok: false, code, reason, ...extra });
  const roundMoney = value => Math.round(value * 100) / 100;
  function useTime(now) {
    if (Number.isFinite(now)) clock = Math.max(clock, now);
    state.now = clock;
    return clock;
  }
  function positionOf(rider) {
    const point = rider?.position || rider?.player?.position || rider?.player || rider;
    return point && Number.isFinite(point.x) && Number.isFinite(point.z ?? point.y)
      ? { x: point.x, z: point.z ?? point.y } : null;
  }
  function distance(from, to) {
    if (!from || !to) return 0;
    if (typeof routeDistance === 'function') {
      const measured = routeDistance(from, to);
      if (Number.isFinite(measured) && measured >= 0) return measured;
    }
    return Math.hypot(from.x - to.x, (from.z ?? from.y ?? 0) - (to.z ?? to.y ?? 0));
  }
  function message(from, text, now, type = 'system', orderId = null, alert = true) {
    const entry = { id: 'message-' + ++messageSerial, from, text, time: now, read: false, type };
    if (orderId) entry.orderId = orderId;
    state.messages.push(entry);
    if (state.messages.length > 100) state.messages.splice(0, state.messages.length - 100);
    if (alert && typeof notify === 'function') notify(text, { type, message: entry, orderId });
    return entry;
  }
  function once(order, key, action) {
    const flags = events.get(order.id);
    if (!flags || flags.has(key)) return false;
    flags.add(key);
    action();
    return true;
  }
  function selectedOrder() {
    return state.orders.find(order => order.id === state.selectedId) || null;
  }
  function target() {
    const order = selectedOrder();
    return order ? byId.get(order.status === 'delivering' ? order.customerId : order.restaurantId) || null : null;
  }
  function selectNext() {
    const next = state.orders.find(order => order.status === 'delivering') || state.orders[0];
    state.selectedId = next?.id || null;
  }
  function updateDistance(offer) {
    const restaurant = byId.get(offer.restaurantId), customer = byId.get(offer.customerId);
    if (!Number.isFinite(offer.deliveryDistance)) offer.deliveryDistance = Math.round(distance(restaurant, customer));
    offer.pickupDistance = Math.round(lastRider ? distance(lastRider, restaurant) : 0);
    offer.distance = offer.deliveryDistance + offer.pickupDistance;
  }
  function createOffer(now, initial = false) {
    if (!restaurants.length || !customers.length) return null;
    const recipe = recipes[recipeIndex++ % recipes.length];
    const restaurant = byId.get(recipe.restaurantId) || restaurants[0];
    const customer = byId.get(recipe.customerId) || customers[0];
    const offer = {
      ...recipe, id: 'offer-' + ++offerSerial,
      restaurantId: restaurant.id, customerId: customer.id,
      items: recipe.items.map(item => ({ ...item })),
      address: customer.name + ' · ' + recipe.unit,
      expiresAt: now + (initial ? 95 : 65), distance: 0,
    };
    if (menu) {
      const local = menu[restaurant.id][recipeIndex % menu[restaurant.id].length];
      offer.title = restaurant.name + ' · ' + local.dish;
      offer.items = [{ name: local.dish, qty: 1 }, { name: local.side, qty: 1 }];
      offer.note = local.note;
    }
    delete offer.unit;
    updateDistance(offer);
    state.offers.push(offer);
    return offer;
  }
  function refillOffers(now, initial = false) {
    if (!state.online || state.orders.length >= 3) return 0;
    let added = 0;
    while (state.offers.length < 2) {
      if (!createOffer(now, initial)) break;
      added++;
    }
    return added;
  }

  function reset(now = 0) {
    clock = Number.isFinite(now) ? Math.max(0, now) : 0;
    offerSerial = 0; orderSerial = 0; messageSerial = 0; recipeIndex = 0;
    nextOfferAt = clock + 12; lastDistanceAt = -Infinity; lastRider = null; ratingTotal = 0;
    events.clear();
    state.orders.length = 0; state.offers.length = 0;
    state.messages.length = 0; state.completed.length = 0;
    state.online = true; state.money = 0; state.delivered = 0;
    state.rating = 5; state.selectedId = null; state.now = clock;
    refillOffers(clock, true);
    message('Dispatch', 'You are online. Pick an offer to start your shift, or pass on it and wait for another.', clock, 'system', null, false);
    return success({ state });
  }

  function tick(now, rider) {
    const time = useTime(now);
    const point = positionOf(rider);
    if (point) lastRider = point;
    let changed = false;
    const expired = state.offers.filter(offer => time >= offer.expiresAt);
    if (expired.length) {
      state.offers.splice(0, state.offers.length, ...state.offers.filter(offer => time < offer.expiresAt));
      nextOfferAt = Math.min(nextOfferAt, time + 3);
      changed = true;
    }
    if (state.online && time >= nextOfferAt && state.orders.length < 3) {
      const added = refillOffers(time);
      nextOfferAt = time + 12;
      if (added) {
        message('Dispatch', 'New offers are in. See if one fits your route.', time, 'system');
        changed = true;
      }
    }
    if (time - lastDistanceAt >= 1) {
      for (const offer of state.offers) updateDistance(offer);
      lastDistanceAt = time;
    }
    for (const order of state.orders) {
      if (time >= order.readyAt && ['toRestaurant', 'waiting', 'ready'].includes(order.status)) {
        if (order.status === 'waiting') { order.status = 'ready'; changed = true; }
        changed = once(order, 'prepared', () => {
          message(byId.get(order.restaurantId).name, 'Order ' + order.pickupCode + ' is ready. Show your code at the counter.', time, 'merchant', order.id);
        }) || changed;
      }
      if (order.status === 'delivering' && time >= order.pickedAt + 14) {
        changed = once(order, 'enRoute', () => {
          message(order.customerName, 'I see you picked up the food. The address is ' + order.address + '. Please check the delivery note. Ride safe!', time, 'customer', order.id);
        }) || changed;
      }
      if (time >= order.deadline - 30 && time < order.deadline) {
        changed = once(order, 'deadlineSoon', () => {
          message('Dispatch', order.customerName + ' is expecting this delivery in ' + Math.ceil(order.deadline - time) + ' seconds.', time, 'system', order.id);
        }) || changed;
      }
      if (time > order.deadline) {
        changed = once(order, 'late', () => {
          message(order.customerName, 'It is a little late, but I am still here. Take it easy on the way.', time, 'customer', order.id);
        }) || changed;
      }
    }
    return success({ changed, bagCount: state.bagCount });
  }

  function accept(offerId, now) {
    const time = useTime(now);
    if (!state.online) return failure('OFFLINE', 'Go online to accept orders.');
    if (state.orders.length >= 3) return failure('ORDER_LIMIT', 'You already have three active orders. Finish one to take another.');
    const index = state.offers.findIndex(offer => offer.id === offerId);
    if (index < 0) return failure('OFFER_GONE', 'This offer is no longer available.');
    const offer = state.offers[index];
    if (time >= offer.expiresAt) {
      state.offers.splice(index, 1); nextOfferAt = time + 3;
      return failure('OFFER_EXPIRED', 'This offer expired. Check the list for another.');
    }
    const order = {
      ...offer, items: offer.items.map(item => ({ ...item })),
      id: 'order-' + ++orderSerial, offerId: offer.id,
      status: 'toRestaurant', acceptedAt: time, readyAt: time + offer.prepSeconds,
      deadline: time + offer.deliverySeconds, pickedAt: null, completedAt: null,
      pickupCode: String(1000 + (orderSerial * 137) % 9000),
      get stage() { return this.status; },
      set stage(value) { this.status = value; },
    };
    state.offers.splice(index, 1);
    state.orders.push(order); events.set(order.id, new Set());
    state.selectedId = order.id;
    nextOfferAt = time + 5;
    if (state.orders.length >= 3) state.offers.length = 0;
    message('Dispatch', 'Order accepted. Head to ' + byId.get(order.restaurantId).name + ' with pickup code ' + order.pickupCode + '.', time, 'system', order.id);
    message(byId.get(order.restaurantId).name, 'We have your order: ' + order.items.map(item => item.name + ' ×' + item.qty).join(', ') + '. Ready in about ' + order.prepSeconds + ' seconds.', time, 'merchant', order.id, false);
    message(order.customerName, 'You can find me at ' + order.address + '. ' + order.note, time, 'customer', order.id, false);
    return success({ order, target: target() });
  }

  function decline(offerId, now) {
    const time = useTime(now);
    const index = state.offers.findIndex(offer => offer.id === offerId);
    if (index < 0) return failure('OFFER_GONE', 'This offer is no longer on the list.');
    state.offers.splice(index, 1);
    nextOfferAt = time + 4;
    return success({ declinedId: offerId });
  }

  function interact(locationId, now) {
    const time = useTime(now);
    const location = byId.get(locationId);
    if (!location) return failure('UNKNOWN_LOCATION', 'This is not a pickup or drop-off location.');
    const candidates = state.orders.filter(order => order.status === 'delivering'
      ? order.customerId === locationId : order.restaurantId === locationId);
    const order = candidates.find(candidate => candidate.id === state.selectedId) ||
      candidates.find(candidate => candidate.status === 'ready') || candidates[0];
    if (!order) return failure('NO_ORDER', 'You have no pickups or deliveries at this address.');
    state.selectedId = order.id;
    if (order.status === 'toRestaurant') {
      order.status = time >= order.readyAt ? 'ready' : 'waiting';
      if (order.status === 'ready') {
        once(order, 'prepared', () => message(location.name, 'Order ' + order.pickupCode + ' is ready. Check the items and collect your bag.', time, 'merchant', order.id));
        return success({ action: 'ready', order, remaining: 0 });
      }
      once(order, 'arrived', () => message(location.name, 'You are checked in. The kitchen needs ' + Math.ceil(order.readyAt - time) + ' more seconds. We will message you when the kitchen finishes.', time, 'merchant', order.id));
      return success({ action: 'waiting', order, remaining: Math.ceil(order.readyAt - time) });
    }
    if (order.status === 'waiting') {
      if (time < order.readyAt) return failure('PREPARING', 'Still cooking. Give us ' + Math.ceil(order.readyAt - time) + ' more seconds.', { order, remaining: Math.ceil(order.readyAt - time) });
      order.status = 'ready';
      once(order, 'prepared', () => message(location.name, 'Order ' + order.pickupCode + ' is ready. Check the items and collect your bag.', time, 'merchant', order.id));
    }
    if (order.status === 'ready') {
      if (state.bagCount >= 2) return failure('BAG_FULL', 'Your box holds two meals. Deliver one, then come back for this order.', { order });
      order.status = 'delivering'; order.pickedAt = time;
      message('Dispatch', 'Picked up ' + order.title + '. Next stop: ' + order.address + '.', time, 'system', order.id);
      return success({ action: 'pickup', order, target: target(), bagCount: state.bagCount });
    }
    if (order.status === 'delivering') {
      const lateSeconds = Math.max(0, time - order.deadline);
      const actualTip = roundMoney(order.tip * Math.max(0.25, 1 - lateSeconds / 120));
      const earned = roundMoney(order.fee + actualTip);
      const rating = lateSeconds === 0 ? 5 : 4.5;
      Object.assign(order, { status: 'completed', completedAt: time, onTime: lateSeconds === 0, lateSeconds, actualTip, earned, rating });
      state.orders.splice(state.orders.indexOf(order), 1);
      state.completed.push(order);
      if (state.completed.length > 30) state.completed.splice(0, state.completed.length - 30);
      events.delete(order.id);
      state.money = roundMoney(state.money + earned); state.delivered++;
      ratingTotal += rating; state.rating = Math.round(ratingTotal / state.delivered * 100) / 100;
      selectNext(); nextOfferAt = Math.min(nextOfferAt, time + 3);
      message(order.customerName, lateSeconds ? 'Got it, thanks. A little late, but everything arrived in one piece.' : 'Got it! Everything looks great. Five stars from me, thanks!', time, 'customer', order.id, false);
      message('Dispatch', 'Delivery complete. You earned ¥' + earned.toFixed(2) + ' (¥' + order.fee.toFixed(2) + ' fee + ¥' + actualTip.toFixed(2) + ' tip).', time, 'system', order.id);
      return success({ action: 'delivered', order, earned, rating, onTime: order.onTime });
    }
    return failure('INVALID_STAGE', 'This order cannot be handled here at its current stage.');
  }

  function select(orderId) {
    const order = state.orders.find(candidate => candidate.id === orderId);
    if (!order) return failure('ORDER_GONE', 'This order has already been completed or is no longer available.');
    state.selectedId = order.id;
    return success({ order, target: target() });
  }
  function toggleOnline(now) {
    const time = useTime(now);
    state.online = !state.online;
    if (state.online) { refillOffers(time); nextOfferAt = time + 12; }
    else state.offers.length = 0;
    message('Dispatch', state.online ? 'You are online. Choose any offer that suits you.' : 'You are offline. You can still finish the orders you already accepted.', time, 'system');
    return success({ online: state.online });
  }
  function markMessageRead(id) {
    const entry = state.messages.find(candidate => candidate.id === id);
    if (!entry) return failure('MESSAGE_GONE', 'This message is no longer available.');
    entry.read = true;
    return success({ message: entry });
  }

  function recordStreetEvent(outcome) {
    const change = outcome.reputationDelta;
    const standing = change ? ' Neighborhood reputation ' + (change > 0 ? '+' : '') + change + '.' : '';
    return message(outcome.name + ' · ' + outcome.title, outcome.text + standing, useTime(outcome.time), 'street', outcome.orderId, false);
  }

  // Construction has no notifications. The caller explicitly resets after setup.
  return { state, reset, tick, accept, decline, interact, select, selectedOrder, target, toggleOnline, markMessageRead, recordStreetEvent };
}
