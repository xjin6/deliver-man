import { districtBase, mapProjection } from './real-maps/cartography.js';
import { createPhoneApps } from './phone-audio/ui.js';

const TAB_IDS = ['offers', 'deliveries', 'map', 'messages'];
const STATUS = {
  toRestaurant: 'Go to pickup', waiting: 'Preparing', ready: 'Ready for pickup',
  delivering: 'Delivering', completed: 'Complete',
};
const ACTION_LABEL = {
  toRestaurant: 'Check in', waiting: 'Check progress', ready: 'Collect meal',
  delivering: 'Hand over meal', completed: 'Complete',
};
const ICONS = {
  offers: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
  deliveries: '<path d="M5 8h14l1 12H4L5 8zM9 8V5a3 3 0 0 1 6 0v3"/>',
  map: '<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5zM9 3v16M15 5v16"/>',
  messages: '<path d="M4 4h16v12H9l-5 4V4zM8 8h8M8 12h5"/>',
};

function putText(element, value) {
  const text = value == null ? '' : String(value);
  if (element.textContent !== text) element.textContent = text;
}
function duration(value) {
  const seconds = Math.max(0, Math.ceil(Number(value) || 0));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}
function distance(value) {
  const meters = Math.max(0, Number(value) || 0);
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}
function amount(value) { return (Number(value) || 0).toFixed(2); }
function itemText(items, fallback) {
  if (Array.isArray(items)) return items.map(item => typeof item === 'string' ? item : `${item.name || item.title || 'meal'}${item.quantity || item.qty ? ` ×${item.quantity || item.qty}` : ''}`).join(', ');
  return typeof items === 'string' ? items : fallback || 'Restaurant meal';
}
function mapPoint(point) {
  if (Array.isArray(point)) return { x: Number(point[0]), z: Number(point.length > 2 ? point[2] : point[1]) };
  if (!point) return null;
  return { x: Number(point.x), z: Number(point.z ?? point.y) };
}
function validPoint(point) { return point && Number.isFinite(point.x) && Number.isFinite(point.z); }

function drawMapLabels(ctx, size, labels, pinBounds) {
  const occupied = [...pinBounds];
  ctx.font = '600 9px sans-serif';
  ctx.textAlign = 'center';
  for (const { p, label, priority } of labels.sort((a, b) => b.priority - a.priority)) {
    const w = Math.min(size - 4, ctx.measureText(label).width + 8);
    const spots = [
      [p.x - w / 2, p.y + 8], [p.x - w / 2, p.y - 22],
      [p.x + 10, p.y - 7], [p.x - w - 10, p.y - 7],
    ];
    for (const [left, top] of spots) {
      const x = Math.max(2, Math.min(size - w - 2, left));
      const y = Math.max(2, Math.min(size - 15, top));
      const right = x + w, bottom = y + 13;
      if (occupied.some(b => x < b.right && right > b.x && y < b.bottom && bottom > b.y)) continue;
      occupied.push({ x: x - 1, y: y - 1, right: right + 1, bottom: bottom + 1 });
      ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(x, y, w, 13);
      ctx.fillStyle = priority > 1 ? '#844d37' : '#41534c';
      ctx.fillText(label, x + w / 2, y + 10, w - 6);
      break;
    }
  }
}

