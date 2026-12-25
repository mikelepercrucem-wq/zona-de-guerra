// Una partida de Ludo con trampas. El servidor tira el dado y aplica las reglas.
import { randomInt } from 'node:crypto';
import { START, SAFE, PATH, BASE, LAST, GOAL, TRAPS, COLORS, cellOf } from '../public/ludo/reglas.js';

const KINDS = Object.keys(TRAPS);
const TURN_MS = 20_000;
const BOT_MS = 650;
const ROLL_MS = 1700;
const STEP_MS = 230;
const PUBLIC_WAIT_MS = 15_000;
const BOARD_TRAPS = ['guillotina', 'guillotina', 'bomba', 'cepo', 'aceite', 'aceite'];
const BOT_NAMES = ['Lola', 'Tito', 'Nina', 'Paco', 'Mora', 'Rulo'];

export class LudoRoom {
  constructor(code, { isPublic = false, tokens = 4, now = Date.now(), rnd = randomInt } = {}) {
    this.code = code;
    this.isPublic = isPublic;
    this.size = tokens === 2 ? 2 : 4;
    this.rnd = rnd;
    this.now = now;
    this.seats = [null, null, null, null];
    this.phase = 'lobby';
    this.until = isPublic ? now + PUBLIC_WAIT_MS : Infinity;
    this.since = now;
    this.turn = 0;
    this.dice = 0;
    this.sixes = 0;
    this.winner = -1;
    this.tokens = [];
    this.traps = [];
    this.hands = [];
    this.placed = false;
    this.pending = null;
    this.nextTrap = 1;
    this.emptySince = 0;
  }

  get humans() { return this.seats.filter((s) => s && !s.bot && s.send).length; }

  // ---------- Jugadores ----------

  join({ name, send, key }) {
    let i = this.seats.findIndex((s) => s && !s.bot && s.key === key);
    if (i < 0) {
      // Los dos primeros se sientan frente a frente.
      const free = [0, 2, 1, 3];
      i = free.find((k) => !this.seats[k]) ?? -1;
      if (i < 0 && this.phase !== 'lobby') i = free.find((k) => this.seats[k].bot) ?? -1;
      if (i < 0) return -1;
    }
    this.seats[i] = { name, send, key, bot: false };
    this.emptySince = 0;
    this.sync([['entra', i, name]]);
    return i;
  }

  leave(i, send) {
    const s = this.seats[i];
    if (!s || s.send !== send) return;
    s.send = null;
    if (this.phase === 'lobby') this.seats[i] = null;
    if (!this.humans) this.emptySince = this.now;
    this.sync([['sale', i, s.name]]);
  }

  get host() { return this.seats.findIndex((s) => s && !s.bot && s.send); }

  start() {
    if (this.phase !== 'lobby' && this.phase !== 'end') return;
    const used = new Set(this.seats.filter(Boolean).map((s) => s.name));
    this.seats = this.seats.map((s) => {
      if (s && (s.bot || s.send)) return s;
      const name = BOT_NAMES.filter((n) => !used.has(n))[0] ?? 'Bot';
      used.add(name);
      return { name, bot: true, send: null };
    });
    this.tokens = this.seats.map(() => Array.from({ length: this.size }, () => ({ pos: BASE, stuck: 0 })));
    this.hands = this.seats.map(() => Object.fromEntries(KINDS.map((k) => [k, 1])));
    this.traps = [];
    this.winner = -1;
    for (const type of BOARD_TRAPS) this.addBoardTrap(type);
    this.turn = this.rnd(4);
    this.beginTurn([['empieza', this.turn]]);
  }

  // ---------- Turnos ----------

  setPhase(phase, ms) {
    this.phase = phase;
    this.since = this.now;
    this.until = this.now + ms;
  }

  beginTurn(events = []) {
    this.sixes = 0;
    this.placed = false;
    for (const t of this.tokens[this.turn]) if (t.stuck > 0) t.stuck--;
    this.setPhase('roll', TURN_MS);
    this.sync(events);
  }

  nextTurn() {
    this.turn = (this.turn + 1) % 4;
    this.beginTurn();
  }

  roll(seat) {
    if (this.phase !== 'roll' || seat !== this.turn) return;
    this.dice = 1 + this.rnd(6);
    this.sixes = this.dice === 6 ? this.sixes + 1 : 0;
    this.setPhase('rolled', ROLL_MS);
    this.sync([['dado', seat, this.dice]]);
  }

  legal() {
    return this.tokens[this.turn].flatMap((t, i) => {
      const ok = t.stuck === 0 && (t.pos === BASE ? this.dice === 6 : t.pos + this.dice <= GOAL);
      return ok && t.pos !== GOAL ? [i] : [];
    });
  }

  afterRoll() {
    if (this.sixes === 3) {
      this.setPhase('pause', 1500);
      this.pending = () => this.nextTurn();
      return this.sync([['tresSeis', this.turn]]);
    }
    const moves = this.legal();
    if (!moves.length) {
      this.setPhase('pause', 900);
      this.pending = () => this.again(false);
      return this.sync([['nada', this.turn]]);
    }
    // Si todas las opciones son iguales, no hay nada que elegir.
    if (new Set(moves.map((i) => this.tokens[this.turn][i].pos)).size === 1) return this.move(this.turn, moves[0], true);
    this.setPhase('move', TURN_MS);
    this.sync();
  }

