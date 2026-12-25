// Una partida. El servidor decide todo: movimiento, disparos, daño y puntos.
import {
  TICK, DT, TILE, WORLD_W, WORLD_H, RADIUS, BUSH, SCORE_TO_WIN, ROUND_SECONDS, FLAG_RADIUS,
  GRENADE, CLASSES, FLAGS, PICKUPS, tileAt, stopsBullet, clearShot, moveBody,
} from '../public/shared.js';
import { botName, thinkBot } from './bots.js';

export const MAX_HUMANS = 10;
const TEAM_WITH_BOTS = 4;
const RESPAWN = 4;
const SHIELD = 2;
const INTERMISSION = 12;
const CAPTURE_SPEED = 28; // % por segundo por soldado de ventaja
const KILL_POINTS = 2;
const PICKUP_RESPAWN = 15;
const MAX_QUEUE = 12;

export class Room {
  constructor(code, { bots = true, isPublic = false } = {}) {
    this.code = code;
    this.bots = bots;
    this.isPublic = isPublic;
    this.players = new Map();
    this.nextId = 1;
    this.nextShot = 1;
    this.tick = 0;
    this.events = [];
    this.rosterDirty = true;
    this.resetRound();
    this.balanceBots();
  }

  get humans() {
    let n = 0;
    for (const p of this.players.values()) if (!p.bot) n++;
    return n;
  }

  resetRound() {
    this.phase = 'play';
    this.timeLeft = ROUND_SECONDS;
    this.score = [0, 0];
    this.winner = -1;
    this.flags = FLAGS.map(() => ({ owner: -1, progress: 0 }));
    this.pickups = PICKUPS.map(() => 0);
    this.bullets = [];
    this.grenades = [];
    for (const p of this.players.values()) {
      p.kills = p.deaths = p.captures = 0;
      this.spawn(p);
    }
    this.rosterDirty = true;
  }

  // ---------- Jugadores ----------

  countTeam(team, onlyHumans) {
    let n = 0;
    for (const p of this.players.values()) if (p.team === team && !(onlyHumans && p.bot)) n++;
    return n;
  }

  addPlayer({ name, cls, send = null, bot = false, team }) {
    if (team === undefined) {
      const a = this.countTeam(0, true), b = this.countTeam(1, true);
      team = a === b ? Math.floor(Math.random() * 2) : a < b ? 0 : 1;
    }
    const p = {
      id: this.nextId++, name, team, bot, send,
      cls: CLASSES[cls] ? cls : 'asalto', nextCls: null,
      kills: 0, deaths: 0, captures: 0,
      input: { mx: 0, my: 0, angle: 0, fire: false, reload: false, nade: false },
      queue: [], credit: 0, ack: 0,
    };
    this.players.set(p.id, p);
    this.spawn(p);
    this.balanceBots();
    this.rosterDirty = true;
    return p;
  }

  removePlayer(id) {
    if (!this.players.delete(id)) return;
    this.balanceBots();
    this.rosterDirty = true;
  }

  // Los bots ocupan los puestos libres y ceden su lugar a las personas.
  balanceBots() {
    if (!this.bots) return;
    for (const team of [0, 1]) {
      while (this.countTeam(team) < TEAM_WITH_BOTS) {
        const used = new Set([...this.players.values()].map((p) => p.name));
        const classes = Object.keys(CLASSES);
        this.addBot(team, botName(used), classes[Math.floor(Math.random() * classes.length)]);
      }
      while (this.countTeam(team) > TEAM_WITH_BOTS) {
        const bot = [...this.players.values()].find((p) => p.team === team && p.bot);
        if (!bot) break;
        this.players.delete(bot.id);
        this.rosterDirty = true;
      }
    }
  }

  addBot(team, name, cls) {
    const p = {
      id: this.nextId++, name, team, bot: true, send: null, cls, nextCls: null,
      kills: 0, deaths: 0, captures: 0,
      input: { mx: 0, my: 0, angle: 0, fire: false, reload: false, nade: false },
      queue: [], credit: 0, ack: 0,
    };
    this.players.set(p.id, p);
    this.spawn(p);
    this.rosterDirty = true;
  }

