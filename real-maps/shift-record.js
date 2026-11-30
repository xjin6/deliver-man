// Only completed handoffs enter the local record. A new shift starts with an empty bag.
export function createShiftRecord(cityId) {
  const key = 'qinghe.completed.' + cityId;
  let record = { count: 0, cents: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Number.isSafeInteger(saved?.count) && saved.count >= 0 && Number.isSafeInteger(saved?.cents) && saved.cents >= 0) record = saved;
  } catch { /* Storage is optional in private windows and offline viewers. */ }
  return {
    get summary() { return record.count ? 'Deliveries in this city: ' + record.count + ' · ¥' + (record.cents / 100).toFixed(2) : ''; },
    delivered(earned) {
      record = { count: record.count + 1, cents: record.cents + Math.round(earned * 100) };
      try { localStorage.setItem(key, JSON.stringify(record)); } catch { /* Retain this session's total. */ }
    },
  };
}
