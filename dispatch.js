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
    { restaurantId: 'r1', customerId: 'c1', title: '巷口热餐 · 番茄牛肉面', items: [{ name: '番茄牛肉面', qty: 1 }, { name: '卤蛋', qty: 1 }], fee: 8, tip: 2, prepSeconds: 8, deliverySeconds: 180, customerName: '林女士', unit: '3 栋 1 单元门口', note: '不要香菜。汤面请放稳，到小区正门后给我消息，我下来取。' },
    { restaurantId: 'r1', customerId: 'c2', title: '面馆加一单 · 招牌拌面', items: [{ name: '招牌葱油拌面', qty: 1 }, { name: '冰豆浆', qty: 1 }], fee: 9, tip: 2.5, prepSeconds: 10, deliverySeconds: 210, customerName: '陈先生', unit: '2 栋一楼大厅', note: '餐具要一份，放在门口配送架就好，辛苦啦。' },
    { restaurantId: 'r2', customerId: 'c1', title: '清爽下午茶 · 鲜柠檬果茶', items: [{ name: '手打柠檬茶', qty: 2 }], fee: 7.5, tip: 1.5, prepSeconds: 6, deliverySeconds: 170, customerName: '周女士', unit: '5 栋正门', note: '两杯都少冰。门禁旁有蓝色配送架，放好告诉我即可。' },
    { restaurantId: 'r3', customerId: 'c3', title: '刚出炉 · 黄油可颂套餐', items: [{ name: '黄油可颂', qty: 2 }, { name: '热拿铁', qty: 1 }], fee: 11, tip: 3, prepSeconds: 12, deliverySeconds: 220, customerName: '王先生', unit: 'A 座一楼前台', note: '咖啡不要洒。前台有人代收，报一下王先生就可以。' },
    { restaurantId: 'r2', customerId: 'c2', title: '果茶双杯 · 茉莉鲜奶茶', items: [{ name: '茉莉鲜奶茶', qty: 1 }, { name: '杨枝甘露', qty: 1 }], fee: 8.5, tip: 2, prepSeconds: 9, deliverySeconds: 160, customerName: '赵女士', unit: '1 栋东门', note: '奶茶三分糖，东门门口等你，不用上楼。' },
    { restaurantId: 'r3', customerId: 'c4', title: '家庭点心 · 软欧包', items: [{ name: '蔓越莓软欧包', qty: 2 }, { name: '蛋挞', qty: 2 }], fee: 10, tip: 2.5, prepSeconds: 7, deliverySeconds: 200, customerName: '吴先生', unit: '6 号楼门口', note: '小朋友的点心，麻烦把袋子放平，到了我来拿。' },
    { restaurantId: 'r1', customerId: 'c4', title: '暖胃晚餐 · 红烧牛肉面', items: [{ name: '红烧牛肉面', qty: 1 }], fee: 10.5, tip: 2, prepSeconds: 11, deliverySeconds: 190, customerName: '孙女士', unit: '2 号院正门', note: '少辣。导航到正门就好，我会下来取餐。' },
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
    message('小巷调度', '已上线。打开接单页，选一份订单开始；不想接的订单可以直接拒绝。', clock, 'system', null, false);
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
        message('小巷调度', '有新的可选订单，看看是否顺路。', time, 'system');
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
          message(byId.get(order.restaurantId).name, '取餐码 ' + order.pickupCode + ' 的餐已备好，请到店核对后取餐。', time, 'merchant', order.id);
        }) || changed;
      }
      if (order.status === 'delivering' && time >= order.pickedAt + 14) {
        changed = once(order, 'enRoute', () => {
          message(order.customerName, '看到你已经取餐了。地址：' + order.address + '。请按订单备注交付，路上注意安全。', time, 'customer', order.id);
        }) || changed;
      }
      if (time >= order.deadline - 30 && time < order.deadline) {
        changed = once(order, 'deadlineSoon', () => {
          message('小巷调度', order.customerName + '的订单还有 ' + Math.ceil(order.deadline - time) + ' 秒到承诺时间，请合理安排路线。', time, 'system', order.id);
        }) || changed;
      }
      if (time > order.deadline) {
        changed = once(order, 'late', () => {
          message(order.customerName, '这单稍晚了，仍然可以送到。别着急，安全送达最重要。', time, 'customer', order.id);
        }) || changed;
      }
    }
    return success({ changed, bagCount: state.bagCount });
  }

  function accept(offerId, now) {
    const time = useTime(now);
    if (!state.online) return failure('OFFLINE', '你目前已下线，上线后才能接新订单。');
    if (state.orders.length >= 3) return failure('ORDER_LIMIT', '最多同时接 3 单，先完成一单再接。');
    const index = state.offers.findIndex(offer => offer.id === offerId);
    if (index < 0) return failure('OFFER_GONE', '这份订单已经不在可接列表里了。');
    const offer = state.offers[index];
    if (time >= offer.expiresAt) {
      state.offers.splice(index, 1); nextOfferAt = time + 3;
      return failure('OFFER_EXPIRED', '这份订单已过接单时间，看看下一份吧。');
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
    message('小巷调度', '接单成功，先去' + byId.get(order.restaurantId).name + '，取餐码 ' + order.pickupCode + '。', time, 'system', order.id);
    message(byId.get(order.restaurantId).name, '收到订单，预计 ' + order.prepSeconds + ' 秒备好：' + order.items.map(item => item.name + ' ×' + item.qty).join('、') + '。', time, 'merchant', order.id, false);
    message(order.customerName, '我的地址是' + order.address + '。备注：' + order.note, time, 'customer', order.id, false);
    return success({ order, target: target() });
  }

  function decline(offerId, now) {
    const time = useTime(now);
    const index = state.offers.findIndex(offer => offer.id === offerId);
    if (index < 0) return failure('OFFER_GONE', '这份订单已经离开列表了。');
    state.offers.splice(index, 1);
    nextOfferAt = time + 4;
    return success({ declinedId: offerId });
  }

  function interact(locationId, now) {
    const time = useTime(now);
    const location = byId.get(locationId);
    if (!location) return failure('UNKNOWN_LOCATION', '这里不是有效的取送餐点。');
    const candidates = state.orders.filter(order => order.status === 'delivering'
      ? order.customerId === locationId : order.restaurantId === locationId);
    const order = candidates.find(candidate => candidate.id === state.selectedId) ||
      candidates.find(candidate => candidate.status === 'ready') || candidates[0];
    if (!order) return failure('NO_ORDER', '这里没有需要取送的进行中订单。');
    state.selectedId = order.id;
    if (order.status === 'toRestaurant') {
      order.status = time >= order.readyAt ? 'ready' : 'waiting';
      if (order.status === 'ready') {
        once(order, 'prepared', () => message(location.name, '取餐码 ' + order.pickupCode + ' 已备好，请核对餐品后取餐。', time, 'merchant', order.id));
        return success({ action: 'ready', order, remaining: 0 });
      }
      once(order, 'arrived', () => message(location.name, '骑手已到店，餐品还要 ' + Math.ceil(order.readyAt - time) + ' 秒。备好后会通知你。', time, 'merchant', order.id));
      return success({ action: 'waiting', order, remaining: Math.ceil(order.readyAt - time) });
    }
    if (order.status === 'waiting') {
      if (time < order.readyAt) return failure('PREPARING', '商家还在备餐，请稍等 ' + Math.ceil(order.readyAt - time) + ' 秒。', { order, remaining: Math.ceil(order.readyAt - time) });
      order.status = 'ready';
      once(order, 'prepared', () => message(location.name, '取餐码 ' + order.pickupCode + ' 已备好，请核对餐品后取餐。', time, 'merchant', order.id));
    }
    if (order.status === 'ready') {
      if (state.bagCount >= 2) return failure('BAG_FULL', '餐箱最多装 2 份。先送出一份，再回来取这份。', { order });
      order.status = 'delivering'; order.pickedAt = time;
      message('小巷调度', '已核对并取到 ' + order.title + '，下一站：' + order.address + '。', time, 'system', order.id);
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
      message(order.customerName, lateSeconds ? '收到啦，谢谢。稍晚了一点，但餐品已安全送达。' : '收到啦，餐品完好，给你五星好评！谢谢。', time, 'customer', order.id, false);
      message('小巷调度', '送达完成 +' + earned.toFixed(2) + ' 元（配送费 ' + order.fee.toFixed(2) + '，小费 ' + actualTip.toFixed(2) + '）。', time, 'system', order.id);
      return success({ action: 'delivered', order, earned, rating, onTime: order.onTime });
    }
    return failure('INVALID_STAGE', '当前订单状态不能在这里操作。');
  }

  function select(orderId) {
    const order = state.orders.find(candidate => candidate.id === orderId);
    if (!order) return failure('ORDER_GONE', '这份订单已完成或不存在。');
    state.selectedId = order.id;
    return success({ order, target: target() });
  }
  function toggleOnline(now) {
    const time = useTime(now);
    state.online = !state.online;
    if (state.online) { refillOffers(time); nextOfferAt = time + 12; }
    else state.offers.length = 0;
    message('小巷调度', state.online ? '已上线，新的订单可以自由选择。' : '已下线，不再接收新单。进行中的订单仍然可以完成。', time, 'system');
    return success({ online: state.online });
  }
  function markMessageRead(id) {
    const entry = state.messages.find(candidate => candidate.id === id);
    if (!entry) return failure('MESSAGE_GONE', '消息不存在。');
    entry.read = true;
    return success({ message: entry });
  }

  function recordStreetEvent(outcome) {
    const change = outcome.reputationDelta;
    const standing = change ? '街区口碑 ' + (change > 0 ? '+' : '') + change + '。' : '';
    return message(outcome.name + ' · ' + outcome.title, outcome.text + standing, useTime(outcome.time), 'street', outcome.orderId, false);
  }

  // Construction has no notifications. The caller explicitly resets after setup.
  function storyEvent(from,text,time,award=0) {
    if (award>0) state.money=roundMoney(state.money+award);
    return message(from,text,useTime(time),'street',null,false);
  }
  return { state, reset, tick, accept, decline, interact, select, selectedOrder, target, toggleOnline, markMessageRead, recordStreetEvent, storyEvent };
}
