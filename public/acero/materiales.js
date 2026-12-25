// Texturas y materiales calculados al cargar: suelo, agua, metal gastado y cielo.
import * as THREE from 'three';
import { N, BASES, terrain, oreStart, WATER, ROCK, TREE } from './reglas.js';

const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
// Ruido que se repite sin costura cada `p` celdas
function noise(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), w = (n) => ((n % p) + p) % p;
  const q = (i, j) => hash(w(xi + i), w(yi + j), s);
  return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b;
}
function fbm(u, v, p, oct, s) { let n = 0, k = 0.5, t = 0; for (let i = 0; i < oct; i++) { n += k * noise(u * p, v * p, p, s + i); t += k; k *= 0.55; p *= 2; } return n / t; }
function data(S, fn, repeat = true) {
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = fn(x, y); for (let k = 0; k < 4; k++) d[(y * S + x) * 4 + k] = Math.max(0, Math.min(255, c[k] * 255)); }
  const t = new THREE.DataTexture(d, S, S);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = repeat ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = repeat; t.anisotropy = repeat ? 4 : 1; t.needsUpdate = true;
  return t;
}

// r: grano general, g: grano fino, b: manchas grandes, a: altura
const S = 256, H = new Float32Array(S * S);
export const grain = data(S, (x, y) => {
  const u = x / S, v = y / S, r = fbm(u, v, 8, 5, 1), g = fbm(u, v, 32, 3, 9), b = fbm(u, v, 4, 3, 20);
  H[y * S + x] = r * 0.6 + g * 0.55;
  return [(r - 0.5) * 1.9 + 0.5, (g - 0.5) * 1.7 + 0.5, (b - 0.5) * 2 + 0.5, 1];
});
const bumps = data(S, (x, y) => {
  const at = (i, j) => H[((y + j + S) % S) * S + ((x + i + S) % S)], dx = (at(-1, 0) - at(1, 0)) * 3.2, dy = (at(0, -1) - at(0, 1)) * 3.2, l = Math.hypot(dx, dy, 1);
  return [dx / l / 2 + 0.5, dy / l / 2 + 0.5, 1 / l / 2 + 0.5, 1];
});

// Qué hay en cada zona. r: tierra, g: roca, b: arena de orilla, a: tierra con mineral
export const dirt = new Float32Array(N * N);
const near = (x, y, r, test) => { let best = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < N && b < N && test(b * N + a)) best = Math.max(best, 1 - Math.hypot(i, j) / r); } return best; };
const zones = data(N, (x, y0) => {
  const y = N - 1 - y0, i = y * N + x, base = Math.min(...BASES.map(([a, b]) => Math.hypot(a - x, b - y)));
  const d = Math.min(1, Math.max(0, fbm(x / N, y / N, 7, 3, 40) * 1.9 - 0.62) + Math.max(0, 0.75 - base / 9));
  dirt[i] = d;
  return [d, near(x, y, 2.2, (k) => terrain[k] === ROCK) * 1.1, near(x, y, 2.7, (k) => terrain[k] === WATER) * 1.2, near(x, y, 2.1, (k) => oreStart[k] > 0)];
}, false);
const wet = data(N, (x, y0) => { const w = terrain[(N - 1 - y0) * N + x] === WATER ? 1 : 0; return [w, near(x, N - 1 - y0, 3, (k) => terrain[k] !== WATER), 0, 1]; }, false);

export const time = { value: 0 };

