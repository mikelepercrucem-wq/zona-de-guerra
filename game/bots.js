// Soldados controlados por la computadora, para que siempre haya batalla.
import {
  TILE, COLS, ROWS, MAP, CLASSES, FLAGS, PICKUPS, FLAG_RADIUS, GRENADE, DT,
  isSolid, clearShot,
} from '../public/shared.js';

const NAMES = ['Rayo', 'Halcón', 'Trueno', 'Lince', 'Cobra', 'Zorro', 'Titán', 'Sombra', 'Jaguar', 'Fénix', 'Lobo', 'Furia'];

export function botName(used) {
  const free = NAMES.filter((n) => !used.has(n));
  return free.length ? free[Math.floor(Math.random() * free.length)] : 'Recluta';
}

// Mapa de distancias hacia un destino. El terreno no cambia, así que se guarda.
const fields = new Map();
export function distanceField(px, py) {
  const key = px + ',' + py;
  let f = fields.get(key);
  if (f) return f;
  f = new Int16Array(COLS * ROWS).fill(-1);
  // Si el destino cae en el borde entre casillas cuentan las de ambos lados;
  // elegir solo una favorecería a un equipo.
  const queue = [];
  for (const y of new Set([Math.floor(py / TILE), Math.ceil(py / TILE) - 1])) {
    for (const x of new Set([Math.floor(px / TILE), Math.ceil(px / TILE) - 1])) {
      const c = y * COLS + x;
      if (isSolid(MAP[c])) continue;
      f[c] = 0;
      queue.push(c);
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    for (const d of [1, -1, COLS, -COLS]) {
      const n = c + d;
      if (n < 0 || n >= f.length || f[n] !== -1 || isSolid(MAP[n])) continue;
      f[n] = f[c] + 1;
      queue.push(n);
    }
  }
  fields.set(key, f);
  return f;
}

function directionTo(p, goal) {
  const field = distanceField(goal.x, goal.y);
  const cx = Math.floor(p.x / TILE), cy = Math.floor(p.y / TILE);
  const free = (x, y) => field[y * COLS + x] >= 0;
  let best = field[cy * COLS + cx];
  if (best <= 0) return [goal.x - p.x, goal.y - p.y];
  let tx = cx, ty = cy;
  // Cada equipo revisa las casillas en orden espejado, como el mapa.
  const s = p.team === 0 ? 1 : -1;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const dx = i * s, dy = j * s;
      if (!free(cx + dx, cy + dy)) continue;
      // En diagonal solo si no se roza una esquina.
      if (dx && dy && !(free(cx + dx, cy) && free(cx, cy + dy))) continue;
      const d = field[(cy + dy) * COLS + cx + dx];
      if (d < best) { best = d; tx = cx + dx; ty = cy + dy; }
    }
  }
  return [(tx + 0.5) * TILE - p.x, (ty + 0.5) * TILE - p.y];
}

function chooseGoal(room, bot) {
  if (bot.hp < CLASSES[bot.cls].hp * 0.4) {
    const kits = PICKUPS.filter((k, i) => k.kind === 'med' && room.pickups[i] <= 0);
    kits.sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y));
    if (kits[0]) return kits[0];
  }
  let best = FLAGS[1], bestScore = Infinity;
  FLAGS.forEach((f, i) => {
    const mine = room.flags[i].owner === bot.team;
    const score = Math.hypot(f.x - bot.x, f.y - bot.y) + (mine ? 900 : 0) + Math.random() * 500;
    if (score < bestScore) { bestScore = score; best = f; }
  });
  return best;
}

export function thinkBot(room, bot) {
  const b = (bot.brain ??= { goal: null, goalT: 0, scanT: 0, target: null, seen: 0, strafe: 1, strafeT: 0, err: 0 });
  const input = bot.input;
  input.fire = input.reload = input.nade = false;

  b.goalT -= DT;
  if (!b.goal || b.goalT <= 0) {
    b.goal = chooseGoal(room, bot);
    b.goalT = 5 + Math.random() * 5;
  }

  const cls = CLASSES[bot.cls];
  b.scanT -= DT;
  if (b.scanT <= 0) {
    b.scanT = 0.25;
    b.err = (Math.random() - 0.5) * 0.24;
    let best = null, bestD = Math.min(cls.range * 0.95, 560);
    for (const o of room.players.values()) {
      if (o.team === bot.team || !o.alive || room.isHiddenFrom(o, bot.team)) continue;
      const d = Math.hypot(o.x - bot.x, o.y - bot.y);
      if (d < bestD && clearShot(bot.x, bot.y, o.x, o.y)) { best = o; bestD = d; }
    }
    if (best !== b.target) { b.target = best; b.seen = 0; }
  }

  let [mx, my] = directionTo(bot, b.goal);
  const goalD = Math.hypot(b.goal.x - bot.x, b.goal.y - bot.y);
  // Dentro de la bandera patrulla en círculo en vez de quedarse quieto.
  if (goalD < FLAG_RADIUS * 0.5) { [mx, my] = [-(bot.y - b.goal.y) || 1, bot.x - b.goal.x]; }
  let len = Math.hypot(mx, my) || 1;
  mx /= len; my /= len;
  input.angle = Math.atan2(my, mx);

  const t = b.target;
  if (t && t.alive) {
    b.seen += DT;
    const dx = t.x - bot.x, dy = t.y - bot.y, d = Math.hypot(dx, dy) || 1;
    input.angle = Math.atan2(dy, dx) + b.err;
    if (b.seen > 0.4) input.fire = true;
    b.strafeT -= DT;
    if (b.strafeT <= 0) { b.strafe = Math.random() < 0.5 ? -1 : 1; b.strafeT = 0.5 + Math.random(); }
    mx = mx * 0.6 + (-dy / d) * b.strafe * 0.7;
    my = my * 0.6 + (dx / d) * b.strafe * 0.7;
    if (bot.nades > 0 && d > 180 && d < GRENADE.range + 40 && Math.random() < 0.006) input.nade = true;
  } else if (bot.ammo < cls.mag * 0.4) {
    input.reload = true;
  }
  input.mx = mx;
  input.my = my;
}
