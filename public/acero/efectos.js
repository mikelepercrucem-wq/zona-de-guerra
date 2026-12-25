// Humo, fuego, escombros y marcas en el suelo.
import * as THREE from 'three';
import { grain } from './materiales.js';

const K = new THREE.Color(), rgb = new Map();
const srgb = (hex) => { if (!rgb.has(hex)) { K.set(hex); const c = K.getHexString(); rgb.set(hex, [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)); } return rgb.get(hex); };
const view = { value: 1000 };
export const setScale = (h) => { view.value = h; };

// Una nube de puntos suaves. `fire` suma luz; el humo tapa.
function cloud(max, fire) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 3), col = new Float32Array(max * 4), siz = new Float32Array(max * 2);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); g.setAttribute('aSiz', new THREE.BufferAttribute(siz, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uGrain: { value: grain }, uView: view },
    vertexShader: 'attribute vec4 aCol; attribute vec2 aSiz; uniform float uView; varying vec4 c; varying float r; void main(){ c = aCol; r = aSiz.y; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(aSiz.x * uView / -p.z, 420.); }',
    fragmentShader: `uniform sampler2D uGrain; varying vec4 c; varying float r;
      void main(){ vec2 p = gl_PointCoord - .5; float s = sin(r * 6.3), k = cos(r * 6.3); vec2 q = mat2(k, s, -s, k) * p;
        float n = texture2D(uGrain, q * .38 + r).r, d = length(p) * 2. + (n - .5) * ${fire ? '.7' : '.85'}, a = smoothstep(.95, ${fire ? '.05' : '.25'}, d) * c.a;
        if (a < .01) discard;
        gl_FragColor = vec4(${fire ? 'mix(c.rgb, vec3(1., .93, .7), smoothstep(.45, .0, d)) * a, a' : 'c.rgb * (.72 + .5 * n - p.y * .55 - p.x * .2), a'}); }`,
  });
  const mesh = new THREE.Points(g, m), list = [];
  mesh.frustumCulled = false; mesh.renderOrder = fire ? 4 : 3;
  return {
    mesh, list,
    add(p) { if (list.length < max) { p.max = p.life; p.rot = Math.random(); list.push(p); } },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) { list[i] = list[list.length - 1]; list.pop(); continue; }
        const drag = Math.exp(-1.6 * dt);
        p.vx *= drag; p.vz *= drag; p.vy += p.g * dt;
        p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; p.size += p.grow * dt;
      }
      list.forEach((p, i) => {
        const k = p.life / p.max, c = srgb(p.color);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2]; col[i * 4 + 3] = p.alpha * Math.min(1, k * 1.6) * Math.min(1, (1 - k) * 12 + 0.25);
        siz[i * 2] = p.size * 2; siz[i * 2 + 1] = p.rot;
      });
      g.setDrawRange(0, list.length);
      for (const k of ['position', 'aCol', 'aSiz']) g.attributes[k].needsUpdate = true;
    },
  };
}

// Marcas pegadas al suelo: 0 quemadura, 1 huella de orugas
function decals(max) {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), info = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  g.setAttribute('aInfo', info);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uGrain: { value: grain } },
    vertexShader: 'attribute vec2 aInfo; varying vec2 v; varying vec2 w; varying vec2 u; void main(){ v = aInfo; u = uv; vec4 p = instanceMatrix * vec4(position, 1.); w = p.xz; gl_Position = projectionMatrix * modelViewMatrix * p; }',
    fragmentShader: `uniform sampler2D uGrain; varying vec2 v; varying vec2 w; varying vec2 u;
      void main(){ float n = texture2D(uGrain, w * .4).r, a; vec2 p = u - .5;
        if (v.y < .5) a = smoothstep(1.05, .15, length(p) * 2. + (n - .5) * .9) * .85;
        else { float s = abs(abs(p.x) - .36); a = smoothstep(.13, .09, s) * (.45 + .55 * step(.4, fract(u.y * 5.))) * (.5 + n * .5) * .5; }
        a *= v.x; if (a < .01) discard;
        gl_FragColor = vec4(mix(vec3(.05, .043, .035), vec3(.13, .1, .065), v.y), a); }`,
  });
  const mesh = new THREE.InstancedMesh(g, m, max), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), life = new Float32Array(max), full = new Float32Array(max);
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.count = max;
  const hide = () => { life.fill(0); for (let i = 0; i < max; i++) { info.setXY(i, 0, 0); mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); } info.needsUpdate = mesh.instanceMatrix.needsUpdate = true; };
  hide();
  let next = 0;
  return {
    mesh, clear: hide,
    add(x, z, w, l, dir, kind, sec) {
      const i = next++ % max;
      mesh.setMatrixAt(i, M.compose(P.set(x, 0.03, z), Q.setFromAxisAngle(UP, dir), Z.set(w, 1, l)));
      life[i] = full[i] = sec; info.setXY(i, 1, kind);
      mesh.instanceMatrix.needsUpdate = info.needsUpdate = true;
    },
    step(dt) { for (let i = 0; i < max; i++) if (life[i] > 0) { life[i] -= dt; info.setX(i, Math.max(0, Math.min(1, (life[i] / full[i]) * 2))); } info.needsUpdate = true; },
  };
}

const smokes = cloud(420, false), fires = cloud(260, true), burns = decals(70), trails = decals(420);
export const group = new THREE.Group();
group.add(burns.mesh, trails.mesh, smokes.mesh, fires.mesh);
const base = { vx: 0, vy: 0, vz: 0, g: 0, grow: 0, alpha: 1 };
export const smoke = (x, y, z, color, size, life, o) => smokes.add({ ...base, alpha: 0.6, x, y, z, color, size, life, ...o });
export const fire = (x, y, z, color, size, life, o) => fires.add({ ...base, x, y, z, color, size, life, ...o });
export const scorch = (x, z, r) => burns.add(x, z, r * 2, r * 2, Math.random() * 6, 0, 70);
export const tread = (x, z, w, l, dir) => trails.add(x, z, w, l, dir, 1, 16);
export function step(dt) { smokes.step(dt); fires.step(dt); burns.step(dt); trails.step(dt); }
export function clear() { smokes.list.length = fires.list.length = 0; burns.clear(); trails.clear(); }
