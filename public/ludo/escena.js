// La mesa en 3D: tablero, fichas, dado, trampas, luces y cámara.
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { PATH, SAFE, placeOf, BASE, GOAL } from './reglas.js';
import { makePerson, animatePerson, setGhost, detachHead, restoreHead, NECK, FIGURE } from './personas.js';
import { PAINT, FACES, tableTexture, frameTexture, boardTextures, diceMaterials } from './texturas.js';

const canvas = document.getElementById('mesa');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#120a06');
scene.fog = new THREE.Fog('#120a06', 34, 75);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;
const camera = new THREE.PerspectiveCamera(34, 1, 1, 200);

// Lámpara cálida a un lado y un relleno frío muy suave
const lamp = new THREE.DirectionalLight('#ffe2b8', 2.5);
lamp.position.set(-9, 17, -6);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
Object.assign(lamp.shadow.camera, { left: -12, right: 12, top: 13, bottom: -13, near: 4, far: 40 });
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = 0.03;
lamp.shadow.radius = 4;
scene.add(lamp);
const fill = new THREE.DirectionalLight('#a9c4ff', 0.35);
fill.position.set(10, 9, 12);
scene.add(fill);

const TABLE_Y = -0.62;
const table = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ map: tableTexture(), roughness: 0.48 }));
table.rotation.x = -Math.PI / 2;
table.position.y = TABLE_Y;
table.receiveShadow = true;
scene.add(table);

// Todo lo que gira para que tu casa quede cerca de ti.
const board = new THREE.Group();
scene.add(board);
{
  const { map, bump } = boardTextures();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 4, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 }));
  top.rotation.x = -Math.PI / 2;
  top.receiveShadow = true;
  board.add(top);
  const wood = new THREE.MeshPhysicalMaterial({ map: frameTexture(), roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new RoundedBoxGeometry(16.6, 0.86, 0.8, 4, 0.14), wood);
    bar.position.set(0, -0.2, 7.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), (i * Math.PI) / 2);
    bar.rotation.y = (i * Math.PI) / 2;
    bar.castShadow = bar.receiveShadow = true;
    board.add(bar);
    const nail = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 12), new THREE.MeshStandardMaterial({ color: '#c79a4a', metalness: 1, roughness: 0.28 }));
    nail.scale.y = 0.5;
    nail.position.set(i < 2 ? -7.9 : 7.9, 0.23, i % 2 ? -7.9 : 7.9);
    nail.castShadow = true;
    board.add(nail);
  }
}

// ---------- Fichas ----------

const ringMat = new THREE.MeshBasicMaterial({ color: '#00c2b2', transparent: true, opacity: 0.95, depthWrite: false });
const ringGeo = new THREE.RingGeometry(0.4, 0.6, 40).rotateX(-Math.PI / 2);

let pawns = [];
export function setPawns(size) {
  if (pawns[0]?.length === size) return;
  pawns.flat().forEach((p) => board.remove(p.group));
  pawns = PAINT.map((_, s) => Array.from({ length: size }, (_, i) => {
    const group = new THREE.Group();
    const person = makePerson(s, i);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.02;
    ring.visible = false;
    group.add(person.body, person.disc, ring);
    const [x, z] = placeOf(s, BASE, i);
    group.position.set(x, 0, z);
    board.add(group);
    return Object.assign(person, { group, ring, pos: BASE, held: false, act: '', state: '', prop: null });
  }));
}

// Reparte las fichas que comparten casilla para que no se encimen.
export function arrange() {
  const spots = new Map();
  pawns.forEach((list, s) => list.forEach((p, i) => {
    const [x, z] = placeOf(s, p.pos, i);
    const k = p.pos === BASE ? `b${s}${i}` : `${x.toFixed(1)},${z.toFixed(1)}`;
    if (!spots.has(k)) spots.set(k, []);
    spots.get(k).push([p, x, z]);
  }));
  for (const list of spots.values()) list.forEach(([p, x, z], n) => {
    const many = list.length > 1, a = (n / list.length) * Math.PI * 2 + 0.8;
    p.tx = x + (many ? Math.cos(a) * 0.24 : 0);
    p.tz = z + (many ? Math.sin(a) * 0.24 : 0);
    p.ts = many ? 0.85 : 1.15;
  });
}
export function placePawn(s, i, pos) { pawns[s][i].pos = pos; }
// Una ficha detenida está en el cepo o, si le cortaron la cabeza, en su tumba.
export function setStuck(s, i, on) {
  const p = pawns[s][i], state = !on ? '' : p.pos === BASE ? 'tumba' : 'cepo';
  if (state === p.state) return;
  if (p.prop) p.group.remove(p.prop);
  if (p.state === 'tumba') burst(p.group.position.x, p.group.position.z, ['#fff', '#ffe9a0'], 16, 2, 0.06, 0.8);
  p.prop = state === 'tumba' ? tombModel() : state ? trapModel('cepo', true) : null;
  if (p.prop) { p.prop.rotation.y = state === 'tumba' ? facing() : 0; p.group.add(p.prop); }
  p.state = state;
  setGhost(p, state === 'tumba');
}

