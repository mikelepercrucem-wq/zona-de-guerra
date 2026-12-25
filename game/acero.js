// Frente de Acero: estrategia en tiempo real. El servidor simula todo y a cada
// jugador solo le envía lo que sus tropas pueden ver.
import { randomInt } from 'node:crypto';
import {
  N, TICKS, MAX_UNITS, START_MONEY, MODES, BASES, WEAPONS, BUILDS, UNITS, SILO_TIME, MISSILE_TIME, MISSILE_RADIUS, MISSILE_DAMAGE,
  terrain, oreStart, inside, reveal, canBuild, missing, queueOf, teamOf,
} from '../public/acero/reglas.js';
import { botThink } from './acero-bot.js';

const DT = 1 / TICKS, FAR = 65535;
const PUBLIC_WAIT_MS = 20_000, BOT_AFTER_MS = 12_000;
const BOT_NAMES = ['Cóndor', 'Jaguar', 'Trueno', 'Halcón', 'Puma'];
const DIRS = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]];
const tileOf = (x, y) => Math.floor(y) * N + Math.floor(x);
const level = (n) => (n <= 0 ? 0 : n < 200 ? 1 : n < 450 ? 2 : 3);
const num = (v) => (Number.isFinite(v) ? v : NaN);

export class AceroRoom {
  constructor(code, { isPublic = false, tipo = 'todos', nivel = 1, now = Date.now(), rnd = Math.random } = {}) {
    this.code = code;
    this.isPublic = isPublic;
    this.mode = MODES[tipo] ? tipo : 'todos';
    this.level = nivel === 2 ? 2 : 1;
    this.rnd = rnd;
    this.now = now;
    this.seats = [null, null, null, null];
    this.phase = 'lobby';
    this.until = isPublic ? now + PUBLIC_WAIT_MS : Infinity;
    this.winner = -1;
    this.emptySince = 0;
    this.lastStep = now;
    this.tick = 0;
    this.world = [];
    this.units = new Map();
    this.builds = new Map();
  }

  get places() { return MODES[this.mode].seats; }
  get humans() { return this.seats.filter((s) => s && !s.bot && s.send).length; }
  get host() { return this.seats.findIndex((s) => s && !s.bot && s.send); }
  team(seat) { return teamOf(this.mode, seat); }

  // ---------- Jugadores ----------

  join({ name, send, key }) {
    let i = this.seats.findIndex((s) => s && !s.bot && s.key === key);
    if (i < 0) {
      i = this.places.find((k) => !this.seats[k]) ?? -1;
      // A una partida empezada se entra tomando el lugar de un bot que siga en pie.
      if (i < 0 && this.phase === 'play') i = this.places.find((k) => this.seats[k].bot && this.world[k].alive) ?? -1;
      if (i < 0) return -1;
    }
    this.seats[i] = { name, send, key, bot: false, fresh: true, goneAt: 0 };
    this.emptySince = 0;
    this.lobby();
    return i;
  }

  leave(i, send) {
    const s = this.seats[i];
    if (!s || s.send !== send) return;
    s.send = null;
    s.goneAt = this.now;
    if (this.phase === 'lobby') this.seats[i] = null;
    if (!this.humans) this.emptySince = this.now;
    this.lobby();
  }

  // En la sala de espera se puede cambiar a un lugar libre. Devuelve el nuevo.
  moveSeat(from, to) {
    if (this.phase !== 'lobby' || !this.places.includes(to) || this.seats[to]) return from;
    this.seats[to] = this.seats[from];
    this.seats[from] = null;
    return to;
  }

  start() {
    if (this.phase === 'play') return;
    const used = new Set(this.seats.filter(Boolean).map((s) => s.name));
    for (const i of this.places) {
      const s = this.seats[i];
      if (s && (s.bot || s.send)) continue;
      const name = BOT_NAMES.find((n) => !used.has(n));
      used.add(name);
      this.seats[i] = { name, bot: true, send: null };
    }
    this.block = Uint8Array.from(terrain, (t) => (t ? 1 : 0));
    this.ore = Uint16Array.from(oreStart);
    this.oreLevel = Uint8Array.from(this.ore, level);
    this.version = 1; // cambia cuando cambian los obstáculos
    this.fields = new Map();
    this.units = new Map();
    this.builds = new Map();
    this.shells = [];
    this.events = [];
    this.nextId = 1;
    this.tick = 0;
    this.winner = -1;
    this.vis = [0, 1, 2, 3].map(() => new Uint8Array(N * N));
    this.world = this.seats.map((s) => ({
      alive: !!s, money: START_MONEY, power: [0, 0], silo: -1, warnAt: -999, known: new Set(), seen: new Uint8Array(N * N), own: [], stats: { made: 0, killed: 0 },
      queues: { e: { list: [], t: 0, ready: false }, i: { list: [], t: 0 }, v: { list: [], t: 0 } },
    }));
    for (const i of this.places) {
      const [x, y] = BASES[i], dx = Math.sign(32 - x), dy = Math.sign(32 - y);
      this.addBuild(i, 'base', x - 1, y - 1);
      ['fusilero', 'fusilero', 'fusilero', 'jeep'].forEach((t, k) => this.addUnit(i, t, x + 0.5 + dx * 3.2, y + 0.5 + dy * (k - 1)));
      this.seats[i].fresh = true;
    }
    this.phase = 'play';
    this.lastStep = this.now;
    this.look();
    this.lobby();
    this.broadcast();
  }

