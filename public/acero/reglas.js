// Mapa, edificios y unidades. Lo comparten el servidor y el celular.

export const N = 64;          // casillas por lado
export const TICKS = 10;      // pasos de simulación por segundo
export const MAX_UNITS = 40;  // por jugador
export const START_MONEY = 4500;
export const NEAR = 4;        // distancia máxima a tu base para construir
export const COLORS = ['Rojo', 'Azul', 'Verde', 'Amarillo'];
export const PAINT = ['#c22f27', '#2b62c4', '#2f8f46', '#d9a514'];
export const MODES = {
  duelo: { name: 'Duelo', text: '1 contra 1', seats: [0, 2] },
  equipos: { name: 'Equipos', text: '2 contra 2', seats: [0, 1, 2, 3] },
  todos: { name: 'Todos', text: '4 jugadores', seats: [0, 2, 1, 3] },
};
export const teamOf = (mode, seat) => (mode === 'equipos' ? seat >> 1 : seat);

// Armas: daño contra soldados, vehículos y edificios.
export const WEAPONS = {
  bala: { inf: 1, veh: 0.22, edi: 0.15 },
  cohete: { inf: 0.3, veh: 1.25, edi: 0.9 },
  canon: { inf: 0.45, veh: 1, edi: 0.8 },
  obus: { inf: 1, veh: 0.7, edi: 1.4 },
  misil: { inf: 1, veh: 1, edi: 1 },
};

// w y h: casillas que ocupa. energia: lo que da (+) o gasta (-).
export const BUILDS = {
  base: { name: 'Centro de mando', w: 3, h: 3, cost: 0, time: 0, hp: 1800, energia: 40, vista: 8 },
  energia: { name: 'Central eléctrica', w: 2, h: 2, cost: 300, time: 7, hp: 600, energia: 100, vista: 5, text: 'Da energía a la base' },
  refineria: { name: 'Refinería', w: 3, h: 2, cost: 1200, time: 14, hp: 1000, energia: -30, vista: 6, needs: ['energia'], text: 'Convierte el mineral en dinero. Trae un recolector' },
  cuartel: { name: 'Cuartel', w: 2, h: 2, cost: 400, time: 8, hp: 700, energia: -20, vista: 6, needs: ['energia'], text: 'Entrena soldados' },
  fabrica: { name: 'Fábrica', w: 3, h: 3, cost: 1400, time: 16, hp: 1100, energia: -30, vista: 6, needs: ['refineria'], text: 'Fabrica vehículos' },
  torreta: { name: 'Torreta', w: 1, h: 1, cost: 600, time: 9, hp: 650, energia: -20, vista: 8, needs: ['cuartel'], text: 'Defiende la base. Necesita energía', arma: 'canon', dano: 42, cada: 1.4, alcance: 6.8 },
  radar: { name: 'Radar', w: 2, h: 2, cost: 1000, time: 13, hp: 700, energia: -40, vista: 10, needs: ['refineria'], text: 'Descubre las bases enemigas y permite armas pesadas' },
  silo: { name: 'Silo de misiles', w: 2, h: 2, cost: 2800, time: 30, hp: 900, energia: -90, vista: 5, needs: ['radar', 'fabrica'], text: 'Lanza un gran misil cada 3 minutos', unico: true },
};
export const SILO_TIME = 180, MISSILE_TIME = 5, MISSILE_RADIUS = 4, MISSILE_DAMAGE = 800;

export const UNITS = {
  fusilero: { name: 'Fusilero', de: 'cuartel', cost: 100, time: 3, hp: 60, vel: 1.6, r: 0.17, tipo: 'inf', vista: 6, arma: 'bala', dano: 8, cada: 0.6, alcance: 4.2, text: 'Barato. Bueno contra soldados' },
  bazuca: { name: 'Bazuca', de: 'cuartel', cost: 300, time: 5, hp: 55, vel: 1.4, r: 0.17, tipo: 'inf', vista: 6, arma: 'cohete', dano: 34, cada: 2, alcance: 5.4, text: 'Bueno contra tanques' },
  ingeniero: { name: 'Ingeniero', de: 'cuartel', cost: 500, time: 8, hp: 45, vel: 1.5, r: 0.17, tipo: 'inf', vista: 5, captura: true, text: 'Captura edificios enemigos y repara los tuyos' },
  recolector: { name: 'Recolector', de: 'fabrica', cost: 1000, time: 11, hp: 700, vel: 1.9, r: 0.46, tipo: 'veh', vista: 5, carga: 700, aplasta: true, needs: ['refineria'], text: 'Recoge mineral solo' },
  jeep: { name: 'Jeep', de: 'fabrica', cost: 450, time: 6, hp: 190, vel: 3.3, r: 0.34, tipo: 'veh', vista: 8, arma: 'bala', dano: 10, cada: 0.4, alcance: 4.8, torre: true, text: 'Rápido. Explora y caza soldados' },
  tanque: { name: 'Tanque', de: 'fabrica', cost: 800, time: 9, hp: 420, vel: 2.1, r: 0.42, tipo: 'veh', vista: 6, arma: 'canon', dano: 42, cada: 1.5, alcance: 5, torre: true, aplasta: true, text: 'Fuerte y equilibrado' },
  artilleria: { name: 'Artillería', de: 'fabrica', cost: 950, time: 12, hp: 150, vel: 1.6, r: 0.42, tipo: 'veh', vista: 7, arma: 'obus', dano: 75, cada: 3.4, alcance: 9.5, minimo: 2.5, radio: 1.3, needs: ['radar'], text: 'Dispara muy lejos. Débil de cerca' },
  pesado: { name: 'Tanque pesado', de: 'fabrica', cost: 1600, time: 17, hp: 950, vel: 1.4, r: 0.5, tipo: 'veh', vista: 6, arma: 'canon', dano: 88, cada: 1.9, alcance: 5.4, torre: true, aplasta: true, needs: ['radar'], text: 'El más resistente' },
};
export const queueOf = (type) => (BUILDS[type] ? 'e' : UNITS[type]?.de === 'cuartel' ? 'i' : 'v');

