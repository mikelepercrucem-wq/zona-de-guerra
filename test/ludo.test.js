import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { LudoRoom } from '../game/ludo.js';
import { PATH, START, SAFE, GOAL, BASE, placeOf, cellOf } from '../public/ludo/reglas.js';
import { startServer } from '../server.js';

// Sala con dos personas y dados elegidos.
function table(size = 4) {
  const room = new LudoRoom('TEST', { tokens: size, now: 0 });
  const got = [[], []];
  room.join({ name: 'Ana', key: 'a', send: (s) => got[0].push(JSON.parse(s)) });
  room.join({ name: 'Beto', key: 'b', send: (s) => got[1].push(JSON.parse(s)) });
  room.start();
  room.traps = [];
  room.turn = 0;
  room.beginTurn();
  return { room, got };
}
function rollAs(room, value) {
  const old = room.rnd;
  room.rnd = () => value - 1;
  room.roll(room.turn);
  room.rnd = old;
  room.tick(room.until);
}

test('ludo: el recorrido es continuo y las 4 salidas son simétricas', () => {
  assert.equal(PATH.length, 52);
  assert.equal(new Set(PATH.map(String)).size, 52);
  PATH.forEach(([c, r], i) => {
    const [c2, r2] = PATH[(i + 1) % 52];
    assert.equal(Math.max(Math.abs(c - c2), Math.abs(r - r2)), 1, `salto en ${i}`);
    const [q, w] = PATH[(i + 13) % 52];
    assert.deepEqual([q, w], [14 - r, c], 'giro de 90°');
  });
  for (let s = 0; s < 4; s++) {
    const [x, z] = placeOf(s, 50), [x2, z2] = placeOf(s, 51);
    assert.equal(Math.abs(x - x2) + Math.abs(z - z2), 1, 'entra al pasillo');
    assert.ok(SAFE.has(START[s]));
  }
});

test('ludo: con 6 se sale de casa y se repite; tres 6 pierden el turno', () => {
  const { room } = table();
  rollAs(room, 3);
  room.tick(room.until);
  assert.equal(room.turn, 1);
  room.turn = 0; room.beginTurn();
  rollAs(room, 6);
  assert.equal(room.tokens[0][0].pos, 0);
  room.tick(room.until);
  assert.equal(room.turn, 0);
  assert.equal(room.phase, 'roll');
  rollAs(room, 6);
  room.move(0, 0);
  assert.equal(room.tokens[0][0].pos, 6);
  room.tick(room.until);
  rollAs(room, 6);
  assert.equal(room.tokens[0][0].pos, 6);
  room.tick(room.until);
  assert.equal(room.turn, 1);
});

test('ludo: comer da otro turno, pero no en casilla segura', () => {
  const { room } = table();
  room.tokens[0][0].pos = 1;
  room.tokens[2][0].pos = (3 - START[2] + 52) % 52;
  assert.equal(cellOf(2, room.tokens[2][0].pos), 3);
  rollAs(room, 2);
  assert.equal(room.tokens[2][0].pos, BASE);
  room.tick(room.until);
  assert.equal(room.turn, 0);
  room.tokens[0][0].pos = 6;
  room.tokens[2][0].pos = (8 - START[2] + 52) % 52;
  rollAs(room, 2);
  assert.notEqual(room.tokens[2][0].pos, BASE);
});

test('ludo: guillotina, bomba, cepo y aceite', () => {
  const { room } = table();
  const t = room.tokens[0][0];
  const hit = (type) => { room.turn = 0; room.beginTurn(); t.pos = 9; t.stuck = 0; room.traps = [{ id: 1, cell: 11, type, owner: 2 }]; rollAs(room, 2); };
  hit('bomba'); assert.equal(t.pos, BASE); assert.equal(room.traps.length, 0);
  hit('aceite'); assert.equal(t.pos, 7);
  hit('cepo'); assert.equal(t.pos, 11);
  for (const free of [false, false, true]) {
    room.turn = 0; room.beginTurn(); room.dice = 1;
    assert.equal(room.legal().includes(0), free);
  }
  hit('guillotina'); assert.equal(t.pos, BASE);
  for (const free of [false, false, true]) {
    room.turn = 0; room.beginTurn(); room.dice = 6;
    assert.equal(room.legal().includes(0), free, 'dos turnos en la tumba');
  }
  room.turn = 0; room.beginTurn(); t.pos = 9; t.stuck = 0;
  room.traps = [{ id: 1, cell: 11, type: 'bomba', owner: 0 }];
  rollAs(room, 2);
  assert.equal(t.pos, 11, 'tu propia trampa no te afecta');
});