// ---------- Trampas ----------

const iron = new THREE.MeshStandardMaterial({ color: '#7b7f86', metalness: 1, roughness: 0.38 });
const darkIron = new THREE.MeshStandardMaterial({ color: '#23262b', metalness: 0.75, roughness: 0.3 });
const rope = new THREE.MeshStandardMaterial({ color: '#c9a66b', roughness: 0.95 });
const oil = new THREE.MeshPhysicalMaterial({ color: '#0b0a10', roughness: 0.04, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 620 });
const spark = new THREE.MeshBasicMaterial({ color: '#ffb347' });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
const oilShape = (() => {
  const pts = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 0.33 + 0.08 * Math.sin(i * 2.4) + 0.03 * Math.cos(i * 5);
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const s = new THREE.Shape();
  s.setFromPoints(new THREE.SplineCurve([...pts, pts[0]]).getPoints(70));
  return new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.025, bevelSegments: 4 }).rotateX(-Math.PI / 2);
})();

const plank = new THREE.MeshStandardMaterial({ map: frameTexture(), roughness: 0.62 });
const steel = new THREE.MeshStandardMaterial({ color: '#cfd6de', metalness: 1, roughness: 0.16 });
const stone = new THREE.MeshStandardMaterial({ color: '#8b8d8a', roughness: 0.9 });
const stoneDark = new THREE.MeshStandardMaterial({ color: '#3f413f', roughness: 1 });
const bloodMat = new THREE.MeshPhysicalMaterial({ color: '#5e0404', roughness: 0.2, clearcoat: 0.6, transparent: true });

const HOLE = 0.36, BLADE_UP = 1.62, BLADE_DOWN = 0.3;
// El reo mira hacia +z y mete la cabeza por el agujero.
function guillotine() {
  const g = new THREE.Group();
  g.add(mesh(new RoundedBoxGeometry(0.98, 0.09, 0.62, 2, 0.02), plank, 0, 0.045, 0));
  for (const s of [-1, 1]) {
    g.add(mesh(new RoundedBoxGeometry(0.1, 2.05, 0.15, 2, 0.02), plank, 0.36 * s, 1.1, 0));
    const brace = mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), plank, 0.36 * s, 0.32, -0.17);
    brace.rotation.x = 0.55;
    g.add(brace);
    g.add(mesh(new THREE.BoxGeometry(0.02, 1.5, 0.05), iron, 0.3 * s, 1.3, 0));
  }
  g.add(mesh(new RoundedBoxGeometry(0.96, 0.13, 0.2, 2, 0.03), plank, 0, 2.14, 0));
  // Cepo del cuello
  const board = new THREE.Shape();
  board.moveTo(-0.31, 0.09); board.lineTo(0.31, 0.09); board.lineTo(0.31, 0.6); board.lineTo(-0.31, 0.6); board.closePath();
  board.holes.push(new THREE.Path().absarc(0, HOLE, 0.085, 0, Math.PI * 2, true));
  g.add(mesh(new THREE.ExtrudeGeometry(board, { depth: 0.07, bevelEnabled: false, curveSegments: 20 }), plank, 0, 0, -0.055));
  g.add(mesh(new THREE.BoxGeometry(0.62, 0.012, 0.075), darkIron, 0, HOLE + 0.09, -0.02));
  // Cuchilla en diagonal, con su peso y su cuerda
  const blade = new THREE.Group(), edge = new THREE.Shape();
  edge.moveTo(-0.285, 0.0); edge.lineTo(0.285, 0.2); edge.lineTo(0.285, 0.46); edge.lineTo(-0.285, 0.46); edge.closePath();
  blade.add(mesh(new THREE.ExtrudeGeometry(edge, { depth: 0.014, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 }), steel, 0, 0, 0.03));
  blade.add(mesh(new RoundedBoxGeometry(0.58, 0.14, 0.11, 2, 0.02), darkIron, 0, 0.5, 0.03));
  const cord = mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), rope, 0, 1.06, 0.03);
  blade.add(cord);
  const wet = new THREE.Shape();
  wet.moveTo(-0.29, -0.012); wet.lineTo(0.29, 0.19); wet.lineTo(0.29, 0.25); wet.lineTo(0.1, 0.2); wet.lineTo(0, 0.24); wet.lineTo(-0.12, 0.13); wet.lineTo(-0.2, 0.15); wet.lineTo(-0.29, 0.06); wet.closePath();
  const blood = mesh(new THREE.ShapeGeometry(wet), bloodMat, 0, 0, 0.056);
  blood.visible = false;
  blade.add(blood);
  g.add(blade);
  g.userData.setBlade = (y) => {
    blade.position.y = y;
    cord.scale.y = Math.max(0.01, 2.08 - y - 0.56);
    cord.position.y = 0.56 + cord.scale.y / 2;
  };
  g.userData.blood = blood;
  g.userData.setBlade(BLADE_UP - 0.1);
  return g;
}
function tombModel() {
  const g = new THREE.Group(), s = new THREE.Shape();
  s.moveTo(-0.2, 0); s.lineTo(0.2, 0); s.lineTo(0.2, 0.34); s.absarc(0, 0.34, 0.2, 0, Math.PI, false); s.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), stone, 0, 0.05, 0.3));
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.26, 0.02), stoneDark, 0, 0.33, 0.396), mesh(new THREE.BoxGeometry(0.17, 0.045, 0.02), stoneDark, 0, 0.38, 0.396));
  g.add(mesh(new RoundedBoxGeometry(0.52, 0.07, 0.2, 2, 0.02), stone, 0, 0.05, 0.34));
  return g;
}

