// Las fichas: personas articuladas. Cada una es una sola malla con esqueleto.
import * as THREE from 'three';
import { PAINT } from './texturas.js';

// Huesos: nombre, padre y posición de la articulación con la persona de pie.
const BONES = [
  ['cadera', null, 0, 0.66], ['torso', 'cadera', 0, 0.68], ['cabeza', 'torso', 0, 1.15],
  ['brazoI', 'torso', 0.215, 1.05], ['codoI', 'brazoI', 0.225, 0.82],
  ['brazoD', 'torso', -0.215, 1.05], ['codoD', 'brazoD', -0.225, 0.82],
  ['piernaI', 'cadera', 0.09, 0.64], ['rodillaI', 'piernaI', 0.09, 0.36],
  ['piernaD', 'cadera', -0.09, 0.64], ['rodillaD', 'piernaD', -0.09, 0.36],
];
const ID = Object.fromEntries(BONES.map(([n], i) => [n, i]));
export const NECK = 1.15;
export const FIGURE = 0.95; // tamaño de la persona respecto a la casilla

const skinMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, clearcoat: 0.25, clearcoatRoughness: 0.4 });
const ghostMat = new THREE.MeshStandardMaterial({ color: '#dff1ff', emissive: '#8fc4ff', emissiveIntensity: 0.45, transparent: true, opacity: 0.5, roughness: 0.6 });
const haloMat = new THREE.MeshBasicMaterial({ color: '#ffe27a' });
const haloGeo = new THREE.TorusGeometry(0.15, 0.018, 8, 28).rotateX(Math.PI / 2);

const SKIN = ['#e3a981', '#8c5535', '#f0c3a0', '#b97a4e'];
const HAIR = ['#2a1810', '#17100d', '#a3602a', '#3b2416'];
const PANTS = ['#26334d', '#3b3a40', '#5a4632', '#2b2f38'];

// Une varias piezas en una geometría con color y hueso por vértice.
function merge(parts) {
  const pos = [], nor = [], col = [], bone = [], weight = [], index = [];
  const c = new THREE.Color();
  for (const [geo, color, name] of parts) {
    const base = pos.length / 3, p = geo.attributes.position, n = geo.attributes.normal;
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
      bone.push(ID[name], 0, 0, 0);
      weight.push(1, 0, 0, 0);
    }
    if (geo.index) for (const i of geo.index.array) index.push(base + i);
    else for (let i = 0; i < p.count; i++) index.push(base + i);
    geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  g.setIndex(index);
  return g;
}

const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);
const tube = (r1, r2, y1, y2, x, z = 0) => new THREE.CylinderGeometry(r1, r2, y1 - y2, 12).translate(x, (y1 + y2) / 2, z);
const lathe = (pts, sz = 0.66) => {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20).scale(1, 1, sz);
  g.computeVertexNormals();
  return g;
};
// Casquete de pelo: media esfera inclinada hacia atrás.
const cap = (r, tilt, cover, x, y, z) => new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, cover).rotateX(tilt).translate(x, y, z);

