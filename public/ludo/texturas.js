// Materiales dibujados en el momento: madera, tablero y dado.
import * as THREE from 'three';
import { PATH, START, SAFE, BASE_CORNER } from './reglas.js';

export const PAINT = ['#a81a14', '#12652e', '#dc9a08', '#153f94'];

function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}
function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function texture(c, color = true) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Veta: muchas líneas finas y onduladas sobre un tono base.
function grain(g, w, h, base, dark, light, seed, planks = 0) {
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const rows = planks || 1, ph = h / rows;
  for (let p = 0; p < rows; p++) {
    g.save();
    g.beginPath(); g.rect(0, p * ph, w, ph); g.clip();
    g.fillStyle = r() < 0.5 ? dark : light;
    g.globalAlpha = r() * 0.16;
    g.fillRect(0, p * ph, w, ph);
    const phase = r() * 9, knotX = r() * w, knotY = (p + 0.2 + r() * 0.6) * ph, bend = 10 + r() * 22;
    for (let i = 0; i < ph / 1.6; i++) {
      const y0 = p * ph + r() * ph;
      g.globalAlpha = 0.04 + r() * 0.17;
      g.strokeStyle = r() < 0.68 ? dark : light;
      g.lineWidth = 0.6 + r() * 1.7;
      g.beginPath();
      for (let x = -10; x <= w + 10; x += 16) {
        const d = Math.exp(-(((x - knotX) / 110) ** 2)), side = y0 < knotY ? -1 : 1;
        const y = y0 + Math.sin(x / 170 + phase + y0 / 60) * 4 + side * d * bend * Math.exp(-Math.abs(y0 - knotY) / 45);
        x < 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    }
    // Poros
    g.fillStyle = dark;
    for (let i = 0; i < (w * ph) / 900; i++) { g.globalAlpha = 0.1 + r() * 0.25; g.fillRect(r() * w, p * ph + r() * ph, 3 + r() * 12, 0.9); }
    g.restore();
    if (planks) { g.globalAlpha = 0.75; g.fillStyle = '#0b0603'; g.fillRect(0, p * ph - 1.5, w, 3); }
  }
  g.globalAlpha = 1;
}

export function tableTexture() {
  const [c, g] = canvas(1024);
  grain(g, 1024, 1024, '#4a2a17', '#1d0d06', '#7d4c2a', 5, 5);
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

export function frameTexture() {
  const [c, g] = canvas(1024, 128);
  grain(g, 1024, 128, '#6b3a1c', '#2c1307', '#a5683a', 11);
  return texture(c);
}

export function boardTextures() {
  const S = 2048, U = S / 15;
  const [c, g] = canvas(S);
  const [b, h] = canvas(1024); // relieve: lo oscuro queda hundido
  const K = 1024 / S;
  grain(g, S, S, '#dcb983', '#a8794a', '#f3dcb2', 23);
  h.fillStyle = '#fff'; h.fillRect(0, 0, 1024, 1024);

  const groove = (draw) => {
    g.save(); g.strokeStyle = 'rgba(52,26,10,.85)'; g.lineWidth = 5; draw(g); g.stroke(); g.restore();
    h.save(); h.scale(K, K); h.strokeStyle = '#333'; h.lineWidth = 8; draw(h); h.stroke(); h.restore();
  };
  const rect = (x, y, w, q) => (k) => { k.beginPath(); k.rect(x * U, y * U, w * U, q * U); };
  const paint = (color, alpha = 0.95) => { g.globalAlpha = alpha; g.fillStyle = color; g.fill(); g.globalAlpha = 1; };
  const star = (x, y, R) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? R * 0.42 : R;
      g.lineTo((x + 0.5) * U + Math.cos(a) * q * U, (y + 0.5) * U + Math.sin(a) * q * U);
    }
    g.closePath();
  };

  // Casas
  BASE_CORNER.forEach(([x, y], s) => {
    rect(x, y, 6, 6)(g); paint(PAINT[s]);
    groove(rect(x, y, 6, 6));
    g.beginPath(); g.roundRect((x + 0.9) * U, (y + 0.9) * U, 4.2 * U, 4.2 * U, 0.5 * U);
    paint('#f0dcb4', 0.94);
    groove((k) => { k.beginPath(); k.roundRect((x + 0.9) * U, (y + 0.9) * U, 4.2 * U, 4.2 * U, 0.5 * U); });
    for (let i = 0; i < 4; i++) {
      const cx = (x + 2.25 + (i % 2) * 1.5) * U, cy = (y + 2.25 + (i >> 1) * 1.5) * U;
      g.beginPath(); g.arc(cx, cy, 0.52 * U, 0, 7); paint(PAINT[s], 0.9);
      const sh = g.createRadialGradient(cx - 8, cy - 10, 0.2 * U, cx, cy, 0.54 * U);
      sh.addColorStop(0, 'rgba(0,0,0,.05)'); sh.addColorStop(1, 'rgba(0,0,0,.42)');
      g.fillStyle = sh; g.fill();
      groove((k) => { k.beginPath(); k.arc(cx, cy, 0.52 * U, 0, 7); });
    }
  });

  // Recorrido
  PATH.forEach(([x, y], i) => {
    const s = START.indexOf(i);
    rect(x, y, 1, 1)(g);
    paint(s >= 0 ? PAINT[s] : '#f5e6c6', s >= 0 ? 0.95 : 0.72);
    groove(rect(x, y, 1, 1));
    if (SAFE.has(i)) {
      star(x, y, 0.36);
      paint(s >= 0 ? '#f5e6c6' : '#8a6a3c', 0.92);
    }
  });
  const lanes = [(i) => [1 + i, 7], (i) => [7, 1 + i], (i) => [13 - i, 7], (i) => [7, 13 - i]];
  lanes.forEach((f, s) => {
    for (let i = 0; i < 5; i++) { const [x, y] = f(i); rect(x, y, 1, 1)(g); paint(PAINT[s]); groove(rect(x, y, 1, 1)); }
  });

  // Meta
  const tri = [[6, 6, 6, 9], [6, 6, 9, 6], [9, 6, 9, 9], [6, 9, 9, 9]];
  tri.forEach(([x1, y1, x2, y2], s) => {
    const d = (k) => { k.beginPath(); k.moveTo(x1 * U, y1 * U); k.lineTo(x2 * U, y2 * U); k.lineTo(7.5 * U, 7.5 * U); k.closePath(); };
    d(g); paint(PAINT[s]); groove(d);
  });

  // Desgaste del uso: rayitas y motas claras.
  const r = rng(77);
  for (let i = 0; i < 520; i++) {
    const x = r() * S, y = r() * S, a = r() * 7, l = 6 + r() * 46;
    g.strokeStyle = r() < 0.6 ? 'rgba(255,240,210,.13)' : 'rgba(40,20,8,.12)';
    g.lineWidth = 0.8 + r() * 1.4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return { map: texture(c), bump: texture(b, false) };
}

// Caras en el orden de three.js: +x, -x, +y, -y, +z, -z
export const FACES = [3, 4, 1, 6, 2, 5];
export function diceMaterials() {
  const dots = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  return FACES.map((n) => {
    const [c, g] = canvas(256), [b, h] = canvas(256);
    g.fillStyle = '#f3ead6'; g.fillRect(0, 0, 256, 256);
    h.fillStyle = '#fff'; h.fillRect(0, 0, 256, 256);
    for (const d of dots[n]) {
      const x = 68 + (d % 3) * 60, y = 68 + Math.floor(d / 3) * 60, R = n === 1 ? 32 : 23;
      const q = g.createRadialGradient(x - 5, y - 6, 2, x, y, R);
      const one = n === 1;
      q.addColorStop(0, one ? '#6d0f0a' : '#050505'); q.addColorStop(0.8, one ? '#a81c14' : '#1b1b1b'); q.addColorStop(1, one ? '#c4362c' : '#4a4640');
      g.fillStyle = q; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      const w = h.createRadialGradient(x, y, 3, x, y, R + 2);
      w.addColorStop(0, '#000'); w.addColorStop(1, '#fff');
      h.fillStyle = w; h.beginPath(); h.arc(x, y, R + 2, 0, 7); h.fill();
    }
    return new THREE.MeshPhysicalMaterial({ map: texture(c), bumpMap: texture(b, false), bumpScale: 3, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.15 });
  });
}
