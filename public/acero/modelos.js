// Modelos 3D hechos por código. El frente de las unidades mira hacia +z.
import * as THREE from 'three';
import { PAINT } from './reglas.js';

const C = { oscuro: '#25282a', goma: '#1b1c1d', metal: '#6f7678', claro: '#a9aea9', oliva: '#6d6f4e', arena: '#a5976f', concreto: '#9a978c', concretoOsc: '#6e6c64', luz: '#ffd98a', piel: '#d9a077', vidrio: '#22384a', oxido: '#8a5230', aviso: '#e0a020' };

function build(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g0, color] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position, n = g.attributes.normal;
    c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    g0.dispose(); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).translate(x, y, z);
const cyl = (r1, r2, h, x = 0, y = 0, z = 0, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y, z);
const rodZ = (r, l, x, y, z, n = 8, r2 = r) => new THREE.CylinderGeometry(r2, r, l, n).rotateX(Math.PI / 2).translate(x, y, z + l / 2);
const rodX = (r, l, x, y, z, n = 10) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2).translate(x, y, z);
const ball = (r, x, y, z, n = 10) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7)).translate(x, y, z);
// Perfil lateral (z, y) extruido a lo ancho: da los planos inclinados de un blindado.
function prof(pts, w, x = 0) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2).translate(x, 0, 0);
}
const dark = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();

function tracks(w, l, h, x) {
  const out = [];
  for (const s of [-1, 1]) {
    out.push([prof([[-l / 2, h * 0.55], [-l / 2 + 0.1, 0.02], [l / 2 - 0.12, 0.02], [l / 2, h * 0.6], [l / 2 - 0.08, h], [-l / 2 + 0.06, h]], w, s * x), C.goma]);
    for (let i = 0; i < 5; i++) out.push([rodX(h * 0.36, w + 0.03, s * x, h * 0.42, (i - 2) * l * 0.19), C.metal]);
    out.push([box(w + 0.03, 0.03, l * 0.86, s * x, h + 0.02, 0), C.oliva]);
  }
  return out;
}