test('ludo: la trampa secreta solo la ve su dueño', () => {
  const { room, got } = table();
  room.place(0, 'bomba', 0);
  assert.equal(room.traps.length, 0, 'no se permite en casilla segura');
  room.place(2, 'bomba', 5);
  assert.equal(room.traps.length, 0, 'no es su turno');
  room.place(0, 'bomba', 5);
  room.place(0, 'cepo', 6);
  assert.equal(room.traps.length, 1, 'una por turno');
  assert.equal(got[0].at(-1).traps.length, 1);
  assert.equal(got[1].at(-1).traps.length, 0);
  assert.deepEqual(got[1].at(-1).ev, [['esconde', 0]], 'el aviso no dice dónde ni cuál');
});

test('ludo: meta exacta y victoria', () => {
  const { room } = table(2);
  room.tokens[0] = [{ pos: GOAL, stuck: 0 }, { pos: 53, stuck: 0 }];
  rollAs(room, 5);
  assert.equal(room.tokens[0][1].pos, 53);
  room.turn = 0; room.beginTurn();
  rollAs(room, 3);
  assert.equal(room.winner, 0);
  assert.equal(room.phase, 'end');
  room.start();
  assert.equal(room.phase, 'roll');
});

test('ludo: 200 partidas de bots terminan y nadie tiene ventaja', () => {
  const wins = [0, 0, 0, 0], minutes = { 2: 0, 4: 0 };
  for (let g = 0; g < 200; g++) {
    const size = g % 2 ? 2 : 4;
    const room = new LudoRoom('B', { tokens: size, now: 0 });
    room.start();
    let now = 0;
    while (room.phase !== 'end') {
      now += 100;
      room.tick(now);
      assert.ok(now < 4 * 3600_000, 'partida interminable');
    }
    wins[room.winner]++;
    minutes[size] += now / 60_000 / 100;
  }
  console.log('victorias', wins, 'minutos', minutes);
  assert.ok(Math.min(...wins) > 25, String(wins));
});

test('ludo: dos personas por internet, reconexión y convivencia con el otro juego', async (t) => {
  const s = await startServer(0, { keepEmptyMs: 300 });
  t.after(() => s.close());
  const base = `http://127.0.0.1:${s.port}`;
  assert.equal((await fetch(base + '/ludo')).status, 200);
  assert.match((await (await fetch(base + '/enlace?sala=ABCD&juego=ludo')).json()).link, /\/ludo\/\?sala=ABCD$/);
  const connect = (join) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ludo`), c = { ws, last: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', ...join })));
    ws.on('error', reject);
    ws.on('message', (d) => { c.last = JSON.parse(d); resolve(c); });
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const a = await connect({ mode: 'create', name: 'Ana', key: 'k1' });
  const code = a.last.code;
  const b = await connect({ mode: 'code', code, name: 'Beto', key: 'k2' });
  b.ws.send('null'); b.ws.send('{"t":"mover","i":{}}'); b.ws.send('{"t":"empezar"}');
  await wait(100);
  assert.equal(a.last.phase, 'lobby', 'solo el anfitrión empieza');
  a.ws.send('{"t":"empezar"}');
  await wait(150);
  assert.equal(b.last.phase === 'lobby', false);
  assert.equal(b.last.seats.filter((x) => x.bot).length, 2);
  const seat = b.last.you;
  b.ws.close();
  await wait(100);
  assert.equal(a.last.seats[seat].on, false);
  const b2 = await connect({ mode: 'code', code, name: 'Beto', key: 'k2' });
  assert.equal(b2.last.you, seat, 'recupera su lugar');
  assert.ok((await connect({ mode: 'code', code: 'ZZZZ' })).last.msg);
  a.ws.close(); b2.ws.close();
  await wait(900);
  assert.equal(s.ludo.rooms.size, 0);
});