  again(extra) {
    if (extra || this.dice === 6) {
      this.placed = true; // las trampas se esconden solo al empezar el turno
      this.setPhase('roll', TURN_MS);
      this.sync();
    } else this.nextTurn();
  }

  move(seat, i, forced = false) {
    if (seat !== this.turn || (!forced && this.phase !== 'move') || !this.legal().includes(i)) return;
    const t = this.tokens[seat][i], from = t.pos;
    t.pos = from === BASE ? 0 : from + this.dice;
    const events = [['mueve', seat, i, from, t.pos]];
    let ms = (from === BASE ? 2 : this.dice) * STEP_MS + 350, extra = false;

    if (t.pos === GOAL) {
      extra = true;
      events.push(['meta', seat, i]);
      ms += 700;
      if (this.tokens[seat].every((k) => k.pos === GOAL)) {
        this.winner = seat;
        this.setPhase('end', Infinity);
        return this.sync([...events, ['gana', seat]]);
      }
    }
    const hits = this.capture(seat, t.pos, events);
    if (hits) { extra = true; ms += hits * 800; }

    const cell = cellOf(seat, t.pos);
    const trap = cell < 0 ? null : this.traps.find((k) => k.cell === cell && k.owner !== seat);
    if (trap) {
      this.traps.splice(this.traps.indexOf(trap), 1);
      if (trap.type === 'bomba') t.pos = BASE;
      else if (trap.type === 'guillotina') { t.pos = BASE; t.stuck = 3; } // muerta: 2 turnos en la tumba
      else if (trap.type === 'cepo') t.stuck = 3; // se descuenta al empezar cada turno: pierde 2
      else t.pos = Math.max(0, t.pos - 4);
      events.push(['trampa', seat, i, trap.type, cell, trap.owner, t.pos]);
      ms += trap.type === 'guillotina' ? 5200 : 2000;
      if (trap.type === 'aceite') {
        const more = this.capture(seat, t.pos, events);
        if (more) { extra = true; ms += more * 800; }
      }
      if (trap.owner < 0) this.addBoardTrap(trap.type);
    }
    this.setPhase('pause', ms);
    this.pending = () => this.again(extra);
    this.sync(events);
  }

  capture(seat, pos, events) {
    const cell = cellOf(seat, pos);
    if (cell < 0 || SAFE.has(cell)) return 0;
    let n = 0;
    this.tokens.forEach((list, s) => {
      if (s === seat) return;
      list.forEach((t, i) => {
        if (cellOf(s, t.pos) !== cell) return;
        t.pos = BASE;
        t.stuck = 0;
        n++;
        events.push(['come', seat, s, i]);
      });
    });
    return n;
  }

  // ---------- Trampas ----------

  occupied(cell) { return this.tokens.some((list, s) => list.some((t) => cellOf(s, t.pos) === cell)); }

  addBoardTrap(type) {
    const free = PATH.map((_, c) => c).filter((c) => !SAFE.has(c) && !this.occupied(c) && !this.traps.some((t) => t.cell === c));
    if (free.length) this.traps.push({ id: this.nextTrap++, cell: free[this.rnd(free.length)], type, owner: -1 });
  }

  // Si ahí hay una trampa secreta ajena no se avisa: sería revelarla.
  canPlace(seat, cell) {
    return Number.isInteger(cell) && cell >= 0 && cell < 52 && !SAFE.has(cell) && !this.occupied(cell)
      && !this.traps.some((t) => t.cell === cell && (t.owner < 0 || t.owner === seat));
  }

  place(seat, type, cell) {
    if (this.phase !== 'roll' || seat !== this.turn || this.placed || !KINDS.includes(type)) return;
    if (!this.hands[seat][type] || !this.canPlace(seat, cell)) return;
    this.hands[seat][type]--;
    this.placed = true;
    this.traps.push({ id: this.nextTrap++, cell, type, owner: seat });
    this.sync([['esconde', seat]]);
  }

  // ---------- Bots ----------

  botPlace(seat) {
    const type = KINDS.filter((k) => this.hands[seat][k])[0];
    if (!type || this.placed || this.rnd(5) !== 0) return;
    // Unas casillas por delante del rival más avanzado.
    let best = null;
    this.tokens.forEach((list, s) => list.forEach((t) => {
      if (s !== seat && t.pos >= 0 && t.pos < LAST - 6 && (!best || t.pos > best.pos)) best = { s, pos: t.pos };
    }));
    if (!best) return;
    const cell = cellOf(best.s, best.pos + 2 + this.rnd(5));
    if (this.canPlace(seat, cell)) this.place(seat, type, cell);
  }