export function trapModel(type, closed = false) {
  const g = new THREE.Group();
  if (type === 'guillotina') {
    const m = guillotine();
    m.scale.setScalar(0.62);
    g.add(m);
  } else if (type === 'bomba') {
    g.add(mesh(new THREE.SphereGeometry(0.29, 32, 24), darkIron, 0, 0.29, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.09, 20), iron, 0, 0.59, 0));
    const curve = new THREE.CatmullRomCurve3([[0, 0.6, 0], [0.02, 0.74, 0], [0.12, 0.8, 0.02], [0.2, 0.76, 0.05]].map((p) => new THREE.Vector3(...p)));
    g.add(mesh(new THREE.TubeGeometry(curve, 16, 0.022, 8), rope));
    const s = mesh(new THREE.SphereGeometry(0.045, 12, 8), spark, 0.21, 0.76, 0.05);
    s.castShadow = false;
    g.add(s);
  } else if (type === 'cepo') {
    const R = closed ? 0.3 : 0.36;
    g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24), iron, 0, 0.03, 0));
    for (const side of [0, Math.PI]) {
      const jaw = new THREE.Group();
      jaw.add(mesh(new THREE.TorusGeometry(R, 0.03, 10, 28, Math.PI), iron));
      for (let i = 1; i < 8; i++) {
        const a = (i / 8) * Math.PI;
        const tooth = mesh(new THREE.ConeGeometry(0.035, 0.13, 6), iron, Math.cos(a) * R, Math.sin(a) * R, 0.06);
        tooth.rotation.x = Math.PI / 2;
        jaw.add(tooth);
      }
      const hold = new THREE.Group();
      jaw.rotation.x = closed ? -0.45 : -Math.PI / 2 + 0.14;
      jaw.position.set(0, 0.05, 0);
      hold.rotation.y = side;
      hold.add(jaw);
      g.add(hold);
    }
    g.add(mesh(new THREE.BoxGeometry(0.88, 0.03, 0.09), iron, 0, 0.03, 0));
  } else {
    const o = mesh(oilShape, oil, 0, 0.015, 0);
    o.castShadow = false;
    g.add(o);
  }
  return g;
}

