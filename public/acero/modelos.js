// Modelos 3D hechos por código. El frente de las unidades mira hacia +z.
import * as THREE from 'three';
import { PAINT } from './reglas.js';

const C = { oscuro: '#25282a', goma: '#1b1c1d', metal: '#6f7678', claro: '#a9aea9', oliva: '#6d6f4e', arena: '#9a8e70', concreto: '#8f8b7e', concretoOsc: '#625f56', luz: '#ffd98a', piel: '#d9a077', vidrio: '#22384a', oxido: '#7a4527', aviso: '#d2941e', techo: '#4c4f4a', techoOsc: '#363936', lona: '#5c5a40' };
const mix = (a, b, k) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();

function build(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g0, color] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.attributes.position, n = g.attributes.normal;
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      // Sombra de contacto: oscurece lo bajo y lo que mira hacia abajo
      const k = (0.6 + 0.4 * Math.min(1, p.getY(i) / 0.35)) * (0.86 + 0.14 * n.getY(i));
      col.push(c.r * k, c.g * k, c.b * k);
    }
    g0.dispose(); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// Caja con aristas biseladas: el borde atrapa la luz como en una pieza real.
function box(w, h, d, x = 0, y = 0, z = 0, ry = 0, rx = 0) {
  const m = Math.min(w, h, d), b = Math.min(0.022, m * 0.2);
  let g;
  if (m < 0.05) g = new THREE.BoxGeometry(w, h, d);
  else {
    const a = w / 2 - b, c = h / 2 - b, s = new THREE.Shape([[-a, -c], [a, -c], [a, c], [-a, c]].map((p) => new THREE.Vector2(...p)));
    g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, -d / 2 + b);
  }
  return g.rotateX(rx).rotateY(ry).translate(x, y, z);
}
const cyl = (r1, r2, h, x = 0, y = 0, z = 0, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y, z);
const rodZ = (r, l, x, y, z, n = 8, r2 = r) => new THREE.CylinderGeometry(r2, r, l, n).rotateX(Math.PI / 2).translate(x, y, z + l / 2);
const rodX = (r, l, x, y, z, n = 10) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2).translate(x, y, z);
const ball = (r, x, y, z, n = 10) => new THREE.SphereGeometry(r, n, Math.ceil(n * 0.7)).translate(x, y, z);
// Perfil lateral (z, y) extruido a lo ancho: da los planos inclinados de un blindado.
function prof(pts, w, x = 0) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(s, { depth: w - 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.015, bevelSegments: 1 }).translate(0, 0, -w / 2 + 0.015).rotateY(Math.PI / 2).translate(x, 0, 0);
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
const limb = (r1, r2, a, b) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r1, d.length(), 7);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray());
};
function soldier(t, a, kind) {
  const uniform = mix(t, '#5d5a3f', 0.45), eng = kind === 'ingeniero', helmet = eng ? C.aviso : mix(t, '#3c3f2e', 0.35), parts = [
    [new THREE.CylinderGeometry(0.078, 0.062, 0.18, 10).scale(1, 1, 0.68).translate(0, 0.33, 0), uniform], [new THREE.CylinderGeometry(0.083, 0.076, 0.11, 10).scale(1, 1, 0.76).translate(0, 0.345, 0), C.lona],
    [new THREE.CylinderGeometry(0.068, 0.068, 0.028, 10).scale(1, 1, 0.75).translate(0, 0.245, 0), C.oscuro], [cyl(0.026, 0.03, 0.05, 0, 0.43, 0, 7), C.piel], [ball(0.046, 0, 0.475, 0.006, 9), C.piel],
    [new THREE.SphereGeometry(0.06, 12, 6, 0, 7, 0, 1.7).scale(1, 0.95, 1.12).translate(0, 0.482, 0), helmet], [cyl(0.064, 0.066, 0.008, 0, 0.476, 0.004, 12), helmet],
    // Brazos doblados sosteniendo el arma, hombreras del color del equipo
    [limb(0.026, 0.024, [0.09, 0.39, 0], [0.105, 0.31, 0.04]), uniform], [limb(0.023, 0.018, [0.105, 0.31, 0.04], [0.045, 0.335, 0.13]), uniform], [ball(0.02, 0.045, 0.335, 0.13, 6), C.piel],
    [limb(0.026, 0.024, [-0.09, 0.39, 0], [-0.105, 0.31, 0.02]), uniform], [limb(0.023, 0.018, [-0.105, 0.31, 0.02], [-0.01, 0.31, 0.07]), uniform], [ball(0.02, -0.01, 0.31, 0.07, 6), C.piel],
    [ball(0.034, 0.088, 0.395, 0, 7), a], [ball(0.034, -0.088, 0.395, 0, 7), a],
  ];
  if (!eng) parts.push([box(0.1, 0.12, 0.055, 0, 0.35, -0.082), C.lona], [new THREE.CylinderGeometry(0.024, 0.024, 0.12, 7).rotateZ(Math.PI / 2).translate(0, 0.425, -0.08), C.oliva], [box(0.03, 0.04, 0.03, 0.045, 0.29, 0.06), C.lona], [box(0.03, 0.04, 0.03, -0.045, 0.29, 0.06), C.lona]);
  if (kind === 'fusilero') parts.push([box(0.02, 0.035, 0.15, 0.02, 0.335, 0.08), C.oscuro], [rodZ(0.008, 0.16, 0.02, 0.342, 0.15, 5), C.metal], [box(0.018, 0.03, 0.07, 0.02, 0.325, -0.01), '#4b2f1c'], [box(0.014, 0.05, 0.022, 0.02, 0.3, 0.1), C.oscuro]);
  if (kind === 'bazuca') parts.push([rodZ(0.028, 0.46, 0.075, 0.435, -0.2), C.oliva], [rodZ(0.028, 0.06, 0.075, 0.435, 0.24, 8, 0.045), C.oscuro], [rodZ(0.042, 0.05, 0.075, 0.435, -0.24, 8, 0.028), C.oscuro], [box(0.015, 0.05, 0.02, 0.075, 0.4, 0.06), C.oscuro], [new THREE.ConeGeometry(0.03, 0.08, 8).rotateX(Math.PI / 2).translate(0.075, 0.435, 0.33), C.lona]);
  if (eng) parts.push([box(0.06, 0.09, 0.15, 0.12, 0.23, 0.05), C.aviso], [box(0.02, 0.02, 0.06, 0.12, 0.285, 0.05), C.oscuro], [box(0.125, 0.022, 0.012, 0, 0.36, 0.062), '#d9d6c4'], [box(0.02, 0.12, 0.012, 0.04, 0.34, 0.063), '#d9d6c4'], [box(0.02, 0.12, 0.012, -0.04, 0.34, 0.063), '#d9d6c4']);
  return { cuerpo: build(parts), pierna: build([[limb(0.036, 0.03, [0, 0.01, 0], [0, -0.11, 0.008]), uniform], [limb(0.03, 0.024, [0, -0.11, 0.008], [0, -0.2, 0]), uniform], [box(0.05, 0.05, 0.1, 0, -0.205, 0.016), C.goma]]) };
}
// Piezas añadidas a cada modelo: detalles de verdad y franjas del equipo.
const hatch = (x, y, z, r = 0.07) => [[cyl(r, r, 0.03, x, y, z, 12), C.techoOsc], [cyl(r * 0.75, r * 0.75, 0.02, x, y + 0.02, z, 12), C.metal]];
const ac = (x, y, z, s = 0.24) => [[box(s, s * 0.55, s, x, y + s * 0.27, z), C.claro], [cyl(s * 0.36, s * 0.36, 0.02, x, y + s * 0.56, z, 12), C.techoOsc]];
const pipe = (pts, r, color) => pts.slice(1).flatMap((p, i) => [[limb(r, r, pts[i], p), color], [ball(r * 1.05, ...p, 7), color]]);
const crates = (x, z) => [[box(0.2, 0.18, 0.2, x, 0.19, z, 0.2), '#6b4d2c'], [box(0.17, 0.15, 0.17, x + 0.21, 0.17, z + 0.05, -0.3), '#7a5a34'], [box(0.15, 0.13, 0.15, x + 0.06, 0.34, z, 0.5), '#6b4d2c']];
const drums = (x, z, n) => Array.from({ length: n }, (_, i) => [cyl(0.075, 0.075, 0.21, x + (i % 2) * 0.16, 0.2, z + (i >> 1) * 0.16, 10), i % 2 ? C.oxido : '#39515a']);
const lamp = (x, z) => [[cyl(0.014, 0.02, 0.85, x, 0.5, z, 6), C.oscuro], [box(0.12, 0.03, 0.06, x + 0.04, 0.93, z), C.luz]];
const EXTRA = {
  tanque: { cuerpo: (a) => [[box(0.03, 0.12, 0.8, 0.355, 0.2, 0), C.lona], [box(0.03, 0.12, 0.8, -0.355, 0.2, 0), C.lona], [box(0.032, 0.05, 0.3, 0.357, 0.215, 0.05), a], [box(0.032, 0.05, 0.3, -0.357, 0.215, 0.05), a], ...[0, 1, 2, 3].map((i) => [box(0.24, 0.012, 0.02, 0, 0.32, -0.23 - i * 0.045), C.techoOsc]), [rodX(0.02, 0.34, 0, 0.23, 0.42, 6), C.metal], [new THREE.TorusGeometry(0.045, 0.012, 5, 10).translate(0.1, 0.2, 0.455), C.metal], [new THREE.TorusGeometry(0.045, 0.012, 5, 10).translate(-0.1, 0.2, 0.455), C.metal], [rodZ(0.03, 0.12, 0.15, 0.26, -0.53, 8), C.oxido]],
    torre: (a) => [...hatch(0.08, 0.455, -0.08), [box(0.09, 0.012, 0.2, -0.07, 0.447, -0.07), a], [rodZ(0.028, 0.12, 0, 0.375, 0.16, 10, 0.055), C.oscuro], [rodZ(0.045, 0.06, 0, 0.375, 0.42), C.metal], [rodZ(0.012, 0.2, 0.08, 0.52, -0.05, 5), C.oscuro], [box(0.04, 0.05, 0.07, 0.08, 0.51, -0.08), C.oscuro], ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => [limb(0.015, 0.015, [s * 0.18, 0.4, 0.02 + i * 0.045], [s * 0.225, 0.43, 0.04 + i * 0.045]), C.oscuro])), [new THREE.CylinderGeometry(0.045, 0.045, 0.28, 8).rotateZ(Math.PI / 2).translate(0, 0.43, -0.32), C.lona]] },
  pesado: { cuerpo: (a) => [[box(0.03, 0.15, 1.02, 0.475, 0.26, 0), C.lona], [box(0.03, 0.15, 1.02, -0.475, 0.26, 0), C.lona], [box(0.032, 0.06, 0.4, 0.477, 0.28, 0.1), a], [box(0.032, 0.06, 0.4, -0.477, 0.28, 0.1), a], ...[0, 1, 2, 3, 4].map((i) => [box(0.34, 0.014, 0.022, 0, 0.415, -0.29 - i * 0.05), C.techoOsc]), [rodX(0.035, 0.24, 0.33, 0.34, -0.57, 9), C.oxido], [rodX(0.035, 0.24, -0.33, 0.34, -0.57, 9), C.oxido], ...[-0.18, 0, 0.18].map((x) => [box(0.13, 0.05, 0.09, x, 0.36, 0.36, 0, 0.4), C.lona])],
    torre: (a) => [...hatch(0.12, 0.6, -0.12, 0.1), [box(0.12, 0.014, 0.3, -0.13, 0.592, -0.12), a], [box(0.36, 0.14, 0.07, 0, 0.47, 0.27), C.oscuro], [rodZ(0.014, 0.26, 0.12, 0.7, -0.08, 6), C.oscuro], [box(0.05, 0.07, 0.1, 0.12, 0.68, -0.12), C.oscuro], [cyl(0.006, 0.006, 0.5, -0.22, 0.8, -0.3, 4), C.oscuro], ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => [limb(0.018, 0.018, [s * 0.27, 0.52, 0.06 + i * 0.05], [s * 0.325, 0.56, 0.09 + i * 0.05]), C.oscuro]))] },
  artilleria: { cuerpo: (a) => [[box(0.35, 0.05, 0.19, 0, 0.43, 0.24), a], ...pipe([[0.14, 0.4, -0.05], [0.1, 0.62, 0.12]], 0.022, C.metal), ...pipe([[-0.14, 0.4, -0.05], [-0.1, 0.62, 0.12]], 0.022, C.metal), [box(0.12, 0.14, 0.24, 0, 0.45, -0.2), C.oscuro], ...hatch(0.09, 0.46, 0.22, 0.05), [box(0.03, 0.1, 0.8, 0.35, 0.19, 0), C.lona], [box(0.03, 0.1, 0.8, -0.35, 0.19, 0), C.lona]] },
  jeep: { cuerpo: (a) => [[new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12).rotateX(Math.PI / 2).translate(0, 0.23, -0.375), C.goma], [box(0.16, 0.012, 0.1, 0, 0.262, 0.2), a], [cyl(0.022, 0.022, 0.02, 0.09, 0.21, 0.36, 8).rotateX(0), C.luz], [box(0.04, 0.04, 0.02, 0.1, 0.19, 0.365), C.luz], [box(0.04, 0.04, 0.02, -0.1, 0.19, 0.365), C.luz], ...pipe([[-0.15, 0.27, -0.03], [-0.15, 0.42, -0.05], [0.15, 0.42, -0.05], [0.15, 0.27, -0.03]], 0.012, C.oscuro), [box(0.09, 0.13, 0.03, 0.08, 0.32, -0.08), C.lona], [cyl(0.004, 0.004, 0.4, 0.14, 0.45, -0.3, 4), C.oscuro], [box(0.07, 0.1, 0.05, -0.2, 0.22, -0.3), C.oliva]] },
  recolector: { cuerpo: (a) => [[box(0.52, 0.03, 0.27, 0, 0.58, 0.32), a], [box(0.06, 0.05, 0.03, 0.18, 0.36, 0.46), C.luz], [box(0.06, 0.05, 0.03, -0.18, 0.36, 0.46), C.luz], ...[0, 1, 2].map((i) => [box(0.64, 0.24, 0.03, 0, 0.48, -0.42 + i * 0.2), C.techoOsc]), ...pipe([[0.24, 0.42, 0.2], [0.3, 0.72, 0.17]], 0.025, C.oxido), [limb(0.02, 0.02, [0.3, 0.28, 0.42], [0.34, 0.14, 0.6]), C.metal], [limb(0.02, 0.02, [-0.3, 0.28, 0.42], [-0.34, 0.14, 0.6]), C.metal], [rodX(0.07, 0.72, 0, 0.13, 0.62, 10), C.metal]] },
  base: { cuerpo: (a) => [[box(1.86, 0.03, 1.36, -0.2, 0.905, -0.4), C.techo], [box(0.88, 0.03, 0.78, -0.5, 1.575, -0.5), C.techoOsc], ...ac(0.45, 0.91, -0.75), ...ac(0.45, 0.91, -0.42, 0.2), ...pipe([[0.2, 0.95, -0.85], [0.2, 1.05, -0.85], [-0.1, 1.05, -0.85]], 0.035, C.metal), [box(2.03, 0.1, 0.02, -0.2, 0.22, 0.36), C.concretoOsc], [box(0.5, 0.05, 0.02, 0.4, 0.66, 0.365), a], ...crates(-1.15, 1.1), ...drums(0.2, 1.05, 4), ...lamp(-1.3, 0.5), ...lamp(0.6, 1.3), [new THREE.TorusGeometry(0.24, 0.02, 5, 20).rotateX(Math.PI / 2).translate(0.95, 0.64, 0.75), '#d9d6c4'], ...[0, 1, 2, 3, 4].map((i) => [box(0.05, 0.02, 0.02, 0.62, 0.2 + i * 0.09, 0.75), C.metal])] },
  energia: { cuerpo: (a) => [[box(1.36, 0.03, 0.46, 0, 0.63, 0.45), C.techo], ...ac(-0.45, 0.63, 0.45, 0.2), ...[0.1, 0.35, 0.6].flatMap((x) => [[cyl(0.03, 0.045, 0.14, x, 0.7, 0.45, 8), C.concreto], [cyl(0.018, 0.018, 0.1, x, 0.8, 0.45, 6), C.oxido]]), ...pipe([[-0.45, 0.2, -0.1], [-0.45, 0.2, 0.2]], 0.05, C.metal), ...pipe([[0.42, 0.2, -0.1], [0.42, 0.2, 0.2]], 0.05, C.metal), [box(0.7, 0.05, 0.02, -0.1, 0.5, 0.765), a], ...drums(-0.85, 0.6, 2), ...lamp(0.88, 0.85)] },
  refineria: { cuerpo: (a) => [[box(0.98, 0.03, 0.88, 0.75, 1.005, -0.3), C.techo], ...ac(0.55, 1.0, -0.35), ...pipe([[-0.95, 0.4, 0.05], [-0.95, 0.2, 0.2], [0.2, 0.2, 0.2]], 0.045, C.oxido), ...pipe([[-0.15, 0.78, -0.5], [-0.15, 0.95, -0.5], [0.3, 0.95, -0.5]], 0.04, C.metal), ...[0.3, 0.55, 0.8].map((y) => [new THREE.TorusGeometry(0.405, 0.012, 4, 22).rotateX(Math.PI / 2).translate(-0.95, y, -0.35), C.techoOsc]), ...Array.from({ length: 7 }, (_, i) => [box(0.1, 0.015, 0.015, -0.95, 0.2 + i * 0.12, 0.06), C.techoOsc]), [box(0.7, 0.05, 0.02, 0.75, 0.75, 0.235), a], ...lamp(-0.2, 0.85), ...lamp(1.35, 0.85), [cyl(0.11, 0.11, 0.05, 1.1, 1.93, -0.6, 10), C.techoOsc]] },
  cuartel: { cuerpo: (a) => [[box(0.5, 0.05, 0.05, 0, 0.56, 0.655), a], ...[-0.5, -0.3, -0.1, 0.1, 0.3].map((z) => [new THREE.TorusGeometry(0.625, 0.012, 4, 16, Math.PI).translate(0, 0.1, z), C.techoOsc]), ...crates(0.55, 0.75), ...lamp(-0.85, 0.5), [cyl(0.05, 0.05, 0.16, 0.2, 0.78, -0.3, 8), C.metal], [cyl(0.07, 0.07, 0.03, 0.2, 0.87, -0.3, 8), C.techoOsc], ...Array.from({ length: 7 }, (_, i) => [new THREE.SphereGeometry(0.075, 7, 5).scale(1.25, 0.65, 0.8).translate(-0.9 + i * 0.12, 0.13 + (i % 2) * 0.05, 0.96), '#8d7d58'])] },
  fabrica: { cuerpo: (a) => [...[-0.95, -0.3, 0.35].flatMap((z) => Array.from({ length: 5 }, (_, i) => [box(0.02, 0.36, 0.02, -1 + i * 0.5, 1.13, z - 0.36), C.techoOsc])), ...Array.from({ length: 6 }, (_, i) => [box(1.38, 0.014, 0.02, -0.3, 0.16 + i * 0.12, 0.735), C.techoOsc]), [box(1.0, 0.07, 0.02, -0.3, 0.98, 0.735), a], ...ac(1.02, 0.1, 0.8, 0.26), ...drums(1.12, 1.18, 2), ...crates(-1.25, 1.15), ...lamp(0.55, 0.95), ...lamp(-1.35, 0.85), ...pipe([[1.28, 0.3, -0.9], [1.28, 0.75, -0.9], [1.28, 0.75, 0.3], [1.28, 0.3, 0.3]], 0.045, C.metal), ...[0, 1, 2, 3].map((i) => [box(0.06, 0.02, 0.6, -0.9 + i * 0.4, 0.13, 1.08), i % 3 ? C.techoOsc : C.aviso])] },
  torreta: { cuerpo: () => Array.from({ length: 12 }, (_, i) => { const q = (i / 12) * Math.PI * 2; return [new THREE.SphereGeometry(0.085, 7, 5).scale(1.2, 0.65, 0.8).rotateY(-q + Math.PI / 2).translate(Math.cos(q) * 0.44, 0.07 + (i % 2) * 0.05, Math.sin(q) * 0.44), '#857550']; }),
    torre: (a) => [...hatch(0.1, 0.785, -0.06, 0.06), [box(0.14, 0.014, 0.2, -0.1, 0.783, -0.06), a], [box(0.3, 0.13, 0.06, 0, 0.62, 0.25), C.oscuro], [box(0.12, 0.1, 0.1, 0.25, 0.62, -0.08), C.oliva]] },
  radar: { cuerpo: (a) => [[box(1.24, 0.03, 0.94, 0, 0.765, -0.2), C.techo], ...ac(-0.45, 0.76, 0.05, 0.2), ...ac(0.45, 0.76, -0.45, 0.18), [box(0.9, 0.05, 0.02, 0, 0.58, 0.365), a], ...pipe([[0.3, 0.8, -0.2], [0.22, 1.05, -0.2]], 0.03, C.metal), ...lamp(-0.85, 0.7), ...crates(-0.6, 0.75), [box(0.3, 0.42, 0.03, -0.35, 0.3, 0.36), C.oscuro]] },
  silo: { cuerpo: (a) => [...Array.from({ length: 8 }, (_, i) => { const q = (i / 8) * Math.PI * 2; return [box(0.1, 0.05, 0.05, Math.cos(q) * 0.66, 0.42, Math.sin(q) * 0.66 - 0.1, -q), i % 2 ? C.aviso : C.oscuro]; }), ...[0.4, 0.7, 1.0, 1.3].map((y) => [box(0.16, 0.02, 0.16, 0.34, y, -0.35), C.metal]), ...pipe([[-0.72, 0.4, 0.75], [-0.72, 0.5, 0.4], [-0.4, 0.36, 0.2]], 0.03, C.oxido), [box(0.26, 0.04, 0.02, -0.72, 0.38, 0.91), a], ...drums(0.7, 0.62, 2), ...lamp(-0.88, -0.8)] },
};
function join(a, b) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const p = a.attributes[k].array, q = b.attributes[k].array, m = new Float32Array(p.length + q.length); m.set(p); m.set(q, p.length); g.setAttribute(k, new THREE.BufferAttribute(m, 3)); }
  return g;
}
for (const k of ['fusilero', 'bazuca', 'ingeniero']) UNIT[k] = (t, a) => soldier(t, a, k);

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
  fabrica: (t) => ({ cuerpo: build([...pad(3, 3), [box(2.5, 0.9, 2, 0, 0.53, -0.3), C.arena], ...[-0.95, -0.3, 0.35].map((z) => [prof([[z - 0.33, 0.98], [z - 0.33, 1.32], [z + 0.32, 0.98]], 2.4), mix(t, C.techo, 0.7)]), ...[-0.95, -0.3, 0.35].map((z) => [box(2.2, 0.2, 0.02, 0, 1.13, z - 0.345), C.luz]),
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
  if (!cache.has(k)) {
    // Pintura militar apagada, con franjas vivas del color del equipo. El 4 es un vehículo quemado.
    const a = PAINT[seat] || '#33302c', t = mix(a, UNIT[type] ? '#55583f' : '#5a574c', UNIT[type] ? 0.64 : 0.5), g = (UNIT[type] || BUILDING[type])(t, a);
    for (const [part, extra] of Object.entries(EXTRA[type] || {})) g[part] = join(g[part], build(extra(a)));
    if (seat === 4) for (const p of ['cuerpo', 'torre']) if (g[p]) { const c = g[p].attributes.color.array; for (let i = 0; i < c.length; i++) c[i] = 0.012 + c[i] * 0.13; }
    cache.set(k, g);
  }
  return cache.get(k);
}
const wob = (x, y, z) => Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 - y * 2.9) + 0.5 * Math.sin(x * 11.3 - z * 9.7 + y * 7.1);
// Pino: capas de ramas dentadas, más claras en la punta
export function treeGeo() {
  const g = build([[cyl(0.04, 0.085, 0.55, 0, 0.27, 0, 7), '#3f2c1d']]), pos = [], col = [], nor = [], n = 11, c = new THREE.Color();
  for (let l = 0; l < 8; l++) {
    const y = 0.32 + l * 0.17, r = 0.56 * (1 - l / 8.6), top = y + 0.3;
    for (let i = 0; i < n * 2; i++) {
      const A = (k) => (k / (n * 2)) * Math.PI * 2 + l * 0.7, R = (k) => r * (k % 2 ? 0.62 : 1) * (0.88 + 0.22 * Math.abs(Math.sin(k * 7.3 + l * 3.1))), Y = (k) => y - (k % 2 ? 0 : 0.1) + 0.04 * Math.sin(k * 5.7 + l), p = (k) => [Math.cos(A(k)) * R(k % (n * 2)), Y(k % (n * 2)), Math.sin(A(k)) * R(k % (n * 2))];
      const a = p(i + 1), b = p(i), m = A(i + 0.5);
      pos.push(0, top, 0, ...a, ...b);
      for (let q = 0; q < 3; q++) nor.push(Math.cos(m) * 0.6, 0.8, Math.sin(m) * 0.6);
      const k = 0.75 + l * 0.05;
      c.set('#16240f').multiplyScalar(k); col.push(c.r, c.g, c.b);
      for (const q of [i + 1, i]) { c.set(q % 2 ? '#1f3214' : '#4a6530').multiplyScalar(k); col.push(c.r, c.g, c.b); }
    }
  }
  const t = new THREE.BufferGeometry();
  t.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); t.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); t.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return join(g, t);
}
// Peñasco: esfera deformada con caras partidas y musgo arriba
export function rockGeo(detail = 3) {
  const g = new THREE.IcosahedronGeometry(0.66, detail), p = g.attributes.position, v = new THREE.Vector3(), col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.86 + 0.13 * wob(v.x * 1.2, v.y * 1.2, v.z * 1.2) + 0.05 * wob(v.x * 4, v.y * 4, v.z * 4);
    v.multiplyScalar(k); v.y = Math.min(v.y * 0.95, 0.4 + 0.1 * wob(v.x * 2, 0, v.z * 2));
    // Estratos horizontales
    v.x *= 1 + 0.05 * Math.sin(v.y * 26); v.z *= 1 + 0.05 * Math.sin(v.y * 26 + 1);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Suaviza: cada esquina comparte la normal de las caras que se tocan, sin perder del todo el corte
  g.computeVertexNormals();
  const q = p, n = g.attributes.normal, sum = new Map(), key = (i) => [q.getX(i), q.getY(i), q.getZ(i)].map((e) => e.toFixed(3)).join();
  for (let i = 0; i < q.count; i++) { const k = key(i); if (!sum.has(k)) sum.set(k, new THREE.Vector3()); sum.get(k).add(v.fromBufferAttribute(n, i)); }
  for (let i = 0; i < q.count; i++) { v.copy(sum.get(key(i))).normalize().multiplyScalar(0.8).add(new THREE.Vector3().fromBufferAttribute(n, i).multiplyScalar(0.2)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  for (let i = 0; i < q.count; i++) { const h = q.getY(i), s = 0.62 + 0.45 * Math.min(1, Math.max(0, (h + 0.3) / 0.8)) + 0.1 * wob(q.getX(i) * 3, h * 5, q.getZ(i) * 3); c.set('#8b8376').lerp(new THREE.Color('#6f6d4c'), Math.max(0, n.getY(i) - 0.55) * 1.1).multiplyScalar(s); col.push(c.r, c.g, c.b); }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', q); o.setAttribute('normal', n); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return o;
}
export function grassGeo() {
  const pos = [], col = [], nor = [], c = new THREE.Color();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.03 + (i % 4) * 0.035, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.1 + (i % 3) * 0.04, w = 0.012, dx = Math.cos(a) * 0.05, dz = Math.sin(a) * 0.05;
    pos.push(x - Math.sin(a) * w, 0, z + Math.cos(a) * w, x + Math.sin(a) * w, 0, z - Math.cos(a) * w, x + dx, h, z + dz);
    for (let q = 0; q < 3; q++) { nor.push(0, 1, 0); c.set(q < 2 ? '#39431c' : i % 3 ? '#8b8c48' : '#a89a58'); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
export const oreGeo = () => build([[new THREE.OctahedronGeometry(0.17).scale(0.8, 1.5, 0.8).translate(0.12, 0.14, 0.1), '#ffb52e'], [new THREE.OctahedronGeometry(0.13).scale(0.8, 1.4, 0.8).rotateZ(0.4).translate(-0.17, 0.1, -0.05), '#e88f1a'], [new THREE.OctahedronGeometry(0.11).rotateX(0.5).translate(0.02, 0.08, -0.22), '#ffd05e'], [new THREE.OctahedronGeometry(0.09).translate(-0.08, 0.06, 0.24), '#f2a324']]);
export const missileGeo = () => build([[cyl(0.16, 0.16, 1, 0, 0, 0, 12), '#e6e4da'], [new THREE.ConeGeometry(0.16, 0.4, 12).translate(0, 0.7, 0), '#b3261e'], [box(0.6, 0.25, 0.03, 0, -0.4, 0), '#b3261e'], [box(0.03, 0.25, 0.6, 0, -0.4, 0), '#b3261e']]);
