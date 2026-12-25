// El campo de batalla en 3D: terreno, tropas, efectos, niebla y cámara.
import * as THREE from 'three';
import { N, BUILDS, UNITS, PAINT, terrain, oreStart, WATER, ROCK, TREE, MISSILE_TIME, reveal } from './reglas.js';
import { model, treeGeo, rockGeo, grassGeo, oreGeo, missileGeo } from './modelos.js';
import { groundMat, waterMat, unitMat, solid, grassMat, sky, flow, freeGrass } from './materiales.js';
import * as fx from './efectos.js';

const field = document.getElementById('campo'), canvas = document.getElementById('mapa');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b0d0a');
scene.environment = sky(renderer);
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(32, 1, 1, 160);
scene.add(new THREE.HemisphereLight('#b9cfe4', '#4f4430', 0.55));
const sun = new THREE.DirectionalLight('#ffdfae', 3.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0015;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
// ---------- Terreno ----------

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
for (const [mat, y] of [[groundMat, 0], [waterMat, 0.02]]) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2), mat);
  m.position.set(N / 2, y, N / 2);
  m.receiveShadow = true;
  scene.add(m);
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Euler(), K = new THREE.Color();
const put = (mesh, i, x, y, z, ry = 0, s = 1, rx = 0, sy = s, sz = s) => { E.set(rx, ry, 0, 'YXZ'); mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E), SC.set(s, sy, sz))); };
let grass = null;
function pool(geo, mat, max, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.frustumCulled = false; m.count = 0; m.castShadow = shadow; m.receiveShadow = shadow;
  scene.add(m);
  return m;
}
// Lo que no se mueve se reparte en una lista y solo se dibuja lo que entra en cámara.
const still = [];
function scatter(geo, mat, spots, shadow, margin) {
  const mesh = pool(geo, mat, Math.max(1, spots.length), shadow), all = new Float32Array(spots.length * 16);
  spots.forEach(([x, y, z, ry, s, sy], i) => { E.set(0, ry, 0); M.compose(P.set(x, y, z), Q.setFromEuler(E), SC.set(s, sy ?? s, s)).toArray(all, i * 16); });
  still.push({ mesh, all, n: spots.length, margin });
  return mesh;
}
const seenAt = { x: -99, z: -99, d: 0 };
function cull() {
  if (Math.hypot(view.x - seenAt.x, view.z - seenAt.z) < 1 && Math.abs(view.dist - seenAt.d) < 1) return;
  Object.assign(seenAt, { x: view.x, z: view.z, d: view.dist });
  const c = corners(), xs = c.map((q) => q[0]), zs = c.map((q) => q[1]);
  for (const s of still) {
    const m = 1.5 + s.margin, x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, z0 = Math.min(...zs) - m, z1 = Math.max(...zs) + m + 0.5, out = s.mesh.instanceMatrix.array;
    let n = 0;
    for (let i = 0; i < s.n; i++) { const x = s.all[i * 16 + 12], z = s.all[i * 16 + 14]; if (x > x0 && x < x1 && z > z0 && z < z1) { for (let k = 0; k < 16; k++) out[n * 16 + k] = s.all[i * 16 + k]; n++; } }
    s.mesh.count = n; s.mesh.instanceMatrix.needsUpdate = true;
  }
}
{
  const trees = [], rocks = [];
  for (let i = 0; i < N * N; i++) (terrain[i] === TREE ? trees : terrain[i] === ROCK ? rocks : []).push(i);
  scatter(treeGeo(), solid, trees.map((i) => [(i % N) + 0.3 + hash(i, 1) * 0.4, 0, ((i / N) | 0) + 0.3 + hash(i, 2) * 0.4, hash(i, 3) * 6, 0.85 + hash(i, 4) * 0.55]), true, 1);
  // Peñascos grandes en damero y otros menores entre ellos, de alturas distintas
  scatter(rockGeo(), solid, rocks.map((i) => { const x = i % N, z = (i / N) | 0, big = (x + z) % 2, s = big ? 1.15 + hash(i, 4) * 0.4 : 0.65 + hash(i, 4) * 0.3; return [x + 0.5 + (hash(i, 1) - 0.5) * 0.3, 0.05, z + 0.5 + (hash(i, 2) - 0.5) * 0.3, hash(i, 3) * 6, s, s * (0.8 + hash(i, 5) * 0.75)]; }), true, 1);
  // Matas de pasto y piedritas sueltas
  const spots = [];
  for (let k = 0; k < 9000 && spots.length < 3200; k++) { const x = hash(k, 11) * N, z = hash(k, 12) * N; if (freeGrass(Math.floor(z) * N + Math.floor(x))) spots.push([x, z]); }
  grass = scatter(grassGeo(), grassMat, spots.map(([x, z], k) => [x, 0, z, hash(k, 3) * 6, 0.8 + hash(k, 4) * 1.1]), false, 0);
  grass.receiveShadow = true;
  const small = [];
  for (let k = 0; k < 2000 && small.length < 320; k++) { const x = hash(k, 21) * N, z = hash(k, 22) * N; if (terrain[Math.floor(z) * N + Math.floor(x)] !== WATER) small.push([x, 0, z, hash(k, 3) * 6, 0.05 + hash(k, 4) ** 3 * 0.17]); }
  scatter(rockGeo(1), solid, small, false, 0);
}
const oreMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.4, emissive: '#7a4300', emissiveIntensity: 0.5 });
const oreMesh = pool(oreGeo(), oreMat, 700);
export const ore = new Uint8Array(N * N);
export function drawOre() {
  let n = 0;
  for (let i = 0; i < ore.length; i++) if (ore[i]) put(oreMesh, n++, (i % N) + 0.5, 0, ((i / N) | 0) + 0.5, hash(i, 5) * 6, 0.5 + ore[i] * 0.25);
  oreMesh.count = n; oreMesh.instanceMatrix.needsUpdate = true;
}

