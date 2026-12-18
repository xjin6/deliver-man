import * as THREE from 'three';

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