  alive() { return this.places.filter((i) => this.world[i]?.alive); }

  // ---------- Objetos ----------

  addBuild(s, type, x, y) {
    const d = BUILDS[type], b = { id: this.nextId++, type, s, x, y, cx: x + d.w / 2, cy: y + d.h / 2, hp: d.hp, build: true, cool: 0, target: 0, tur: 0, fix: false, rally: null, hitAt: -999 };
    this.builds.set(b.id, b);
    this.setBlock(b, 1);
    for (const u of this.units.values()) if (this.block[tileOf(u.x, u.y)]) this.unstick(u);
    return b;
  }
  setBlock(b, v) {
    const d = BUILDS[b.type];
    for (let y = b.y; y < b.y + d.h; y++) for (let x = b.x; x < b.x + d.w; x++) this.block[y * N + x] = v;
    this.version++;
  }
  addUnit(s, type, x, y) {
    const u = { id: this.nextId++, type, s, x, y, dir: 0, tur: 0, hp: UNITS[type].hp, order: '', ox: x, oy: y, hx: x, hy: y, goal: -1, target: 0, cool: 0, load: 0, wait: 0, still: 0, chase: -1, chaseAt: 0, hitAt: -999, idleAt: this.tick, moving: false };
    this.units.set(u.id, u);
    if (this.block[tileOf(x, y)]) this.unstick(u);
    return u;
  }
  freeNear(tile) {
    const x0 = tile % N, y0 = (tile / N) | 0;
    for (let r = 0; r < 14; r++) for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) {
      if (Math.max(Math.abs(x - x0), Math.abs(y - y0)) === r && inside(x, y) && !this.block[y * N + x]) return y * N + x;
    }
    return tile;
  }
  unstick(u) {
    const t = this.freeNear(tileOf(u.x, u.y));
    u.x = (t % N) + 0.5; u.y = ((t / N) | 0) + 0.5;
  }
  get(id) { return this.units.get(id) || this.builds.get(id); }
  owned(s) { return this.world[s].ownedSet || new Set([...this.builds.values()].filter((b) => b.s === s).map((b) => b.type)); }

  // Distancia desde (x, y) al borde del objetivo
  gap(x, y, t) {
    if (!t.build) return Math.hypot(t.x - x, t.y - y);
    const d = BUILDS[t.type], dx = Math.max(t.x - x, 0, x - (t.x + d.w)), dy = Math.max(t.y - y, 0, y - (t.y + d.h));
    return Math.hypot(dx, dy);
  }
  sees(team, t) {
    if (this.team(t.s) === team) return true;
    const v = this.vis[team];
    if (!t.build) return !!v[tileOf(t.x, t.y)];
    const d = BUILDS[t.type];
    for (let y = t.y; y < t.y + d.h; y++) for (let x = t.x; x < t.x + d.w; x++) if (v[y * N + x]) return true;
    return false;
  }
  look() {
    for (const v of this.vis) v.fill(0);
    for (const u of this.units.values()) reveal(this.vis[this.team(u.s)], u.x, u.y, UNITS[u.type].vista);
    for (const b of this.builds.values()) reveal(this.vis[this.team(b.s)], b.cx, b.cy, BUILDS[b.type].vista);
    for (const i of this.places) {
      const w = this.world[i], v = this.vis[this.team(i)];
      for (let k = 0; k < v.length; k++) if (v[k]) w.seen[k] = 1;
      const radar = w.power[0] >= w.power[1] && this.owned(i).has('radar');
      for (const b of this.builds.values()) if (!w.known.has(b.id) && (radar || this.sees(this.team(i), b))) w.known.add(b.id);
    }
  }

  // ---------- Caminos ----------
  // Un "campo" guarda la distancia de cada casilla a un destino. Todo el grupo
  // que va al mismo sitio comparte el mismo cálculo.

  field(key, seeds) {
    let f = this.fields.get(key);
    if (f && f.version === this.version) { f.used = this.tick; return f.d; }
    const d = f ? f.d : new Uint16Array(N * N), buckets = [[], [], [], [], [], [], [], []];
    d.fill(FAR);
    for (const s of seeds) { d[s] = 0; buckets[0].push(s); }
    let left = seeds.length;
    for (let c = 0; left > 0; c++) {
      const b = buckets[c & 7];
      for (let i = 0; i < b.length; i++) {
        const n = b[i];
        left--;
        if (d[n] !== c) continue;
        const x = n % N, y = (n / N) | 0;
        for (const [dx, dy, w] of DIRS) {
          if (!inside(x + dx, y + dy)) continue;
          const m = n + dy * N + dx;
          if (this.block[m] || d[m] <= c + w || (w === 7 && (this.block[n + dx] || this.block[n + dy * N]))) continue;
          d[m] = c + w;
          buckets[(c + w) & 7].push(m);
          left++;
        }
      }
      b.length = 0;
    }
    if (!f && this.fields.size >= 48) {
      let old = null, t = Infinity;
      for (const [k, v] of this.fields) if (v.used < t) { t = v.used; old = k; }
      this.fields.delete(old);
    }
    this.fields.set(key, { d, version: this.version, used: this.tick });
    return d;
  }
  fieldTo(t) {
    if (!t.build) return null;
    const d = BUILDS[t.type], seeds = [];
    for (let y = t.y; y < t.y + d.h; y++) for (let x = t.x; x < t.x + d.w; x++) seeds.push(y * N + x);
    return this.field('b' + t.id, seeds);
  }
  clear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.3);
    if (d < 0.01) return true;
    const px = (-(y1 - y0) / d) * 0.3, py = ((x1 - x0) / d) * 0.3;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (this.block[tileOf(x, y)] || this.block[tileOf(x + px, y + py)] || this.block[tileOf(x - px, y - py)]) return false;
    }
    return true;
  }

  // Avanza hacia (gx, gy); si no hay línea recta sigue el campo `d`.
  advance(u, gx, gy, d) {
    const k = UNITS[u.type], dist = Math.hypot(gx - u.x, gy - u.y);
    if (d && !(dist < 6 && this.clear(u.x, u.y, gx, gy))) {
      const t = tileOf(u.x, u.y), x = t % N, y = (t / N) | 0;
      let best = d[t], bx = -1, by = -1;
      for (const [dx, dy, w] of DIRS) {
        if (!inside(x + dx, y + dy)) continue;
        const m = t + dy * N + dx;
        if (d[m] >= best || (w === 7 && (this.block[t + dx] || this.block[t + dy * N]))) continue;
        best = d[m]; bx = x + dx; by = y + dy;
      }
      if (bx < 0) { u.still++; return; }
      gx = bx + 0.5; gy = by + 0.5;
    }
    const want = Math.atan2(gx - u.x, gy - u.y), step = Math.min(Math.hypot(gx - u.x, gy - u.y), k.vel * DT);
    let turn = Math.atan2(Math.sin(want - u.dir), Math.cos(want - u.dir)), slow = 1;
    if (k.tipo === 'veh') {
      if (Math.abs(turn) > 1) slow = 0.25;
      turn = Math.max(-0.5, Math.min(0.5, turn));
    }
    u.dir += turn;
    u.moving = true;
    this.shift(u, Math.sin(want) * step * slow, Math.cos(want) * step * slow);
  }
  shift(u, dx, dy) {
    const ok = (x, y) => x > 0.3 && y > 0.3 && x < N - 0.3 && y < N - 0.3 && !this.block[tileOf(x, y)];
    if (ok(u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; } else if (ok(u.x + dx, u.y)) u.x += dx; else if (ok(u.x, u.y + dy)) u.y += dy;
  }

  // Va al punto ordenado. Devuelve true al llegar (o si no puede acercarse más).
  go(u) {
    const d = Math.hypot(u.ox - u.x, u.oy - u.y);
    if (d < 0.2) return true;
    const px = u.x, py = u.y;
    this.advance(u, u.ox, u.oy, this.field('t' + u.goal, [u.goal]));
    if (Math.hypot(u.x - px, u.y - py) < 0.02 || d > (u.best ?? Infinity) - 0.01) u.still++; else u.still = 0;
    u.best = Math.min(u.best ?? Infinity, d);
    return u.still > (d < 3 ? 12 : 60);
  }
  rest(u) { u.order = ''; u.target = 0; u.hx = u.x; u.hy = u.y; u.still = 0; u.idleAt = this.tick; }

  separate() {
    const cells = new Map();
    for (const u of this.units.values()) {
      const t = tileOf(u.x, u.y);
      const l = cells.get(t);
      if (l) l.push(u); else cells.set(t, [u]);
    }
    for (const u of this.units.values()) {
      const x = Math.floor(u.x), y = Math.floor(u.y), a = UNITS[u.type];
      for (let cy = y - 1; cy <= y + 1; cy++) for (let cx = x - 1; cx <= x + 1; cx++) {
        for (const o of cells.get(cy * N + cx) || []) {
          if (o.id <= u.id || o.hp <= 0 || u.hp <= 0) continue;
          const b = UNITS[o.type], dx = o.x - u.x, dy = o.y - u.y, min = a.r + b.r, d = Math.hypot(dx, dy);
          if (d >= min) continue;
          if (a.tipo !== b.tipo && this.team(u.s) !== this.team(o.s)) {
            const [big, man] = a.tipo === 'veh' ? [u, o] : [o, u];
            if (UNITS[big.type].aplasta && big.moving && d < min * 0.75) { this.hurt(man, 999, 'misil', big); continue; }
          }
          const push = (min - d) * 0.5, nx = d > 0.001 ? dx / d : Math.sin(u.id), ny = d > 0.001 ? dy / d : Math.cos(u.id);
          // Lo pesado casi no se mueve cuando lo empuja un soldado.
          const wu = a.tipo === b.tipo ? 0.5 : a.tipo === 'veh' ? 0.1 : 0.9;
          this.shift(u, -nx * push * wu * 1.4, -ny * push * wu * 1.4);
          this.shift(o, nx * push * (1 - wu) * 1.4, ny * push * (1 - wu) * 1.4);
        }
      }
    }
  }

  // ---------- Combate ----------

  hurt(t, amount, weapon, by) {
    if (t.hp <= 0) return;
    t.hp -= amount * WEAPONS[weapon][t.build ? 'edi' : UNITS[t.type].tipo];
    t.hitAt = this.tick;
    const w = this.world[t.s];
    if (by && this.team(by.s) !== this.team(t.s)) {
      if ((t.build || t.type === 'recolector') && this.tick - w.warnAt > 150) {
        w.warnAt = this.tick;
        this.tell(t.s, ['ataque', +(t.cx ?? t.x).toFixed(1), +(t.cy ?? t.y).toFixed(1)]);
      }
      // Responde a quien le dispara desde lejos.
      if (!t.build && !t.order && !t.target && UNITS[t.type].arma && by.id && this.get(by.id)) t.target = by.id;
    }
    if (t.hp > 0) return;
    if (by) this.world[by.s].stats.killed++;
    const x = t.cx ?? t.x, y = t.cy ?? t.y;
    this.emit(x, y, ['x', +x.toFixed(1), +y.toFixed(1), t.build ? 3 : UNITS[t.type].tipo === 'veh' ? 2 : 1, t.s]);
    if (t.build) { this.builds.delete(t.id); this.fields.delete('b' + t.id); this.setBlock(t, 0); } else this.units.delete(t.id);
  }
  blast(x, y, r, dmg, weapon, by) {
    for (const t of [...this.units.values(), ...this.builds.values()]) {
      const d = this.gap(x, y, t);
      if (d < r) this.hurt(t, dmg * (1 - (0.6 * d) / r), weapon, by);
    }
  }
  fire(u, t, k) {
    const x = u.cx ?? u.x, y = u.cy ?? u.y, tx = t.cx ?? t.x, ty = t.cy ?? t.y;
    u.tur = Math.atan2(tx - x, ty - y);
    if (!k.torre && !u.build) u.dir = u.tur;
    if (u.cool > 0) return;
    u.cool = k.cada * (0.92 + this.rnd() * 0.16);
    const ev = ['f', k.arma, u.id, +x.toFixed(1), +y.toFixed(1), +tx.toFixed(1), +ty.toFixed(1)];
    this.emit(x, y, ev, tx, ty);
    if (k.radio) this.shells.push({ at: this.tick + Math.ceil((Math.hypot(tx - x, ty - y) / 11) * TICKS), x: tx, y: ty, r: k.radio, dmg: k.dano, w: k.arma, by: u });
    else this.hurt(t, k.dano, k.arma, u);
  }
  // Mejor blanco a la vista: el más cercano, con preferencia por lo que dispara.
  acquire(u, k, reach, from = u) {
    const x = from.cx ?? from.x, y = from.cy ?? from.y, team = this.team(u.s);
    let best = 0, top = Infinity;
    const test = (t) => {
      if (this.team(t.s) === team) return;
      const d = this.gap(x, y, t);
      if (d > reach || (k.minimo && d < k.minimo)) return;
      const armed = (t.build ? BUILDS[t.type] : UNITS[t.type]).arma, good = WEAPONS[k.arma][t.build ? 'edi' : UNITS[t.type].tipo];
      const score = d + (armed ? 0 : 4) + (1 - good) * 3;
      if (score < top && this.sees(team, t)) { top = score; best = t.id; }
    };
    for (const t of this.units.values()) test(t);
    for (const t of this.builds.values()) test(t);
    return best;
  }
  engage(u, t, k) {
    const d = this.gap(u.x, u.y, t);
    if (d <= k.alcance && !(k.minimo && d < k.minimo)) { this.fire(u, t, k); return; }
    if (k.minimo && d < k.minimo) { // demasiado cerca: se aleja
      const a = Math.atan2(u.x - t.x, u.y - t.y);
      this.advance(u, u.x + Math.sin(a), u.y + Math.cos(a), null);
      return;
    }
    this.chase(u, t);
  }
  chase(u, t) {
    if (t.build) return this.advance(u, t.cx, t.cy, this.fieldTo(t));
    if (u.chase < 0 || this.tick - u.chaseAt > 12) { u.chase = this.freeNear(tileOf(t.x, t.y)); u.chaseAt = this.tick; }
    this.advance(u, t.x, t.y, this.clear(u.x, u.y, t.x, t.y) ? null : this.field('t' + u.chase, [u.chase]));
  }

  think(u) {
    const k = UNITS[u.type];
    u.moving = false;
    u.cool -= DT;
    if (k.carga) return this.harvest(u, k);
    if (k.captura) return this.engineer(u);
    let t = u.target ? this.get(u.target) : null;
    if (t && !this.sees(this.team(u.s), t)) t = null;
    if (!t) u.target = 0;
    const scan = !t && (this.tick + u.id) % 4 === 0;
    if (u.order === 'a') {
      if (!t) return this.rest(u);
      return this.engage(u, t, k);
    }
    if (u.order === 'm') {
      // En marcha solo dispara lo que tiene torre giratoria, y sin detenerse.
      if (k.torre) {
        if (t && this.gap(u.x, u.y, t) > k.alcance) { u.target = 0; t = null; }
        if (scan) u.target = this.acquire(u, k, k.alcance);
        if (t) this.fire(u, t, k); else u.tur = u.dir;
      }
      if (this.go(u)) this.rest(u);
      return;
    }
    if (scan) { u.target = this.acquire(u, k, Math.max(k.alcance, k.vista)); t = this.get(u.target); }
    if (u.order === 'g') {
      if (t) { u.still = 0; u.best = undefined; return this.engage(u, t, k); }
      u.tur = u.dir;
      if (this.go(u)) this.rest(u);
      return;
    }
    if (t) {
      if (Math.hypot(u.x - u.hx, u.y - u.hy) > 7) { u.target = 0; this.sendTo(u, 'm', u.hx, u.hy); } else this.engage(u, t, k);
    } else if (Math.hypot(u.x - u.hx, u.y - u.hy) > 2) this.sendTo(u, 'm', u.hx, u.hy);
  }

  sendTo(u, order, x, y, goal) {
    u.order = order; u.ox = x; u.oy = y; u.goal = goal ?? this.freeNear(tileOf(x, y)); u.still = 0; u.best = undefined; u.chase = -1;
  }

  engineer(u) {
    if (u.order === 'm' || u.order === 'g') { if (this.go(u)) this.rest(u); return; }
    if (u.order !== 'a') return;
    const t = this.builds.get(u.target);
    if (!t) return this.rest(u);
    if (this.gap(u.x, u.y, t) > 0.75) return this.advance(u, t.cx, t.cy, this.fieldTo(t));
    if (this.team(t.s) === this.team(u.s)) {
      if (t.hp >= BUILDS[t.type].hp) return this.rest(u);
      t.hp = BUILDS[t.type].hp;
    } else {
      this.tell(t.s, ['perdido', t.type]);
      this.tell(u.s, ['capturado', t.type]);
      if (t.type === 'silo') this.world[t.s].silo = -1;
      t.s = u.s; t.fix = false; t.target = 0; t.rally = null;
    }
    this.units.delete(u.id);
  }

  harvest(u, k) {
    const w = this.world[u.s];
    if (u.order === 'm' || u.order === 'g' || u.order === 'a') {
      if (u.order === 'a' || this.go(u)) this.rest(u);
      return;
    }
    if (!u.order) {
      if (this.tick - u.idleAt < 15) return;
      u.order = u.load >= k.carga ? 'r' : 'h';
      u.goal = -1;
    }
    if (u.order === 'h') {
      if (u.goal < 0 || !this.ore[u.goal]) {
        if (this.ore[tileOf(u.x, u.y)]) u.goal = tileOf(u.x, u.y);
        else {
          u.goal = this.findOre(u);
          if (u.goal < 0) { if (u.load) u.order = 'r'; else this.rest(u); return; }
        }
        u.ox = (u.goal % N) + 0.5; u.oy = ((u.goal / N) | 0) + 0.5; u.still = 0; u.best = undefined;
      }
      const at = tileOf(u.x, u.y);
      if (at !== u.goal && !(this.ore[at] && Math.hypot(u.ox - u.x, u.oy - u.y) < 1.6)) {
        if (this.go(u)) { u.goal = -1; u.still = 0; if (!this.ore[at]) u.order = ''; u.idleAt = this.tick; }
        return;
      }
      const take = Math.min(5, this.ore[at], k.carga - u.load);
      this.setOre(at, this.ore[at] - take);
      u.load += take;
      if (u.load >= k.carga) { u.order = 'r'; u.goal = -1; }
      return;
    }
    // Vuelve a la refinería más cercana y descarga
    let r = this.builds.get(u.target);
    if (!r || r.s !== u.s || r.type !== 'refineria') {
      r = null;
      let d0 = Infinity;
      for (const b of this.builds.values()) if (b.s === u.s && b.type === 'refineria') { const d = this.gap(u.x, u.y, b); if (d < d0) { d0 = d; r = b; } }
      if (!r) { this.rest(u); u.idleAt = this.tick + 40; return; }
      u.target = r.id;
    }
    if (this.gap(u.x, u.y, r) > 0.8) return this.advance(u, r.cx, r.cy, this.fieldTo(r));
    const give = Math.min(40, u.load);
    u.load -= give;
    w.money += give;
    w.stats.made += give;
    if (!u.load) { u.order = 'h'; u.goal = -1; u.target = 0; }
  }
  setOre(i, n) {
    this.ore[i] = n;
    const l = level(n);
    if (l !== this.oreLevel[i]) { this.oreLevel[i] = l; (this.oreDirty ||= new Set()).add(i); }
  }
  findOre(u) {
    let home = u;
    for (const b of this.builds.values()) if (b.s === u.s && b.type === 'refineria') { home = { x: b.cx, y: b.cy }; break; }
    const taken = new Set();
    for (const o of this.units.values()) if (o !== u && o.order === 'h' && o.goal >= 0) taken.add(o.goal);
    let best = -1, top = Infinity;
    for (let i = 0; i < this.ore.length; i++) {
      if (!this.ore[i] || taken.has(i)) continue;
      const x = (i % N) + 0.5, y = ((i / N) | 0) + 0.5, s = Math.hypot(x - u.x, y - u.y) + Math.hypot(x - home.x, y - home.y) * 0.7;
      if (s < top) { top = s; best = i; }
    }
    return best;
  }

  // ---------- Órdenes de los jugadores ----------

  command(seat, m) {
    if (this.phase !== 'play' || !Array.isArray(m.ids)) return;
    const list = [...new Set(m.ids)].map((i) => this.units.get(i)).filter((u) => u && u.s === seat).slice(0, MAX_UNITS);
    if (!list.length) return;
    if (m.o === 'p') return list.forEach((u) => this.rest(u));
    if (m.o === 'a') {
      const t = this.get(m.id);
      if (!t || !(this.sees(this.team(seat), t) || (t.build && this.world[seat].known.has(t.id)))) return;
      const enemy = this.team(t.s) !== this.team(seat);
      for (const u of list) {
        const k = UNITS[u.type];
        if ((k.arma && enemy) || (k.captura && t.build)) {
          // Un edificio recordado pero fuera de la vista: avanza hasta él peleando.
          if (k.arma && !this.sees(this.team(seat), t)) { this.sendTo(u, 'g', t.cx, t.cy); continue; }
          this.rest(u); u.order = 'a'; u.target = t.id; u.chase = -1;
        } else if (k.carga && t.s === seat && t.type === 'refineria') { u.order = 'r'; u.target = t.id; }
      }
      return;
    }
    if (m.o !== 'm' && m.o !== 'g') return;
    const x = num(m.x), y = num(m.y);
    if (!inside(x, y)) return;
    const goal = this.freeNear(tileOf(x, y)), gx = goal % N, gy = (goal / N) | 0, d = this.field('t' + goal, [goal]);
    // Cada unidad recibe su propia casilla alrededor del punto.
    const spots = [];
    for (let r = 0; r < 9 && spots.length < list.length; r++) for (let b = gy - r; b <= gy + r; b++) for (let a = gx - r; a <= gx + r; a++) {
      if (Math.max(Math.abs(a - gx), Math.abs(b - gy)) === r && inside(a, b) && d[b * N + a] < 90) spots.push([a + 0.5, b + 0.5]);
    }
    list.sort((p, q) => Math.hypot(p.x - gx, p.y - gy) - Math.hypot(q.x - gx, q.y - gy));
    list.forEach((u, i) => {
      if (UNITS[u.type].carga && this.ore[tileOf(x, y)]) { this.sendTo(u, 'h', x, y, tileOf(x, y)); return; }
      const s = list.length === 1 && goal === tileOf(x, y) ? [x, y] : spots[i % Math.max(1, spots.length)] || [gx + 0.5, gy + 0.5];
      u.target = 0;
      this.sendTo(u, m.o, s[0], s[1], goal);
    });
  }

  produce(seat, type) {
    const w = this.world[seat], d = Object.hasOwn(BUILDS, type) ? BUILDS[type] : Object.hasOwn(UNITS, type) ? UNITS[type] : null;
    if (this.phase !== 'play' || !w?.alive || !d || type === 'base') return;
    const kind = queueOf(type), q = w.queues[kind], own = this.owned(seat);
    if (missing(type, own).length || (d.unico && own.has(type))) return;
    if (q.list.length >= (kind === 'e' ? 1 : 6)) return;
    if (kind !== 'e' && this.unitCount(seat) >= MAX_UNITS) return this.tell(seat, ['lleno']);
    if (w.money < d.cost) return this.tell(seat, ['dinero']);
    w.money -= d.cost;
    q.list.push(type);
  }
  unitCount(seat) {
    let n = this.world[seat].queues.i.list.length + this.world[seat].queues.v.list.length;
    for (const u of this.units.values()) if (u.s === seat) n++;
    return n;
  }
  cancel(seat, type) {
    const w = this.world[seat];
    if (this.phase !== 'play' || !w) return;
    const q = w.queues[queueOf(type)], i = q.list.lastIndexOf(type);
    if (i < 0) return;
    q.list.splice(i, 1);
    if (i === 0) { q.t = 0; q.ready = false; }
    w.money += (BUILDS[type] || UNITS[type]).cost;
  }
  canPlace(seat, type, x, y) {
    if (!canBuild(type, x, y, [...this.builds.values()].map((b) => ({ type: b.type, x: b.x, y: b.y, mine: b.s === seat })), this.ore)) return false;
    const d = BUILDS[type];
    for (const u of this.units.values()) if (this.team(u.s) !== this.team(seat) && u.x > x && u.x < x + d.w && u.y > y && u.y < y + d.h) return false;
    return true;
  }
  place(seat, x, y) {
    const w = this.world[seat], q = w?.queues.e;
    if (this.phase !== 'play' || !q?.ready || !this.canPlace(seat, q.list[0], x, y)) return;
    const b = this.addBuild(seat, q.list[0], x, y);
    q.list = []; q.ready = false; q.t = 0;
    if (b.type === 'refineria') this.spawn(b, 'recolector');
    if (b.type === 'silo') w.silo = 0;
    this.refresh();
  }
  spawn(b, type) {
    const d = BUILDS[b.type], t = this.freeNear(Math.min(N - 1, b.y + d.h) * N + Math.floor(b.cx));
    const u = this.addUnit(b.s, type, (t % N) + 0.5, ((t / N) | 0) + 0.5);
    if (b.rally && UNITS[type].arma) this.sendTo(u, 'm', b.rally[0] + this.rnd() - 0.5, b.rally[1] + this.rnd() - 0.5);
    return u;
  }
  own(seat, id) { const b = this.builds.get(id); return this.phase === 'play' && b && b.s === seat ? b : null; }
  repair(seat, id) { const b = this.own(seat, id); if (b) b.fix = !b.fix && b.hp < BUILDS[b.type].hp; }
  sell(seat, id) {
    const b = this.own(seat, id);
    if (!b) return;
    this.world[seat].money += Math.round((BUILDS[b.type].cost || 1500) * 0.5 * (b.hp / BUILDS[b.type].hp));
    this.builds.delete(id);
    this.fields.delete('b' + id);
    this.setBlock(b, 0);
    this.emit(b.cx, b.cy, ['vende', b.cx, b.cy]);
    this.refresh();
  }
  rally(seat, id, x, y) { const b = this.own(seat, id); if (b && inside(num(x), num(y))) b.rally = [x, y]; }
  launch(seat, x, y) {
    const w = this.world[seat];
    if (this.phase !== 'play' || !w || w.silo < 1 || !inside(num(x), num(y))) return;
    const silo = [...this.builds.values()].find((b) => b.s === seat && b.type === 'silo');
    if (!silo) return;
    w.silo = 0;
    this.shells.push({ at: this.tick + MISSILE_TIME * TICKS, x, y, r: MISSILE_RADIUS, dmg: MISSILE_DAMAGE, w: 'misil', by: silo });
    this.events.push({ all: true, e: ['misil', silo.cx, silo.cy, +x.toFixed(1), +y.toFixed(1), seat] });
  }

  // ---------- Paso de simulación ----------

  refresh() {
    for (const i of this.places) {
      const w = this.world[i];
      w.ownedSet = new Set(); w.power = [0, 0];
    }
    for (const b of this.builds.values()) {
      const w = this.world[b.s], e = BUILDS[b.type].energia;
      w.ownedSet.add(b.type);
      w.power[e > 0 ? 0 : 1] += Math.abs(e);
    }
  }

  step() {
    this.tick++;
    this.refresh();
    if (this.tick % 3 === 0) this.look();
    for (const i of this.places) if (this.world[i].alive) this.work(i);
    for (const u of this.units.values()) if (u.hp > 0) this.think(u);
    this.separate();
    for (const b of this.builds.values()) this.building(b);
    for (const s of this.shells) if (s.at <= this.tick) {
      this.blast(s.x, s.y, s.r, s.dmg, s.w, s.by);
      this.emit(s.x, s.y, ['b', +s.x.toFixed(1), +s.y.toFixed(1), s.w === 'misil' ? 2 : 1], undefined, undefined, s.w === 'misil');
    }
    this.shells = this.shells.filter((s) => s.at > this.tick);
    // El mineral vuelve a crecer despacio
    if (this.tick % 50 === 0) for (let i = 0; i < this.ore.length; i++) if (oreStart[i] && this.ore[i] < oreStart[i]) this.setOre(i, Math.min(oreStart[i], this.ore[i] + 5));
    if (this.tick % 10 === 0) this.referee();
    if (this.phase === 'play') for (const i of this.places) {
      const s = this.seats[i];
      if (this.world[i].alive && (this.tick + i * 3) % 12 === 0 && (s.bot || (!s.send && this.now - s.goneAt > BOT_AFTER_MS))) botThink(this, i);
    }
  }
  work(i) {
    const w = this.world[i], own = w.ownedSet, speed = DT * (w.power[0] >= w.power[1] ? 1 : 0.4);
    for (const kind of ['e', 'i', 'v']) {
      const q = w.queues[kind], type = q.list[0];
      if (!type || q.ready || missing(type, own).length) continue;
      q.t += speed;
      if (q.t < (BUILDS[type] || UNITS[type]).time) continue;
      if (kind === 'e') { q.ready = true; this.tell(i, ['listo', type]); continue; }
      q.t = 0;
      q.list.shift();
      const from = [...this.builds.values()].filter((b) => b.s === i && b.type === UNITS[type].de);
      this.spawn(from[from.length - 1], type);
      this.tell(i, ['unidad', type]);
    }
    if (own.has('base')) w.money += 3 * DT; // ingreso mínimo: nadie queda sin salida
    if (!own.has('silo')) w.silo = -1;
    else if (w.silo < 0) w.silo = 0;
    else if (w.silo < 1) { w.silo += speed / SILO_TIME; if (w.silo >= 1) { w.silo = 1; this.tell(i, ['misilListo']); } }
  }
  building(b) {
    const d = BUILDS[b.type], w = this.world[b.s];
    if (b.fix) {
      if (b.hp >= d.hp || w.money < 1) b.fix = false;
      else { b.hp = Math.min(d.hp, b.hp + d.hp * 0.004); w.money = Math.max(0, w.money - (d.cost || 1500) * 0.0012); }
    }
    if (!d.arma || w.power[0] < w.power[1]) return;
    b.cool -= DT;
    let t = b.target ? this.get(b.target) : null;
    if (t && (this.team(t.s) === this.team(b.s) || this.gap(b.cx, b.cy, t) > d.alcance)) t = null;
    if (!t && (this.tick + b.id) % 4 === 0) { b.target = this.acquire(b, d, d.alcance); t = this.get(b.target); }
    if (t) this.fire(b, t, d);
  }
  referee() {
    const has = new Set([...this.builds.values()].map((b) => b.s));
    for (const i of this.alive()) {
      if (has.has(i)) continue;
      this.world[i].alive = false;
      this.events.push({ all: true, e: ['cae', i] });
      for (const u of [...this.units.values()]) if (u.s === i) this.hurt(u, 99999, 'misil', null);
    }
    const teams = new Set(this.alive().map((i) => this.team(i)));
    if (teams.size > 1) return;
    this.winner = teams.size ? [...teams][0] : -1;
    this.phase = 'end';
    this.lobby();
  }

  tickClock(now) {
    this.now = now;
    if (this.phase === 'lobby') { if (now >= this.until && this.humans) this.start(); return; }
    if (this.phase !== 'play') return;
    let n = Math.min(5, Math.floor((now - this.lastStep) / 100));
    this.lastStep = n === 5 ? now : this.lastStep + n * 100;
    while (n-- > 0 && this.phase === 'play') { this.step(); if (this.tick % 2 === 0) this.broadcast(); }
  }

  // ---------- Red ----------

  tell(seat, e) { this.events.push({ seat, e }); }
  emit(x, y, e, x2 = x, y2 = y, all = false) { this.events.push({ a: tileOf(x, y), b: tileOf(x2, y2), e, all }); }

  lobby() {
    this.seats.forEach((s, i) => s?.send?.(JSON.stringify({
      t: 'l', code: this.code, phase: this.phase, mode: this.mode, level: this.level, you: i, host: this.host, isPublic: this.isPublic, winner: this.winner,
      left: Number.isFinite(this.until) ? Math.max(0, this.until - this.now) : 0,
      seats: this.seats.map((q, k) => q && { name: q.name, bot: q.bot, on: q.bot || !!q.send, alive: this.world[k]?.alive ?? true, stats: this.world[k]?.stats }),
    })));
  }

  view(i) {
    const team = this.team(i), w = this.world[i], s = this.seats[i], u = [], b = [];
    for (const k of this.units.values()) if (this.sees(team, k)) {
      u.push([k.id, k.type, k.s, Math.round(k.x * 50), Math.round(k.y * 50), Math.round(k.dir * 20), Math.round(k.tur * 20), Math.max(1, Math.ceil((k.hp / UNITS[k.type].hp) * 100)), k.load ? Math.ceil((k.load / UNITS[k.type].carga) * 9) : 0]);
    }
    for (const k of this.builds.values()) if (w.known.has(k.id) || k.s === i) b.push([k.id, k.type, k.s, k.x, k.y, Math.max(1, Math.ceil((k.hp / BUILDS[k.type].hp) * 100)), Math.round(k.tur * 20), k.fix ? 1 : 0]);
    const q = (k) => { const c = w.queues[k], d = c.list[0] && (BUILDS[c.list[0]] || UNITS[c.list[0]]); return [c.list, c.ready ? 100 : d ? Math.floor((c.t / d.time) * 100) : 0, c.ready ? 1 : 0]; };
    const m = { t: 's', k: this.tick, u, b, d: Math.floor(w.money), p: w.power, q: [q('e'), q('i'), q('v')], s: w.silo < 0 ? -1 : Math.floor(w.silo * 100), ev: this.events.filter((e) => e.all || e.seat === i || (e.a !== undefined && (this.vis[team][e.a] || this.vis[team][e.b]))).map((e) => e.e) };
    if (s.fresh) { s.fresh = false; m.ore = this.oreLevel.join(''); m.seen = w.seen.join(''); m.ev = []; } else if (this.oreDirty?.size) m.o = [...this.oreDirty].map((k) => [k, this.oreLevel[k]]);
    return m;
  }
  broadcast() {
    this.refresh();
    this.seats.forEach((s, i) => { if (s?.send) s.send(JSON.stringify(this.view(i))); });
    this.events = [];
    this.oreDirty?.clear();
  }
}