const traps = new Map();
const ownGeo = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
const ownMat = new THREE.MeshBasicMaterial({ color: '#7b35d6', transparent: true, opacity: 0.55, depthWrite: false });
const flagMat = new THREE.MeshStandardMaterial({ color: '#f4ead2', roughness: 0.6, side: THREE.DoubleSide });
export function setTraps(list) {
  const keep = new Set(list.map((t) => t[0]));
  for (const [id, g] of traps) if (!keep.has(id)) { board.remove(g); traps.delete(id); }
  for (const [id, cell, type, owner] of list) {
    if (traps.has(id)) continue;
    const g = trapModel(type), [c, r] = PATH[cell];
    if (owner >= 0) {
      // Casilla violeta y banderita: es tuya y solo tú la ves.
      const own = new THREE.Mesh(ownGeo, ownMat);
      own.position.y = 0.012;
      g.add(own);
      g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.8, 8), iron, -0.36, 0.4, -0.36));
      g.add(mesh(new THREE.BoxGeometry(0.26, 0.17, 0.012), flagMat, -0.22, 0.71, -0.36));
    }
    g.position.set(c - 7, 0, r - 7);
    if (type === 'guillotina') g.children[0].rotation.y = facing() + 0.5;
    g.userData.cell = cell;
    g.scale.setScalar(0.01);
    board.add(g);
    traps.set(id, g);
    tween(350, (k) => g.scale.setScalar(Math.max(0.01, backOut(k))));
  }
}
export function showTrap(type, cell) {
  for (const [id, g] of traps) if (g.userData.cell === cell) { board.remove(g); traps.delete(id); }
  const g = trapModel(type), [c, r] = PATH[cell];
  g.position.set(c - 7, 0, r - 7);
  board.add(g);
  return () => board.remove(g);
}

// ---------- Dado ----------

const dice = new THREE.Mesh(new RoundedBoxGeometry(1.15, 1.15, 1.15, 6, 0.17), diceMaterials());
dice.castShadow = dice.receiveShadow = true;
scene.add(dice);
const diceHome = new THREE.Vector3();
const DICE_Y = TABLE_Y + 0.575;
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => new THREE.Vector3(...n));
const UP = new THREE.Vector3(0, 1, 0);

function faceUp(value) {
  const q = new THREE.Quaternion().setFromUnitVectors(NORMALS[FACES.indexOf(value)], UP);
  return new THREE.Quaternion().setFromAxisAngle(UP, (Math.random() - 0.5) * 1.1).multiply(q);
}
dice.quaternion.copy(faceUp(6));

export async function rollDice(value, onHit) {
  const end = faceUp(value);
  const from = diceHome.clone().add(new THREE.Vector3(view.wide ? 5 : 7, 4.5, 3));
  const axis = new THREE.Vector3(0.75, 0.2, 1).normalize();
  const spin = new THREE.Quaternion();
  const hits = [0.34, 0.6, 0.78, 0.9];
  let next = 0;
  await tween(1350, (k) => {
    const e = 1 - (1 - k) ** 2.1;
    dice.position.lerpVectors(from, diceHome, e);
    // Rebotes cada vez más bajos
    let y = 0;
    if (k < hits[0]) y = 4.5 * (1 - (k / hits[0]) ** 2);
    else for (let i = 0; i < 3; i++) if (k >= hits[i] && k < hits[i + 1]) {
      const u = (k - hits[i]) / (hits[i + 1] - hits[i]);
      y = [1.5, 0.55, 0.16][i] * 4 * u * (1 - u);
    }
    if (next < 4 && k >= hits[next]) onHit?.(1 - next++ * 0.26);
    const turn = (1 - Math.min(1, k / 0.92)) ** 1.6;
    // Mientras gira de canto necesita más altura para no atravesar la mesa.
    dice.position.y = DICE_Y + y + 0.36 * Math.min(1, turn * 5) * Math.abs(Math.sin(turn * 22));
    dice.quaternion.copy(spin.setFromAxisAngle(axis, turn * 22)).multiply(end);
  });
}

// ---------- Destellos ----------

const puffs = [];
const puffGeo = new THREE.SphereGeometry(1, 10, 8);
function burst(x, z, colors, n, speed, size, life, y = 0.3) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, depthWrite: false }));
    const a = Math.random() * 7, v = speed * (0.3 + Math.random());
    m.position.set(x, y, z);
    board.add(m);
    puffs.push({ m, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: speed * (0.6 + Math.random()), life, max: life, size: size * (0.5 + Math.random()) });
  }
}
const flash = new THREE.PointLight('#ff9a3c', 0, 14, 1.6);
board.add(flash);
export function explode(cell) {
  const x = PATH[cell][0] - 7, z = PATH[cell][1] - 7;
  burst(x, z, ['#ffd36b', '#ff8a2a', '#e2431e'], 26, 3.4, 0.2, 0.5);
  burst(x, z, ['#3b3632', '#5a534c'], 18, 1.5, 0.34, 1.3);
  flash.position.set(x, 1.2, z);
  tween(450, (k) => { flash.intensity = 130 * (1 - k); });
  shake = 0.35;
}

