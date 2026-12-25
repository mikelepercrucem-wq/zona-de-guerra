import {
  TILE, COLS, ROWS, WORLD_W, WORLD_H, MAP, FLOOR, WALL, WATER, BUSH, CRATE,
  FLAGS, PICKUPS, FLAG_RADIUS, GRENADE, CLASSES, tileAt, stopsBullet,
} from './shared.js';
import { input, stick, STICK } from './input.js';

export const TEAM = ['#52aeff', '#ff7448'];
const TEAM_DARK = ['#235e94', '#a03d1f'];
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const FONT = '"Roboto Condensed","Arial Narrow",system-ui,sans-serif';

export const view = { w: 0, h: 0, scale: 1, dpr: 1, x: WORLD_W / 2, y: WORLD_H / 2 };

export function resize() {
  view.dpr = Math.min(devicePixelRatio || 1, 2);
  view.w = innerWidth;
  view.h = innerHeight;
  canvas.width = view.w * view.dpr;
  canvas.height = view.h * view.dpr;
  // La misma superficie visible para todos, en vertical u horizontal.
  view.scale = Math.sqrt((view.w * view.h) / (900 * 500));
  // Margen de la muesca de la pantalla
  const cs = getComputedStyle(document.documentElement);
  view.padX = parseFloat(cs.getPropertyValue('--sal')) || 0;
  view.padY = parseFloat(cs.getPropertyValue('--sat')) || 0;
}
addEventListener('resize', resize);
resize();

// ---------- Terreno (se dibuja una sola vez) ----------

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const MS = 1.5;
function layer(draw) {
  const c = document.createElement('canvas');
  c.width = WORLD_W * MS;
  c.height = WORLD_H * MS;
  const g = c.getContext('2d');
  g.scale(MS, MS);
  draw(g);
  return c;
}
const at = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? WALL : MAP[y * COLS + x]);
const eachTile = (type, fn) => {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (at(x, y) === type) fn(x, y, x * TILE, y * TILE);
};

