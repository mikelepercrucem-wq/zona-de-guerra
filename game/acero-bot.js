// Jugador automático: levanta su base, recoge mineral y ataca por oleadas.
import { BUILDS, UNITS, BASES, missing } from '../public/acero/reglas.js';

const PLAN = ['energia', 'refineria', 'cuartel', 'fabrica', 'energia', 'torreta', 'radar', 'refineria', 'energia', 'torreta', 'silo', 'energia', 'torreta', 'torreta'];

export function botThink(room, seat) {
  const s = room.seats[seat], w = room.world[seat], hard = room.level > 1, sec = room.tick / 10;
  const mine = [...room.builds.values()].filter((b) => b.s === seat), units = [...room.units.values()].filter((u) => u.s === seat);
  const count = (t) => mine.filter((b) => b.type === t).length, owned = new Set(mine.map((b) => b.type));
  const mem = (w.bot ||= { wave: hard ? 6 : 4, next: hard ? 200 : 320, target: -1 });

  // Construcción
  const q = w.queues.e;
  if (q.ready) {
    const spot = findSpot(room, seat, q.list[0], mine);
    if (spot) room.place(seat, ...spot); else room.cancel(seat, q.list[0]);
  } else if (!q.list.length) {
    let want = w.power[0] < w.power[1] ? 'energia' : null;
    const need = {};
    for (const t of want ? [] : PLAN) {
      need[t] = (need[t] || 0) + 1;
      if (count(t) < need[t]) { want = t; break; }
    }
    if (!hard && (want === 'silo' || (want === 'torreta' && count('torreta') >= 2))) want = null;
    if (want && !missing(want, owned).length) room.produce(seat, want);
  }

  // Unidades
  const harvesters = units.filter((u) => u.type === 'recolector').length, army = units.filter((u) => UNITS[u.type].arma);
  const saving = q.list.length === 0 && mine.length < 5 ? 1200 : 0;
  if (owned.has('fabrica') && !w.queues.v.list.length) {
    const r = room.rnd();
    const type = harvesters < Math.min(4, count('refineria') * 2) ? 'recolector' : owned.has('radar') && r < 0.25 ? 'pesado' : owned.has('radar') && r < 0.4 ? 'artilleria' : r < 0.55 ? 'jeep' : 'tanque';
    if (hard || army.length < 14 || type === 'recolector') room.produce(seat, type);
  }
  if (owned.has('cuartel') && !w.queues.i.list.length && w.money > saving + (hard ? 200 : 700) && army.length < (hard ? 32 : 14)) room.produce(seat, room.rnd() < 0.55 ? 'fusilero' : 'bazuca');

  for (const b of mine) if (!b.fix && b.hp < BUILDS[b.type].hp * 0.6 && w.money > 300) b.fix = true;

  // Defensa
  const idle = army.filter((u) => !u.order);
  const hit = mine.filter((b) => room.tick - b.hitAt < 40)[0] || units.filter((u) => u.type === 'recolector' && room.tick - u.hitAt < 30)[0];
  if (hit) {
    const near = idle.filter((u) => !u.target && Math.hypot(u.x - hit.x, u.y - hit.y) < 26).slice(0, 12);
    if (near.length) room.command(seat, { o: 'g', ids: near.map((u) => u.id), x: hit.x, y: hit.y + 2 });
    return;
  }

  // Ataque: junta un grupo y va por el rival elegido.
  if (sec > mem.next && idle.length >= mem.wave) {
    const foes = room.alive().filter((k) => room.team(k) !== room.team(seat));
    if (!foes.length) return;
    if (!foes.includes(mem.target) || room.rnd() < 0.3) mem.target = foes[Math.floor(room.rnd() * foes.length)];
    const [bx, by] = BASES[seat];
    const goals = [...room.builds.values()].filter((b) => b.s === mem.target).sort((a, b) => Math.hypot(a.x - bx, a.y - by) - Math.hypot(b.x - bx, b.y - by));
    const g = goals[Math.floor(room.rnd() * Math.min(3, goals.length))];
    if (g) room.command(seat, { o: 'g', ids: idle.map((u) => u.id), x: g.x, y: g.y });
    mem.wave = Math.min(hard ? 20 : 10, mem.wave + (hard ? 2 : 1));
    mem.next = sec + (hard ? 45 : 90);
  }
  if (w.silo >= 1) {
    const foes = [...room.builds.values()].filter((b) => room.team(b.s) !== room.team(seat));
    const g = foes[Math.floor(room.rnd() * foes.length)];
    if (g) room.launch(seat, g.x + 1, g.y + 1);
  }
}

// Busca sitio en espiral dejando pasillos de una casilla. Las torretas miran al centro del mapa.
function findSpot(room, seat, type, mine) {
  const d = BUILDS[type], [bx, by] = BASES[seat], out = type === 'torreta' || type === 'refineria';
  const cx = bx + (out ? Math.sign(32 - bx) * 5 : 0), cy = by + (out ? Math.sign(32 - by) * 5 : 0);
  let best = null, top = Infinity;
  for (let y = by - 9; y <= by + 11; y++) for (let x = bx - 9; x <= bx + 11; x++) {
    const score = Math.hypot(x + d.w / 2 - cx, y + d.h / 2 - cy) + room.rnd();
    if (score >= top || !room.canPlace(seat, type, x, y)) continue;
    if ([...room.builds.values()].some((o) => {
      const q = BUILDS[o.type];
      return x < o.x + q.w + 1 && o.x < x + d.w + 1 && y < o.y + q.h + 1 && o.y < y + d.h + 1;
    })) continue;
    top = score; best = [x, y];
  }
  return best;
}