// ---------- Ejecución en la guillotina ----------

const puddleGeo = new THREE.CircleGeometry(0.3, 28).rotateX(-Math.PI / 2);
const BLOOD = ['#a30d0d', '#7d0606', '#c41a1a'];
export async function behead(s, i, cell, to, fx) {
  const p = pawns[s][i], body = p.group, x = PATH[cell][0] - 7, z = PATH[cell][1] - 7;
  const dir = facing() + 1, fx1 = Math.sin(dir), fz1 = Math.cos(dir);
  for (const [id, g] of traps) if (g.userData.cell === cell) { board.remove(g); traps.delete(id); }
  const g = guillotine(), blade = g.userData.setBlade;
  g.position.set(x, 0, z);
  g.rotation.y = dir;
  board.add(g);
  const puddle = new THREE.Mesh(puddleGeo, bloodMat.clone());
  puddle.position.set(x + fx1 * 0.3, 0.02, z + fz1 * 0.3);
  puddle.visible = false;
  board.add(puddle);
  p.held = true;
  p.ts = 1; // medida para la que está hecha la guillotina
  p.disc.visible = false;
  try {
    // La cámara se acerca mientras la guillotina se levanta y el reo se arrodilla.
    focusOn(x, z);
    fx.sube?.();
    const x0 = body.position.x, z0 = body.position.z, back = 0.43;
    p.face = dir;
    p.act = 'camina';
    await tween(650, (k) => {
      const e = smooth(k);
      g.scale.setScalar(0.62 + 0.38 * Math.min(1, backOut(k)));
      body.position.set(x0 + (x - fx1 * back - x0) * e, 0, z0 + (z - fz1 * back - z0) * e);
      p.stride += 0.25;
    });
    p.act = 'reo';
    fx.tambor?.();
    await tween(1000, (k) => blade(BLADE_UP - 0.1 + 0.1 * smooth(k) + (k > 0.6 ? 0.012 * Math.sin(k * 160) : 0)));
    // Cae la cuchilla
    fx.cae?.();
    await tween(170, (k) => blade(BLADE_UP + (BLADE_DOWN - BLADE_UP) * k * k));
    fx.corta?.();
    shake = 0.16;
    g.userData.blood.visible = puddle.visible = true;
    p.act = 'muerto';
    burst(x + fx1 * 0.08, z + fz1 * 0.08, BLOOD, 44, 1.6, 0.032, 0.9, HOLE);
    const head = detachHead(p, board), q0 = head.quaternion.clone(), a = head.position.clone();
    const side = new THREE.Vector3(fz1, 0, -fx1), turn = new THREE.Quaternion();
    const rest = 0.17 * FIGURE, upright = new THREE.Quaternion().setFromAxisAngle(UP, facing()), mid = new THREE.Vector3(0, (1.335 - NECK) * FIGURE, 0), off = new THREE.Vector3();
    // Se mueve el centro de la cabeza, no el cuello, para que ruede de verdad.
    const c0 = a.clone().add(off.copy(mid).applyQuaternion(q0));
    await tween(1250, (k) => {
      const far = 0.78 * (1 - (1 - k) ** 2), hits = [0.42, 0.68, 0.84, 1];
      let y = 0;
      if (k < hits[0]) { const u = k / hits[0]; y = (c0.y - rest) * (1 - u) + 2.2 * u * (1 - u); }
      else for (let n = 0; n < 3; n++) if (k >= hits[n] && k < hits[n + 1]) { const u = (k - hits[n]) / (hits[n + 1] - hits[n]); y = [0.9, 0.34, 0.1][n] * u * (1 - u); }
      head.quaternion.copy(turn.setFromAxisAngle(side, 9 * (1 - (1 - k) ** 2))).multiply(q0);
      if (k > 0.72) head.quaternion.slerp(upright, smooth((k - 0.72) / 0.28));
      off.copy(mid).applyQuaternion(head.quaternion);
      head.position.set(c0.x + fx1 * far - off.x, rest + y - off.y, c0.z + fz1 * far - off.z);
      puddle.scale.setScalar(0.1 + 0.9 * smooth(Math.min(1, k * 1.4)));
    });
    await tween(450, () => {});
    // El alma sale del cuerpo y vuela a casa, donde la espera su tumba.
    burst(body.position.x, body.position.z, ['#e8f4ff', '#bcdcff'], 18, 1.1, 0.14, 0.9);
    restoreHead(p);
    setGhost(p, true);
    p.act = 'fantasma';
    p.face = facing();
    fx.alma?.();
    p.pos = to;
    arrange();
    const x1 = body.position.x, z1 = body.position.z;
    focus.on = false;
    await tween(1250, (k) => {
      const e = smooth(Math.max(0, (k - 0.2) / 0.8));
      body.position.set(x1 + (p.tx - x1) * e, 1.5 * Math.sin(Math.min(1, k * 1.02) * Math.PI) ** 0.7, z1 + (p.tz - z1) * e);
      g.scale.setScalar(Math.max(0.01, 1 - smooth(Math.min(1, k * 2))));
      puddle.material.opacity = 1 - k;
    });
    setStuck(s, i, true);
  } finally {
    if (p.headOff) restoreHead(p);
    board.remove(g, puddle);
    puddle.material.dispose();
    focus.on = false;
    p.disc.visible = true;
    p.held = false;
    p.act = '';
  }
}