function geometry(seat, look) {
  const shirt = PAINT[seat], dark = '#' + new THREE.Color(shirt).multiplyScalar(0.6).getHexString();
  const skin = SKIN[(look + seat) % 4], hair = HAIR[(look * 3 + seat) % 4], pants = PANTS[(look + seat * 2) % 4];
  const woman = look % 2 === 1, dress = look === 3, L = [];
  const add = (geo, color, bone) => L.push([geo, color, bone]);

  // Piernas y zapatos
  for (const [s, up, low] of [[1, 'piernaI', 'rodillaI'], [-1, 'piernaD', 'rodillaD']]) {
    const x = 0.09 * s, leg = dress ? skin : pants;
    add(tube(0.088, 0.07, 0.66, 0.36, x), leg, up);
    add(ball(0.071, x, 0.36, 0), leg, low);
    add(tube(0.069, 0.052, 0.36, 0.08, x), leg, low);
    add(ball(0.075, x, 0.055, 0.04, 0.85, 0.7, 1.5), woman ? dark : '#1b1513', low);
  }
  // Cadera, tronco y cuello
  add(ball(0.165, 0, 0.67, 0, 1, 0.62, 0.72), dress ? shirt : pants, 'cadera');
  if (dress) add(lathe([[0.15, 0.74], [0.18, 0.64], [0.235, 0.46], [0.225, 0.455], [0, 0.6]], 0.82), shirt, 'cadera');
  add(lathe(woman
    ? [[0, 0.66], [0.15, 0.67], [0.128, 0.78], [0.165, 0.92], [0.185, 1.0], [0.17, 1.07], [0.07, 1.11], [0, 1.11]]
    : [[0, 0.66], [0.158, 0.67], [0.155, 0.78], [0.19, 0.93], [0.21, 1.02], [0.185, 1.08], [0.08, 1.12], [0, 1.12]]), shirt, 'torso');
  add(new THREE.TorusGeometry(0.157, 0.018, 6, 20).rotateX(Math.PI / 2).scale(1, 1, 0.68).translate(0, 0.685, 0), '#2b1a10', 'torso');
  add(tube(0.056, 0.062, NECK, 1.07, 0), skin, 'torso');
  add(new THREE.CylinderGeometry(0.052, 0.052, 0.002, 14).translate(0, NECK + 0.001, 0), '#8e0b0b', 'torso');
  if (!woman) for (let i = 0; i < 3; i++) add(ball(0.013, 0, 0.8 + i * 0.09, 0.115 + i * 0.012, 1, 1, 0.6, 6, 5), '#f2e6c8', 'torso');
  else add(new THREE.TorusGeometry(0.075, 0.012, 6, 18).rotateX(1.35).translate(0, 1.1, 0.012), '#f2d27a', 'torso');
  // Brazos
  for (const [s, up, low] of [[1, 'brazoI', 'codoI'], [-1, 'brazoD', 'codoD']]) {
    add(ball(0.072, 0.21 * s, 1.045, 0), shirt, up);
    add(tube(0.064, 0.06, 1.05, 0.83, 0.22 * s), shirt, up);
    add(ball(0.049, 0.225 * s, 0.82, 0), look === 0 ? shirt : skin, low);
    add(tube(0.048, 0.036, 0.82, 0.6, 0.227 * s), look === 0 ? shirt : skin, low);
    add(ball(0.05, 0.228 * s, 0.565, 0.006, 0.8, 1.15, 0.95), skin, low);
  }
  // Cabeza
  const H = 1.335, h = 'cabeza';
  add(new THREE.CylinderGeometry(0.052, 0.052, 0.002, 14).translate(0, NECK - 0.031, 0), '#8e0b0b', h);
  add(tube(0.058, 0.059, 1.23, NECK - 0.03, 0), skin, h);
  add(ball(0.165, 0, H, 0, 0.94, 1.1, 0.98, 22, 16), skin, h);
  for (const s of [1, -1]) {
    add(ball(0.034, 0.157 * s, H - 0.012, 0, 0.55, 1, 0.8, 8, 6), skin, h);
    add(ball(0.036, 0.058 * s, H + 0.018, 0.142, 1, 1.1, 0.6), '#fbf8f0', h);
    add(ball(0.019, 0.056 * s, H + 0.016, 0.16, 1, 1.1, 0.6, 8, 6), '#1c120c', h);
    add(new THREE.BoxGeometry(0.062, 0.014, 0.02).rotateZ(-0.14 * s).translate(0.06 * s, H + 0.072, 0.15), hair, h);
  }
  add(ball(0.026, 0, H - 0.022, 0.168, 0.85, 1.15, 1, 8, 6), skin, h);
  add(ball(0.045, 0, H - 0.088, 0.137, 1, 0.24, 0.5, 10, 6), woman ? '#b8322f' : '#7c3a30', h);

  if (look === 0) { // pelo corto
    add(cap(0.18, -0.68, 1.62, 0, H + 0.022, -0.01), hair, h);
  } else if (look === 1) { // melena
    add(cap(0.184, -0.72, 1.7, 0, H + 0.018, -0.012), hair, h);
    add(ball(0.15, 0, H - 0.1, -0.09, 1.12, 1.35, 0.62), hair, h);
  } else if (look === 2) { // gorra y barba
    add(cap(0.183, -0.12, 1.4, 0, H + 0.03, 0), shirt, h);
    add(ball(0.14, 0, H + 0.066, 0.135, 0.95, 0.1, 0.95), dark, h);
    add(ball(0.13, 0, H - 0.108, 0.062, 0.98, 0.56, 0.8), hair, h);
    add(ball(0.04, 0, H - 0.088, 0.166, 1, 0.24, 0.35, 10, 6), '#a34a40', h);
  } else { // moño
    add(cap(0.182, -0.75, 1.68, 0, H + 0.018, -0.012), hair, h);
    add(ball(0.08, 0, H + 0.19, -0.07), hair, h);
    add(new THREE.TorusGeometry(0.05, 0.016, 6, 14).rotateX(1.2).translate(0, H + 0.14, -0.05), shirt, h);
  }
  return merge(L);
}