const UNIT = {
  tanque: (t) => ({
    cuerpo: build([...tracks(0.15, 0.9, 0.2, 0.27),
      [prof([[-0.42, 0.12], [-0.42, 0.29], [0.2, 0.3], [0.46, 0.18], [0.36, 0.08], [-0.34, 0.08]], 0.42), t], [box(0.3, 0.03, 0.2, 0, 0.3, -0.3), C.oscuro], [box(0.06, 0.05, 0.04, 0.16, 0.25, 0.32), C.luz], [box(0.06, 0.05, 0.04, -0.16, 0.25, 0.32), C.luz]]),
    torre: build([[prof([[-0.24, 0.3], [-0.27, 0.42], [0.08, 0.45], [0.22, 0.36], [0.2, 0.3]], 0.36), t], [rodZ(0.035, 0.52, 0, 0.375, 0.16), C.metal], [rodZ(0.05, 0.08, 0, 0.375, 0.62), C.oscuro], [cyl(0.07, 0.07, 0.04, 0.08, 0.46, -0.08), C.oscuro], [box(0.3, 0.08, 0.1, 0, 0.38, -0.3), C.oliva], [cyl(0.006, 0.006, 0.34, -0.14, 0.58, -0.2, 4), C.oscuro]]),
  }),
  pesado: (t) => ({
    cuerpo: build([...tracks(0.2, 1.14, 0.26, 0.36),
      [prof([[-0.54, 0.16], [-0.54, 0.37], [0.24, 0.39], [0.58, 0.24], [0.46, 0.1], [-0.44, 0.1]], 0.56), t], [box(0.42, 0.04, 0.24, 0, 0.39, -0.38), C.oscuro], [box(0.12, 0.06, 0.05, 0.18, 0.32, 0.42), C.luz], [box(0.12, 0.06, 0.05, -0.18, 0.32, 0.42), C.luz], [rodZ(0.05, 0.2, 0.22, 0.36, -0.72), C.metal], [rodZ(0.05, 0.2, -0.22, 0.36, -0.72), C.metal]]),
    torre: build([[prof([[-0.36, 0.38], [-0.38, 0.55], [0.1, 0.59], [0.3, 0.47], [0.28, 0.38]], 0.54), t], [rodZ(0.045, 0.62, 0.11, 0.47, 0.24), C.metal], [rodZ(0.045, 0.62, -0.11, 0.47, 0.24), C.metal], [rodZ(0.062, 0.1, 0.11, 0.47, 0.8), C.oscuro], [rodZ(0.062, 0.1, -0.11, 0.47, 0.8), C.oscuro], [cyl(0.1, 0.1, 0.06, 0.12, 0.6, -0.12), C.oscuro], [box(0.42, 0.12, 0.14, 0, 0.47, -0.43), C.oliva], [box(0.1, 0.09, 0.2, 0.32, 0.47, -0.05), C.oliva], [box(0.1, 0.09, 0.2, -0.32, 0.47, -0.05), C.oliva]]),
  }),
  artilleria: (t) => ({
    cuerpo: build([...tracks(0.14, 0.9, 0.19, 0.27), [prof([[-0.44, 0.1], [-0.44, 0.26], [0.34, 0.28], [0.44, 0.16], [0.38, 0.08]], 0.42), t], [box(0.34, 0.16, 0.18, 0, 0.34, 0.24), t], [box(0.28, 0.07, 0.02, 0, 0.37, 0.335), C.vidrio],
      [box(0.3, 0.12, 0.3, 0, 0.34, -0.2), C.oliva], [new THREE.CylinderGeometry(0.035, 0.06, 1.05, 10).rotateX(0.95).translate(0, 0.72, 0.22), C.metal], [new THREE.CylinderGeometry(0.055, 0.055, 0.12, 10).rotateX(0.95).translate(0, 1.0, 0.62), C.oscuro], [box(0.46, 0.2, 0.04, 0, 0.16, -0.5, 0, 0.4), C.metal]]),
  }),
  jeep: (t) => ({
    cuerpo: build([[prof([[-0.34, 0.12], [-0.34, 0.26], [0.02, 0.26], [0.1, 0.25], [0.34, 0.22], [0.36, 0.12]], 0.34), t], [box(0.32, 0.12, 0.02, 0, 0.32, 0.08, 0, -0.35), C.vidrio], [box(0.3, 0.03, 0.26, 0, 0.27, -0.14), C.oscuro], [rodX(0.02, 0.36, 0, 0.13, 0.37), C.oscuro],
      ...[[-1, -0.22], [1, -0.22], [-1, 0.23], [1, 0.23]].map(([s, z]) => [rodX(0.095, 0.08, s * 0.19, 0.095, z, 12), C.goma]), [ball(0.05, -0.08, 0.38, -0.02, 8), C.oliva], [box(0.12, 0.13, 0.09, -0.08, 0.3, -0.03), C.oliva]]),
    torre: build([[cyl(0.02, 0.03, 0.22, 0, 0.36, -0.16, 6), C.oscuro], [rodZ(0.02, 0.36, 0, 0.47, -0.18, 6), C.oscuro], [box(0.07, 0.07, 0.14, 0, 0.47, -0.16), C.metal]]).translate(0, 0, 0.16),
    eje: -0.16,
  }),
  recolector: (t) => ({
    cuerpo: build([...tracks(0.18, 1.02, 0.24, 0.35), [box(0.56, 0.16, 0.98, 0, 0.26, 0), C.oliva], [box(0.5, 0.24, 0.26, 0, 0.45, 0.32), t], [box(0.44, 0.1, 0.02, 0, 0.5, 0.455), C.vidrio],
      [prof([[-0.5, 0.34], [-0.56, 0.62], [0.14, 0.62], [0.1, 0.34]], 0.6), dark(t, 0.8)], [box(0.5, 0.04, 0.56, 0, 0.61, -0.2), '#c9902c'], [box(0.76, 0.1, 0.12, 0, 0.12, 0.6), C.aviso], ...[-3, -2, -1, 0, 1, 2, 3].map((i) => [box(0.05, 0.08, 0.12, i * 0.11, 0.07, 0.68), C.metal])]),
  }),
};
function soldier(t, kind) {
  const helmet = kind === 'ingeniero' ? C.aviso : t, parts = [
    [box(0.15, 0.17, 0.1, 0, 0.33, 0), t], [box(0.13, 0.04, 0.105, 0, 0.245, 0), C.oscuro], [ball(0.058, 0, 0.475, 0.005, 8), C.piel],
    [new THREE.SphereGeometry(0.072, 10, 5, 0, 7, 0, 1.6).translate(0, 0.485, 0), helmet], [box(0.05, 0.05, 0.13, 0.095, 0.36, 0.05), t], [box(0.05, 0.05, 0.13, -0.095, 0.34, 0.05), t],
  ];
  if (kind === 'fusilero') parts.push([box(0.025, 0.04, 0.3, 0.04, 0.35, 0.16), C.oscuro], [box(0.12, 0.13, 0.06, 0, 0.34, -0.08), C.oliva]);
  if (kind === 'bazuca') parts.push([rodZ(0.035, 0.42, 0.08, 0.44, -0.16), C.oliva], [rodZ(0.05, 0.07, 0.08, 0.44, 0.24), C.oscuro]);
  if (kind === 'ingeniero') parts.push([box(0.06, 0.1, 0.16, 0.13, 0.22, 0.04), C.aviso], [box(0.12, 0.1, 0.02, 0, 0.35, 0.055), C.aviso]);
  return { cuerpo: build(parts), pierna: build([[box(0.06, 0.2, 0.07, 0, -0.1, 0), C.oliva], [box(0.065, 0.05, 0.11, 0, -0.205, 0.015), C.goma]]) };
}
for (const k of ['fusilero', 'bazuca', 'ingeniero']) UNIT[k] = (t) => soldier(t, k);