// ---------- Salas y conexiones ----------

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_ROOMS = 30;

export function createAcero({ keepEmptyMs = 60_000 } = {}) {
  const rooms = new Map();
  const full = 'El servidor está lleno. Intenta más tarde.';

  function create(options) {
    if (rooms.size >= MAX_ROOMS) return full;
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
    const room = new AceroRoom(code, options);
    rooms.set(code, room);
    return room;
  }
  function find(m) {
    const options = { tipo: Object.hasOwn(MODES, m.tipo) ? m.tipo : 'todos', nivel: m.nivel === 2 ? 2 : 1 };
    if (m.mode === 'code') return rooms.get(String(m.code || '').toUpperCase()) || 'No existe una sala con ese código.';
    if (m.mode === 'quick') return [...rooms.values()].find((r) => r.isPublic && r.phase === 'lobby' && r.mode === options.tipo && r.places.some((k) => !r.seats[k])) || create({ ...options, isPublic: true });
    return create(options);
  }

  return {
    rooms,
    tick(now) {
      for (const [code, room] of rooms) {
        if (room.emptySince) { room.now = now; room.lastStep = now; if (now - room.emptySince > keepEmptyMs) rooms.delete(code); continue; }
        try { room.tickClock(now); } catch (err) { console.error(`Error en la sala de acero ${code}:`, err); }
      }
    },
    connect(ws) {
      let room = null, seat = -1;
      const send = (s) => { if (ws.readyState === 1 && ws.bufferedAmount < 200_000) ws.send(s); };
      const fail = (msg) => send(JSON.stringify({ t: 'error', msg }));
      return {
        message(m) {
          if (!room) {
            if (m.t !== 'join') return;
            const found = find(m);
            if (typeof found === 'string') return fail(found);
            const name = String(m.name || '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 12) || 'General';
            const key = String(m.key || '').slice(0, 40) || String(randomInt(2 ** 47));
            const i = found.join({ name, send, key });
            if (i < 0) return fail('Esa sala ya está completa.');
            room = found; seat = i;
            if (m.mode === 'bots') room.start();
            return;
          }
          if (room.seats[seat]?.send !== send) return; // otra pestaña tomó este lugar
          if (m.t === 'orden') room.command(seat, m);
          else if (m.t === 'crear') room.produce(seat, String(m.k));
          else if (m.t === 'cancelar') { if (Object.hasOwn(BUILDS, m.k) || Object.hasOwn(UNITS, m.k)) room.cancel(seat, m.k); }
          else if (m.t === 'poner') room.place(seat, m.x, m.y);
          else if (m.t === 'reparar') room.repair(seat, m.id);
          else if (m.t === 'vender') room.sell(seat, m.id);
          else if (m.t === 'punto') room.rally(seat, m.id, m.x, m.y);
          else if (m.t === 'misil') room.launch(seat, m.x, m.y);
          else if (m.t === 'lugar') { seat = room.moveSeat(seat, m.i); room.lobby(); }
          else if (m.t === 'empezar' && seat === room.host) room.start();
        },
        close() { room?.leave(seat, send); },
      };
    },
  };
}