  botMove(seat) {
    let best = -1, top = -Infinity;
    for (const i of this.legal()) {
      const t = this.tokens[seat][i], to = t.pos === BASE ? 0 : t.pos + this.dice, cell = cellOf(seat, to);
      let score = to * 0.3 + this.rnd(4);
      if (to === GOAL) score += 60;
      if (t.pos === BASE) score += 35;
      if (to > LAST) score += 20;
      if (cell >= 0) {
        if (SAFE.has(cell)) score += 15;
        else if (this.tokens.some((l, s) => s !== seat && l.some((k) => cellOf(s, k.pos) === cell))) score += 50;
        // Solo tiene en cuenta las trampas a la vista: el bot no espía.
        if (this.traps.some((k) => k.cell === cell && k.owner < 0)) score -= 45;
      }
      if (score > top) { top = score; best = i; }
    }
    this.move(seat, best);
  }

  // ---------- Reloj ----------

  tick(now) {
    this.now = now;
    const seat = this.seats[this.turn];
    const auto = seat && (seat.bot || !seat.send) && now - this.since >= BOT_MS;
    const late = now >= this.until;
    if (this.phase === 'lobby') { if (late && this.humans) this.start(); }
    else if (this.phase === 'roll') {
      if (auto) this.botPlace(this.turn);
      if (auto || late) this.roll(this.turn);
    } else if (this.phase === 'rolled') { if (late) this.afterRoll(); }
    else if (this.phase === 'move') { if (auto || late) this.botMove(this.turn); }
    else if (this.phase === 'pause' && late) {
      const go = this.pending;
      this.pending = null;
      go();
    }
  }

  // ---------- Red ----------

  view(seat, events = []) {
    const playing = this.phase !== 'lobby';
    return {
      t: 'l', code: this.code, phase: this.phase, turn: this.turn, dice: this.dice, winner: this.winner,
      left: Number.isFinite(this.until) ? Math.max(0, this.until - this.now) : 0,
      you: seat, host: this.host, size: this.size, isPublic: this.isPublic,
      seats: this.seats.map((s) => s && { name: s.name, bot: s.bot, on: s.bot || !!s.send }),
      tokens: this.tokens.map((l) => l.map((t) => [t.pos, t.stuck])),
      // Las trampas secretas solo se envían a su dueño.
      traps: this.traps.filter((t) => t.owner < 0 || t.owner === seat).map((t) => [t.id, t.cell, t.type, t.owner]),
      hand: playing ? this.hands[seat] : null,
      canPlace: this.phase === 'roll' && this.turn === seat && !this.placed,
      moves: this.phase === 'move' && this.turn === seat ? this.legal() : [],
      ev: events,
    };
  }

  sync(events = []) {
    this.seats.forEach((s, i) => s?.send?.(JSON.stringify(this.view(i, events))));
  }
}

// ---------- Salas y conexiones ----------

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_ROOMS = 100;

export function createLudo({ keepEmptyMs = 60_000 } = {}) {
  const rooms = new Map();

  function create(options) {
    if (rooms.size >= MAX_ROOMS) return null;
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
    const room = new LudoRoom(code, options);
    rooms.set(code, room);
    return room;
  }

  function find(m) {
    const full = 'El servidor está lleno. Intenta más tarde.';
    const tokens = m.tokens === 2 ? 2 : 4;
    if (m.mode === 'code') return rooms.get(String(m.code || '').toUpperCase()) || 'No existe una sala con ese código.';
    if (m.mode === 'quick') {
      const open = [...rooms.values()].find((r) => r.isPublic && r.phase === 'lobby' && r.size === tokens && r.seats.includes(null));
      return open || create({ isPublic: true, tokens }) || full;
    }
    return create({ tokens }) || full;
  }

  return {
    rooms,
    tick(now) {
      for (const [code, room] of rooms) {
        if (room.emptySince) {
          room.now = now;
          if (now - room.emptySince > keepEmptyMs) rooms.delete(code);
          continue;
        }
        try { room.tick(now); } catch (err) { console.error(`Error en la sala de ludo ${code}:`, err); }
      }
    },
    // Devuelve qué hacer con cada mensaje y con el cierre de una conexión.
    connect(ws) {
      let room = null, seat = -1;
      const send = (s) => { if (ws.readyState === 1 && ws.bufferedAmount < 200_000) ws.send(s); };
      return {
        message(m) {
          if (!room) {
            if (m.t !== 'join') return;
            const found = find(m);
            if (typeof found === 'string') return send(JSON.stringify({ t: 'error', msg: found }));
            const name = String(m.name || '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 12) || 'Jugador';
            const key = String(m.key || '').slice(0, 40) || String(randomInt(2 ** 47));
            const i = found.join({ name, send, key });
            if (i < 0) return send(JSON.stringify({ t: 'error', msg: 'Esa sala ya está completa.' }));
            room = found;
            seat = i;
            if (m.mode === 'bots') room.start();
            return;
          }
          if (room.seats[seat]?.send !== send) return; // otra pestaña tomó este lugar
          if (m.t === 'tirar') room.roll(seat);
          else if (m.t === 'mover') room.move(seat, m.i);
          else if (m.t === 'trampa') room.place(seat, String(m.tipo), m.cell);
          else if (m.t === 'empezar' && seat === room.host) room.start();
        },
        close() { room?.leave(seat, send); },
      };
    },
  };
}