const ground = layer((g) => {
  const r = rng(7);
  g.fillStyle = '#8a8258';
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  // Manchas de pasto y tierra
  for (let i = 0; i < 420; i++) {
    g.fillStyle = r() < 0.55 ? 'rgba(98,112,62,.16)' : 'rgba(170,146,98,.16)';
    g.beginPath();
    g.ellipse(r() * WORLD_W, r() * WORLD_H, 30 + r() * 90, 20 + r() * 60, r() * 3, 0, 7);
    g.fill();
  }
  // Huellas de vehículos entre las bases y el centro
  g.lineCap = 'butt';
  for (const [y0, y1] of [[14, 4], [14, 24], [16.6, 16.6]]) {
    for (const off of [-13, 13]) {
      g.strokeStyle = 'rgba(70,60,36,.28)';
      g.lineWidth = 9;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(3 * TILE, y0 * TILE + off);
      g.bezierCurveTo(12 * TILE, y0 * TILE + off, 14 * TILE, y1 * TILE + off, 22 * TILE, y1 * TILE + off);
      g.bezierCurveTo(30 * TILE, y1 * TILE + off, 32 * TILE, y0 * TILE + off, 41 * TILE, y0 * TILE + off);
      g.stroke();
    }
  }
  g.setLineDash([]);
  // Cráteres
  for (let i = 0; i < 34; i++) {
    const x = r() * WORLD_W, y = r() * WORLD_H, s = 12 + r() * 20;
    if (tileAt(x, y) !== FLOOR) continue;
    g.fillStyle = 'rgba(58,48,30,.35)';
    g.beginPath(); g.ellipse(x, y, s, s * 0.85, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(40,33,20,.4)';
    g.beginPath(); g.ellipse(x + 2, y + 2, s * 0.6, s * 0.5, 0, 0, 7); g.fill();
  }
  // Piedras y matas
  for (let i = 0; i < 900; i++) {
    const x = r() * WORLD_W, y = r() * WORLD_H;
    g.fillStyle = r() < 0.6 ? 'rgba(72,86,44,.6)' : 'rgba(196,182,140,.5)';
    g.fillRect(x, y, 2 + r() * 3, 2 + r() * 2);
  }
  // Suelo de las bases
  [[0, 1], [1, COLS - 6]].forEach(([team, x]) => {
    g.fillStyle = TEAM[team] + '26';
    g.fillRect(x * TILE, 10 * TILE, 5 * TILE, 8 * TILE);
    g.strokeStyle = TEAM[team] + '88';
    g.lineWidth = 3;
    g.setLineDash([16, 10]);
    g.strokeRect(x * TILE + 4, 10 * TILE, 5 * TILE - 8, 8 * TILE);
    g.setLineDash([]);
  });
  // Agua
  eachTile(WATER, (x, y, px, py) => { g.fillStyle = '#6d6a45'; g.fillRect(px - 5, py - 5, TILE + 10, TILE + 10); });
  eachTile(WATER, (x, y, px, py) => {
    g.fillStyle = '#3d6e74';
    g.fillRect(px, py, TILE, TILE);
    g.strokeStyle = 'rgba(190,225,220,.35)';
    g.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wx = px + 6 + r() * 20, wy = py + 10 + r() * 28;
      g.beginPath(); g.moveTo(wx, wy); g.quadraticCurveTo(wx + 7, wy - 4, wx + 14, wy); g.stroke();
    }
  });
  // Sombras y muros con volumen
  g.fillStyle = 'rgba(30,26,14,.38)';
  for (const t of [WALL, CRATE]) eachTile(t, (x, y, px, py) => g.fillRect(px + 7, py + 9, TILE, TILE));
  eachTile(WALL, (x, y, px, py) => {
    g.fillStyle = '#5d5f55';
    g.fillRect(px, py, TILE, TILE);
    g.fillStyle = '#83857a';
    g.fillRect(px, py, TILE, at(x, y + 1) === WALL ? TILE : TILE - 11);
    g.fillStyle = 'rgba(255,255,255,.13)';
    if (at(x, y - 1) !== WALL) g.fillRect(px, py, TILE, 4);
    if (at(x - 1, y) !== WALL) g.fillRect(px, py, 4, TILE - 11);
    g.fillStyle = 'rgba(40,40,32,.3)';
    for (let i = 0; i < 4; i++) g.fillRect(px + r() * 40, py + r() * 30, 2 + r() * 7, 2);
  });
  eachTile(CRATE, (x, y, px, py) => {
    g.fillStyle = '#5a4122';
    g.fillRect(px + 1, py + 1, TILE - 2, TILE - 1);
    g.fillStyle = '#a57c45';
    g.fillRect(px + 1, py + 1, TILE - 2, TILE - 11);
    g.strokeStyle = '#6f5029';
    g.lineWidth = 3;
    g.strokeRect(px + 4, py + 4, TILE - 8, TILE - 17);
    g.beginPath(); g.moveTo(px + 5, py + 5); g.lineTo(px + TILE - 5, py + TILE - 14); g.stroke();
  });
});

const foliage = layer((g) => {
  const r = rng(21);
  for (const pass of [0, 1, 2]) {
    eachTile(BUSH, (x, y, px, py) => {
      for (let i = 0; i < 6; i++) {
        g.fillStyle = [['#2f4423', '#364d28'], ['#46632f', '#3f5a2b'], ['#5d7f3b', '#6a8c44']][pass][i % 2];
        g.beginPath();
        g.arc(px + 4 + r() * 40, py + 4 + r() * 40, [17, 12, 6][pass], 0, 7);
        g.fill();
      }
    });
  }
});

const mini = (() => {
  const c = document.createElement('canvas');
  c.width = COLS * 3; c.height = ROWS * 3;
  const g = c.getContext('2d');
  g.fillStyle = '#5c5a40'; g.fillRect(0, 0, c.width, c.height);
  const colors = { [WALL]: '#b0b1a4', [CRATE]: '#a57c45', [WATER]: '#3d6e74', [BUSH]: '#46632f' };
  for (const t in colors) { g.fillStyle = colors[t]; eachTile(+t, (x, y) => g.fillRect(x * 3, y * 3, 3, 3)); }
  return c;
})();