const flag = (t, x, y, z, h = 0.9) => [[cyl(0.018, 0.018, h, x, y + h / 2, z, 6), C.claro], [box(0.32, 0.18, 0.012, x + 0.17, y + h - 0.1, z), t]];
const stripes = (w, x, y, z) => Array.from({ length: Math.round(w / 0.12) }, (_, i) => [box(0.12, 0.07, 0.02, x - w / 2 + 0.06 + i * 0.12, y, z), i % 2 ? C.oscuro : C.aviso]);
const pad = (w, h) => [[box(w - 0.08, 0.08, h - 0.08, 0, 0.04, 0), C.concretoOsc], [box(w - 0.24, 0.03, h - 0.24, 0, 0.09, 0), C.concreto]];
const windows = (n, x, y, z, gap = 0.2) => Array.from({ length: n }, (_, i) => [box(0.1, 0.1, 0.02, x + (i - (n - 1) / 2) * gap, y, z), C.luz]);

// Centro de cada edificio en (0, 0). `giro`: pieza que rota.
const BUILDING = {
  base: (t) => ({ cuerpo: build([...pad(3, 3), [box(2, 0.7, 1.5, -0.2, 0.45, -0.4), C.arena], [box(2.06, 0.12, 1.56, -0.2, 0.84, -0.4), t], [box(1, 0.6, 0.9, -0.5, 1.18, -0.5), C.arena], [box(1.06, 0.1, 0.96, -0.5, 1.52, -0.5), t], [box(0.8, 0.16, 0.02, -0.5, 1.26, -0.04), C.vidrio],
    [box(0.62, 0.5, 0.04, -0.4, 0.34, 0.36), C.oscuro], ...stripes(0.72, -0.4, 0.63, 0.38), ...windows(3, 0.35, 0.5, 0.36), [cyl(0.34, 0.38, 0.5, 0.95, 0.33, 0.75), C.concreto], [cyl(0.36, 0.36, 0.06, 0.95, 0.6, 0.75), t], [box(0.5, 0.3, 0.5, 0.95, 0.24, -0.9), C.oliva], [cyl(0.02, 0.03, 1, -0.8, 2, -0.7, 6), C.oscuro], ...flag(t, 1.2, 0.08, 1.2, 1.3), [box(0.5, 0.14, 0.3, -1, 0.16, 1), C.oliva], [box(0.3, 0.22, 0.3, -0.55, 0.2, 1.05), C.oxido]]),
  giro: build([[cyl(0.03, 0.03, 0.2, 0, 0.1, 0, 6), C.oscuro], [new THREE.SphereGeometry(0.26, 14, 5, 0, 7, 0, 1.1).scale(1, 0.6, 1).rotateX(2.1).translate(0, 0.3, 0.05), C.claro]]), eje: [-0.35, 1.56, -0.45] }),
  energia: (t) => {
    const tower = (x, z) => [[new THREE.LatheGeometry([[0.36, 0], [0.29, 0.35], [0.25, 0.7], [0.28, 1.05], [0.24, 1.05], [0.21, 0.7]].map(([a, b]) => new THREE.Vector2(a, b)), 18).translate(x, 0.08, z), C.concreto], [cyl(0.285, 0.275, 0.08, x, 1.04, z, 18), t]];
    return { cuerpo: build([...pad(2, 2), ...tower(-0.45, -0.42), ...tower(0.42, -0.42), [box(1.5, 0.45, 0.6, 0, 0.32, 0.45), C.arena], [box(1.54, 0.08, 0.64, 0, 0.58, 0.45), t], ...windows(4, -0.1, 0.36, 0.76, 0.26), [rodX(0.05, 0.9, 0, 0.35, -0.05), C.metal], [box(0.2, 0.3, 0.02, 0.58, 0.25, 0.76), C.aviso]]) };
  },
  refineria: (t) => ({ cuerpo: build([...pad(3, 2), [cyl(0.4, 0.4, 0.95, -0.95, 0.56, -0.35, 20), C.claro], [cyl(0.41, 0.41, 0.1, -0.95, 0.85, -0.35, 20), t], [new THREE.SphereGeometry(0.4, 18, 6, 0, 7, 0, 1.57).scale(1, 0.4, 1).translate(-0.95, 1.03, -0.35), C.claro], [cyl(0.32, 0.32, 0.7, -0.15, 0.43, -0.5, 18), C.claro], [cyl(0.33, 0.33, 0.08, -0.15, 0.66, -0.5, 18), t],
    [box(1.1, 0.85, 1, 0.75, 0.5, -0.3), C.arena], [box(1.16, 0.1, 1.06, 0.75, 0.95, -0.3), t], [box(0.8, 0.52, 0.04, 0.75, 0.34, 0.21), C.oscuro], ...stripes(0.84, 0.75, 0.64, 0.23), [box(1, 0.04, 0.6, 0.75, 0.12, 0.6), C.oscuro], [cyl(0.09, 0.12, 1.1, 1.1, 1.4, -0.6, 10), C.oxido], [rodX(0.05, 0.9, -0.5, 0.75, -0.45), C.metal], [rodX(0.05, 0.6, 0.1, 0.5, -0.4), C.metal], [box(0.9, 0.12, 0.5, -0.8, 0.15, 0.5), '#c9902c']]) }),
  cuartel: (t) => ({ cuerpo: build([...pad(2, 2), [new THREE.CylinderGeometry(0.62, 0.62, 1.5, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).rotateZ(0).translate(0, 0.1, -0.12), C.oliva], [new THREE.CylinderGeometry(0.64, 0.64, 0.14, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.1, 0.35), t], [new THREE.CylinderGeometry(0.64, 0.64, 0.14, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.1, -0.5), t],
    [box(0.36, 0.42, 0.04, 0, 0.31, 0.64), C.oscuro], [box(0.12, 0.12, 0.03, 0.34, 0.36, 0.64), C.luz], [box(0.12, 0.12, 0.03, -0.34, 0.36, 0.64), C.luz], ...flag(t, 0.8, 0.08, 0.75, 1.2), [box(0.5, 0.12, 0.14, -0.55, 0.15, 0.85), C.arena], [box(0.34, 0.1, 0.13, -0.55, 0.25, 0.85), C.arena]]) }),
  fabrica: (t) => ({ cuerpo: build([...pad(3, 3), [box(2.5, 0.9, 2, 0, 0.53, -0.3), C.arena], ...[-0.95, -0.3, 0.35].map((z) => [prof([[z - 0.33, 0.98], [z - 0.33, 1.32], [z + 0.32, 0.98]], 2.4), dark(t, 0.95)]), ...[-0.95, -0.3, 0.35].map((z) => [box(2.2, 0.2, 0.02, 0, 1.13, z - 0.345), C.luz]),
    [box(1.4, 0.72, 0.04, -0.3, 0.45, 0.71), C.oscuro], ...stripes(1.44, -0.3, 0.86, 0.73), [box(2.56, 0.1, 0.06, 0, 0.98, 0.7), t], [box(1.4, 0.03, 0.7, -0.3, 0.11, 1.08), C.oscuro], [cyl(0.12, 0.15, 1.5, 1.05, 0.9, -1.1, 12), C.oxido], [cyl(0.13, 0.13, 0.1, 1.05, 1.55, -1.1, 12), t], [box(0.4, 0.3, 0.4, 0.95, 0.24, 1.05), C.oliva], [cyl(0.12, 0.12, 0.3, 0.6, 0.24, 1.15, 10), C.oxido]]) }),
  torreta: (t) => ({ cuerpo: build([[cyl(0.4, 0.47, 0.3, 0, 0.15, 0, 8), C.concreto], [cyl(0.35, 0.38, 0.1, 0, 0.34, 0, 8), t], [cyl(0.2, 0.24, 0.12, 0, 0.43, 0, 12), C.oscuro]]),
    torre: build([[prof([[-0.26, 0.48], [-0.24, 0.76], [0.12, 0.78], [0.26, 0.62], [0.26, 0.48]], 0.42), t], [rodZ(0.05, 0.6, 0.1, 0.62, 0.2), C.metal], [rodZ(0.05, 0.6, -0.1, 0.62, 0.2), C.metal], [rodZ(0.065, 0.1, 0.1, 0.62, 0.74), C.oscuro], [rodZ(0.065, 0.1, -0.1, 0.62, 0.74), C.oscuro]]) }),
  radar: (t) => ({ cuerpo: build([...pad(2, 2), [box(1.4, 0.6, 1.1, 0, 0.38, -0.2), C.arena], [box(1.46, 0.1, 1.16, 0, 0.71, -0.2), t], ...windows(4, 0, 0.42, 0.36, 0.28), [cyl(0.22, 0.34, 0.5, 0, 1, -0.2, 10), C.concreto], [box(0.4, 0.3, 0.4, 0.6, 0.24, 0.65), C.oliva], [cyl(0.015, 0.015, 0.9, -0.6, 1.2, -0.6, 5), C.oscuro]]),
    giro: build([[cyl(0.08, 0.1, 0.2, 0, 0.1, 0, 10), C.oscuro], [new THREE.SphereGeometry(0.72, 22, 6, 0, 7, 0, 0.95).scale(1, 0.7, 1).rotateX(Math.PI).translate(0, 0.5, 0).rotateX(0.9).translate(0, 0.3, 0.12), C.claro], [new THREE.SphereGeometry(0.71, 22, 6, 0, 7, 0, 0.95).scale(-1, 0.7, 1).rotateX(Math.PI).translate(0, 0.51, 0).rotateX(0.9).translate(0, 0.3, 0.12), t], [new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5).translate(0, 0.25, 0).rotateX(0.9).translate(0, 0.3, 0.12), C.oscuro]]), eje: [0, 1.24, -0.2] }),
  silo: (t) => ({ cuerpo: build([...pad(2, 2), [cyl(0.72, 0.82, 0.3, 0, 0.22, -0.1, 24), C.concreto], [new THREE.TorusGeometry(0.6, 0.07, 8, 28).rotateX(Math.PI / 2).translate(0, 0.38, -0.1), t], [cyl(0.54, 0.54, 0.04, 0, 0.36, -0.1, 24), C.goma], [cyl(0.19, 0.19, 0.7, 0, 0.6, -0.1, 14), '#e6e4da'], [cyl(0.195, 0.195, 0.1, 0, 0.8, -0.1, 14), t], [new THREE.ConeGeometry(0.19, 0.4, 14).translate(0, 1.15, -0.1), t], [box(0.06, 1.3, 0.06, 0.34, 0.95, -0.35), C.oxido], [box(0.3, 0.05, 0.05, 0.22, 1.1, -0.3), C.oxido], [box(0.4, 0.36, 0.3, -0.72, 0.26, 0.75), C.arena], ...stripes(0.96, 0.3, 0.13, 0.9)]) }),
};