// ---------- Niebla ----------

export const seen = new Uint8Array(N * N), vis = new Uint8Array(N * N);
const fogC = document.createElement('canvas'), fogG = fogC.getContext('2d');
fogC.width = fogC.height = N;
const fogI = fogG.createImageData(N, N), fogA = new Float32Array(N * N).fill(255), fogT = new THREE.CanvasTexture(fogC);
fogT.colorSpace = THREE.SRGBColorSpace;
const fogMesh = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fogT, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
fogMesh.position.set(N / 2, 0.4, N / 2);
fogMesh.renderOrder = 5;
scene.add(fogMesh);
let fogOn = true;
function drawFog(k) {
  for (let i = 0; i < fogA.length; i++) {
    const want = !fogOn || vis[i] ? 0 : seen[i] ? 105 : 255;
    fogA[i] += (want - fogA[i]) * k;
    fogI.data[i * 4 + 3] = fogA[i];
    fogI.data[i * 4] = 11; fogI.data[i * 4 + 1] = 13; fogI.data[i * 4 + 2] = 10;
  }
  fogG.putImageData(fogI, 0, 0);
  fogT.needsUpdate = true;
}

// ---------- Tropas y edificios ----------

export const units = new Map(), builds = new Map();
const gone = [], wrecks = []; // los que acaban de desaparecer y los restos que quedan
const pools = new Map();
function unitPool(type, seat, part) {
  const k = type + seat + part;
  if (!pools.has(k)) { const g = model(type, seat)[part]; pools.set(k, g ? pool(g, unitMat, part === 'pierna' ? 84 : 42) : null); }
  return pools.get(k);
}
const near = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export function sync(m, ally) {
  const now = performance.now(), live = new Set();
  for (const [id, type, s, x, y, dir, tur, hp, load] of m.u) {
    live.add(id);
    let u = units.get(id);
    if (!u) units.set(id, (u = { id, type, s, x: x / 50, y: y / 50, dir: dir / 20, tur: tur / 20, step: 0, kick: 0 }));
    u.x0 = u.x; u.y0 = u.y; u.x1 = x / 50; u.y1 = y / 50; u.t = now;
    if (Math.hypot(u.x1 - u.x0, u.y1 - u.y0) > 4) { u.x0 = u.x1; u.y0 = u.y1; }
    if (hp < u.hp) u.hurt = now;
    u.dir1 = dir / 20; u.tur1 = tur / 20; u.hp = hp; u.load = load; u.s = s;
  }
  gone.length = 0;
  for (const [id, u] of units) if (!live.has(id)) { gone.push(u); units.delete(id); }
  const keep = new Set();
  for (const [id, type, s, x, y, hp, tur, fix] of m.b) {
    keep.add(id);
    let b = builds.get(id);
    if (b && b.s !== s) { scene.remove(b.group); b = null; }
    if (!b) {
      const d = BUILDS[type], g = new THREE.Group(), parts = model(type, s);
      b = { id, type, s, x, y, cx: x + d.w / 2, cy: y + d.h / 2, group: g, born: m.fresh ? 0 : now, tur: 0, smoke: 0 };
      const add = (geo) => { const q = new THREE.Mesh(geo, solid); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
      add(parts.cuerpo);
      if (parts.giro) { b.spin = add(parts.giro); b.spin.position.set(...parts.eje); }
      if (parts.torre) b.turret = add(parts.torre);
      g.position.set(b.cx, 0, b.cy);
      scene.add(g);
      builds.set(id, b);
    }
    b.hp = hp; b.tur1 = tur / 20; b.fix = fix;
  }
  for (const [id, b] of builds) if (!keep.has(id)) { scene.remove(b.group); builds.delete(id); }
  vis.fill(0);
  for (const u of units.values()) if (ally(u.s)) reveal(vis, u.x1, u.y1, UNITS[u.type].vista);
  for (const b of builds.values()) if (ally(b.s)) reveal(vis, b.cx, b.cy, BUILDS[b.type].vista);
  for (let i = 0; i < vis.length; i++) if (vis[i]) seen[i] = 1;
}
export function clearAll() {
  for (const b of builds.values()) scene.remove(b.group);
  units.clear(); builds.clear(); seen.fill(0); vis.fill(0); bits.length = tracers.length = rockets.length = wrecks.length = gone.length = 0;
  fx.clear();
}
export function setFog(on) { fogOn = on; }

// ---------- Efectos ----------

const bitMesh = pool(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 260, false);
const tracerMesh = pool(new THREE.BoxGeometry(0.022, 0.022, 1), new THREE.MeshBasicMaterial({ color: '#ffe9a8', toneMapped: false }), 160, false);
scene.add(fx.group);
const bits = [], tracers = [], rockets = [], R = (a) => (Math.random() - 0.5) * a;
for (let i = 0; i < 260; i++) bitMesh.setColorAt(i, K.set('#fff'));
// Escombros que vuelan y rebotan
function bit(x, y, z, color, size, life, vx, vy, vz) { if (bits.length < 260) bits.push({ x, y, z, color, size, life, max: life, vx, vy, vz }); }
const flash = new THREE.PointLight('#ff9a40', 0, 16, 1.5);
scene.add(flash);
let shake = 0;
const EMBER = ['#ff9a3c', '#ff6a1c', '#d8380c'], ASH = ['#2b2825', '#3a3632', '#1d1b19'];

export function explosion(x, z, k) {
  if (k === 1) { // soldado: polvo y el cuerpo en el suelo
    for (let i = 0; i < 3; i++) fx.smoke(x + R(0.2), 0.15, z + R(0.2), '#8a7a58', 0.12, 0.5, { vx: R(0.8), vz: R(0.8), vy: 0.4, grow: 0.3, alpha: 0.4 });
    leave(x, z, true);
    return;
  }
  const s = [0, 0, 0.45, 0.85, 1.9][k], n = [0, 0, 9, 18, 40][k];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, v = s * (0.4 + Math.random() * 1.6);
    fx.fire(x + R(s), 0.3 + Math.random() * s * 0.6, z + R(s), EMBER[i % 3], s * (0.4 + Math.random() * 0.6), 0.28 + Math.random() * 0.35, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: s * (0.6 + Math.random() * 1.8), grow: s * 1.2 });
    fx.smoke(x + R(s * 1.2), 0.3 + Math.random() * s * 0.5, z + R(s * 1.2), ASH[i % 3], s * (0.35 + Math.random() * 0.4), 1.1 + Math.random() * 1.6, { vx: Math.cos(a) * v * 0.7, vz: Math.sin(a) * v * 0.7, vy: 0.5 + Math.random() * s * 1.4, grow: s * 0.55, alpha: 0.75 });
    bit(x, 0.35, z, i % 3 ? '#2a2724' : '#6b5a41', 0.025 + Math.random() * 0.05 * Math.min(2, s * 2), 0.9 + Math.random() * 0.7, R(7 + s * 3), 2.5 + Math.random() * 4, R(7 + s * 3));
  }
  // Onda de polvo a ras del suelo
  for (let i = 0; i < n; i++) { const a = (i / n) * 7; fx.smoke(x, 0.12, z, '#8d7c5b', s * 0.4, 0.7, { vx: Math.cos(a) * s * 5, vz: Math.sin(a) * s * 5, grow: s * 0.9, alpha: 0.35 }); }
  fx.scorch(x, z, [0, 0, 0.8, 1.7, 4][k]);
  flash.position.set(x, 1.5, z); flash.intensity = Math.max(flash.intensity, 12 * k * k);
  if (k > 2) shake = Math.max(shake, k === 4 ? 0.8 : 0.22);
  if (k === 2) leave(x, z, false);
  if (k === 3) for (let i = 0; i < 6; i++) fires.push({ x: x + R(1.6), z: z + R(1.6), t: 6 + Math.random() * 6 });
}
const fires = []; // focos que siguen ardiendo entre los escombros
function leave(x, z, inf) {
  const u = gone.find((q) => (UNITS[q.type].tipo === 'inf') === inf && Math.hypot(q.x1 - x, q.y1 - z) < 1);
  if (!u) return;
  gone.splice(gone.indexOf(u), 1);
  if (wrecks.length > 40) wrecks.shift();
  wrecks.push({ type: u.type, s: inf ? u.s : 4, x, z, dir: u.dir, tur: u.tur + R(1.6), t: 0, inf });
}
export function shoot(kind, id, x0, z0, x1, z1) {
  const u = units.get(id) || builds.get(id), inf = u && UNITS[u.type]?.tipo === 'inf', y0 = u?.turret ? 0.62 : inf ? 0.42 : u?.type === 'pesado' ? 0.47 : 0.4;
  const d = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (x1 - x0) / d, nz = (z1 - z0) / d, tip = inf ? 0.38 : u?.type === 'pesado' ? 0.95 : 0.72;
  const a = { x0: x0 + nx * tip, y0, z0: z0 + nz * tip, x1: x1 + R(0.25), z1: z1 + R(0.25), t: 0 };
  if (u) u.kick = kind === 'bala' ? 0.02 : 0.13;
  if (kind === 'bala') { tracers.push({ ...a, v: 30, len: 0.5 }); fx.fire(a.x0, y0, a.z0, '#ffc060', 0.09, 0.05); if (Math.random() < 0.3) fx.smoke(a.x0, y0, a.z0, '#a59d8d', 0.05, 0.35, { vy: 0.3, grow: 0.15, alpha: 0.25 }); return; }
  if (kind === 'obus') { a.y0 = 1.05; rockets.push({ ...a, v: 11, arc: d * 0.28, size: 0.06 }); } else rockets.push({ ...a, v: kind === 'cohete' ? 11 : 26, arc: 0, size: 0.05, trail: kind === 'cohete', boom: true });
  const big = kind === 'cohete' ? 0.6 : kind === 'obus' ? 1.3 : 1;
  for (let i = 0; i < 4; i++) fx.fire(a.x0 + nx * 0.09 * i * big, a.y0, a.z0 + nz * 0.09 * i * big, EMBER[i % 2], (0.2 - i * 0.035) * big, 0.09, { vx: nx * 2, vz: nz * 2 });
  for (let i = 0; i < 5; i++) fx.smoke(a.x0 + R(0.1), a.y0, a.z0 + R(0.1), '#a39b8b', 0.09 * big, 0.6 + Math.random() * 0.5, { vx: nx * (1.5 + i * 0.6) + R(0.5), vz: nz * (1.5 + i * 0.6) + R(0.5), vy: 0.25, grow: 0.35 * big, alpha: 0.42 });
  // El retroceso levanta polvo bajo el cañón
  if (!inf && kind !== 'cohete') for (let i = 0; i < 5; i++) fx.smoke(x0 + R(0.9), 0.08, z0 + R(0.9), '#9b8a66', 0.12, 0.6, { vx: R(1), vz: R(1), vy: 0.15, grow: 0.35, alpha: 0.28 });
}
const missile = new THREE.Mesh(missileGeo(), solid);
missile.visible = false; missile.castShadow = true;
scene.add(missile);
const zone = new THREE.Mesh(new THREE.RingGeometry(3.6, 4, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3b2a', transparent: true, depthTest: false }));
zone.visible = false; zone.renderOrder = 6;
scene.add(zone);
let flight = null;
export function launch(x0, z0, x1, z1) { flight = { x0, z0, x1, z1, t: 0 }; zone.position.set(x1, 0.05, z1); }
const pings = [];
export function ping(x, z, color) { pings.push({ x, z, color, t: 0 }); }

// ---------- Marcas sobre el terreno ----------

export const selected = new Set();
const ringMesh = pool(new THREE.RingGeometry(0.88, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }), 120, false);
const barMat = new THREE.MeshBasicMaterial({ depthTest: false, toneMapped: false, transparent: true });
const barBack = pool(new THREE.PlaneGeometry(1, 1), barMat, 260, false), barFill = pool(new THREE.PlaneGeometry(1, 1), barMat, 260, false);
barBack.renderOrder = 7; barFill.renderOrder = 8;
for (let i = 0; i < 120; i++) ringMesh.setColorAt(i, K.set('#fff'));
for (let i = 0; i < 260; i++) { barBack.setColorAt(i, K.set('#10120e')); barFill.setColorAt(i, K.set('#fff')); }

// Edificio fantasma al elegir sitio
const ghost = new THREE.Group(), okMat = new THREE.MeshBasicMaterial({ color: '#58e06a', transparent: true, opacity: 0.6, depthWrite: false }), badMat = new THREE.MeshBasicMaterial({ color: '#ff4a38', transparent: true, opacity: 0.45, depthWrite: false });
ghost.visible = false;
scene.add(ghost);
export function setGhost(type, x, y, ok) {
  ghost.visible = !!type;
  if (!type) { ghost.clear(); ghost.userData.type = ''; return; }
  const d = BUILDS[type];
  if (ghost.userData.type !== type) {
    ghost.clear(); ghost.userData.type = type;
    const parts = model(type, ghost.userData.seat || 0);
    for (const k of ['cuerpo', 'torre']) if (parts[k]) ghost.add(new THREE.Mesh(parts[k], okMat));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h).rotateX(-Math.PI / 2), okMat);
    floor.position.y = 0.03;
    ghost.add(floor);
  }
  ghost.children.forEach((c) => { c.material = ok ? okMat : badMat; });
  ghost.position.set(x + d.w / 2, 0.02, y + d.h / 2);
}