// ---------- Efectos ----------

const particles = [], texts = [], grenades = [], marks = [], bullets = new Map();
let shake = 0;

export function clearEffects() {
  particles.length = texts.length = grenades.length = marks.length = 0;
  bullets.clear();
  shake = 0;
}
const spark = (x, y, a, v, life, size, color, drag = 3) => {
  if (particles.length < 350) particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size, color, drag });
};
export const fx = {
  shake(n) { shake = Math.min(16, shake + n); },
  bullet(id, x, y, a, cls, team) {
    const c = CLASSES[cls];
    bullets.set(id, { x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 26, a, v: c.bullet, left: c.range - 26, len: cls === 'sniper' ? 90 : cls === 'asalto' ? 30 : 16, team });
    if (stopsBullet(tileAt(x + Math.cos(a) * 26, y + Math.sin(a) * 26))) bullets.delete(id);
    for (let i = 0; i < 2; i++) spark(x + Math.cos(a) * 30, y + Math.sin(a) * 30, a + (Math.random() - 0.5) * 0.8, 120 + Math.random() * 160, 0.09, 6, '#ffe28a');
  },
  hasBullet: (id) => bullets.has(id),
  endBullet(id) { bullets.delete(id); },
  hit(x, y) { for (let i = 0; i < 6; i++) spark(x, y, Math.random() * 7, 60 + Math.random() * 130, 0.3, 3.5, '#b3261a'); },
  death(x, y) {
    for (let i = 0; i < 22; i++) spark(x, y, Math.random() * 7, 40 + Math.random() * 190, 0.55, 5, i % 3 ? '#b3261a' : '#4c4a38');
    marks.push({ x, y, s: 20, c: 'rgba(110,26,16,.45)', life: 14 });
  },
  text(x, y, s, color) { texts.push({ x: x + (Math.random() - 0.5) * 18, y: y - 22, s, color, life: 0.8 }); },
  grenade(x0, y0, x1, y1) { grenades.push({ x0, y0, x1, y1, t: 0 }); },
  boom(x, y) {
    for (let i = 0; i < 26; i++) spark(x, y, Math.random() * 7, 60 + Math.random() * 420, 0.5, 11, ['#ffd76a', '#ff9238', '#e4502a'][i % 3], 4);
    for (let i = 0; i < 16; i++) spark(x, y, Math.random() * 7, 20 + Math.random() * 130, 1.1, 18, 'rgba(60,56,46,.7)', 2);
    marks.push({ x, y, s: 46, c: 'rgba(30,26,18,.5)', life: 20 });
  },
};

function stepEffects(dt) {
  for (const [id, b] of bullets) {
    let d = Math.min(b.v * dt, b.left);
    b.left -= d;
    while (d > 0) {
      const s = Math.min(10, d);
      d -= s;
      b.x += Math.cos(b.a) * s;
      b.y += Math.sin(b.a) * s;
      if (stopsBullet(tileAt(b.x, b.y))) {
        for (let i = 0; i < 4; i++) spark(b.x, b.y, b.a + Math.PI + (Math.random() - 0.5) * 2, 60 + Math.random() * 110, 0.25, 3, '#e6dcb4');
        b.left = 0;
        break;
      }
    }
    if (b.left <= 0) bullets.delete(id);
  }
  const age = (arr, fn) => { for (let i = arr.length - 1; i >= 0; i--) if (fn(arr[i])) arr.splice(i, 1); };
  age(particles, (p) => {
    p.x += p.vx * dt; p.y += p.vy * dt;
    const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k;
    return (p.life -= dt) <= 0;
  });
  age(texts, (t) => { t.y -= 38 * dt; return (t.life -= dt) <= 0; });
  age(marks, (m) => (m.life -= dt) <= 0);
  age(grenades, (g) => (g.t += dt) > GRENADE.fuse);
  shake *= Math.exp(-7 * dt);
}