export function confetti(seat) {
  for (let i = 0; i < 4; i++) setTimeout(() => burst((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, [PAINT[seat], '#ffd95e', '#fff6df'], 26, 5, 0.1, 1.6), i * 350);
}
export function sparkle(s, i) { const p = pawns[s][i]; burst(p.tx, p.tz, ['#ffe9a0', '#fff'], 14, 2, 0.06, 0.8); }

// ---------- Movimiento ----------

const tweens = [];
export function tween(ms, fn) {
  return new Promise((done) => { fn(0); tweens.push({ t: 0, ms, fn, done }); });
}
const smooth = (k) => k * k * (3 - 2 * k);
const backOut = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

// Hacia dónde mirar, en giros del tablero, para dar la cara a la cámara.
const facing = () => view.yaw - board.rotation.y;

export async function hop(s, i, pos, ms, height = 0.75, act = 'salta') {
  const p = pawns[s][i], g = p.group, x0 = g.position.x, y0 = g.position.y, z0 = g.position.z;
  const walking = act === 'camina', stride = p.stride;
  p.pos = pos;
  p.held = true;
  p.act = act;
  arrange();
  if (walking) p.face = Math.atan2(p.tx - x0, p.tz - z0);
  p.disc.visible = height < 1;
  await tween(ms, (k) => {
    const e = walking ? k : smooth(k);
    if (walking) p.stride = stride + Math.PI * k;
    if (act === 'vuela') p.body.rotation.x = -smooth(k) * Math.PI * 4;
    g.position.set(x0 + (p.tx - x0) * e, y0 * (1 - e) + Math.sin(k * Math.PI) * height, z0 + (p.tz - z0) * e);
  });
  p.body.rotation.x = 0;
  p.disc.visible = true;
  p.held = false;
  p.act = '';
}
export async function walk(s, i, pos, ms) { await hop(s, i, pos, ms, 0.03, 'camina'); }
export async function slide(s, i, pos, ms) {
  const p = pawns[s][i];
  const spin = tween(ms, (k) => { p.group.rotation.y = smooth(k) * Math.PI * 4; });
  await Promise.all([spin, hop(s, i, pos, ms, 0.02, 'resbala')]);
  p.group.rotation.y = 0;
}
// El golpe antes de salir volando a casa
export async function topple(s, i) {
  const p = pawns[s][i];
  p.act = 'resbala';
  await tween(300, () => {});
}

// ---------- Selección ----------

let movable = [];
export function setMovable(seat, list) {
  movable = list.map((i) => [seat, i]);
  pawns.forEach((l, s) => l.forEach((p, i) => { p.ring.visible = s === seat && list.includes(i); }));
}
const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.84, 0.84).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#00b8a9', transparent: true, opacity: 0.55, depthWrite: false }), 52);
marks.count = 0;
marks.frustumCulled = false;
board.add(marks);
export function setMarks(cells) {
  const m = new THREE.Matrix4();
  cells.forEach((c, n) => marks.setMatrixAt(n, m.makeTranslation(PATH[c][0] - 7, 0.02, PATH[c][1] - 7)));
  marks.count = cells.length;
  marks.instanceMatrix.needsUpdate = true;
}
export const safeCells = () => PATH.map((_, i) => i).filter((i) => !SAFE.has(i));