const normal = bumps.clone();
normal.repeat.set(N / 5, N / 5); normal.needsUpdate = true;
export const groundMat = new THREE.MeshStandardMaterial({ roughness: 0.96, normalMap: normal, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 0.5 });
groundMat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { uZones: { value: zones }, uGrain: { value: grain } });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D uZones; uniform sampler2D uGrain;').replace('#include <color_fragment>', `
    vec4 z = texture2D(uZones, vG);
    vec3 n1 = texture2D(uGrain, vG * ${(N / 5).toFixed(2)}).rgb, n2 = texture2D(uGrain, vG.yx * ${(N / 17).toFixed(2)} + .37).rgb;
    float k = (n1.r - .5) * .75 + (n2.g - .5) * .5, tone = clamp(n1.g * .55 + n2.r * .45, 0., 1.);
    vec3 c = mix(vec3(.052, .066, .018), vec3(.175, .178, .062), tone) * (.75 + .5 * n2.b);
    c = mix(c, mix(vec3(.105, .068, .036), vec3(.29, .205, .118), tone), smoothstep(.36, .62, z.r + k));
    c = mix(c, mix(vec3(.12, .062, .022), vec3(.31, .185, .075), tone), smoothstep(.3, .6, z.a + k * .8));
    c = mix(c, mix(vec3(.10, .095, .082), vec3(.27, .25, .21), n1.g), smoothstep(.34, .6, z.g + k * .7));
    c = mix(c, mix(vec3(.24, .18, .10), vec3(.42, .335, .205), tone), smoothstep(.42, .62, z.b + k * .35));
    diffuseColor.rgb = c;`);
};

const ripple = bumps.clone();
ripple.repeat.set(N / 6, N / 6); ripple.needsUpdate = true;
export const waterMat = new THREE.MeshStandardMaterial({ color: '#0f3a44', roughness: 0.07, metalness: 0.15, normalMap: ripple, normalScale: new THREE.Vector2(0.32, 0.32), envMapIntensity: 1.6 });
waterMat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, { uWet: { value: wet }, uGrain: { value: grain }, uTime: time });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D uWet; uniform sampler2D uGrain; uniform float uTime;').replace('#include <color_fragment>', `
    float g = texture2D(uGrain, vG * 9.).r, w = texture2D(uWet, vG).r + (g - .5) * .3, edge = w - .5;
    if (edge < 0.) discard;
    float foam = smoothstep(.09, .0, edge + .03 * sin(uTime * 1.6 + g * 14.)) * (.4 + .6 * texture2D(uGrain, vG * 40. + uTime * .01).g);
    diffuseColor.rgb = mix(mix(vec3(.07, .15, .13), diffuseColor.rgb, smoothstep(0., .3, edge)), vec3(.5, .55, .52), foam * .7);`);
};
export function flow(t) { time.value = t; ripple.offset.set(t * 0.018, t * 0.011); }

// Pintura, óxido y polvo sobre los modelos. `camo`: manchas de camuflaje.
function worn(camo) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: camo ? 0.32 : 0.06, side: camo ? THREE.FrontSide : THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGrain = { value: grain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN; uniform sampler2D uGrain; float gWear;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 an = abs(vN); vec2 q = an.y > .6 ? vP.xz : an.x > an.z ? vP.zy : vP.xy;
      vec3 g1 = texture2D(uGrain, q * ${camo ? '.9' : '.45'}).rgb, g2 = texture2D(uGrain, q * ${camo ? '2.6' : '1.7'} + .3).rgb;
      gWear = g2.g;
      ${camo ? 'diffuseColor.rgb *= mix(1.12, .6, smoothstep(.5, .56, texture2D(uGrain, q * .75 + .11).b));' : 'diffuseColor.rgb *= mix(1., .72, smoothstep(.45, .8, g1.b) * step(.12, vP.y));'}
      diffuseColor.rgb *= .66 + .62 * mix(g1.r, g2.g, .5);
      // Barro y polvo en la parte baja, chorreado irregular
      float mud = smoothstep(${camo ? '.3' : '.45'}, 0., vP.y + (g2.r - .5) * .35);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.15, .105, .06) * (.6 + .8 * g2.g), mud * ${camo ? '.62' : '.45'});`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (.65 + .75 * gWear), .2, 1.);');
  };
  m.customProgramCacheKey = () => (camo ? 'camo' : 'obra');
  return m;
}
export const unitMat = worn(true), solid = worn(false);

// Cielo de tarde: ilumina y se refleja en el metal y el agua
export function sky(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float h = n.y;
      vec3 c = h > 0. ? mix(vec3(1.05, .86, .62), vec3(.22, .38, .66), smoothstep(0., .55, h)) : mix(vec3(.42, .34, .23), vec3(.12, .1, .06), smoothstep(0., -.4, h));
      c += vec3(9., 7., 4.6) * pow(max(dot(n, normalize(vec3(-.45, .84, -.29))), 0.), 220.) + vec3(.6, .42, .22) * pow(max(dot(n, normalize(vec3(-.45, .84, -.29))), 0.), 8.);
      gl_FragColor = vec4(c, 1.); }` })));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.01).texture;
  p.dispose();
  return t;
}

// Matas de pasto que se mueven con el viento
export const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 });
grassMat.onBeforeCompile = (s) => {
  s.uniforms.uTime = time;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5; transformed.xz += position.y * .35 * vec2(sin(uTime * 1.7 + ph), cos(uTime * 1.3 + ph));');
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);');
};
export const freeGrass = (i) => !terrain[i] && !oreStart[i] && dirt[i] < 0.42;
export { TREE, ROCK };