const discGeo = new THREE.CylinderGeometry(0.33, 0.36, 0.05, 32).translate(0, 0.025, 0);
const discMat = PAINT.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }));

export function makePerson(seat, look) {
  const list = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  const bones = Object.fromEntries(list.map((b) => [b.name, b]));
  BONES.forEach(([, parent, x, y], i) => {
    const q = parent ? BONES[ID[parent]] : [0, 0, 0, 0];
    list[i].position.set(x - q[2], y - q[3], 0);
    if (parent) bones[parent].add(list[i]);
  });
  const mesh = new THREE.SkinnedMesh(geometry(seat, look), skinMat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // al perder la cabeza se sale de su caja
  mesh.add(bones.cadera);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.scale.setScalar(FIGURE);
  mesh.position.y = 0.05;
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.44;
  halo.visible = false;
  bones.cabeza.add(halo);
  const disc = new THREE.Mesh(discGeo, discMat[seat]);
  disc.castShadow = disc.receiveShadow = true;
  const body = new THREE.Group();
  body.add(mesh);
  return { body, mesh, disc, bones, halo, headOff: false, ghost: false, pose: new Array(16).fill(0), phase: seat * 1.7 + look * 2.3, stride: 0, mode: 'quieto', face: 0 };
}

export function setGhost(p, on) {
  if (p.ghost === on) return;
  p.ghost = on;
  p.mesh.material = on ? ghostMat : skinMat;
  p.mesh.castShadow = !on;
  p.halo.visible = on;
}

// La cabeza pasa a moverse libre sobre el tablero, y luego vuelve a su cuello.
export function detachHead(p, parent) { p.headOff = true; parent.attach(p.bones.cabeza); return p.bones.cabeza; }
export function restoreHead(p) {
  const h = p.bones.cabeza;
  p.bones.torso.add(h);
  h.position.set(0, NECK - 0.68, 0);
  h.rotation.set(0, 0, 0);
  h.scale.setScalar(1);
  p.headOff = false;
}

// Cada postura: torso X y Z, cabeza X e Y, brazo izq. (X, Z, codo), brazo der. (X, Z, codo),
// pierna izq. (X, rodilla), pierna der. (X, rodilla), altura de la cadera, inclinación del cuerpo.
const POSES = {
  quieto: (t) => {
    const b = Math.sin(t * 1.9), look = Math.sin(t * 0.55) + Math.sin(t * 0.23);
    return [0.02 * b, 0.025 * Math.sin(t * 0.8), 0.03 * b, 0.3 * look, 0.05 * b, 0.13 + 0.02 * b, -0.22, -0.05 * b, -0.13 - 0.02 * b, -0.22, 0, 0, 0, 0, 0.006 * b, 0];
  },
  elige: (t) => {
    const j = Math.abs(Math.sin(t * 5)), w = Math.sin(t * 10);
    return [0, 0.05 * w, -0.1, 0, 0.1, 0.3, -0.5, -2.75, -0.25 + 0.35 * w, -0.35, -0.25 * (1 - j), 0.5 * (1 - j), -0.25 * (1 - j), 0.5 * (1 - j), 0.13 * j - 0.03, 0];
  },
  camina: (t, p) => {
    const s = Math.sin(p.stride), c = Math.cos(p.stride);
    return [0.12, 0, -0.06, 0, 0.8 * s, 0.1, -0.8, -0.8 * s, -0.1, -0.8, -0.75 * s, 1.1 * Math.max(0, c), 0.75 * s, 1.1 * Math.max(0, -c), 0.05 * Math.abs(c) - 0.02, 0];
  },
  salta: () => [0.1, 0, -0.2, 0, -2.6, 0.35, -0.3, -2.6, -0.35, -0.3, -0.7, 1.2, -0.2, 0.8, 0, 0],
  vuela: (t) => {
    const a = Math.sin(t * 24), b = Math.cos(t * 21);
    return [-0.25, 0, -0.35, 0.3 * b, -1.9 + 0.9 * a, 0.9, -0.4, -1.9 - 0.9 * a, -0.9, -0.4, 0.8 * b, 0.7, -0.8 * b, 0.7, 0, 0];
  },
  resbala: (t) => {
    const a = Math.sin(t * 22);
    return [0.35, 0, 0.3, 0, -2 + 0.6 * a, 0.8, -0.3, -2 - 0.6 * a, -0.8, -0.3, -0.7 + 0.35 * a, 0.5, -0.7 - 0.35 * a, 0.5, 0, -1.35];
  },
  atrapado: (t) => {
    const a = Math.sin(t * 13) * (Math.sin(t * 1.1) > 0 ? 1 : 0.15);
    return [0.42, 0.09 * a, -0.25, 0.25 * a, -0.75 + 0.15 * a, 0.12, -0.6, -0.75 - 0.15 * a, -0.12, -0.6, -0.35, 0.6, -0.35, 0.6, -0.05, 0];
  },
  reo: (t) => {
    const a = Math.sin(t * 26);
    return [1.5, 0, -0.35, 0.28 * Math.sin(t * 9), 0.35, -0.12, -0.5, 0.35, 0.12, -0.5, 0.02 * a, 1.5, -0.02 * a, 1.5, -0.27, 0];
  },
  muerto: () => [1.62, 0.1, 0, 0, -1.6, 0.25, -0.1, -1.75, -0.4, -0.2, 0.05, 1.5, -0.1, 1.5, -0.3, 0],
  festeja: (t) => {
    const j = Math.abs(Math.sin(t * 4.2)), w = Math.sin(t * 8.4);
    return [-0.05, 0.08 * w, -0.2, 0, -2.85, 0.3 + 0.15 * w, -0.2, -2.85, -0.3 + 0.15 * w, -0.2, -0.2 * (1 - j), 0.4 * (1 - j), -0.2 * (1 - j), 0.4 * (1 - j), 0.16 * j - 0.03, 0];
  },
  fantasma: (t) => {
    const b = Math.sin(t * 2.2);
    return [0.12, 0.06 * Math.sin(t * 1.3), -0.05, 0.25 * Math.sin(t * 0.7), -1.25 + 0.15 * b, 0.05, -0.25, -1.25 - 0.15 * b, -0.05, -0.25, 0.15, 0.4, 0.3, 0.5, 0.2 + 0.07 * b, 0];
  },
};

export function animatePerson(p, time, dt) {
  const goal = (POSES[p.mode] || POSES.quieto)(time + p.phase, p), k = 1 - Math.exp(-16 * dt), q = p.pose, b = p.bones;
  for (let i = 0; i < 16; i++) q[i] += (goal[i] - q[i]) * k;
  b.torso.rotation.set(q[0], 0, q[1]);
  if (!p.headOff) b.cabeza.rotation.set(q[2], q[3], 0);
  b.brazoI.rotation.set(q[4], 0, q[5]); b.codoI.rotation.x = q[6];
  b.brazoD.rotation.set(q[7], 0, q[8]); b.codoD.rotation.x = q[9];
  b.piernaI.rotation.x = q[10]; b.rodillaI.rotation.x = q[11];
  b.piernaD.rotation.x = q[12]; b.rodillaD.rotation.x = q[13];
  b.cadera.position.y = 0.66 + q[14];
  p.mesh.rotation.x = q[15];
  p.mesh.position.y = 0.05 + 0.1 * Math.abs(Math.sin(q[15]));
  // Gira hacia donde va por el lado más corto
  const d = p.face - p.body.rotation.y;
  p.body.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * k;
}