  spawn(p) {
    if (p.nextCls) { p.cls = p.nextCls; p.nextCls = null; this.rosterDirty = true; }
    const c = CLASSES[p.cls];
    const x = (2 + Math.random() * 3) * TILE;
    const y = WORLD_H / 2 + (Math.random() - 0.5) * 6 * TILE;
    p.x = p.team === 0 ? x : WORLD_W - x;
    p.y = y;
    p.angle = p.team === 0 ? 0 : Math.PI;
    p.hp = c.hp;
    p.ammo = c.mag;
    p.nades = GRENADE.perLife;
    p.alive = true;
    p.cool = 0;
    p.nadeCool = 0;
    p.reloading = 0;
    p.respawn = 0;
    p.shield = SHIELD;
    p.revealed = 0;
    p.brain = undefined;
  }

  pushInput(p, m) {
    const num = (v) => (Number.isFinite(v) ? v : 0);
    const seq = num(m.s);
    const last = p.queue.length ? p.queue[p.queue.length - 1].seq : p.ack;
    if (seq <= last) return;
    p.queue.push({
      seq,
      mx: Math.max(-1, Math.min(1, num(m.x))),
      my: Math.max(-1, Math.min(1, num(m.y))),
      angle: num(m.a),
      fire: !!m.f, reload: !!m.r, nade: !!m.g,
    });
    if (p.queue.length > MAX_QUEUE) p.queue.shift();
  }

  // Un matorral oculta a quien está dentro, salvo de cerca o si acaba de disparar.
  isHiddenFrom(p, team) {
    if (p.team === team || !p.alive || p.revealed > 0) return false;
    if (tileAt(p.x, p.y) !== BUSH) return false;
    for (const o of this.players.values()) {
      if (o.team === team && o.alive && Math.hypot(o.x - p.x, o.y - p.y) < 120) return false;
    }
    return true;
  }

  // ---------- Simulación ----------

  step() {
    this.tick++;
    this.timeLeft -= DT;
    if (this.phase === 'end') {
      for (const p of this.players.values()) this.drainQueue(p);
      if (this.timeLeft <= 0) {
        this.resetRound();
        this.events.push(['r']);
      }
      return;
    }

    // El orden se invierte en cada paso para que nadie actúe siempre primero.
    const order = [...this.players.values()];
    if (this.tick % 2) order.reverse();
    for (const p of order) {
      if (p.alive) this.stepPlayer(p);
      else {
        this.drainQueue(p);
        p.respawn -= DT;
        if (p.respawn <= 0) this.spawn(p);
      }
    }
    this.stepBullets();
    this.stepGrenades();
    this.stepFlags();
    this.stepPickups();

    if (this.score[0] >= SCORE_TO_WIN || this.score[1] >= SCORE_TO_WIN || this.timeLeft <= 0) {
      const [a, b] = this.score.map(Math.floor);
      this.winner = a === b ? -1 : a > b ? 0 : 1;
      this.phase = 'end';
      this.timeLeft = INTERMISSION;
      this.bullets = [];
      this.grenades = [];
      this.rosterDirty = true;
    }
  }

  drainQueue(p) {
    if (p.queue.length) p.ack = p.queue[p.queue.length - 1].seq;
    p.queue.length = 0;
  }

  stepPlayer(p) {
    p.cool -= DT;
    p.nadeCool -= DT;
    p.shield -= DT;
    p.revealed -= DT;
    const c = CLASSES[p.cls];
    if (p.reloading > 0) {
      p.reloading -= DT;
      if (p.reloading <= 0) { p.reloading = 0; p.ammo = c.mag; }
    }

    if (p.bot) {
      thinkBot(this, p);
      moveBody(p, p.input.mx, p.input.my, c.speed);
      this.act(p, p.input);
      return;
    }
    // Un paso por tick, con un pequeño margen para recuperar retrasos de red.
    // El margen es limitado: nadie avanza más rápido enviando más mensajes.
    p.credit = Math.min(p.credit + 1, 6);
    while (p.credit >= 1 && p.queue.length) {
      const i = p.queue.shift();
      p.credit--;
      p.ack = i.seq;
      moveBody(p, i.mx, i.my, c.speed);
      this.act(p, i);
    }
  }