// ---------- Cámara ----------

export const view = { x: 32, z: 32, dist: 24, w: 1, h: 1 };
let dpr = Math.min(devicePixelRatio || 1, 1.6);
const PITCH = 0.98;
export function resize() {
  const r = field.getBoundingClientRect();
  view.w = Math.max(1, r.width); view.h = Math.max(1, r.height);
  renderer.setPixelRatio(dpr);
  renderer.setSize(view.w, view.h, false);
  fx.setScale((view.h * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
}
function aim() {
  view.x = Math.max(2, Math.min(N - 2, view.x)); view.z = Math.max(2, Math.min(N - 2, view.z));
  view.dist = Math.max(12, Math.min(46, view.dist));
  const sx = R(shake), sz = R(shake);
  camera.position.set(view.x + sx, Math.sin(PITCH) * view.dist, view.z + Math.cos(PITCH) * view.dist + sz);
  camera.lookAt(view.x + sx, 0, view.z + sz);
  camera.updateMatrixWorld();
}
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), V = new THREE.Vector3();
export function ground(px, py, y = 0) {
  plane.constant = -y;
  ray.setFromCamera(new THREE.Vector2((px / view.w) * 2 - 1, 1 - (py / view.h) * 2), camera);
  return ray.ray.intersectPlane(plane, V) ? [V.x, V.z] : null;
}
export function toScreen(x, z, y = 0.3) { V.set(x, y, z).project(camera); return [((V.x + 1) / 2) * view.w, ((1 - V.y) / 2) * view.h]; }
export function pan(ax, ay, bx, by) { const a = ground(ax, ay), b = ground(bx, by); if (a && b) { view.x += a[0] - b[0]; view.z += a[1] - b[1]; aim(); } }
export function zoom(k) { view.dist *= k; aim(); }
export function center(x, z) { view.x = x; view.z = z; aim(); }
export function corners() { return [[0, 0], [view.w, 0], [view.w, view.h], [0, view.h]].map(([a, b]) => ground(a, b) || [view.x, view.z]); }

export function pickUnit(px, py, filter, reach = 34) {
  let best = null, d0 = reach;
  for (const u of units.values()) {
    if (!filter(u)) continue;
    const [a, b] = toScreen(u.x, u.y), d = Math.hypot(a - px, b - py);
    if (d < d0) { d0 = d; best = u; }
  }
  return best;
}
export function pickBuild(px, py) {
  for (const y of [0.7, 0.3, 0]) {
    const g = ground(px, py, y);
    if (g) for (const b of builds.values()) { const d = BUILDS[b.type]; if (g[0] >= b.x && g[0] < b.x + d.w && g[1] >= b.y && g[1] < b.y + d.h) return b; }
  }
  return null;
}

// Retratos para los botones, con los mismos modelos del juego
export function portraits(seat, types) {
  const out = {}, s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1.25, 0.1, 50), W = 150, H = 120;
  const l = new THREE.DirectionalLight('#fff1d6', 3.2), c = document.createElement('canvas'), g = c.getContext('2d');
  l.position.set(3, 5, 4); s.add(l, new THREE.HemisphereLight('#dfeaf2', '#6a5c42', 1.2)); s.environment = scene.environment;
  c.width = W; c.height = H;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor('#000', 0);
  for (const t of types) {
    const parts = model(t, seat), o = new THREE.Group(), mat = UNITS[t] ? unitMat : solid;
    for (const k of ['cuerpo', 'torre', 'giro']) if (parts[k]) { const q = new THREE.Mesh(parts[k], mat); if (k === 'giro') q.position.set(...parts.eje); if (k === 'torre' && parts.eje) q.position.z = parts.eje; o.add(q); }
    if (parts.pierna) for (const x of [-0.045, 0.045]) { const q = new THREE.Mesh(parts.pierna, mat); q.position.set(x, 0.23, 0); o.add(q); }
    if (UNITS[t]) o.rotation.y = 0.75;
    s.add(o);
    const b = new THREE.Box3().setFromObject(o), q = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2;
    cam.position.set(q.x + r * 0.5, q.y + r * 2.5, q.z + r * 3.4); cam.lookAt(q);
    renderer.render(s, cam);
    g.clearRect(0, 0, W, H); g.drawImage(canvas, 0, 0, W, H);
    out[t] = c.toDataURL();
    s.remove(o);
  }
  resize();
  return out;
}
export function setSeat(s) { ghost.userData.seat = s; ghost.userData.type = ''; }

