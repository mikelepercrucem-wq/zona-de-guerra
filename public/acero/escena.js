// El campo de batalla en 3D: terreno, tropas, efectos, niebla y cámara.
import * as THREE from 'three';
import { N, BUILDS, UNITS, PAINT, terrain, oreStart, WATER, ROCK, TREE, MISSILE_TIME, reveal } from './reglas.js';
import { model, treeGeo, rockGeo, oreGeo, missileGeo } from './modelos.js';

const field = document.getElementById('campo'), canvas = document.getElementById('mapa');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b0d0a');
const camera = new THREE.PerspectiveCamera(32, 1, 1, 160);
scene.add(new THREE.HemisphereLight('#cfe0ee', '#5f5238', 1.5));
const sun = new THREE.DirectionalLight('#ffe7bd', 2.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0015;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, side: THREE.DoubleSide });

// ---------- Terreno ----------

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
{
  const S = 2048, U = S / N, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = S;
  g.fillStyle = '#6f7148'; g.fillRect(0, 0, S, S);
  const dab = (x, y, r, color, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, color); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 900; i++) dab(hash(i, 1) * S, hash(i, 2) * S, 40 + hash(i, 3) * 130, ['#8a7b4c', '#5a6638', '#7f8450', '#6a5a38'][i % 4], 0.35);
  const each = (fn) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fn(x, y, y * N + x, (x + 0.5) * U, (y + 0.5) * U); };
  each((x, y, i, px, py) => { if (oreStart[i]) { dab(px, py, U * 1.5, '#8d6a35', 0.9); } if (terrain[i] === ROCK) dab(px, py, U * 1.3, '#5c564a', 0.95); if (terrain[i] === TREE) dab(px, py, U * 1.2, '#33421f', 0.9); });
  each((x, y, i, px, py) => { if (terrain[i] === WATER) dab(px, py, U * 1.75, '#c2ab74', 1); });
  g.globalAlpha = 1;
  // Agua con bordes redondeados
  for (const [r, color] of [[0.78, '#3f7f86'], [0.62, '#25616f'], [0.44, '#1a4c60']]) each((x, y, i, px, py) => { if (terrain[i] === WATER) { g.fillStyle = color; g.beginPath(); g.arc(px, py, U * r, 0, 7); g.fill(); } });
  for (let i = 0; i < 26000; i++) { g.globalAlpha = 0.05 + hash(i, 6) * 0.12; g.fillStyle = hash(i, 7) < 0.5 ? '#3e4527' : '#b5a873'; g.fillRect(hash(i, 4) * S, hash(i, 5) * S, 1.5 + hash(i, 8) * 2, 1.5 + hash(i, 9) * 3); }
  g.globalAlpha = 1;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
  ground.position.set(N / 2, 0, N / 2);
  ground.receiveShadow = true;
  scene.add(ground);
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Euler(), K = new THREE.Color();
const put = (mesh, i, x, y, z, ry = 0, s = 1, rx = 0, sy = s, sz = s) => { E.set(rx, ry, 0, 'YXZ'); mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(E), SC.set(s, sy, sz))); };
function pool(geo, mat, max, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.frustumCulled = false; m.count = 0; m.castShadow = shadow; m.receiveShadow = shadow;
  scene.add(m);
  return m;
}
{
  const trees = [], rocks = [];
  for (let i = 0; i < N * N; i++) (terrain[i] === TREE ? trees : terrain[i] === ROCK ? rocks : []).push(i);
  const t = pool(treeGeo(), solid, trees.length), r = pool(rockGeo(), solid, rocks.length);
  trees.forEach((i, k) => put(t, k, (i % N) + 0.3 + hash(i, 1) * 0.4, 0, ((i / N) | 0) + 0.3 + hash(i, 2) * 0.4, hash(i, 3) * 6, 0.75 + hash(i, 4) * 0.5));
  rocks.forEach((i, k) => put(r, k, (i % N) + 0.5, 0.1, ((i / N) | 0) + 0.5, hash(i, 3) * 6, 0.9 + hash(i, 4) * 0.45));
  t.count = trees.length; r.count = rocks.length;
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
const pools = new Map();
function unitPool(type, seat, part) {
  const k = type + seat + part;
  if (!pools.has(k)) { const g = model(type, seat)[part]; pools.set(k, g ? pool(g, solid, part === 'pierna' ? 84 : 42) : null); }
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
    u.dir1 = dir / 20; u.tur1 = tur / 20; u.hp = hp; u.load = load; u.s = s;
  }
  for (const id of units.keys()) if (!live.has(id)) units.delete(id);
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
  units.clear(); builds.clear(); seen.fill(0); vis.fill(0); bits.length = tracers.length = rockets.length = 0;
}
export function setFog(on) { fogOn = on; }