  act(p, i) {
    const c = CLASSES[p.cls];
    p.angle = i.angle;
    if (i.reload && p.reloading <= 0 && p.ammo < c.mag) p.reloading = c.reload;
    if (i.nade && p.nades > 0 && p.nadeCool <= 0) this.throwGrenade(p);
    if (i.fire && p.cool <= 0 && p.reloading <= 0) {
      if (p.ammo <= 0) { p.reloading = c.reload; return; }
      p.ammo--;
      p.cool = c.rate;
      p.shield = 0;
      p.revealed = 1;
      for (let n = 0; n < c.pellets; n++) {
        const a = p.angle + (Math.random() - 0.5) * 2 * c.spread;
        const b = { id: this.nextShot++, owner: p.id, team: p.team, cls: p.cls, x: p.x, y: p.y, a, left: c.range };
        this.bullets.push(b);
        this.events.push(['b', b.id, p.id, Math.round(b.x), Math.round(b.y), +a.toFixed(3), p.cls]);
      }
      if (p.ammo === 0) p.reloading = c.reload;
    }
  }

  throwGrenade(p) {
    p.nades--;
    p.nadeCool = 0.6;
    p.shield = 0;
    p.revealed = 1;
    const x = Math.max(TILE * 1.3, Math.min(WORLD_W - TILE * 1.3, p.x + Math.cos(p.angle) * GRENADE.range));
    const y = Math.max(TILE * 1.3, Math.min(WORLD_H - TILE * 1.3, p.y + Math.sin(p.angle) * GRENADE.range));
    this.grenades.push({ owner: p.id, team: p.team, x, y, t: GRENADE.fuse });
    this.events.push(['n', p.id, Math.round(p.x), Math.round(p.y), Math.round(x), Math.round(y)]);
  }

  stepBullets() {
    const STEP = 8;
    this.bullets = this.bullets.filter((b) => {
      let travel = Math.min(CLASSES[b.cls].bullet * DT, b.left);
      b.left -= travel;
      const cos = Math.cos(b.a), sin = Math.sin(b.a);
      while (travel > 0) {
        const d = Math.min(STEP, travel);
        travel -= d;
        b.x += cos * d;
        b.y += sin * d;
        if (stopsBullet(tileAt(b.x, b.y))) return false;
        for (const p of this.players.values()) {
          if (p.team === b.team || !p.alive) continue;
          const dx = p.x - b.x, dy = p.y - b.y;
          if (dx * dx + dy * dy > (RADIUS + 3) ** 2) continue;
          this.events.push(['x', b.id]);
          this.damage(p, CLASSES[b.cls].damage, b.owner, b.cls);
          return false;
        }
      }
      return b.left > 0;
    });
  }

  stepGrenades() {
    this.grenades = this.grenades.filter((g) => {
      g.t -= DT;
      if (g.t > 0) return true;
      this.events.push(['e', Math.round(g.x), Math.round(g.y)]);
      for (const p of this.players.values()) {
        if (!p.alive || (p.team === g.team && p.id !== g.owner)) continue;
        const d = Math.hypot(p.x - g.x, p.y - g.y);
        if (d > GRENADE.radius || !clearShot(p.x, p.y, g.x, g.y)) continue;
        this.damage(p, Math.round(GRENADE.damage * (1 - 0.6 * (d / GRENADE.radius))), g.owner, 'nade');
      }
      return false;
    });
  }

  damage(p, amount, attackerId, weapon) {
    if (!p.alive || p.shield > 0) return;
    p.hp -= amount;
    p.revealed = Math.max(p.revealed, 0.5);
    this.events.push(['h', p.id, amount, attackerId]);
    if (p.hp > 0) return;
    p.hp = 0;
    p.alive = false;
    p.respawn = RESPAWN;
    p.deaths++;
    const killer = this.players.get(attackerId);
    if (killer && killer.team !== p.team) {
      killer.kills++;
      this.score[killer.team] += KILL_POINTS;
    }
    this.events.push(['k', attackerId, p.id, weapon]);
    this.rosterDirty = true;
  }