// ---------- Dibujo ----------

function soldier(p, isMe) {
  const { x, y, a, cls } = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(25,22,12,.35)';
  ctx.beginPath(); ctx.ellipse(4, 6, 17, 15, 0, 0, 7); ctx.fill();
  if (isMe) {
    ctx.strokeStyle = 'rgba(255,197,61,.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.stroke();
  }
  ctx.rotate(a);
  // Botas en movimiento
  const step = Math.sin(p.walk || 0) * 7;
  ctx.fillStyle = '#2b2a20';
  ctx.fillRect(-5 + step, -11, 11, 7);
  ctx.fillRect(-5 - step, 4, 11, 7);
  // Mochila y hombros
  ctx.fillStyle = '#4d4a33';
  ctx.fillRect(-17, -8, 9, 16);
  ctx.fillStyle = TEAM_DARK[p.team];
  ctx.beginPath(); ctx.ellipse(-1, 0, 10, 16, 0, 0, 7); ctx.fill();
  // Arma
  ctx.fillStyle = '#1f211d';
  if (cls === 'sniper') { ctx.fillRect(6, 1, 34, 4); ctx.fillRect(14, -1, 9, 3); }
  else if (cls === 'escopeta') { ctx.fillRect(6, 0, 23, 6); ctx.fillStyle = '#7a5630'; ctx.fillRect(12, 0, 8, 6); }
  else { ctx.fillRect(6, 0, 26, 5); ctx.fillRect(14, 4, 4, 7); }
  // Manos
  ctx.fillStyle = '#d8a778';
  ctx.beginPath(); ctx.arc(9, 5, 4, 0, 7); ctx.arc(19, 0, 4, 0, 7); ctx.fill();
  // Casco
  ctx.fillStyle = TEAM[p.team];
  ctx.beginPath(); ctx.arc(-1, 0, 10, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  ctx.beginPath(); ctx.arc(-3, -3, 5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(5, -6, 3, 12);
  ctx.restore();
  if (p.flags & 1) {
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(x, y, 26, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function label(p, isMe) {
  if (!isMe) {
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20,24,16,.75)';
    ctx.strokeText(p.name, p.x, p.y - 32);
    ctx.fillStyle = TEAM[p.team];
    ctx.fillText(p.name, p.x, p.y - 32);
  }
  ctx.fillStyle = 'rgba(20,24,16,.75)';
  ctx.fillRect(p.x - 19, p.y - 28, 38, 5);
  ctx.fillStyle = isMe ? '#7fd05e' : TEAM[p.team];
  ctx.fillRect(p.x - 18, p.y - 27, (36 * p.hp) / 100, 3);
}

function drawFlag(f, i, state, time) {
  const [owner, progress] = state || [-1, 0];
  const color = owner < 0 ? '#e9e5cf' : TEAM[owner];
  ctx.fillStyle = owner < 0 ? 'rgba(233,229,207,.09)' : TEAM[owner] + '22';
  ctx.beginPath(); ctx.arc(f.x, f.y, FLAG_RADIUS, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(233,229,207,.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  if (progress) {
    ctx.strokeStyle = TEAM[progress > 0 ? 0 : 1];
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(f.x, f.y, FLAG_RADIUS, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.abs(progress)) / 100); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(25,22,12,.35)';
  ctx.beginPath(); ctx.ellipse(f.x + 4, f.y + 3, 12, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#ddd8c0';
  ctx.fillRect(f.x - 2, f.y - 58, 4, 60);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(f.x + 2, f.y - 57);
  for (let k = 0; k <= 6; k++) ctx.lineTo(f.x + 2 + k * 6, f.y - 57 + Math.sin(time * 4 + k * 0.8) * (k * 0.5));
  for (let k = 6; k >= 0; k--) ctx.lineTo(f.x + 2 + k * 6, f.y - 32 + Math.sin(time * 4 + k * 0.8) * (k * 0.5));
  ctx.fill();
  ctx.fillStyle = '#1b211a';
  ctx.font = `800 18px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(f.name, f.x + 19, f.y - 38);
}

function drawPickup(k, time) {
  const y = k.y + Math.sin(time * 3) * 2;
  ctx.fillStyle = 'rgba(25,22,12,.35)';
  ctx.beginPath(); ctx.ellipse(k.x + 3, k.y + 13, 15, 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = k.kind === 'med' ? '#f3efe0' : '#5f6b3d';
  ctx.fillRect(k.x - 14, y - 11, 28, 22);
  if (k.kind === 'med') {
    ctx.fillStyle = '#2f9e5b';
    ctx.fillRect(k.x - 3, y - 8, 6, 16);
    ctx.fillRect(k.x - 8, y - 3, 16, 6);
  } else {
    ctx.fillStyle = '#ffc53d';
    ctx.beginPath(); ctx.arc(k.x, y + 1, 6, 0, 7); ctx.fill();
    ctx.fillRect(k.x - 2, y - 8, 4, 5);
  }
}

function drawStick(s, color) {
  const v = stick(s);
  ctx.fillStyle = 'rgba(27,33,26,.35)';
  ctx.strokeStyle = 'rgba(239,228,196,.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.x0, s.y0, STICK, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(s.x0 + v.x * STICK, s.y0 + v.y * STICK, 25, 0, 7); ctx.fill();
}

function drawHints() {
  const y = view.h - (view.w < 560 ? 116 : 84);
  ctx.font = `600 13px ${FONT}`;
  ctx.textAlign = 'center';
  for (const [side, x, text] of [['left', 92, 'Mover'], ['right', view.w - 92, 'Apuntar']]) {
    if (input[side]) continue;
    ctx.strokeStyle = 'rgba(239,228,196,.4)';
    ctx.fillStyle = 'rgba(27,33,26,.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, STICK, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(239,228,196,.85)';
    ctx.fillText(text, x, y + 4);
  }
}

function drawMini(scene) {
  const w = Math.min(132, view.w * 0.26), k = w / WORLD_W, h = WORLD_H * k;
  // En vertical va debajo del marcador para no taparlo.
  const x = 10 + view.padX, y = (view.w < 560 ? 64 : 10) + view.padY;
  ctx.globalAlpha = 0.88;
  ctx.drawImage(mini, x, y, w, h);
  ctx.globalAlpha = 1;
  FLAGS.forEach((f, i) => {
    const o = scene.flags[i]?.[0] ?? -1;
    ctx.fillStyle = o < 0 ? '#f4f0dc' : TEAM[o];
    ctx.fillRect(x + f.x * k - 4, y + f.y * k - 4, 8, 8);
  });
  for (const p of scene.players) {
    ctx.fillStyle = p.id === scene.meId ? '#ffc53d' : TEAM[p.team];
    ctx.beginPath(); ctx.arc(x + p.x * k, y + p.y * k, p.id === scene.meId ? 3.5 : 2.5, 0, 7); ctx.fill();
  }
}

// scene: { focus:{x,y}, players, flags, pickups, meId, me, playing }
export function render(scene, dt, time) {
  stepEffects(dt);
  const s = view.scale, vw = view.w / s, vh = view.h / s;
  const clamp = (v, half, max) => (half * 2 >= max ? max / 2 : Math.max(half - 30, Math.min(max - half + 30, v)));
  view.x = clamp(scene.focus.x, vw / 2, WORLD_W);
  view.y = clamp(scene.focus.y, vh / 2, WORLD_H);
  const ox = view.x - vw / 2 + (Math.random() - 0.5) * shake;
  const oy = view.y - vh / 2 + (Math.random() - 0.5) * shake;

  const D = view.dpr;
  ctx.setTransform(D, 0, 0, D, 0, 0);
  ctx.fillStyle = '#2c2f27';
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.setTransform(s * D, 0, 0, s * D, -ox * s * D, -oy * s * D);

  // Solo se copia la parte visible del terreno.
  const blit = (img) => {
    const x0 = Math.max(0, ox), y0 = Math.max(0, oy);
    const w = Math.min(WORLD_W, ox + vw) - x0, h = Math.min(WORLD_H, oy + vh) - y0;
    if (w > 0 && h > 0) ctx.drawImage(img, x0 * MS, y0 * MS, w * MS, h * MS, x0, y0, w, h);
  };
  blit(ground);

  for (const m of marks) {
    ctx.globalAlpha = Math.min(1, m.life / 3);
    ctx.fillStyle = m.c;
    ctx.beginPath(); ctx.ellipse(m.x, m.y, m.s, m.s * 0.8, 0, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  FLAGS.forEach((f, i) => drawFlag(f, i, scene.flags[i], time));
  PICKUPS.forEach((k, i) => { if (scene.pickups[i]) drawPickup(k, time); });

  // Guía de puntería
  const me = scene.me;
  if (me && input.aiming) {
    const range = CLASSES[me.cls].range;
    let d = 30;
    while (d < range && !stopsBullet(tileAt(me.x + Math.cos(me.a) * d, me.y + Math.sin(me.a) * d))) d += 8;
    ctx.strokeStyle = me.cls === 'sniper' ? 'rgba(255,70,50,.7)' : 'rgba(255,240,200,.32)';
    ctx.lineWidth = me.cls === 'sniper' ? 2 : 3;
    ctx.beginPath();
    ctx.moveTo(me.x + Math.cos(me.a) * 34, me.y + Math.sin(me.a) * 34);
    ctx.lineTo(me.x + Math.cos(me.a) * d, me.y + Math.sin(me.a) * d);
    ctx.stroke();
  }

  for (const p of scene.players) soldier(p, p.id === scene.meId);

  ctx.lineCap = 'round';
  for (const b of bullets.values()) {
    ctx.strokeStyle = b.team === 0 ? '#d9f0ff' : '#ffe0b0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - Math.cos(b.a) * b.len, b.y - Math.sin(b.a) * b.len);
    ctx.stroke();
  }

  blit(foliage);
  // Tu propio soldado se transparenta a través del matorral.
  if (me && tileAt(me.x, me.y) === BUSH) {
    ctx.globalAlpha = 0.55;
    soldier(me, true);
    ctx.globalAlpha = 1;
  }

  for (const g of grenades) {
    const k = Math.min(1, g.t / 0.6);
    const x = g.x0 + (g.x1 - g.x0) * k, y = g.y0 + (g.y1 - g.y0) * k, z = Math.sin(k * Math.PI) * 50;
    ctx.strokeStyle = `rgba(255,80,50,${0.35 + 0.3 * Math.sin(g.t * 22)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(g.x1, g.y1, GRENADE.radius, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(25,22,12,.4)';
    ctx.beginPath(); ctx.ellipse(x, y + 3, 6, 4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#35401f';
    ctx.beginPath(); ctx.arc(x, y - z, 7, 0, 7); ctx.fill();
  }
  for (const p of particles) {
    ctx.globalAlpha = p.life / p.max;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + (0.5 * p.life) / p.max), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of scene.players) label(p, p.id === scene.meId);
  ctx.textAlign = 'center';
  ctx.font = `800 17px ${FONT}`;
  for (const t of texts) {
    ctx.globalAlpha = Math.min(1, t.life * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20,24,16,.8)';
    ctx.strokeText(t.s, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.s, t.x, t.y);
  }
  ctx.globalAlpha = 1;

  ctx.setTransform(D, 0, 0, D, 0, 0);
  if (!scene.playing) {
    ctx.fillStyle = 'rgba(27,33,26,.45)';
    ctx.fillRect(0, 0, view.w, view.h);
    return;
  }
  drawMini(scene);
  if (input.touch) {
    if (me) drawHints();
    if (input.left) drawStick(input.left, 'rgba(239,228,196,.75)');
    if (input.right) drawStick(input.right, 'rgba(255,197,61,.85)');
  }
}
