// Reglas compartidas por el servidor y el celular.
// Ambos usan el mismo mapa y el mismo movimiento: así el celular puede
// predecir tu posición sin esperar la respuesta del servidor.

export const TICK = 40;
export const DT = 1 / TICK;
export const TILE = 48;
export const COLS = 44;
export const ROWS = 28;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;
export const RADIUS = 16;

export const FLOOR = 0, WALL = 1, WATER = 2, BUSH = 3, CRATE = 4;

export const SCORE_TO_WIN = 200;
export const ROUND_SECONDS = 360;
export const FLAG_RADIUS = 95;
export const GRENADE = { range: 270, fuse: 1.1, radius: 125, damage: 95, perLife: 2 };

export const CLASSES = {
  asalto: {
    name: 'Asalto', gun: 'Fusil automático', hp: 100, speed: 195,
    damage: 13, rate: 0.13, mag: 30, reload: 1.6, spread: 0.055, pellets: 1, bullet: 950, range: 520,
  },
  escopeta: {
    name: 'Choque', gun: 'Escopeta', hp: 130, speed: 205,
    damage: 12, rate: 0.8, mag: 6, reload: 2.0, spread: 0.2, pellets: 8, bullet: 850, range: 270,
  },
  sniper: {
    name: 'Francotirador', gun: 'Rifle de precisión', hp: 80, speed: 185,
    damage: 75, rate: 1.3, mag: 5, reload: 2.2, spread: 0, pellets: 1, bullet: 1500, range: 900,
  },
};

// [tipo, x, y, ancho, alto] en casillas. Cada pieza se repite girada 180°,
// de modo que ningún equipo tiene ventaja de terreno.
const PIECES = [
  [CRATE, 7, 10, 1, 3], [CRATE, 7, 15, 1, 3],
  [WALL, 6, 4, 4, 2], [WALL, 6, 22, 4, 2],
  [WALL, 12, 7, 2, 3], [WALL, 12, 18, 2, 3],
  [WATER, 11, 12, 3, 4],
  [CRATE, 17, 12, 1, 4],
  [WALL, 18, 8, 3, 1], [WALL, 18, 19, 3, 1],
  [CRATE, 15, 3, 1, 3], [CRATE, 15, 22, 1, 3],
  [BUSH, 3, 6, 2, 2], [BUSH, 3, 20, 2, 2],
  [BUSH, 9, 8, 2, 2], [BUSH, 9, 18, 2, 2],
  [BUSH, 15, 10, 2, 1], [BUSH, 15, 17, 2, 1],
  [BUSH, 18, 5, 2, 1], [BUSH, 18, 22, 2, 1],
  [BUSH, 11, 2, 2, 2], [BUSH, 11, 24, 2, 2],
];

function buildMap() {
  const m = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) m[y * COLS + x] = WALL;
    }
  }
  for (const [type, x, y, w, h] of PIECES) {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        m[j * COLS + i] = type;
        m[(ROWS - 1 - j) * COLS + (COLS - 1 - i)] = type;
      }
    }
  }
  return m;
}

export const MAP = buildMap();

export const FLAGS = [
  { name: 'A', x: WORLD_W / 2, y: 4 * TILE },
  { name: 'B', x: WORLD_W / 2, y: WORLD_H / 2 },
  { name: 'C', x: WORLD_W / 2, y: WORLD_H - 4 * TILE },
];

export const PICKUPS = [
  { kind: 'med', x: 10.5 * TILE, y: 14 * TILE },
  { kind: 'med', x: WORLD_W - 10.5 * TILE, y: 14 * TILE },
  { kind: 'nade', x: 16.5 * TILE, y: 7.5 * TILE },
  { kind: 'nade', x: WORLD_W - 16.5 * TILE, y: WORLD_H - 7.5 * TILE },
];

export function tileAt(px, py) {
  const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return WALL;
  return MAP[y * COLS + x];
}

export const isSolid = (t) => t === WALL || t === WATER || t === CRATE;
export const stopsBullet = (t) => t === WALL || t === CRATE;

// ¿Hay línea de tiro libre entre dos puntos?
export function clearShot(x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10) || 1;
  for (let i = 1; i <= n; i++) {
    if (stopsBullet(tileAt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n))) return false;
  }
  return true;
}

// Mueve un cuerpo un paso fijo (DT) y lo saca de las casillas sólidas.
export function moveBody(body, mx, my, speed) {
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  body.x += mx * speed * DT;
  body.y += my * speed * DT;
  for (let pass = 0; pass < 2; pass++) {
    const cx = Math.floor(body.x / TILE), cy = Math.floor(body.y / TILE);
    for (let ty = cy - 1; ty <= cy + 1; ty++) {
      for (let tx = cx - 1; tx <= cx + 1; tx++) {
        if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue;
        if (!isSolid(MAP[ty * COLS + tx])) continue;
        const nx = Math.max(tx * TILE, Math.min(body.x, (tx + 1) * TILE));
        const ny = Math.max(ty * TILE, Math.min(body.y, (ty + 1) * TILE));
        const dx = body.x - nx, dy = body.y - ny;
        const d = Math.hypot(dx, dy);
        if (d < RADIUS && d > 0) {
          body.x = nx + (dx / d) * RADIUS;
          body.y = ny + (dy / d) * RADIUS;
        }
      }
    }
  }
}