  stepFlags() {
    FLAGS.forEach((f, i) => {
      const flag = this.flags[i];
      const inside = [[], []];
      for (const p of this.players.values()) {
        if (p.alive && Math.hypot(p.x - f.x, p.y - f.y) < FLAG_RADIUS) inside[p.team].push(p);
      }
      // progress va de -100 (equipo 1) a +100 (equipo 0)
      const lead = Math.max(-3, Math.min(3, inside[0].length - inside[1].length));
      flag.progress = Math.max(-100, Math.min(100, flag.progress + lead * CAPTURE_SPEED * DT));
      if (flag.owner === 0 && flag.progress <= 0) flag.owner = -1;
      if (flag.owner === 1 && flag.progress >= 0) flag.owner = -1;
      const now = flag.progress >= 100 ? 0 : flag.progress <= -100 ? 1 : flag.owner;
      if (now !== flag.owner) {
        flag.owner = now;
        for (const p of inside[now]) p.captures++;
        this.events.push(['f', i, now]);
        this.rosterDirty = true;
      }
      if (flag.owner >= 0) this.score[flag.owner] += DT / 3;
    });
  }

  stepPickups() {
    PICKUPS.forEach((k, i) => {
      if (this.pickups[i] > 0) { this.pickups[i] -= DT; return; }
      for (const p of this.players.values()) {
        if (!p.alive || Math.hypot(p.x - k.x, p.y - k.y) > 34) continue;
        if (k.kind === 'med') {
          const max = CLASSES[p.cls].hp;
          if (p.hp >= max) continue;
          p.hp = Math.min(max, p.hp + 60);
        } else {
          if (p.nades >= 3) continue;
          p.nades = 3;
        }
        this.pickups[i] = PICKUP_RESPAWN;
        this.events.push(['p', p.id, k.kind]);
        break;
      }
    });
  }

  // ---------- Red ----------

  roster() {
    return JSON.stringify({
      t: 'r',
      p: [...this.players.values()].map((p) => [p.id, p.name, p.team, p.cls, p.bot ? 1 : 0, p.kills, p.deaths, p.captures]),
    });
  }

  broadcast() {
    if (this.rosterDirty) {
      const r = this.roster();
      for (const p of this.players.values()) p.send?.(r);
      this.rosterDirty = false;
    }
    const views = [0, 1].map((team) => {
      const list = [];
      for (const p of this.players.values()) {
        if (!p.alive || this.isHiddenFrom(p, team)) continue;
        const flags = (p.shield > 0 ? 1 : 0) | (p.reloading > 0 ? 2 : 0);
        list.push([p.id, Math.round(p.x), Math.round(p.y), +p.angle.toFixed(2), Math.round((p.hp / CLASSES[p.cls].hp) * 100), flags]);
      }
      return list;
    });
    const common = {
      t: 's', n: this.tick, ph: this.phase, tm: Math.max(0, Math.ceil(this.timeLeft)),
      sc: this.score.map((s) => Math.min(SCORE_TO_WIN, Math.floor(s))), w: this.winner,
      f: this.flags.map((f) => [f.owner, Math.round(f.progress)]),
      k: this.pickups.map((t) => (t <= 0 ? 1 : 0)),
      e: this.events,
    };
    for (const p of this.players.values()) {
      if (!p.send) continue;
      p.send(JSON.stringify({
        ...common, a: p.ack, p: views[p.team],
        me: [p.x, p.y, p.hp, p.ammo, +Math.max(0, p.reloading).toFixed(2), p.nades, p.alive ? 1 : 0, +Math.max(0, p.respawn).toFixed(1), p.cls],
      }));
    }
    this.events = [];
  }
}

export const SNAPSHOT_EVERY = TICK / 20;
