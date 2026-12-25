import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { Room } from '../game/room.js';
import { distanceField } from '../game/bots.js';
import { startServer } from '../server.js';
import {
  MAP, COLS, ROWS, TILE, TICK, CLASSES, FLAGS, PICKUPS, SCORE_TO_WIN, isSolid, tileAt, moveBody,
} from '../public/shared.js';

const empty = () => new Room('TEST', { bots: false });
const run = (room, seconds, each) => {
  for (let i = 0; i < seconds * TICK; i++) { each?.(i); room.step(); }
};

test('el mapa es simétrico y todo el terreno está conectado', () => {
  const field = distanceField(FLAGS[1].x, FLAGS[1].y);
  for (let i = 0; i < MAP.length; i++) {
    assert.equal(MAP[i], MAP[MAP.length - 1 - i]);
    if (!isSolid(MAP[i])) assert.ok(field[i] >= 0, `casilla aislada ${i % COLS},${Math.floor(i / COLS)}`);
  }
  for (const o of [...FLAGS, ...PICKUPS]) assert.ok(!isSolid(tileAt(o.x, o.y)));
  assert.equal(MAP.length, COLS * ROWS);
});

test('nadie atraviesa muros', () => {
  for (let n = 0; n < 200; n++) {
    const b = { x: 3 * TILE, y: 14 * TILE };
    for (let i = 0; i < 400; i++) {
      const a = Math.floor(i / 40) * n;
      moveBody(b, Math.cos(a), Math.sin(a), 205);
      assert.ok(!isSolid(tileAt(b.x, b.y)));
    }
  }
});

test('disparar daña al enemigo, da puntos y el caído reaparece', () => {
  const room = empty();
  const a = room.addPlayer({ name: 'A', cls: 'asalto', team: 0 });
  const b = room.addPlayer({ name: 'B', cls: 'asalto', team: 1 });
  const ally = room.addPlayer({ name: 'C', cls: 'asalto', team: 0 });
  Object.assign(a, { x: 1000, y: 700 });
  Object.assign(ally, { x: 1060, y: 700 });
  Object.assign(b, { x: 1130, y: 700, shield: 0 });
  let seq = 0;
  for (let i = 0; i < 3 * TICK && b.alive; i++) {
    room.pushInput(a, { s: ++seq, x: 0, y: 0, a: 0, f: 1 });
    room.step();
  }
  assert.equal(b.alive, false);
  assert.equal(a.kills, 1);
  assert.equal(ally.hp, CLASSES.asalto.hp, 'sin fuego amigo');
  assert.ok(room.score[0] >= 2);
  b.nextCls = 'sniper';
  run(room, 4.2);
  assert.equal(b.alive, true);
  assert.equal(b.cls, 'sniper');
});

test('la granada daña cerca y se gasta', () => {
  const room = empty();
  const a = room.addPlayer({ name: 'A', cls: 'asalto', team: 0 });
  const b = room.addPlayer({ name: 'B', cls: 'escopeta', team: 1 });
  Object.assign(a, { x: 950, y: 620 });
  Object.assign(b, { x: 1215, y: 620, shield: 0 });
  room.pushInput(a, { s: 1, x: 0, y: 0, a: 0, g: 1 });
  run(room, 1.3);
  assert.equal(a.nades, 1);
  assert.ok(b.hp < CLASSES.escopeta.hp);
});

test('capturar una bandera suma puntos y la ronda termina y se reinicia', () => {
  const room = empty();
  const a = room.addPlayer({ name: 'A', cls: 'asalto', team: 0 });
  Object.assign(a, { x: FLAGS[1].x, y: FLAGS[1].y });
  run(room, 4);
  assert.equal(room.flags[1].owner, 0);
  assert.equal(a.captures, 1);
  room.score[0] = SCORE_TO_WIN - 0.1;
  run(room, 1);
  assert.equal(room.phase, 'end');
  assert.equal(room.winner, 0);
  run(room, 12.5);
  assert.equal(room.phase, 'play');
  assert.ok(room.score[0] < 5);
});