const v = new THREE.Vector3();
function toScreen(obj, y = 0) {
  v.set(0, y, 0).applyMatrix4(obj.matrixWorld).project(camera);
  return [((v.x + 1) / 2) * view.w, ((1 - v.y) / 2) * view.h];
}
// La ficha movible más cercana al dedo
export function pickPawn(x, y) {
  let best = null, d0 = 48;
  for (const [s, i] of movable) {
    const [a, b] = toScreen(pawns[s][i].group, 0.5), d = Math.hypot(a - x, b - y);
    if (d < d0) { d0 = d; best = i; }
  }
  return best;
}
export function pickDice(x, y) {
  const [a, b] = toScreen(dice);
  return Math.hypot(a - x, b - y) < 60;
}
const ray = new THREE.Raycaster(), ground = new THREE.Plane(UP, 0);
export function pickCell(x, y, cells) {
  ray.setFromCamera(new THREE.Vector2((x / view.w) * 2 - 1, 1 - (y / view.h) * 2), camera);
  if (!ray.ray.intersectPlane(ground, v)) return -1;
  board.worldToLocal(v);
  let best = -1, d0 = 1;
  for (const c of cells) {
    const d = Math.hypot(PATH[c][0] - 7 - v.x, PATH[c][1] - 7 - v.z);
    if (d < d0) { d0 = d; best = c; }
  }
  return best;
}
// Dónde poner los carteles de cada jugador
export const debugView = () => ({ dice: toScreen(dice), pawns: pawns.map((l) => l.map((p) => toScreen(p.group, 0.5))), cells: PATH.map(([c, r]) => { v.set(c - 7, 0, r - 7); board.localToWorld(v).project(camera); return [((v.x + 1) / 2) * view.w, ((1 - v.y) / 2) * view.h]; }) });

// ---------- Cámara ----------

const view = { w: 1, h: 1, wide: false, yaw: 0, dist: 30, pitch: 1, ox: 0 };
let shake = 0, dpr = Math.min(devicePixelRatio || 1, 2);
const target = new THREE.Vector3();

// Acercamiento de cine: k va de 0 (mesa entera) a 1 (primer plano).
const focus = { on: false, k: 0, p: new THREE.Vector3() };
function focusOn(x, z) { focus.p.set(x, 0, z); board.updateMatrixWorld(); board.localToWorld(focus.p); focus.on = true; }

function aim(yaw, sx = 0, sy = 0, f = 0) {
  const mix = (a, b) => a + (b - a) * f;
  const x = mix(target.x, focus.p.x), y = mix(0, 0.85), z = mix(target.z, focus.p.z);
  const pitch = mix(view.pitch, 0.52), dist = mix(view.dist, view.wide ? 7.5 : 9.5);
  camera.position.set(
    x + Math.sin(yaw) * Math.cos(pitch) * dist + sx,
    y + Math.sin(pitch) * dist + sy,
    z + Math.cos(yaw) * Math.cos(pitch) * dist,
  );
  camera.lookAt(x + sx, y, z);
}
export function resize() {
  view.w = innerWidth; view.h = innerHeight;
  view.wide = view.w > view.h * 1.05;
  renderer.setPixelRatio(dpr);
  renderer.setSize(view.w, view.h, false);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  view.pitch = view.wide ? 1.02 : 1.08;
  // Dado: a la derecha en horizontal, delante del tablero en vertical
  diceHome.set(view.wide ? 10.6 : 0, DICE_Y, view.wide ? 1.5 : 10.3);
  target.set(view.wide ? 1 : 0, 0, view.wide ? 0.2 : 0);
  dice.position.copy(diceHome);
  // Se aleja hasta que el tablero cabe en el espacio que dejan los paneles.
  const lim = view.wide ? { x: 0.98, top: 0.93, bottom: -0.94 } : { x: 0.985, top: 1 - 300 / view.h, bottom: -1 + 380 / view.h };
  const pts = [];
  for (const x of [-8.3, 8.3]) for (const z of [-8.3, 8.3]) pts.push([x, 0, z]);
  pts.push([-7, 1.5, -7], [7, 1.5, -7], [diceHome.x + (view.wide ? 0.8 : 0), 0, diceHome.z + (view.wide ? 0 : 0.7)]);
  for (view.dist = 16; view.dist < 90; view.dist += 0.4) {
    // En vertical se centra dentro del hueco disponible.
    for (let n = 0; n < (view.wide ? 1 : 12); n++) {
      aim(0); camera.updateMatrixWorld();
      if (view.wide) break;
      const ys = pts.map((p) => v.set(...p).project(camera).y), mid = (Math.max(...ys) + Math.min(...ys)) / 2, want = (lim.top + lim.bottom) / 2;
      target.z -= (mid - want) * view.dist * 0.3;
    }
    if (pts.every((p) => { v.set(...p).project(camera); return Math.abs(v.x) < lim.x && v.y < lim.top && v.y > lim.bottom; })) break;
  }
  // La penumbra empieza siempre detrás del tablero, esté la cámara cerca o lejos.
  scene.fog.near = view.dist + 12;
  scene.fog.far = view.dist + 60;
  wake();
}
export function sit(seat) { board.rotation.y = (((seat + 1) % 4) * Math.PI) / 2; wake(); }
export function orbit(dx) { view.yaw = Math.max(-0.5, Math.min(0.5, view.yaw - dx * 0.004)); wake(); }

