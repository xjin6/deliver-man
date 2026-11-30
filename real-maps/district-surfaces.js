import * as THREE from 'three';

// Two storeys and two window bays per tile. The metre-based UVs on each
// facade keep brickwork and windows the same size on small and large blocks.
function canvasTexture(size, paint) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  paint(ctx, size);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
function random(seed) {
  let state = seed;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function speckle(c, size, count, rng) {
  for (let i = 0; i < count; i++) {
    c.fillStyle = rng() > 0.45 ? 'rgba(246,239,213,.10)' : 'rgba(40,34,32,.08)';
    c.fillRect(rng() * size, rng() * size, 0.8 + rng() * 2.2, 0.7 + rng() * 2);
  }
}
function arch(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x, y + h);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + w / 2, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h);
  c.closePath();
}
function windowBay(c, x, y, w, h, city, variant, rng) {
  const archHeight = city === 'guangzhou' ? w * 0.32 : 0;
  c.fillStyle = '#594f45';
  c.fillRect(x - 4, y - 4, w + 10, h + 15);
  c.fillStyle = city === 'guangzhou' ? '#ddd7c3' : '#c3beb0';
  c.fillRect(x - 7, y - 7, w + 12, h + 12);
  if (archHeight) {
    arch(c, x - 4, y - 5, w + 8, h + 9, archHeight);
    c.fillStyle = '#f0ead4';
    c.fill();
  }
  arch(c, x, y, w, h, archHeight);
  c.save();
  c.clip();
  const pane = c.createLinearGradient(x, y, x + w * 0.55, y + h);
  pane.addColorStop(0, '#4d6a77');
  pane.addColorStop(0.42, '#78939c');
  pane.addColorStop(1, '#506169');
  c.fillStyle = pane;
  c.fillRect(x, y, w, h);
  c.fillStyle = 'rgba(204,214,209,.17)';
  c.beginPath();
  c.moveTo(x + w * 0.28, y);
  c.lineTo(x + w * 0.67, y);
  c.lineTo(x + w * 0.13, y + h);
  c.lineTo(x - w * 0.1, y + h);
  c.fill();
  const halfOpen = variant % 3 === 0;
  if (halfOpen) {
    c.fillStyle = '#333f40';
    c.fillRect(x + w * 0.52, y + 3, w * 0.44, h * 0.84);
  }
  if (variant % 4 !== 2) {
    c.fillStyle = ['#bdad9e', '#b9bec2', '#99aaa2', '#c9bc90'][variant % 4];
    const cw = w * (0.12 + rng() * 0.16);
    c.fillRect(x + w - cw, y + 5, cw, h - 8);
    c.strokeStyle = 'rgba(58,57,51,.24)';
    c.lineWidth = 1;
    for (let i = 3; i < cw; i += 5) {
      c.beginPath();
      c.moveTo(x + w - cw + i, y + 4);
      c.lineTo(x + w - cw + i - 1, y + h);
      c.stroke();
    }
  }
  c.fillStyle = city === 'guangzhou' ? '#d4d7bd' : '#d0cdc1';
  c.fillRect(x + w * 0.5 - 2, y, 4, h);
  c.fillRect(x, y + h * 0.34, w, 3);
  if (city === 'shanghai') c.fillRect(x, y + h * 0.7, w, 2);
  c.restore();
  c.fillStyle = '#d3cbbb';
  c.fillRect(x - 8, y + h, w + 16, 6);
  c.fillStyle = '#8c8a7c';
  c.fillRect(x - 7, y + h + 6, w + 14, 3);
  if (city === 'guangzhou') {
    for (const sx of [x - 15, x + w + 4]) {
      c.fillStyle = '#697c6c';
      c.fillRect(sx, y + 8, 11, h - 12);
      c.strokeStyle = '#465f55';
      for (let r = 12; r < h - 8; r += 7) {
        c.beginPath();
        c.moveTo(sx, y + r);
        c.lineTo(sx + 10, y + r - 2);
        c.stroke();
      }
    }
  }
}
function facade(city, variant) {
  return canvasTexture(512, (c, size) => {
    const rng = random(463 + variant * 3 + city.length);
    const brick = city === 'beijing' && variant !== 2;
    const base = brick
      ? ['#a57563', '#ab7865', '#ab7768'][variant]
      : city === 'guangzhou'
        ? ['#ded7be', '#bfcebb', '#dcc5ac'][variant]
        : ['#d7c6a9', '#c9b8a5', '#c6bdad'][variant];
    c.fillStyle = base;
    c.fillRect(0, 0, size, size);
    if (brick) {
      for (let y = 0; y < size; y += 8)
        for (let x = -20; x <= size; x += 25) {
          const shift = ((y / 8) % 2) * 12;
          c.fillStyle = 'rgba(70,50,45,' + (0.055 + rng() * 0.14) + ')';
          c.fillRect(x + shift, y, 23, 6.7);
          c.fillStyle = 'rgba(238,212,176,.25)';
          c.fillRect(x + shift, y + 7, 24, 0.8);
        }
    } else {
      for (let k = 0; k < 65; k++) {
        c.fillStyle = 'rgba(110,97,77,.041)';
        const x = rng() * size,
          y = rng() * size;
        c.fillRect(x, y, 5 + rng() * 27, 18 + rng() * 36);
      }
    }
    speckle(c, size, 12500, rng);
    for (let row = 0; row < 2; row++)
      for (let col = 0; col < 2; col++) {
        const x = col * 256,
          y = row * 256,
          id = variant + row * 2 + col;
        c.fillStyle = city === 'guangzhou' ? '#c5bfab' : 'rgba(103,91,76,.29)';
        c.fillRect(x, y + 245, 256, 7);
        c.fillStyle = 'rgba(244,234,202,.55)';
        c.fillRect(x, y + 243, 256, 3);
        windowBay(c, x + 49, y + 51, 153, 140, city, id, rng);
        if (city === 'beijing' && id % 3 === 0) {
          c.fillStyle = '#b9bcab';
          c.fillRect(x + 177, y + 200, 52, 27);
          c.strokeStyle = '#6c756d';
          c.lineWidth = 2;
          c.strokeRect(x + 178, y + 201, 50, 25);
          c.beginPath();
          c.arc(x + 192, y + 213, 9, 0, Math.PI * 2);
          c.stroke();
          for (let l = 0; l < 4; l++) c.fillRect(x + 209, y + 204 + l * 4, 15, 1);
        }
        if (city === 'guangzhou') {
          c.fillStyle = '#e7e1ca';
          c.fillRect(x + 6, y, 11, 245);
          c.fillStyle = '#b5b39f';
          c.fillRect(x + 17, y, 3, 245);
        }
      }
  });
}
function pavement(kind) {
  return canvasTexture(256, (c, size) => {
    const rng = random(280 + kind.length);
    c.fillStyle = { paving: '#b0ada3', road: '#585e60', roof: '#8e8d82', ground: '#a1a48e' }[kind];
    c.fillRect(0, 0, size, size);
    if (kind === 'paving') {
      for (let y = 0; y < size; y += 32)
        for (let x = -32; x < size; x += 62) {
          c.fillStyle = 'rgba(68,69,62,.24)';
          c.fillRect(x + ((y / 32) % 2) * 30, y, 60, 30);
          c.fillStyle = 'rgba(221,218,196,' + (0.11 + rng() * 0.19) + ')';
          c.fillRect(x + ((y / 32) % 2) * 30 + 1, y + 1, 58, 28);
        }
    }
    speckle(c, size, 6500, rng);
    if (kind === 'roof') {
      c.strokeStyle = 'rgba(50,53,48,.25)';
      for (let i = 0; i < size; i += 64) {
        c.strokeRect(i, 0, 62, 256);
      }
    }
  });
}
export function leavesTexture() {
  const texture = canvasTexture(512, (c, size) => {
    const rng = random(82745);
    // Branchlets end in individual leaves. The clear pixels around/between
    // them create an irregular silhouette and let daylight reach the ground.
    const leaf = (x, y, r, a) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      const shades = ['#c2cba8', '#b9ce9d', '#9eaf8a', '#c9d4b0', '#8d9f7f', '#d3d9b6'];
      c.fillStyle = shades[Math.floor(rng() * shades.length)];
      c.beginPath();
      c.moveTo(-r * 0.57, 0);
      c.bezierCurveTo(-r * 0.2, -r * 0.43, r * 0.41, -r * 0.24, r * 0.72, 0);
      c.bezierCurveTo(r * 0.37, r * 0.32, -r * 0.3, r * 0.33, -r * 0.57, 0);
      c.fill();
      c.restore();
    };
    for (let i = 0; i < 78; i++) {
      const a = rng() * Math.PI * 2,
        spread = Math.pow(rng(), 0.65) * 175,
        cx = 256 + Math.cos(a) * spread,
        cy = 251 + Math.sin(a) * spread * 0.9;
      c.strokeStyle = 'rgba(102,110,84,.8)';
      c.lineWidth = 1.9;
      c.beginPath();
      c.moveTo(256, 364);
      c.quadraticCurveTo(243 + Math.cos(a) * 85, 272, cx, cy);
      c.stroke();
      const rr = 24 + rng() * 46;
      for (let j = 0; j < 68; j++) {
        const t = rng() * Math.PI * 2,
          r = Math.sqrt(rng()) * rr;
        const x = cx + Math.cos(t) * r,
          y = cy + Math.sin(t) * r * 0.77;
        if (x > 4 && x < size - 4 && y > 4 && y < size - 4) leaf(x, y, 5 + rng() * 10, t + rng() * 0.7);
      }
    }
  });
  if (texture) {
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
  }
  return texture;
}
export function districtSurfaces(city) {
  const make = (color, map = null, opts = {}) =>
    new THREE.MeshStandardMaterial({ color, map, roughness: 0.88, metalness: 0.02, ...opts });
  return {
    walls: [0, 1, 2].map((n) => make('#fff9ec', facade(city, n))),
    roof: make(city === 'shanghai' ? '#bc9d92' : '#c3c6b8', pavement('roof')),
    road: make('#b4b8b8', pavement('road')),
    paving: make('#d8d2c3', pavement('paving')),
    ground: make('#cecfbc', pavement('ground')),
    green: make('#788e6c'),
    water: make('#648d90', null, { roughness: 0.28, metalness: 0.24 }),
  };
}
