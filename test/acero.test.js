import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { AceroRoom } from '../game/acero.js';
import { N, BASES, BUILDS, UNITS, START_MONEY, terrain, oreStart } from '../public/acero/reglas.js';
import { startServer } from '../server.js';

function duel() {
  const room = new AceroRoom('TEST', { tipo: 'duelo', now: 0 }), got = [[], []];
  room.join({ name: 'Ana', key: 'a', send: (s) => got[0].push(JSON.parse(s)) });
  room.join({ name: 'Beto', key: 'b', send: (s) => got[1].push(JSON.parse(s)) });
  room.start();
  return { room, got, run: (sec) => { for (let i = 0; i < sec * 10 && room.phase === 'play'; i++) room.step(); } };
}
const only = (room, s, type) => [...room.units.values(), ...room.builds.values()].filter((k) => k.s === s && k.type === type);

test('acero: el mapa es igual para las 4 bases y todas se comunican', () => {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = y * N + x, b = x * N + (N - 1 - y);
    assert.equal(terrain[a], terrain[b]); assert.equal(oreStart[a], oreStart[b]);
  }
  const { room } = duel(), from = 30 * N + 30, d = room.field('x', [room.freeNear(from)]);
  for (const [x, y] of BASES) {
    for (let b = y - 6; b <= y + 6; b++) for (let a = x - 6; a <= x + 6; a++) if (!terrain[b * N + a]) assert.ok(d[b * N + a] < 65535 || room.block[b * N + a], `aislado ${a},${b}`);
    assert.ok(d[(y + 3) * N + x + 3] < 65535);
  }
  for (let i = 0; i < N * N; i++) if (oreStart[i]) assert.ok(d[i] < 65535, 'mineral inaccesible');
});

test('acero: construir cuesta, tarda, exige requisitos y sitio válido', () => {
  const { room, run } = duel(), w = room.world[0], [x, y] = BASES[0];
  room.produce(0, 'fabrica'); room.produce(0, 'base'); room.produce(0, 'constructor');
  assert.equal(w.money, START_MONEY);
  room.produce(0, 'energia');
  assert.equal(w.money, START_MONEY - 300);
  room.place(0, x + 3, y);
  assert.equal(only(room, 0, 'energia').length, 0, 'aún no está listo');
  run(8);
  room.place(0, x, y); room.place(0, 40, 40); room.place(0, 1.5, 2); room.place(0, NaN, null);
  assert.equal(only(room, 0, 'energia').length, 0, 'encima, lejos o inválido');
  room.place(0, x + 3, y - 1);
  assert.equal(only(room, 0, 'energia').length, 1);
  const before = w.money;
  room.produce(0, 'refineria');
  assert.equal(w.money, before - 1200);
  room.cancel(0, 'refineria');
  assert.equal(w.money, before, 'cancelar devuelve todo');
});

test('acero: el recolector trabaja solo y da dinero', () => {
  const { room, run } = duel(), w = room.world[0], [x, y] = BASES[0];
  room.addBuild(0, 'energia', x - 5, y); room.addBuild(0, 'refineria', x + 4, y - 3);
  room.addUnit(0, 'recolector', x + 4, y + 3);
  const before = w.money;
  run(60);
  assert.ok(w.money >= before + 1400, `ganó ${w.money - before}`);
});

test('acero: un grupo cruza el mapa rodeando obstáculos', () => {
  const { room, run } = duel();
  for (const b of only(room, 1, 'base')) room.builds.delete(b.id);
  const list = Array.from({ length: 10 }, (_, i) => room.addUnit(0, i % 2 ? 'tanque' : 'fusilero', 12 + (i % 5), 13 + (i >> 1) % 3));
  room.command(0, { o: 'm', ids: list.map((u) => u.id), x: 45, y: 40 });
  run(50);
  for (const u of list) assert.ok(Math.hypot(u.x - 45, u.y - 40) < 5, `${u.type} quedó en ${u.x.toFixed(1)},${u.y.toFixed(1)}`);
  for (const u of list) assert.equal(room.block[Math.floor(u.y) * N + Math.floor(u.x)], 0);
});