// Lo que falta para poder construir algo, dado un conjunto de edificios propios.
export function missing(type, owned) {
  const d = BUILDS[type] || UNITS[type];
  return [...(d.needs || []), ...(d.de ? [d.de] : ['base'])].filter((k) => !owned.has(k));
}

// ---------- Mapa ----------
// Se dibuja un cuarto y se gira 90° tres veces: las 4 bases juegan en igualdad.

export const GRASS = 0, ROCK = 1, WATER = 2, TREE = 3;
export const BASES = [[9, 9], [54, 9], [54, 54], [9, 54]];
export const terrain = new Uint8Array(N * N);
export const oreStart = new Uint16Array(N * N);
{
  const four = (x, y, fn) => { for (let k = 0; k < 4; k++) { fn(y * N + x); [x, y] = [N - 1 - y, x]; } };
  const blob = (cx, cy, r, fn) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy);
      if (d < r * (1 + 0.16 * Math.sin(a * 3 + cx) + 0.1 * Math.sin(a * 5 + cy))) four(x, y, fn);
    }
  };
  for (const [x, y, r] of [[31, 7, 3.6], [26, 21, 2.2]]) blob(x, y, r, (i) => { terrain[i] = WATER; });
  for (const [x, y, r] of [[19, 19, 2.6], [21, 16, 1.6], [2, 23, 2.4], [38, 17, 1.8]]) blob(x, y, r, (i) => { terrain[i] = ROCK; });
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const ore = (x, y, r, rich) => blob(x, y, r, (i) => { if (!terrain[i]) oreStart[i] = rich; });
  ore(19, 7, 2.9, 550); ore(7, 20, 2.3, 550); ore(31.5, 31.5, 4.2, 800); ore(24, 30, 1.8, 700);
  for (let k = 0; k < 170; k++) {
    const x = Math.floor(rnd() * 32), y = Math.floor(rnd() * 32);
    if (Math.hypot(x - 9, y - 9) < 8.5 || terrain[y * N + x] || oreStart[y * N + x]) continue;
    // Arboledas: cerca de los bordes o de las rocas, para no estorbar los caminos.
    const near = [[14, 26], [28, 14], [3, 3], [22, 2], [2, 29], [17, 22]].some(([a, b]) => Math.hypot(x - a, y - b) < 3.4);
    if (near || x < 2 || y < 2) four(x, y, (i) => { if (!oreStart[i]) terrain[i] = TREE; });
  }
}

export const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;

// Marca en `grid` lo que se ve desde (x, y).
export function reveal(grid, x, y, r, value = 1) {
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(N - 1, Math.floor(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(N - 1, Math.floor(y + r)), q = r * r;
  for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) if ((a + 0.5 - x) ** 2 + (b + 0.5 - y) ** 2 <= q) grid[b * N + a] = value;
}

// ¿Se puede construir aquí? `builds`: [{ type, x, y, mine }]; `ore`: cantidad por casilla.
export function canBuild(type, x, y, builds, ore) {
  const d = BUILDS[type];
  if (!d || !Number.isInteger(x) || !Number.isInteger(y) || x < 1 || y < 1 || x + d.w >= N || y + d.h >= N) return false;
  for (let b = y; b < y + d.h; b++) for (let a = x; a < x + d.w; a++) if (terrain[b * N + a] || ore[b * N + a]) return false;
  let near = false;
  for (const o of builds) {
    const q = BUILDS[o.type], gx = Math.max(o.x - (x + d.w), x - (o.x + q.w)), gy = Math.max(o.y - (y + d.h), y - (o.y + q.h));
    if (gx < 0 && gy < 0) return false;
    if (o.mine && Math.max(gx, gy) <= NEAR) near = true;
  }
  return near;
}
