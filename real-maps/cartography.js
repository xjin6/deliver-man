const sheets = new WeakMap();
const colors = {
  radar: { ground:'#1e3036',water:'#305768',park:'#364c44',street:'#869297',lane:'#627379',building:'#38484e' },
  dark: { ground: '#1e373b', water: '#366a74', park: '#375952', street: '#819493', lane: '#5e7676', building: '#475858' },
  light: { ground: '#ece8dd', water: '#9dcbd2', park: '#b7cba8', street: '#fcfaf3', lane: '#f8f6ef', building: '#cabca9' },
};

export function mapProjection(bounds, size, inset = 8) {
  const scale = (size - inset * 2) / Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  return { scale, x: x => size / 2 + (x - cx) * scale, z: z => size / 2 + (z - cz) * scale };
}

export function districtBase(ctx, data, size, theme = 'dark', inset = 8) {
  let variants = sheets.get(data);
  if (!variants) { variants = new Map(); sheets.set(data, variants); }
  const key = size + '/' + theme + '/' + inset;
  let sheet = variants.get(key);
  if (!sheet) {
    sheet = document.createElement('canvas'); sheet.width = sheet.height = size;
    const c = sheet.getContext('2d'), palette = colors[theme];
    const t = mapProjection({minX: -data.width / 2, maxX: data.width / 2, minZ: -data.depth / 2, maxZ: data.depth / 2}, size, inset);
    c.fillStyle = palette.ground; c.fillRect(0, 0, size, size);
    function polygons(items, fill) {
      c.fillStyle = fill;
      for (const item of items) {
        c.beginPath();
        for (const ring of item.rings) {
          ring.forEach(([x,z], i) => i ? c.lineTo(t.x(x),t.z(z)) : c.moveTo(t.x(x),t.z(z))); c.closePath();
        }
        c.fill('evenodd');
      }
    }
    polygons(data.water, palette.water); polygons(data.islands, palette.ground);
    polygons(data.parks, palette.park); polygons(data.buildings, palette.building);
    c.lineJoin = c.lineCap = 'round';
    for (const road of data.roads) {
      c.strokeStyle = road.width >= 5 ? palette.street : palette.lane;
      c.lineWidth = Math.max(.7, road.width * t.scale);
      c.beginPath();
      road.points.forEach(([x,z],i) => i ? c.lineTo(t.x(x),t.z(z)) : c.moveTo(t.x(x),t.z(z)));
      c.stroke();
    }
    variants.set(key, sheet);
  }
  ctx.drawImage(sheet, 0, 0, size, size);
}