function ensureStyles() {
  if (document.querySelector('[data-phone-styles]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./phone.css', import.meta.url).href;
  link.dataset.phoneStyles = '';
  document.head.append(link);
}

export function createPhone({ mount, onAction = () => {} }) {
  if (!mount) throw new Error('createPhone requires a mount element.');
  ensureStyles();
  mount.innerHTML = `
    <div class="phone-overlay" aria-hidden="true">
      <div class="phone-backdrop"></div>
      <div class="phone-shell" role="dialog" aria-modal="true" aria-label="Qinghe Dispatch phone">
        <div class="phone-hardware"><div class="phone-island"><i></i></div></div>
        <div class="phone-screen">
          <div class="phone-statusbar"><span class="phone-clock">09:00</span><div class="phone-status-icons"><span class="phone-signal" aria-label="Good reception">▂▄▆</span><span class="phone-wifi">◔</span><span class="phone-battery"><i></i></span><span class="phone-battery-number">86</span></div></div>
          <header class="phone-header"><div class="phone-brand"><span class="phone-brand-mark">Q</span><div><strong>Qinghe Dispatch</strong><span>Courier app</span></div></div><button type="button" class="phone-close" data-action="close" aria-label="Close phone">×</button></header>
          <div class="phone-duty"><div><span class="phone-duty-dot"></span><strong class="phone-online-label">Off duty</strong><small class="phone-weather">Clear · Deliveries</small></div><button type="button" class="phone-online-toggle" data-action="toggleOnline" aria-label="Toggle shift status" aria-pressed="false">Go online</button></div>
          <div class="phone-stats"><div><small>Earnings</small><strong class="phone-money">¥0.00</strong></div><div><small>Delivered</small><strong class="phone-delivered">0</strong></div><div><small>Rating</small><strong class="phone-rating">5.0<span>★</span></strong></div></div>
          <main class="phone-content">
            <section class="phone-panel" data-panel="offers"><div class="phone-section-heading"><div><h2>Nearby offers</h2><p>Choose an order along your route.</p></div><span class="phone-count" data-count="offers">0</span></div><div class="phone-card-list" data-list="offers"></div><div class="phone-empty" data-empty="offers"><span class="phone-empty-icon">⌁</span><strong>No offers right now</strong><p>Stay online for new offers.</p></div></section>
            <section class="phone-panel" data-panel="deliveries" hidden><div class="phone-section-heading"><div><h2>Your orders</h2><p>Check pickup codes, addresses, and deadlines.</p></div><span class="phone-count" data-count="deliveries">0</span></div><div class="phone-card-list" data-list="deliveries"></div><div class="phone-empty" data-empty="deliveries"><span class="phone-empty-icon">♧</span><strong>No active orders</strong><p>Choose a job in Offers.</p></div><div class="phone-history" hidden><div class="phone-section-heading"><div><h2>Recent deliveries</h2><p>Completed this shift</p></div></div><div class="phone-history-list"></div></div></section>
            <section class="phone-panel" data-panel="map" hidden><div class="phone-section-heading"><div><h2>District map</h2><p>Tap a pin for details.</p></div><span class="phone-map-live">Live</span></div><div class="phone-map-wrap"><canvas class="phone-map" width="640" height="640" role="img" aria-label="District map showing streets, stops, your route, and your rider"></canvas><div class="phone-map-key"><span><i class="phone-key-rider"></i>You</span><span><i class="phone-key-restaurant"></i>Shop</span><span><i class="phone-key-customer"></i>Customer</span><span><i class="phone-key-closure"></i>Closure</span></div></div><div class="phone-map-detail"><span class="phone-map-detail-kicker">Navigation</span><strong class="phone-map-detail-name">Your district</strong><p class="phone-map-detail-text">Follow the orange line to your next stop.</p></div></section>
            <section class="phone-panel" data-panel="messages" hidden><div class="phone-section-heading"><div><h2>Inbox</h2><p>Notes from shops, customers, and dispatch</p></div><span class="phone-count" data-count="messages">0</span></div><div class="phone-card-list" data-list="messages"></div><div class="phone-empty" data-empty="messages"><span class="phone-empty-icon">☏</span><strong>No messages</strong><p>Pickup and delivery updates appear here.</p></div></section>
          </main>
          <nav class="phone-tabs" aria-label="Courier app tabs">${TAB_IDS.map((id, index) => `<button type="button" class="phone-tab${index === 0 ? ' phone-tab-active' : ''}" data-tab="${id}" aria-label="${['Offers', 'Orders', 'Map', 'Inbox'][index]}" aria-pressed="${index === 0}"><span class="phone-tab-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg><i class="phone-tab-badge" data-badge="${id}" hidden></i></span><span>${['Offers', 'Orders', 'Map', 'Inbox'][index]}</span></button>`).join('')}</nav>
          <div class="phone-home-indicator"><i></i></div>
        </div>
      </div>
    </div>`;

  const overlay = mount.querySelector('.phone-overlay');
  const content = mount.querySelector('.phone-content');
  const canvas = mount.querySelector('.phone-map');
  const mapActions = mount.querySelector('.phone-map-detail');
  const directions = document.createElement('button'), cancelDirections = document.createElement('button');
  const landmarks = document.createElement('div'); landmarks.className = 'phone-landmark-list';
  landmarks.setAttribute('role','group'); landmarks.setAttribute('aria-label','Select a district landmark');
  mapActions.before(landmarks);
  let landmarkSignature = null;
  directions.type = cancelDirections.type = 'button';
  directions.className = 'phone-primary'; directions.textContent = 'Route here';
  cancelDirections.className = 'phone-secondary'; cancelDirections.textContent = 'End landmark route';
  directions.hidden = cancelDirections.hidden = true;
  mapActions.append(directions,cancelDirections);
  directions.addEventListener('click', () => emit('waypoint',directions.dataset.place));
  cancelDirections.addEventListener('click', () => emit('cancelWaypoint'));
  const lists = Object.fromEntries(['offers', 'deliveries', 'messages'].map(id => [id, mount.querySelector(`[data-list="${id}"]`)]));
  const cardMaps = { offers: new Map(), deliveries: new Map(), messages: new Map() };
  const scrollPositions = { offers: 0, deliveries: 0, map: 0, messages: 0 };
  let tab = 'offers';
  let open = false;
  let data = { clock: '09:00', battery: 86, online: false, money: 0, delivered: 0, rating: 5, offers: [], orders: [], messages: [], selectedId: null, now: 0, placesById: {}, speed: 0, weather: 'Clear' };
  let mapData = { places: [], colliders: [], route: [], rider: null, target: null, closures: [] };
  let selectedMapId = null;
  let previousFocus = null;
  let historySignature = '';
  let hitPlaces = [];
  overlay.inert = true;

  const text = (selector, value, scope = mount) => putText(scope.querySelector(selector), value);
  const place = id => data.placesById instanceof Map ? data.placesById.get(id) : data.placesById?.[id];
  const allPlaces = () => data.placesById instanceof Map ? Array.from(data.placesById.values()) : Object.values(data.placesById || {});
  const emit = (action, id) => onAction(action, id);
  const apps=createPhoneApps({overlay,english:true,navigate:setTab});

  function offerCard() {
    const card = document.createElement('article');
    card.className = 'phone-card phone-offer';
    card.innerHTML = `<div class="phone-card-top"><span class="phone-offer-tag">Nearby offer</span><span class="phone-offer-expiry"></span></div><div class="phone-offer-main"><div class="phone-trip"><div class="phone-trip-stop"><i class="phone-stop-pickup">↑</i><strong class="phone-restaurant"></strong></div><div class="phone-trip-connector"></div><div class="phone-trip-stop"><i class="phone-stop-customer">↓</i><strong class="phone-customer"></strong></div></div><div class="phone-fee"><span>¥<b></b></span><small>With tip</small></div></div><div class="phone-offer-title"></div><div class="phone-order-meta"><span class="phone-distance"></span><span class="phone-prep"></span><span class="phone-delivery-time"></span></div><p class="phone-note"></p><div class="phone-card-actions"><button type="button" class="phone-secondary phone-decline" data-action="decline">Decline</button><button type="button" class="phone-primary phone-accept" data-action="accept">Accept</button></div>`;
    return card;
  }
  function updateOffer(card, offer) {
    card.dataset.id = String(offer.id);
    const restaurant = place(offer.restaurantId);
    const customer = place(offer.customerId);
    text('.phone-restaurant', restaurant?.name || offer.restaurantName || 'Nearby shop', card);
    text('.phone-customer', customer?.name || offer.address || offer.customerName || 'Customer address', card);
    text('.phone-fee b', amount((Number(offer.fee) || 0) + (Number(offer.tip) || 0)), card);
    text('.phone-offer-title', itemText(offer.items, offer.title), card);
    text('.phone-distance', `${distance(offer.distance)} route`, card);
    text('.phone-prep', `Prep ${duration(offer.prepSeconds)}`, card);
    text('.phone-delivery-time', `Deliver in ${duration(offer.deliverySeconds)}`, card);
    text('.phone-offer-expiry', offer.expiresAt == null ? 'Open' : `Expires in ${duration(offer.expiresAt - data.now)}`, card);
    text('.phone-note', offer.note ? `Note: ${offer.note}` : 'Deliver to the address shown.', card);
    card.querySelector('.phone-accept').setAttribute('aria-label', `Accept order from ${restaurant?.name || 'shop'}`);
    card.querySelector('.phone-decline').setAttribute('aria-label', `Decline order from ${restaurant?.name || 'shop'}`);
  }
  function orderCard() {
    const card = document.createElement('article');
    card.className = 'phone-card phone-order';
    card.innerHTML = `<div class="phone-card-top"><span class="phone-order-status"></span><span class="phone-order-countdown"></span></div><div class="phone-order-heading"><strong class="phone-order-title"></strong><button type="button" class="phone-select-order" data-action="select">Track order</button></div><div class="phone-order-items"></div><div class="phone-code"><span>Pickup code</span><strong></strong><small class="phone-order-ready"></small></div><div class="phone-address-block"><i>↓</i><div><strong class="phone-order-customer"></strong><p class="phone-order-address"></p></div></div><p class="phone-note"></p><div class="phone-order-footer"><span class="phone-order-fee"></span><span class="phone-order-id"></span></div><div class="phone-card-actions"><button type="button" class="phone-secondary phone-navigate" data-action="navigate">Auto-ride</button><button type="button" class="phone-primary phone-interact" data-action="interact"></button></div>`;
    return card;
  }
  function updateOrder(card, order) {
    card.dataset.id = String(order.id);
    card.dataset.status = order.status || 'toRestaurant';
    card.classList.toggle('phone-selected', String(data.selectedId) === String(order.id));
    const restaurant = place(order.restaurantId);
    const customer = place(order.customerId);
    const remaining = (Number(order.deadline) || 0) - (Number(data.now) || 0);
    text('.phone-order-status', STATUS[order.status] || 'Delivery', card);
    text('.phone-order-countdown', order.status === 'completed' ? 'Delivered' : `${remaining < 0 ? 'Late by ' : 'Due in '}${duration(Math.abs(remaining))}`, card);
    card.querySelector('.phone-order-countdown').classList.toggle('phone-urgent', order.status !== 'completed' && remaining < 30);
    text('.phone-order-title', restaurant?.name || order.title || 'Delivery', card);
    text('.phone-select-order', String(data.selectedId) === String(order.id) ? 'Tracking' : 'Track order', card);
    text('.phone-order-items', itemText(order.items, order.title), card);
    text('.phone-code strong', order.pickupCode || 'Pending', card);
    const readyIn = Math.max(0, (Number(order.readyAt) || 0) - data.now);
    text('.phone-order-ready', order.status === 'delivering' || order.status === 'completed' ? 'Collected' : readyIn > 0 ? `Ready in ${duration(readyIn)}` : 'Ready now', card);
    text('.phone-order-customer', order.customerName || customer?.name || 'Customer', card);
    text('.phone-order-address', order.address || customer?.name || 'Follow the map pin', card);
    text('.phone-note', order.note ? `Note: ${order.note}` : 'Check the door number.', card);
    text('.phone-order-fee', `Fee ¥${amount(order.fee)} + tip ¥${amount(order.tip)}`, card);
    text('.phone-order-id', `ID ${String(order.id).slice(-8)}`, card);
    text('.phone-interact', ACTION_LABEL[order.status] || 'View order', card);
    card.querySelector('.phone-interact').disabled = order.status === 'completed';
    card.querySelector('.phone-navigate').disabled = order.status === 'completed';
    card.querySelector('.phone-select-order').setAttribute('aria-label', `Track order from ${restaurant?.name || 'shop'}`);
    card.querySelector('.phone-navigate').setAttribute('aria-label', `Auto-ride to ${order.status === 'delivering' ? customer?.name || 'customer' : restaurant?.name || 'shop'}`);
    card.querySelector('.phone-interact').setAttribute('aria-label', `${ACTION_LABEL[order.status] || 'View order'} ${order.pickupCode || ''}`.trim());
  }
  function messageCard() {
    const card = document.createElement('article');
    card.className = 'phone-card phone-message';
    card.innerHTML = `<div class="phone-message-avatar"></div><div class="phone-message-content"><div class="phone-message-top"><strong></strong><time></time><i class="phone-unread-dot"></i></div><span class="phone-message-type"></span><p></p><button type="button" class="phone-message-read" data-action="markRead">Mark read</button></div>`;
    return card;
  }
  function updateMessage(card, message) {
    card.dataset.id = String(message.id);
    card.dataset.type = message.type || 'system';
    card.classList.toggle('phone-message-unread', !message.read);
    text('.phone-message-avatar', message.type === 'street' ? 'N' : message.type === 'merchant' ? 'S' : message.type === 'customer' ? 'C' : 'Q', card);
    text('.phone-message-top strong', message.from || 'Qinghe Dispatch', card);
    text('.phone-message-type', message.type === 'street' ? 'Neighborhood' : message.type === 'merchant' ? 'Restaurant' : message.type === 'customer' ? 'Customer' : 'Dispatch', card);
    const age = Math.max(0, data.now - (Number(message.time) || 0));
    const displayTime = typeof message.time === 'string' ? message.time : message.time == null ? '' : age < 60 ? 'Just now' : `${Math.floor(age / 60)} min ago`;
    text('.phone-message-top time', displayTime, card);
    text('.phone-message-content p', message.text, card);
    card.querySelector('.phone-unread-dot').hidden = Boolean(message.read);
    card.querySelector('.phone-message-read').hidden = Boolean(message.read);
    card.querySelector('.phone-message-read').setAttribute('aria-label', `Mark message from ${message.from || 'dispatch'} as read`);
  }

  function reconcile(id, values, create, update) {
    const map = cardMaps[id];
    const list = lists[id];
    const wanted = new Set();
    values.forEach((value, index) => {
      const key = String(value.id);
      wanted.add(key);
      let card = map.get(key);
      if (!card) { card = create(); map.set(key, card); }
      update(card, value);
      if (list.children[index] !== card) list.insertBefore(card, list.children[index] || null);
    });
    for (const [key, card] of map) {
      if (!wanted.has(key)) { card.remove(); map.delete(key); }
    }
    mount.querySelector(`[data-empty="${id}"]`).hidden = values.length > 0;
    text(`[data-count="${id}"]`, values.length);
  }

  function updateDetails() {
    const places = mapData.places?.length ? mapData.places : allPlaces();
    const target = typeof mapData.target === 'string' ? places.find(item => item.id === mapData.target) : mapData.target;
    const selected = places.find(item => String(item.id) === String(selectedMapId)) || target;
    const visitable = places.filter(p => p.type === 'landmark' || p.type === 'customer' || p.type==='restaurant')
      .sort((a,b)=>Number(!!b.realLandmark)-Number(!!a.realLandmark));
    const signature = visitable.map(p=>p.id).join('|');
    if (signature !== landmarkSignature) {
      landmarkSignature = signature;
      landmarks.replaceChildren(...visitable.map(p => {
        const button = document.createElement('button'); button.type = 'button'; button.dataset.place = p.id;
        button.textContent = p.name;
        if (p.interior || p.type!=='landmark') button.classList.add('indoor-link');
        button.onclick = () => { selectedMapId = p.id; renderMap(); };
        return button;
      }));
      landmarks.hidden = !visitable.length;
    }
    for (const b of landmarks.children) b.setAttribute('aria-pressed',String(b.dataset.place === selected?.id));
    directions.hidden = !selected || mapData.waypoint?.id === selected.id;
    directions.dataset.place = selected?.id || '';
    cancelDirections.hidden = !mapData.waypoint;
    if (!selected) {
      text('.phone-map-detail-kicker', 'Navigation');
      text('.phone-map-detail-name', 'Your district');
      text('.phone-map-detail-text', 'Tap a shop, address, or landmark to see details.');
      return;
    }
    text('.phone-map-detail-kicker', selected.realLandmark ? 'Mapped landmark · OSM' : selected.interior ? 'Walk-in shop · B' : selected.type === 'restaurant' ? 'Pickup · B to enter' : selected.type === 'landmark' ? 'Game landmark' : 'Lobby · B to enter');
    text('.phone-map-detail-name', selected.name || selected.label || 'Destination');
    const order = (data.orders || []).find(item => item.restaurantId === selected.id || item.customerId === selected.id);
    text('.phone-map-detail-text', selected.description || (order?.customerId === selected.id ? `${order.customerName || 'Customer'} · ${order.address || selected.name}${order.note ? ` · ${order.note}` : ''}` : selected.type === 'restaurant' ? 'Open Orders at the shop for your pickup code.' : selected.type === 'landmark' ? 'Ride to a nearby street and explore on foot.' : 'Follow the route and confirm the handoff when you arrive.'));
  }

  function renderMap() {
    if (!open || apps.app!=='dispatch' || tab !== 'map') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = Math.max(260, Math.round(canvas.clientWidth || 320));
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(size * ratio) || canvas.height !== Math.round(size * ratio)) {
      canvas.width = Math.round(size * ratio);
      canvas.height = Math.round(size * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#ede9dd';
    ctx.fillRect(0, 0, size, size);
    const inset = 14;
    const bounds = mapData.bounds || {minX:-220,maxX:220,minZ:-220,maxZ:220};
    const projection = mapProjection(bounds,size,inset), scale = projection.scale;
    const xy = point => ({ x: projection.x(point.x), y: projection.z(point.z) });
    if (mapData.geography) {
      districtBase(ctx,mapData.geography,size,'light',inset);
    } else {
    if (mapData.waterfront) {
      const waterEdge = xy({ x: 212, z: -220 }).x;
      ctx.fillStyle = '#9dced4'; ctx.fillRect(waterEdge, 0, size - waterEdge, size);
      ctx.strokeStyle = '#d5ebe6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(waterEdge, 0); ctx.lineTo(waterEdge, size); ctx.stroke();
    }
    const roads = [-180, -120, -60, 0, 60, 120, 180];
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 21 * scale;
    for (const road of roads) {
      const coordinate = inset + (road + 220) * scale;
      ctx.beginPath(); ctx.moveTo(coordinate, 0); ctx.lineTo(coordinate, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, coordinate); ctx.lineTo(size, coordinate); ctx.stroke();
    }
    ctx.strokeStyle = '#d3d9d6';
    ctx.lineWidth = 14.5 * scale;
    for (const road of roads) {
      const coordinate = inset + (road + 220) * scale;
      ctx.beginPath(); ctx.moveTo(coordinate, 0); ctx.lineTo(coordinate, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, coordinate); ctx.lineTo(size, coordinate); ctx.stroke();
    }
    const colliders = mapData.colliders || [];
    if (colliders.length) {
      colliders.forEach((box, index) => {
        const point = xy({ x: box.minX, z: box.minZ });
        ctx.fillStyle = index % 3 === 0 ? '#d3bda9' : index % 3 === 1 ? '#c8c6b8' : '#d8cdbc';
        ctx.fillRect(point.x, point.y, (box.maxX - box.minX) * scale, (box.maxZ - box.minZ) * scale);
      });
    } else {
      ctx.fillStyle = '#d7cbbc';
      for (const x of roads.slice(0, -1)) for (const z of roads.slice(0, -1)) {
        const point = xy({ x: x + 13, z: z + 13 });
        ctx.fillRect(point.x, point.y, 34 * scale, 34 * scale);
      }
    }
    const park = xy({ x: -49, z: 11 });
    ctx.fillStyle = '#b3cfad';
    ctx.fillRect(park.x, park.y, 38 * scale, 38 * scale);
    }
    for (const district of mapData.districts || []) {
      if (!validPoint(mapPoint(district))) continue;
      const dp = xy(district);
      ctx.font = '500 8px "PingFang SC", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#687779';
      ctx.fillText(district.name, dp.x, dp.y);
    }
    const route = (Array.isArray(mapData.route) ? mapData.route : mapData.route?.points || []).map(mapPoint).filter(validPoint);
    if (route.length > 1) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = 5; ctx.strokeStyle = '#fff6e9';
      ctx.beginPath(); route.forEach((p, index) => { const q = xy(p); if (index === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); }); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = '#ed8059'; ctx.stroke();
    }
    for (const closure of mapData.closures || []) {
      if (closure.minX != null && closure.minZ != null) {
        const p = xy({ x: closure.minX, z: closure.minZ });
        ctx.fillStyle = '#d97366';
        ctx.fillRect(p.x, p.y, Math.max(4, (closure.maxX - closure.minX) * scale), Math.max(4, (closure.maxZ - closure.minZ) * scale));
      } else {
        const p1 = mapPoint(closure.from || closure.a || closure);
        const p2 = mapPoint(closure.to || closure.b);
        if (!validPoint(p1)) continue;
        const p = xy(p1);
        ctx.strokeStyle = '#cc5d52'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(p.x - 4, p.y - 4);
        if (validPoint(p2)) { const q = xy(p2); ctx.lineTo(q.x, q.y); } else ctx.lineTo(p.x + 4, p.y + 4);
        ctx.stroke();
      }
    }
    const places = mapData.places?.length ? mapData.places : allPlaces();
    const target = typeof mapData.target === 'string' ? places.find(item => item.id === mapData.target) : mapData.target;
    hitPlaces = [];
    const labels = [], pinBounds = [];
    const reservePin = (p, r) => pinBounds.push({ x: p.x - r, y: p.y - r, right: p.x + r, bottom: p.y + r });
    for (const item of places) {
      const point = mapPoint(item);
      if (!validPoint(point)) continue;
      const p = xy(point);
      hitPlaces.push({ place: item, x: p.x, y: p.y });
      const selected = item.id === selectedMapId || item.id === target?.id;
      ctx.beginPath(); ctx.arc(p.x, p.y, selected ? 7.5 : 5.2, 0, Math.PI * 2);
      ctx.fillStyle = item.type === 'restaurant' ? '#ee8a5f' : item.type === 'landmark' ? '#538faf' : '#568e7d'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (selected) { ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, Math.PI * 2); ctx.strokeStyle = '#ec8a5c'; ctx.lineWidth = 1.5; ctx.stroke(); }
      reservePin(p, selected ? 8 : 5);
      labels.push({ p, label: item.label || item.name || '', priority: selected ? 2 : 1 });
    }
    for (const actor of mapData.streets || []) {
      if (actor.role !== 'courier') continue;
      const p = xy(actor);
      ctx.fillStyle = '#276e71'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
      reservePin(p, 4);
      labels.push({ p, label: 'Courier', priority: 0 });
    }
    for (const parked of mapData.parkedVehicles??[]) {
      const p=xy(parked);
      const original=parked.id==='home';
      const label=original?'Original scooter':parked.variant?'Car':'Scooter';
      ctx.fillStyle=original?'#ac580d':'#12636a';ctx.fillRect(p.x-4,p.y-4,8,8);
      ctx.font='600 10px sans-serif';ctx.textAlign='left';ctx.fillText(label,p.x+7,p.y+3);
    }
    if (mapData.parked) {
      const p = xy(mapData.parked);
      ctx.fillStyle = '#825a30'; ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
      reservePin(p, 4);
      labels.push({ p, label: 'Scooter', priority: 1 });
    }
    const targetPoint = mapPoint(target);
    if (validPoint(targetPoint) && !target?.id) {
      const p = xy(targetPoint); ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.strokeStyle = '#ee8057'; ctx.lineWidth = 3; ctx.stroke();
    }
    const rider = mapPoint(mapData.rider);
    if (validPoint(rider)) {
      const p = xy(rider);
      reservePin(p, 10);
      ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
      // The game rides towards (-sin(heading), -cos(heading)). Canvas +y is +z.
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-(mapData.rider.heading ?? mapData.rider.yaw ?? mapData.rider.angle ?? 0));
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fillStyle = '#264f66'; ctx.fill(); ctx.restore();
    }
    drawMapLabels(ctx, size, labels, pinBounds);
    updateDetails();
  }

  function setData(next) {
    data = { ...data, ...next };
    if (next?.offers != null && !Array.isArray(next.offers)) data.offers = [];
    if (next?.orders != null && !Array.isArray(next.orders)) data.orders = [];
    if (next?.messages != null && !Array.isArray(next.messages)) data.messages = [];
    const scroll = content.scrollTop;
    text('.phone-clock', typeof data.clock === 'string' ? data.clock : '09:00');
    let battery = Number(data.battery);
    if (!Number.isFinite(battery)) battery = 86;
    if (battery > 0 && battery <= 1) battery *= 100;
    battery = Math.max(0, Math.min(100, Math.round(battery)));
    text('.phone-battery-number', battery);
    mount.querySelector('.phone-battery i').style.width = `${battery}%`;
    mount.querySelector('.phone-duty').classList.toggle('phone-duty-online', Boolean(data.online));
    text('.phone-online-label', data.online ? 'On duty' : 'Off duty');
    text('.phone-online-toggle', data.online ? 'Go offline' : 'Go online');
    mount.querySelector('.phone-online-toggle').setAttribute('aria-pressed', String(Boolean(data.online)));
    const weather = typeof data.weather === 'string' ? data.weather : data.weather?.name || 'Clear';
    const speedKmh = Math.abs(Number(data.speed) || 0) * 3.6;
    text('.phone-weather', `${weather} · ${speedKmh > 0.7 ? `${Math.round(speedKmh)} km/h` : 'Deliveries'}`);
    text('.phone-money', `¥${amount(data.money)}`);
    text('.phone-delivered', `${data.delivered || 0}`);
    text('.phone-rating', `${(Number.isFinite(Number(data.rating)) ? Number(data.rating) : 5).toFixed(1)} ★`);
    reconcile('offers', data.offers || [], offerCard, updateOffer);
    reconcile('deliveries', data.orders || [], orderCard, updateOrder);
    reconcile('messages', [...(data.messages || [])].reverse(), messageCard, updateMessage);
    const recent = (data.completed || []).slice(-3).reverse();
    const signature = recent.map(item => item.id).join(',');
    if (signature !== historySignature) {
      historySignature = signature;
      const historyList = mount.querySelector('.phone-history-list');
      historyList.replaceChildren();
      recent.forEach(item => {
        const receipt = document.createElement('article');
        receipt.className = 'phone-card phone-receipt';
        const title = document.createElement('strong'); title.textContent = item.title;
        const detail = document.createElement('p'); detail.textContent = (place(item.customerId)?.name || '') + ' · ' + (item.onTime ? 'On time' : 'Delivered');
        const pay = document.createElement('b'); pay.textContent = '+¥' + amount(item.earned);
        const rating = document.createElement('small'); rating.textContent = 'Rating ' + item.rating + ' ★';
        receipt.append(title, detail, pay, rating); historyList.append(receipt);
      });
    }
    mount.querySelector('.phone-history').hidden = !recent.length;
    const unread = (data.messages || []).filter(message => !message.read).length;
    if (open) apps.setData(data);
    const messageBadge = mount.querySelector('[data-badge="messages"]');
    messageBadge.hidden = unread === 0;
    putText(messageBadge, unread > 9 ? '9+' : unread);
    const offerBadge = mount.querySelector('[data-badge="offers"]');
    offerBadge.hidden = !data.offers?.length;
    putText(offerBadge, data.offers?.length || '');
    text('[data-empty="offers"] strong', data.online ? 'No offers right now' : 'Off duty');
    text('[data-empty="offers"] p', data.online ? 'Stay online for new offers.' : 'Go online to see nearby offers.');
    content.scrollTop = scroll;
    if (open && tab === 'map') renderMap();
  }

  function setTab(id) {
    if (id==='home'||id==='music') {apps.choose(id);return;}
    if (!TAB_IDS.includes(id)) return;
    if (apps.app==='dispatch')scrollPositions[tab] = content.scrollTop;
    apps.choose('dispatch');
    tab = id;
    mount.querySelectorAll('.phone-panel').forEach(panel => { panel.hidden = panel.dataset.panel !== id; });
    mount.querySelectorAll('.phone-tab').forEach(button => {
      const selected = button.dataset.tab === id;
      button.classList.toggle('phone-tab-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    content.scrollTop = scrollPositions[id] || 0;
    if (id === 'map' && open) renderMap();
  }
  function setOpen(value) {
    const wasOpen = open;
    open = Boolean(value);
    if (open && !wasOpen) previousFocus = document.activeElement;
    overlay.classList.toggle('phone-is-open', open);
    overlay.setAttribute('aria-hidden', String(!open));
    overlay.inert = !open;
    if (open && !wasOpen) { apps.setData(data); apps.focus(); }
    if (!open && wasOpen && previousFocus?.isConnected && previousFocus.getClientRects().length) previousFocus.focus({ preventScroll: true });
    if (open && tab === 'map') renderMap();
  }
  function drawMap(values = {}) {
    mapData = { ...mapData, ...values };
    renderMap();
  }

  overlay.addEventListener('keydown', event => {
    if (!open || event.key !== 'Tab') return;
    const buttons = [...overlay.querySelectorAll('button:not(:disabled),input[type="range"]')].filter(button => button.getClientRects().length);
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  overlay.addEventListener('click', event => {
    if (event.target.classList.contains('phone-backdrop')) { emit('close'); return; }
    const tabButton = event.target.closest('[data-tab]');
    if (tabButton) { setTab(tabButton.dataset.tab); return; }
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const id = button.closest('[data-id]')?.dataset.id;
    emit(button.dataset.action, id);
  });
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    const size = canvas.clientWidth || 320;
    const x = (event.clientX - rect.left) * size / rect.width;
    const y = (event.clientY - rect.top) * size / rect.height;
    let nearest = null;
    let best = 18;
    for (const hit of hitPlaces) {
      const length = Math.hypot(hit.x - x, hit.y - y);
      if (length < best) { nearest = hit.place; best = length; }
    }
    if (nearest) { selectedMapId = nearest.id; renderMap(); }
  });
  const resize = () => { if (open && tab === 'map') renderMap(); };
  window.addEventListener('resize', resize);
  setData(data);
  function reset(next='home') {
    selectedMapId=null;
    for(const id of TAB_IDS)scrollPositions[id]=0;
    content.scrollTop=0;
    apps.reset(next);
  }
  return { setData, setOpen, setTab, drawMap, reset,
    musicToggle:apps.musicToggle, musicNext:apps.musicNext,
    setPaused:apps.setPaused, setDucked:apps.setDucked,stats:()=>({tab,...apps.stats()}),
    get isOpen() { return open; },
    destroy() { apps.dispose();window.removeEventListener('resize', resize); mount.innerHTML = ''; } };
}