const cache = new Map();
export function model(type, seat) {
  const k = type + seat;
  if (!cache.has(k)) cache.set(k, (UNIT[type] || BUILDING[type])(PAINT[seat]));
  return cache.get(k);
}
export const treeGeo = () => build([[cyl(0.06, 0.09, 0.4, 0, 0.2, 0, 6), '#4a3322'], [new THREE.ConeGeometry(0.46, 0.75, 7).translate(0, 0.65, 0), '#2c4a26'], [new THREE.ConeGeometry(0.36, 0.65, 7).rotateY(0.5).translate(0, 1.02, 0), '#35582c'], [new THREE.ConeGeometry(0.23, 0.5, 7).translate(0, 1.38, 0), '#3f6733']]);
export const rockGeo = () => {
  const g = new THREE.IcosahedronGeometry(0.62, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 7 + p.getY(i) * 11 + p.getZ(i) * 5)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k); }
  g.computeVertexNormals();
  return build([[g, '#847c6d']]);
};
export const oreGeo = () => build([[new THREE.OctahedronGeometry(0.17).scale(0.8, 1.5, 0.8).translate(0.12, 0.14, 0.1), '#ffb52e'], [new THREE.OctahedronGeometry(0.13).scale(0.8, 1.4, 0.8).rotateZ(0.4).translate(-0.17, 0.1, -0.05), '#e88f1a'], [new THREE.OctahedronGeometry(0.11).rotateX(0.5).translate(0.02, 0.08, -0.22), '#ffd05e'], [new THREE.OctahedronGeometry(0.09).translate(-0.08, 0.06, 0.24), '#f2a324']]);
export const missileGeo = () => build([[cyl(0.16, 0.16, 1, 0, 0, 0, 12), '#e6e4da'], [new THREE.ConeGeometry(0.16, 0.4, 12).translate(0, 0.7, 0), '#b3261e'], [box(0.6, 0.25, 0.03, 0, -0.4, 0), '#b3261e'], [box(0.03, 0.25, 0.6, 0, -0.4, 0), '#b3261e']]);