// ---------- Efectos ----------

const bitMesh = pool(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 500, false);
const tracerMesh = pool(new THREE.BoxGeometry(0.035, 0.035, 1), new THREE.MeshBasicMaterial({ color: '#ffe9a8', toneMapped: false }), 160, false);
const bits = [], tracers = [], rockets = [];
for (const [m, n] of [[bitMesh, 500]]) for (let i = 0; i < n; i++) m.setColorAt(i, K.set('#fff'));
function bit(x, y, z, color, size, life, vx = 0, vy = 0, vz = 0, g = 0, grow = 0) { if (bits.length < 500) bits.push({ x, y, z, color, size, life, max: life, vx, vy, vz, g, grow }); }
const R = (a) => (Math.random() - 0.5) * a;
const flash = new THREE.PointLight('#ff9a40', 0, 16, 1.5);
scene.add(flash);
let shake = 0;

export function explosion(x, z, k) {
  const n = [0, 5, 16, 36, 90][k], s = [0, 0.09, 0.22, 0.4, 0.8][k];
  for (let i = 0; i < n; i++) {
    bit(x + R(s), 0.3 + R(s), z + R(s), ['#ffd76a', '#ff8d2b', '#d9421a'][i % 3], s * (0.5 + Math.random()), 0.3 + Math.random() * 0.35, R(6 * s + 1), 1 + Math.random() * 6 * s, R(6 * s + 1), -3);
    if (k > 1) bit(x + R(s * 2), 0.4, z + R(s * 2), i % 2 ? '#3a3733' : '#57524b', Math.min(0.5, s) * (0.6 + Math.random() * 0.8), 0.9 + Math.random() * 1.1, R(1.5 * k), 1 + Math.random() * k, R(1.5 * k), 0.3);
    if (k > 1 && i % 2) bit(x, 0.4, z, '#22211f', 0.05 + Math.random() * 0.06, 1, R(9), 3 + Math.random() * 4, R(9), -11);
  }
  if (k > 1) { flash.position.set(x, 1.5, z); flash.intensity = Math.max(flash.intensity, 9 * k * k); }
  if (k > 2) shake = Math.max(shake, k === 4 ? 0.7 : 0.2);
}
export function shoot(kind, id, x0, z0, x1, z1) {
  const u = units.get(id) || builds.get(id), y0 = u?.turret ? 0.62 : u && UNITS[u.type]?.tipo === 'inf' ? 0.36 : 0.42;
  const d = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (x1 - x0) / d, nz = (z1 - z0) / d, tip = u && UNITS[u.type]?.tipo === 'inf' ? 0.3 : 0.65;
  const a = { x0: x0 + nx * tip, y0, z0: z0 + nz * tip, x1: x1 + R(0.25), z1: z1 + R(0.25), t: 0 };
  if (u) { u.kick = kind === 'bala' ? 0.03 : 0.12; u.aim = Math.atan2(nx, nz); }
  if (kind === 'bala') { tracers.push({ ...a, v: 26, len: 0.45 }); bit(a.x0, y0, a.z0, '#ffe28a', 0.07, 0.06); return; }
  if (kind === 'obus') { rockets.push({ ...a, y0: 1, v: 11, arc: d * 0.28, size: 0.09 }); } else rockets.push({ ...a, v: kind === 'cohete' ? 11 : 24, arc: 0, size: kind === 'cohete' ? 0.055 : 0.05, trail: kind === 'cohete', boom: true });
  for (let i = 0; i < 4; i++) bit(a.x0 + nx * 0.1 * i, kind === 'obus' ? 1 : y0, a.z0 + nz * 0.1 * i, i < 2 ? '#ffd76a' : '#8d857a', 0.1 - i * 0.015, 0.12 + i * 0.07, nx * 2, 0.3, nz * 2);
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
let dpr = Math.min(devicePixelRatio || 1, 2);
const PITCH = 0.98;
export function resize() {
  const r = field.getBoundingClientRect();
  view.w = Math.max(1, r.width); view.h = Math.max(1, r.height);
  renderer.setPixelRatio(dpr);
  renderer.setSize(view.w, view.h, false);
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
  l.position.set(3, 5, 4); s.add(l, new THREE.HemisphereLight('#dfeaf2', '#6a5c42', 2));
  c.width = W; c.height = H;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor('#000', 0);
  for (const t of types) {
    const parts = model(t, seat), o = new THREE.Group();
    for (const k of ['cuerpo', 'torre', 'giro']) if (parts[k]) { const q = new THREE.Mesh(parts[k], solid); if (k === 'giro') q.position.set(...parts.eje); if (k === 'torre' && parts.eje) q.position.z = parts.eje; o.add(q); }
    if (parts.pierna) for (const x of [-0.045, 0.045]) { const q = new THREE.Mesh(parts.pierna, solid); q.position.set(x, 0.23, 0); o.add(q); }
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
    slow += real > 36 ? 1 : 0;
    if (++frames === 90) {
      if (slow > 55) { if (dpr > 1) { dpr = Math.max(1, dpr - 0.35); resize(); } else if (sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } }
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
    if (inf) {
      u.step += moved * 9;
      const bob = Math.abs(Math.sin(u.step)) * 0.025, a = inst(u, 'cuerpo'), s = 1.25;
      if (a) put(a[0], a[1], x, bob, z, u.dir, s, moved > 0.002 ? 0.12 : 0);
      for (const side of [-1, 1]) { const l = inst(u, 'pierna'); if (l) put(l[0], l[1], x + Math.cos(u.dir) * 0.045 * s * side, 0.23 * s + bob, z - Math.sin(u.dir) * 0.045 * s * side, u.dir, s, moved > 0.002 ? Math.sin(u.step) * 0.7 * side : 0); }
    } else {
      const a = inst(u, 'cuerpo'), rock = moved > 0.002 ? Math.sin(t * 31 + u.id) * 0.006 : 0, back = d.torre ? 0 : u.kick;
      if (a) put(a[0], a[1], x - Math.sin(u.dir) * back, rock, z - Math.cos(u.dir) * back, u.dir, 1);
      const q = inst(u, 'torre'), e = model(u.type, u.s).eje || 0;
      if (q) put(q[0], q[1], x + Math.sin(u.dir) * e - Math.sin(u.tur) * u.kick, rock, z + Math.cos(u.dir) * e - Math.cos(u.tur) * u.kick, u.tur, 1);
      if (moved > 0.004 && Math.random() < dt * 9) bit(x - Math.sin(u.dir) * d.r, 0.08, z - Math.cos(u.dir) * d.r, '#94835a', 0.09, 0.5, R(0.4), 0.4, R(0.4), 0, 0.12);
      if (u.hp < 40 && Math.random() < dt * 8) bit(x, 0.5, z, '#33312e', 0.1, 0.9, R(0.3), 1.1, R(0.3), 0, 0.15);
    }
    if (selected.has(u.id)) ring(x, z, inf ? 0.32 : d.r + 0.16, '#ffffff');
    else if (inf && u.s !== stats.you) ring(x, z, 0.24, PAINT[u.s]);
    if (selected.has(u.id) || u.hp < 100) bar(x, inf ? 0.95 : 1.05, z, inf ? 0.45 : 0.85, u.hp);
  }
  for (const [m] of pools) { const p = pools.get(m); if (p) { p.count = used.get(p) || 0; p.instanceMatrix.needsUpdate = true; } }

  for (const b of builds.values()) {
    const d = BUILDS[b.type], g = Math.min(1, (now - b.born) / 900);
    b.group.scale.y = 0.02 + 0.98 * g * (2 - g);
    if (g < 1 && Math.random() < dt * 40) bit(b.cx + R(d.w), 0.1, b.cy + R(d.h), '#a5966f', 0.16, 0.6, R(1), 0.8, R(1));
    if (b.spin) b.spin.rotation.y = t * 0.9;
    if (b.turret) { b.tur = near(b.tur, b.tur1, ease); b.kick = (b.kick || 0) * Math.exp(-14 * dt); b.turret.rotation.y = b.tur; b.turret.position.set(-Math.sin(b.tur) * b.kick, 0, -Math.cos(b.tur) * b.kick); }
    const inView = Math.abs(b.cx - view.x) < view.dist && Math.abs(b.cy - view.z) < view.dist;
    if (inView && b.type === 'energia' && Math.random() < dt * 4) bit(b.cx + (Math.random() < 0.5 ? -0.45 : 0.42), 1.2, b.cy - 0.42, '#cfd2cc', 0.14, 1.6, 0.25, 0.7, R(0.2), 0, 0.2);
    if (inView && b.hp < 60 && Math.random() < dt * (b.hp < 30 ? 16 : 7)) bit(b.cx + R(d.w * 0.6), 0.9, b.cy + R(d.h * 0.6), b.hp < 30 && Math.random() < 0.4 ? '#ff8a2a' : '#2f2d2a', 0.16, 1.2, 0.2, 1.3, R(0.3), 0, 0.2);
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
    if (p.t >= 1) { bit(p.x1, 0.2, p.z1, '#d8c48c', 0.05, 0.15, R(1), 1, R(1)); tracers.splice(i, 1); continue; }
    if (n < 160) put(tracerMesh, n++, p.x0 + (p.x1 - p.x0) * p.t, p.y0 + (0.25 - p.y0) * p.t, p.z0 + (p.z1 - p.z0) * p.t, Math.atan2(p.x1 - p.x0, p.z1 - p.z0), 1, 0, 1, p.len);
  }
  tracerMesh.count = n; tracerMesh.instanceMatrix.needsUpdate = true;
  for (let i = rockets.length - 1; i >= 0; i--) {
    const p = rockets[i], d = Math.hypot(p.x1 - p.x0, p.z1 - p.z0) || 0.01;
    p.t += (dt * p.v) / d;
    const k = Math.min(1, p.t), x = p.x0 + (p.x1 - p.x0) * k, z = p.z0 + (p.z1 - p.z0) * k, y = p.y0 + (0.25 - p.y0) * k + p.arc * 4 * k * (1 - k);
    bit(x, y, z, '#ffe6a0', p.size, 0.03);
    if (p.trail) bit(x, y, z, '#b9b3a8', 0.05, 0.4, 0, 0.2, 0, 0, 0.06);
    if (p.t >= 1) { rockets.splice(i, 1); if (p.boom) for (let j = 0; j < 5; j++) bit(p.x1, 0.3, p.z1, j % 2 ? '#ffb23f' : '#6b645a', 0.09, 0.25, R(2.5), 1.5, R(2.5)); }
  }
  if (flight) {
    flight.t += dt / MISSILE_TIME;
    const k = Math.min(1, flight.t), y = 34 * 4 * k * (1 - k), x = flight.x0 + (flight.x1 - flight.x0) * k, z = flight.z0 + (flight.z1 - flight.z0) * k, vy = 34 * 4 * (1 - 2 * k), vh = Math.hypot(flight.x1 - flight.x0, flight.z1 - flight.z0);
    missile.visible = zone.visible = k < 1;
    missile.position.set(x, y + 0.5, z);
    missile.rotation.set(Math.atan2(vh, vy), Math.atan2(flight.x1 - flight.x0, flight.z1 - flight.z0), 0, 'YXZ');
    zone.material.opacity = 0.5 + 0.5 * Math.sin(t * 14);
    for (let i = 0; i < 2; i++) bit(x + R(0.2), y, z + R(0.2), i ? '#cfc9bd' : '#ffb24a', 0.22, 0.8, 0, -0.5, 0, 0, 0.25);
    if (k >= 1) flight = null;
  }
  for (let i = bits.length - 1; i >= 0; i--) {
    const p = bits[i];
    p.life -= dt;
    if (p.life <= 0) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt; p.size += p.grow * dt;
  }
  bits.forEach((p, i) => { put(bitMesh, i, p.x, p.y, p.z, 0, p.size * Math.min(1, (p.life / p.max) * 2.2)); bitMesh.setColorAt(i, K.set(p.color)); });
  bitMesh.count = bits.length; bitMesh.instanceMatrix.needsUpdate = true; bitMesh.instanceColor.needsUpdate = true;
  ringMesh.count = rings; ringMesh.instanceMatrix.needsUpdate = true; ringMesh.instanceColor.needsUpdate = true;
  barBack.count = barFill.count = bars; barBack.instanceMatrix.needsUpdate = barFill.instanceMatrix.needsUpdate = true; barFill.instanceColor.needsUpdate = true;
  flash.intensity *= Math.exp(-9 * dt);
  shake *= Math.exp(-4 * dt);
  if ((fogK += dt) > 0.05) { drawFog(1 - Math.exp(-6 * fogK)); fogK = 0; }

  aim();
  // Las sombras se calculan solo para lo que se ve.
  const r = view.dist * (0.42 + 0.22 * Math.max(1, camera.aspect)), c = sun.shadow.camera;
  sun.target.position.set(view.x, 0, view.z - view.dist * 0.05);
  sun.position.set(view.x - 14, 26, view.z - 9);
  if (Math.abs(c.right - r) > 0.5) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 2, far: 60 }); c.updateProjectionMatrix(); }
  renderer.render(scene, camera);
}
new ResizeObserver(resize).observe(field);
resize(); aim();
requestAnimationFrame(frame);