// ---------- Bucle ----------

export const stats = { fps: 0, ally: () => true, you: 0, rally: null };
let last = performance.now(), fpsT = last, fpsN = 0, slow = 0, frames = 0, fogK = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const real = now - last, dt = Math.min(real, 100) / 1000;
  last = now;
  fpsN++;
  if (now - fpsT > 1000) { stats.fps = Math.round((fpsN * 1000) / (now - fpsT)); fpsT = now; fpsN = 0; }
  // Si el celular no llega, baja primero la resolución y luego las sombras.
  if (!document.hidden) {
    slow += real > 27 ? 1 : 0;
    if (++frames === 90) {
      if (slow > 55) { if (dpr > 1) { dpr = Math.max(1, dpr - 0.3); resize(); } else if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } else if (grass) grass.visible = false; }
      frames = slow = 0;
    }
  }
  const t = now / 1000, ease = 1 - Math.exp(-12 * dt), used = new Map();
  let rings = 0, bars = 0;
  const ring = (x, z, r, color) => { if (rings < 120) { put(ringMesh, rings, x, 0.05, z, 0, r); ringMesh.setColorAt(rings++, K.set(color)); } };
  const bar = (x, y, z, w, hp) => {
    if (bars >= 260) return;
    const s = view.dist / 24;
    M.compose(P.set(x, y, z), camera.quaternion, SC.set(w + 0.06, 0.13 * s, 1)); barBack.setMatrixAt(bars, M);
    M.compose(P.set(x - (w * (1 - hp / 100)) / 2, y, z), camera.quaternion, SC.set((w * hp) / 100, 0.075 * s, 1)); barFill.setMatrixAt(bars, M);
    barFill.setColorAt(bars++, K.set(hp > 60 ? '#5fe06a' : hp > 30 ? '#ffc93d' : '#ff4b3a'));
  };
  const inst = (u, part) => { const m = unitPool(u.type, u.s, part); if (!m) return null; const n = used.get(m) || 0; if (n >= m.instanceMatrix.count) return null; used.set(m, n + 1); return [m, n]; };

  for (const u of units.values()) {
    const k = Math.min(1.25, (now - u.t) / 215), d = UNITS[u.type], x = u.x0 + (u.x1 - u.x0) * k, z = u.y0 + (u.y1 - u.y0) * k;
    const moved = Math.hypot(x - u.x, z - u.y);
    u.x = x; u.y = z;
    u.dir = near(u.dir, u.dir1, ease); u.tur = near(u.tur, u.tur1, ease);
    u.kick *= Math.exp(-14 * dt);
    const inf = d.tipo === 'inf';
    if (!inf && d.vel < 3) { u.trail = (u.trail || 0) + moved; if (u.trail > 0.42) { fx.tread(x, z, d.r * 1.9, 0.46, u.dir); u.trail = 0; } }
    if (Math.abs(x - view.x) > view.dist * 1.15 || Math.abs(z - view.z) > view.dist * 1.05) continue; // fuera de cámara
    if (inf) {
      u.step += moved * 9;
      const bob = Math.abs(Math.sin(u.step)) * 0.025, a = inst(u, 'cuerpo'), s = 1.4;
      if (a) put(a[0], a[1], x, bob, z, u.dir, s, moved > 0.002 ? 0.12 : 0);
      for (const side of [-1, 1]) { const l = inst(u, 'pierna'); if (l) put(l[0], l[1], x + Math.cos(u.dir) * 0.036 * s * side, 0.235 * s + bob, z - Math.sin(u.dir) * 0.036 * s * side, u.dir, s, moved > 0.002 ? Math.sin(u.step) * 0.7 * side : 0); }
    } else {
      const a = inst(u, 'cuerpo'), rock = moved > 0.002 ? Math.sin(t * 31 + u.id) * 0.006 : 0, back = d.torre ? 0 : u.kick;
      if (a) put(a[0], a[1], x - Math.sin(u.dir) * back, rock, z - Math.cos(u.dir) * back, u.dir, 1);
      const q = inst(u, 'torre'), e = model(u.type, u.s).eje || 0;
      if (q) put(q[0], q[1], x + Math.sin(u.dir) * e - Math.sin(u.tur) * u.kick, rock, z + Math.cos(u.dir) * e - Math.cos(u.tur) * u.kick, u.tur, 1);
      if (moved > 0.004 && Math.random() < dt * 12) fx.smoke(x - Math.sin(u.dir) * d.r + R(0.4), 0.08, z - Math.cos(u.dir) * d.r + R(0.4), '#a08e68', 0.12, 0.9, { vx: R(0.4), vz: R(0.4), vy: 0.25, grow: 0.35, alpha: 0.3 });
      if (u.hp < 45 && Math.random() < dt * 12) fx.smoke(x, 0.45, z, ASH[0], 0.11, 1.3, { vx: R(0.3) + 0.2, vz: R(0.3), vy: 0.9, grow: 0.3, alpha: 0.65 });
      if (u.hp < 25 && Math.random() < dt * 14) fx.fire(x + R(0.2), 0.42, z + R(0.2), EMBER[0], 0.13, 0.35, { vy: 0.8 });
    }
    if (selected.has(u.id)) ring(x, z, inf ? 0.32 : d.r + 0.16, '#ffffff');
    else if (inf && u.s !== stats.you) ring(x, z, 0.24, PAINT[u.s]);
    if (selected.has(u.id) || u.hp < 100) bar(x, inf ? 0.95 : 1.05, z, inf ? 0.45 : 0.85, u.hp);
  }
  // Restos: el vehículo arde y luego se hunde; el soldado queda tendido un momento
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i], end = w.inf ? 6 : 16;
    w.t += dt;
    if (w.t > end + 1.5) { wrecks.splice(i, 1); continue; }
    const sink = -Math.max(0, w.t - end) * 0.45;
    if (w.inf) {
      const fall = Math.min(1, w.t / 0.35), a = inst(w, 'cuerpo'), s = 1.4, y = 0.1 * fall + sink;
      if (a) put(a[0], a[1], w.x - Math.sin(w.dir) * 0.3 * fall, y, w.z - Math.cos(w.dir) * 0.3 * fall, w.dir, s, -1.45 * fall);
      for (const side of [-1, 1]) { const l = inst(w, 'pierna'); if (l) put(l[0], l[1], w.x + Math.cos(w.dir) * 0.055 * side - Math.sin(w.dir) * 0.62 * fall, 0.33 * (1 - fall) + y, w.z - Math.sin(w.dir) * 0.055 * side - Math.cos(w.dir) * 0.62 * fall, w.dir + side * 0.15, s, -1.45 * fall); }
      continue;
    }
    const a = inst(w, 'cuerpo'), b = inst(w, 'torre');
    if (a) put(a[0], a[1], w.x, sink - 0.03, w.z, w.dir, 1, 0.05);
    if (b) put(b[0], b[1], w.x + Math.sin(w.dir) * 0.08, sink + 0.02, w.z + Math.cos(w.dir) * 0.08, w.tur, 1, 0.16);
    if (w.t < end && Math.random() < dt * (w.t < 7 ? 13 : 5)) fx.smoke(w.x + R(0.3), 0.45, w.z + R(0.3), ASH[i % 3], 0.16, 2.2, { vx: 0.35 + R(0.3), vz: R(0.3), vy: 1.1, grow: 0.32, alpha: 0.7 });
    if (w.t < 7 && Math.random() < dt * 22) fx.fire(w.x + R(0.45), 0.35, w.z + R(0.45), EMBER[(Math.random() * 3) | 0], 0.2, 0.45, { vy: 1, grow: -0.15 });
  }
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    if ((f.t -= dt) < 0) { fires.splice(i, 1); continue; }
    if (Math.random() < dt * 14) fx.fire(f.x + R(0.3), 0.15, f.z + R(0.3), EMBER[(Math.random() * 3) | 0], 0.22, 0.5, { vy: 1, grow: -0.1 });
    if (Math.random() < dt * 5) fx.smoke(f.x, 0.5, f.z, ASH[i % 3], 0.25, 2.6, { vx: 0.4, vy: 1.2, vz: R(0.3), grow: 0.4, alpha: 0.6 });
  }
  for (const [m] of pools) { const p = pools.get(m); if (p) { p.count = used.get(p) || 0; p.instanceMatrix.needsUpdate = true; } }

  for (const b of builds.values()) {
    const d = BUILDS[b.type], g = Math.min(1, (now - b.born) / 900);
    b.group.scale.y = 0.02 + 0.98 * g * (2 - g);
    if (g < 1 && Math.random() < dt * 40) fx.smoke(b.cx + R(d.w), 0.1, b.cy + R(d.h), '#a08e68', 0.25, 1, { vx: R(1), vz: R(1), vy: 0.5, grow: 0.5, alpha: 0.4 });
    if (b.spin) b.spin.rotation.y = t * 0.9;
    if (b.turret) { b.tur = near(b.tur, b.tur1, ease); b.kick = (b.kick || 0) * Math.exp(-14 * dt); b.turret.rotation.y = b.tur; b.turret.position.set(-Math.sin(b.tur) * b.kick, 0, -Math.cos(b.tur) * b.kick); }
    const inView = Math.abs(b.cx - view.x) < view.dist && Math.abs(b.cy - view.z) < view.dist;
    if (inView && b.type === 'energia' && Math.random() < dt * 5) fx.smoke(b.cx + (Math.random() < 0.5 ? -0.45 : 0.42), 1.15, b.cy - 0.42, '#d9dbd6', 0.17, 2.6, { vx: 0.35, vy: 0.8, vz: R(0.15), grow: 0.26, alpha: 0.42 });
    if (inView && (b.type === 'refineria' || b.type === 'fabrica') && Math.random() < dt * 3) fx.smoke(b.cx + (b.type === 'fabrica' ? 1.05 : 1.1), b.type === 'fabrica' ? 1.7 : 2, b.cy + (b.type === 'fabrica' ? -1.1 : -0.6), '#5b5650', 0.1, 2.4, { vx: 0.4, vy: 0.7, vz: R(0.15), grow: 0.22, alpha: 0.4 });
    if (inView && b.hp < 60 && Math.random() < dt * (b.hp < 30 ? 16 : 7)) {
      const q = b.id * 1.7, fx0 = b.cx + Math.sin(q) * d.w * 0.25, fz0 = b.cy + Math.cos(q) * d.h * 0.25;
      fx.smoke(fx0 + R(0.3), 0.95, fz0 + R(0.3), ASH[0], 0.22, 2.4, { vx: 0.45, vy: 1.3, vz: R(0.2), grow: 0.36, alpha: 0.7 });
      if (b.hp < 40) for (let j = 0; j < 2; j++) fx.fire(fx0 + R(0.6), 0.85, fz0 + R(0.6), EMBER[j], 0.26, 0.5, { vy: 1.1, grow: -0.1 });
    }
    if (selected.has(b.id)) { const w = d.w / 2, h = d.h / 2; ring(b.cx, b.cy, Math.hypot(w, h) * 0.92, '#ffffff'); }
    if (selected.has(b.id) || b.hp < 100) bar(b.cx, d.w > 1 ? 1.9 : 1.2, b.cy, d.w * 0.7, b.hp);
    if (b.fix) bar(b.cx, (d.w > 1 ? 1.9 : 1.2) + 0.2, b.cy, d.w * 0.7, 50 + 50 * Math.sin(t * 6));
  }
  if (stats.rally) ring(stats.rally[0], stats.rally[1], 0.3 + 0.08 * Math.sin(t * 5), '#ffd23d');
  for (let i = pings.length - 1; i >= 0; i--) { const p = pings[i]; p.t += dt; if (p.t > 0.45) pings.splice(i, 1); else ring(p.x, p.z, 0.75 * (1 - p.t / 0.5), p.color); }

  // Proyectiles
  let n = 0;
  for (let i = tracers.length - 1; i >= 0; i--) {
    const p = tracers[i], d = Math.hypot(p.x1 - p.x0, p.z1 - p.z0) || 0.01;
    p.t += (dt * p.v) / d;
    if (p.t >= 1) { fx.smoke(p.x1, 0.15, p.z1, '#a39472', 0.05, 0.35, { vy: 0.7, grow: 0.25, alpha: 0.4 }); tracers.splice(i, 1); continue; }
    if (n < 160) put(tracerMesh, n++, p.x0 + (p.x1 - p.x0) * p.t, p.y0 + (0.25 - p.y0) * p.t, p.z0 + (p.z1 - p.z0) * p.t, Math.atan2(p.x1 - p.x0, p.z1 - p.z0), 1, 0, 1, p.len);
  }
  tracerMesh.count = n; tracerMesh.instanceMatrix.needsUpdate = true;
  for (let i = rockets.length - 1; i >= 0; i--) {
    const p = rockets[i], d = Math.hypot(p.x1 - p.x0, p.z1 - p.z0) || 0.01;
    p.t += (dt * p.v) / d;
    const k = Math.min(1, p.t), x = p.x0 + (p.x1 - p.x0) * k, z = p.z0 + (p.z1 - p.z0) * k, y = p.y0 + (0.25 - p.y0) * k + p.arc * 4 * k * (1 - k);
    fx.fire(x, y, z, '#ffb050', p.size * 1.8, 0.04);
    if (p.trail) fx.smoke(x, y, z, '#c2bcb0', 0.06, 0.7, { vy: 0.12, grow: 0.16, alpha: 0.5 });
    if (p.t >= 1) {
      rockets.splice(i, 1);
      if (p.boom) for (let j = 0; j < 5; j++) { fx.fire(p.x1, 0.3, p.z1, EMBER[j % 3], 0.17, 0.18, { vx: R(2), vy: 0.8, vz: R(2) }); fx.smoke(p.x1, 0.25, p.z1, j % 2 ? '#8d7c5b' : '#4a453e', 0.13, 0.7, { vx: R(1.8), vy: 0.8, vz: R(1.8), grow: 0.35, alpha: 0.5 }); bit(p.x1, 0.3, p.z1, '#4a4238', 0.02, 0.5, R(4), 2.5, R(4)); }
    }
  }
  if (flight) {
    flight.t += dt / MISSILE_TIME;
    const k = Math.min(1, flight.t), y = 34 * 4 * k * (1 - k), x = flight.x0 + (flight.x1 - flight.x0) * k, z = flight.z0 + (flight.z1 - flight.z0) * k, vy = 34 * 4 * (1 - 2 * k), vh = Math.hypot(flight.x1 - flight.x0, flight.z1 - flight.z0);
    missile.visible = zone.visible = k < 1;
    missile.position.set(x, y + 0.5, z);
    missile.rotation.set(Math.atan2(vh, vy), Math.atan2(flight.x1 - flight.x0, flight.z1 - flight.z0), 0, 'YXZ');
    zone.material.opacity = 0.5 + 0.5 * Math.sin(t * 14);
    for (let i = 0; i < 2; i++) i ? fx.smoke(x + R(0.2), y, z + R(0.2), '#d3cec4', 0.3, 1.8, { grow: 0.35, alpha: 0.6 }) : fx.fire(x, y - 0.4, z, EMBER[0], 0.4, 0.12);
    if (k >= 1) flight = null;
  }
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i];
    p.life -= dt;
    if (p.life <= 0) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
    p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.35; p.vx *= 0.5; p.vz *= 0.5; }
  }
  bits.forEach((p, i) => { put(bitMesh, i, p.x, p.y, p.z, p.life * 9, p.size * Math.min(1, (p.life / p.max) * 2.2)); bitMesh.setColorAt(i, K.set(p.color)); });
  bitMesh.count = bits.length; bitMesh.instanceMatrix.needsUpdate = true; bitMesh.instanceColor.needsUpdate = true;
  ringMesh.count = rings; ringMesh.instanceMatrix.needsUpdate = true; ringMesh.instanceColor.needsUpdate = true;
  barBack.count = barFill.count = bars; barBack.instanceMatrix.needsUpdate = barFill.instanceMatrix.needsUpdate = true; barFill.instanceColor.needsUpdate = true;
  fx.step(dt); flow(t);
  flash.intensity *= Math.exp(-9 * dt);
  shake *= Math.exp(-4 * dt);
  if ((fogK += dt) > 0.05) { drawFog(1 - Math.exp(-6 * fogK)); fogK = 0; }

  aim();
  cull();
  // Las sombras se calculan solo para lo que se ve.
  const r = view.dist * (0.42 + 0.22 * Math.max(1, camera.aspect)), c = sun.shadow.camera;
  sun.target.position.set(view.x, 0, view.z - view.dist * 0.05);
  sun.position.set(view.x - 14, 26, view.z - 9);
  if (Math.abs(c.right - r) > 0.5) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 2, far: 60 }); c.updateProjectionMatrix(); }
  renderer.render(scene, camera);
  stats.tris = renderer.info.render.triangles; stats.calls = renderer.info.render.calls; stats.dpr = dpr;
}
new ResizeObserver(resize).observe(field);
resize(); aim();
requestAnimationFrame(frame);