test('enviar mensajes de más no da velocidad extra', () => {
  const room = empty();
  const a = room.addPlayer({ name: 'A', cls: 'asalto', team: 0 });
  Object.assign(a, { x: 3 * TILE, y: 9 * TILE });
  let seq = 0;
  run(room, 1, () => { for (let k = 0; k < 5; k++) room.pushInput(a, { s: ++seq, x: 1, y: 0, a: 0 }); });
  assert.ok(a.x - 3 * TILE <= CLASSES.asalto.speed * 1.2, `avanzó ${a.x - 3 * TILE}`);
});

test('un enemigo en el matorral no se envía al rival', () => {
  const room = empty();
  const a = room.addPlayer({ name: 'A', cls: 'asalto', team: 0 });
  const b = room.addPlayer({ name: 'B', cls: 'asalto', team: 1 });
  Object.assign(b, { x: 4 * TILE, y: 7 * TILE });
  Object.assign(a, { x: 1000, y: 700 });
  assert.equal(room.isHiddenFrom(b, 0), true);
  b.revealed = 1;
  assert.equal(room.isHiddenFrom(b, 0), false);
});

test('los bots pelean, capturan y ceden su puesto a las personas', () => {
  const room = new Room('BOTS');
  assert.equal(room.players.size, 8);
  const human = room.addPlayer({ name: 'H', cls: 'asalto' });
  assert.equal(room.players.size, 8);
  let kills = 0, captures = 0;
  run(room, 180, () => {
    for (const e of room.events) { if (e[0] === 'k') kills++; if (e[0] === 'f') captures++; }
    room.events = [];
  });
  assert.ok(kills > 5, `bajas ${kills}`);
  assert.ok(captures >= 3, `capturas ${captures}`);
  room.removePlayer(human.id);
  assert.equal(room.players.size, 8);
});

test('servidor: dos celulares en la misma sala, código inválido y archivos', async (t) => {
  const s = await startServer(0, { keepEmptyMs: 300 });
  t.after(() => s.close());
  const base = `http://127.0.0.1:${s.port}`;
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/..%2fserver.js')).status, 404);
  assert.equal((await fetch(base + '/..%2fpackage.json')).status, 404);
  assert.match((await (await fetch(base + '/enlace?sala=ABCD')).json()).link, /\?sala=ABCD$/);

  const connect = (join) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}`);
    const c = { ws, snaps: [], roster: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: 'X', cls: 'asalto', ...join })));
    ws.on('error', reject);
    ws.on('message', (d) => {
      const m = JSON.parse(d);
      if (m.t === 'hi') { c.hi = m; resolve(c); }
      if (m.t === 'error') { c.error = m.msg; resolve(c); }
      if (m.t === 'r') c.roster = m.p;
      if (m.t === 's') c.snaps.push(m);
    });
  });
  const a = await connect({ mode: 'create', bots: false, name: 'Ana<b>' });
  const b = await connect({ mode: 'code', code: a.hi.code.toLowerCase() });
  assert.equal(b.hi.code, a.hi.code);
  assert.notEqual(a.hi.team, b.hi.team);
  a.ws.send('basura');
  a.ws.send('null');
  let seq = 0;
  const x0 = s.rooms.get(a.hi.code).players.get(a.hi.id).x;
  const timer = setInterval(() => a.ws.send(JSON.stringify({ t: 'i', s: ++seq, x: a.hi.team ? -1 : 1, y: 0, a: 0 })), 25);
  await new Promise((r) => setTimeout(r, 1000));
  clearInterval(timer);
  const seen = b.snaps.at(-1).p.find((p) => p[0] === a.hi.id);
  assert.ok(Math.abs(seen[1] - x0) > 60, 'B ve moverse a A');
  assert.ok(b.snaps.length >= 14 && b.snaps.length <= 26, `envíos por segundo: ${b.snaps.length}`);
  assert.equal(b.roster.length, 2);
  assert.ok(b.roster.some((p) => p[1] === 'Anab'));
  assert.ok((await connect({ mode: 'code', code: 'ZZZZ' })).error);
  a.ws.close(); b.ws.close();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(s.rooms.size, 1, 'la sala espera a que vuelvan');
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(s.rooms.size, 0, 'la sala vacía se elimina');
});