test('acero: combate, ventajas entre armas y aplastamiento', () => {
  const fight = (a, na, b, nb) => {
    const { room, run } = duel(), t = ([s, type, n, x]) => Array.from({ length: n }, (_, i) => room.addUnit(s, type, x, 34 + i * 0.6));
    for (const u of [...room.units.values()]) room.units.delete(u.id);
    const A = t([0, a, na, 40]), B = t([2, b, nb, 44]);
    run(40);
    const left = (l) => l.filter((u) => u.hp > 0).length / l.length;
    return left(A) - left(B);
  };
  assert.ok(fight('tanque', 1, 'jeep', 1) > 0);
  assert.ok(fight('fusilero', 6, 'bazuca', 2) > 0, 'fusileros ganan a bazucas por el mismo precio');
  assert.ok(fight('bazuca', 5, 'tanque', 2) > 0, 'bazucas ganan a tanques por el mismo precio');
  const { room, run } = duel(), t = room.addUnit(0, 'recolector', 40, 36), v = room.addUnit(2, 'ingeniero', 43, 36);
  room.command(0, { o: 'm', ids: [t.id], x: 46, y: 36 });
  run(4);
  assert.ok(v.hp <= 0, 'aplastado');
});

test('acero: niebla, capturar, vender y órdenes ajenas', () => {
  const { room, got, run } = duel();
  room.broadcast();
  assert.ok(got[0].at(-1).u.every((u) => u[2] === 0), 'no se envían tropas ocultas');
  assert.ok(got[0].at(-1).b.every((b) => b[2] === 0));
  const foe = only(room, 2, 'jeep')[0], x = foe.x;
  room.command(0, { o: 'm', ids: [foe.id], x: 5, y: 5 });
  room.command(0, { o: 'm', ids: 'x' }); room.command(0, { o: 'm', ids: [null, {}], x: 'a' });
  run(1);
  assert.ok(Math.abs(foe.x - x) < 0.5, 'no obedece al rival');
  const b = room.addBuild(2, 'energia', 34, 40), e = room.addUnit(0, 'ingeniero', 32, 41);
  room.look();
  room.command(0, { o: 'a', ids: [e.id], id: b.id });
  run(4);
  assert.equal(b.s, 0); assert.ok(!room.units.has(e.id));
  const m = room.world[0].money;
  room.sell(2, b.id); assert.ok(room.builds.has(b.id));
  room.sell(0, b.id); assert.equal(room.world[0].money, m + 150);
});

test('acero: misil y final de la partida', () => {
  const { room, run } = duel(), [x, y] = BASES[2];
  room.addBuild(0, 'silo', 14, 9);
  room.launch(0, x, y); assert.equal(room.shells.length, 0, 'sin cargar');
  room.world[0].silo = 1;
  room.launch(0, x + 0.5, y + 0.5);
  run(6);
  const base = only(room, 2, 'base')[0];
  assert.ok(base.hp < BUILDS.base.hp - 500);
  room.hurt(base, 9999, 'misil', { s: 0 });
  run(2);
  assert.equal(room.phase, 'end'); assert.equal(room.winner, 0);
  room.start();
  assert.equal(room.phase, 'play'); assert.equal(room.units.size, 8);
});

test('acero: dos personas por internet, cambio de lugar y reconexión', async (t) => {
  const s = await startServer(0, { keepEmptyMs: 300 });
  t.after(() => s.close());
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/acero`)).status, 200);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const connect = (join) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/acero`), c = { ws, l: null, s: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', ...join }))); ws.on('error', reject);
    ws.on('message', (d) => { const m = JSON.parse(d); c[m.t] = m; resolve(c); });
  });
  const a = await connect({ mode: 'create', tipo: 'equipos', name: 'Ana', key: '1' });
  const b = await connect({ mode: 'code', code: a.l.code, name: 'Beto', key: '2' });
  assert.equal(b.l.you, 1);
  b.ws.send('{"t":"lugar","i":0}'); b.ws.send('{"t":"lugar","i":3}'); b.ws.send('{"t":"empezar"}'); b.ws.send('{"t":"orden"}'); b.ws.send('{"t":"cancelar","k":"toString"}');
  await wait(100);
  assert.equal(b.l.you, 3); assert.equal(a.l.phase, 'lobby');
  a.ws.send('{"t":"empezar"}');
  await wait(600);
  assert.ok(a.s.k >= 2 && b.s.u.length >= 4);
  b.ws.close(); await wait(80);
  assert.equal(a.l.seats[3].on, false);
  const b2 = await connect({ mode: 'code', code: a.l.code, name: 'Beto', key: '2' });
  await wait(300);
  assert.equal(b2.l.you, 3); assert.ok(b2.s);
  a.ws.close(); b2.ws.close();
  await wait(900);
  assert.equal(s.acero.rooms.size, 0);
});
