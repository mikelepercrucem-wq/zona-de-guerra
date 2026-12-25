// Tablero y datos compartidos por el servidor y el celular.

export const COLORS = ['Rojo', 'Verde', 'Amarillo', 'Azul'];

// Las 52 casillas del recorrido, en una cuadrícula de 15 x 15 (columna, fila).
export const PATH = [];
const line = (c, r, dc, dr, n) => { for (let i = 0; i < n; i++) PATH.push([c + dc * i, r + dr * i]); };
line(1, 6, 1, 0, 5); line(6, 5, 0, -1, 6); line(7, 0, 1, 0, 1);
line(8, 0, 0, 1, 6); line(9, 6, 1, 0, 6); line(14, 7, 0, 1, 1);
line(14, 8, -1, 0, 6); line(8, 9, 0, 1, 6); line(7, 14, -1, 0, 1);
line(6, 14, 0, -1, 6); line(5, 8, -1, 0, 6); line(0, 7, 0, -1, 2);

export const START = [0, 13, 26, 39];
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// Posición de una ficha: -1 en casa, 0-50 recorrido, 51-55 pasillo, 56 meta.
export const BASE = -1, LAST = 50, GOAL = 56;
const LANE = [
  (i) => [1 + i, 7], (i) => [7, 1 + i], (i) => [13 - i, 7], (i) => [7, 13 - i],
];
export const BASE_CORNER = [[0, 0], [9, 0], [9, 9], [0, 9]];

export const cellOf = (seat, pos) => (pos >= 0 && pos <= LAST ? (START[seat] + pos) % 52 : -1);

// Centro de la casilla en unidades del tablero, con (0, 0) en el centro.
export function placeOf(seat, pos, index = 0) {
  let c, r;
  if (pos === BASE) {
    const [bc, br] = BASE_CORNER[seat];
    c = bc + 1.75 + (index % 2) * 1.5;
    r = br + 1.75 + Math.floor(index / 2) * 1.5;
  } else if (pos === GOAL) {
    const [dc, dr] = [[-0.85, 0], [0, -0.85], [0.85, 0], [0, 0.85]][seat];
    c = 7 + dc; r = 7 + dr;
  } else [c, r] = pos > LAST ? LANE[seat](pos - LAST - 1) : PATH[cellOf(seat, pos)];
  return [c - 7, r - 7];
}

export const TRAPS = {
  guillotina: { name: 'Guillotina', text: 'Le corta la cabeza: vuelve a casa y pasa 2 turnos en su tumba' },
  bomba: { name: 'Bomba', text: 'La ficha vuelve a casa' },
  cepo: { name: 'Cepo', text: 'La ficha queda atrapada 2 turnos' },
  aceite: { name: 'Aceite', text: 'La ficha resbala 4 casillas atrás' },
};