// ---------- Bucle ----------

let last = performance.now(), activeUntil = 0, slow = 0, frames = 0, skipped = 0;
export const wake = (ms = 1500) => { activeUntil = Math.max(activeUntil, performance.now() + ms); };
export const stats = { fps: 0 };
let fpsT = last, fpsN = 0;

function frame(now) {
  requestAnimationFrame(frame);
  // En reposo se dibuja a un tercio de la velocidad para cuidar la batería.
  const busy = tweens.length || focus.k > 0.01 || puffs.length || shake > 0.01 || now < activeUntil;
  if (!busy && ++skipped % 3) return;
  const real = now - last, dt = Math.min(real, 100) / 1000;
  last = now;
  fpsN++;
  if (now - fpsT > 1000) { stats.fps = Math.round((fpsN * 1000) / (now - fpsT)); fpsT = now; fpsN = 0; }
  // Si el celular no llega, baja la resolución.
  if (busy && !document.hidden) {
    slow += real > 30 ? 1 : 0;
    if (++frames === 90) {
      if (slow > 55 && dpr > 1) { dpr = Math.max(1, dpr - 0.4); renderer.setPixelRatio(dpr); renderer.setSize(view.w, view.h, false); }
      frames = slow = 0;
    }
  }

  for (let i = tweens.length - 1; i >= 0; i--) {
    const t = tweens[i];
    t.t += dt * 1000;
    t.fn(Math.min(1, t.t / t.ms));
    if (t.t >= t.ms) { tweens.splice(i, 1); t.done(); }
  }
  const ease = 1 - Math.exp(-10 * dt), beat = Math.sin(now / 190);
  pawns.forEach((l) => l.forEach((p) => {
    const g = p.group;
    if (!p.held && p.tx !== undefined) {
      g.position.x += (p.tx - g.position.x) * ease;
      g.position.z += (p.tz - g.position.z) * ease;
      g.position.y = 0;
    }
    p.mode = p.act || (p.state === 'tumba' ? 'fantasma' : p.state === 'cepo' ? 'atrapado' : p.pos === GOAL ? 'festeja' : p.ring.visible ? 'elige' : 'quieto');
    if (!p.act) p.face = facing() + 0.25 * Math.sin(p.phase * 5);
    animatePerson(p, now / 1000, dt);
    g.scale.setScalar(g.scale.x + ((p.ts ?? 1) - g.scale.x) * ease);
    if (p.ring.visible) p.ring.scale.setScalar(1 + 0.1 * beat);
  }));
  marks.material.opacity = 0.42 + 0.16 * beat;
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.life -= dt;
    p.vy -= 6 * dt;
    p.m.position.x += p.vx * dt; p.m.position.z += p.vz * dt;
    p.m.position.y = Math.max(0.05, p.m.position.y + p.vy * dt);
    p.m.scale.setScalar(p.size * (1.3 - (0.6 * p.life) / p.max));
    p.m.material.opacity = Math.max(0, p.life / p.max);
    if (p.life <= 0) { board.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); }
  }
  shake *= Math.exp(-6 * dt);
  focus.k += ((focus.on ? 1 : 0) - focus.k) * (1 - Math.exp(-4.5 * dt));
  aim(view.yaw, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, focus.k);
  renderer.render(scene, camera);
}
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
