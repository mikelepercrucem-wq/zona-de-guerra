// Conexión, controles, panel de construcción y sonido.
import { N, COLORS, PAINT, MODES, BUILDS, UNITS, terrain, WATER, ROCK, TREE, teamOf, missing, queueOf, canBuild } from './reglas.js';
import * as mesa from './escena.js';
import { serverUrl } from '../servidor.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('acero-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('acero-' + k, v); } catch {} },
};
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
let key;
try { key = sessionStorage.getItem('acero-key'); if (!key) sessionStorage.setItem('acero-key', (key = newKey())); } catch { key = newKey(); }

let ws = null, L = null, S = null, room = null, retry = 0, linkFor = '', tipo = 'todos', nivel = 1;
let tab = 'e', placing = null, mode = '', pics = null, picsFor = -1, started = false;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const say = (t) => { $('mensaje').textContent = t; };
const me = () => L?.you ?? 0;
const ally = (s) => teamOf(L.mode, s) === teamOf(L.mode, me());
const myBuilds = () => [...mesa.builds.values()].filter((b) => b.s === me());
const owned = () => new Set(myBuilds().map((b) => b.type));

// ---------- Sonido ----------

let ac = null, noise = null, muted = store.get('mudo') === '1';
const lastAt = {};
function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!ac && AC) {
    ac = new AC();
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac?.state === 'suspended') ac.resume();
}
function env(vol, dur, delay) {
  const g = ac.createGain(), t = ac.currentTime + delay;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); g.connect(ac.destination);
  return [g, t];
}
function hit(vol, dur, freq, type = 'lowpass', delay = 0) {
  if (!ac || muted || vol < 0.01) return;
  const [g, t] = env(vol, dur, delay), s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.4), t + dur);
  s.connect(f).connect(g); s.start(t, Math.random() * 0.4, dur);
}
function tone(vol, dur, a, b = a, type = 'square', delay = 0) {
  if (!ac || muted || vol < 0.005) return;
  const [g, t] = env(vol, dur, delay), o = ac.createOscillator();
  o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur); o.connect(g); o.start(t); o.stop(t + dur);
}
// Más bajo cuanto más lejos de la cámara, y sin repetir el mismo sonido a la vez.
function near(kind, x, z, gap) {
  const now = performance.now();
  if (now - (lastAt[kind] || 0) < gap) return 0;
  const v = Math.max(0, 1 - Math.hypot(x - mesa.view.x, z - mesa.view.z) / (mesa.view.dist * 1.1));
  if (v > 0) lastAt[kind] = now;
  return v;
}
const sound = {
  bala: (v) => hit(0.3 * v, 0.06, 2600, 'bandpass'),
  cohete: (v) => { hit(0.4 * v, 0.4, 1500, 'bandpass'); },
  canon: (v) => { hit(0.8 * v, 0.22, 700); tone(0.15 * v, 0.12, 140, 50, 'triangle'); },
  obus: (v) => { hit(1 * v, 0.45, 420); tone(0.2 * v, 0.2, 100, 35, 'triangle'); },
  boom: (v, k) => { hit(1.3 * v, 0.35 + k * 0.35, 900 / k); tone(0.4 * v, 0.3 + k * 0.2, 90, 28, 'sine'); },
  toque: () => tone(0.05, 0.05, 900, 700),
  orden: () => { tone(0.05, 0.05, 620); tone(0.05, 0.07, 830, 830, 'square', 0.06); },
  no: () => tone(0.07, 0.16, 190, 130),
  listo: () => { tone(0.09, 0.1, 520, 520, 'triangle'); tone(0.09, 0.2, 780, 780, 'triangle', 0.11); },
  alarma: () => { for (let i = 0; i < 3; i++) tone(0.09, 0.2, 700, 480, 'sawtooth', i * 0.26); },
  sirena: () => { for (let i = 0; i < 3; i++) { tone(0.1, 0.6, 330, 700, 'sawtooth', i * 1.1); tone(0.1, 0.5, 700, 330, 'sawtooth', i * 1.1 + 0.55); } },
  gana: () => [392, 523, 659, 784].forEach((f, i) => tone(0.12, 0.35, f, f, 'triangle', i * 0.14)),
};
// Voz del celular, si la tiene
let spoke = 0;
function speak(text) {
  if (muted || !('speechSynthesis' in window) || performance.now() - spoke < 2500) return;
  spoke = performance.now();
  try { const u = new SpeechSynthesisUtterance(text); u.lang = 'es-MX'; u.rate = 1.1; u.volume = 0.8; speechSynthesis.speak(u); } catch {}
}

let noticeT = 0;
function notice(text, bad = false, ms = 2600) {
  const n = $('aviso');
  n.textContent = text; n.classList.toggle('mal', bad); n.classList.add('ver');
  clearTimeout(noticeT);
  noticeT = setTimeout(() => n.classList.remove('ver'), ms);
}

// ---------- Conexión ----------

function connect(join, since = Date.now()) {
  clearTimeout(retry);
  if (ws) { ws.onclose = null; ws.close(); }
  if (Date.now() - since < 4000) say('Conectando…');
  const sock = (ws = new WebSocket(serverUrl().replace(/^http/, 'ws') + '/acero'));
  sock.onopen = () => send({ t: 'join', name: $('nombre').value, key, tipo, nivel, ...join });
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 's') snapshot(m); else if (m.t === 'l') lobby(m); else if (m.t === 'error') { leave(); say(m.msg); }
  };
  sock.onclose = () => {
    if (sock !== ws) return;
    ws = null;
    if (room) { $('corte').hidden = false; retry = setTimeout(() => connect({ mode: 'code', code: room }), 1500); } else if (navigator.onLine && Date.now() - since < 100_000 && serverUrl().startsWith('https:')) {
      say('El servidor está despertando. Puede tardar un minuto…');
      retry = setTimeout(() => connect(join, since), 3000);
    } else say('No se pudo conectar. Revisa tu conexión.');
  };
}
function leave() {
  clearTimeout(retry);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  room = L = S = null; started = false;
  setPlacing(null); setMode(''); mesa.selected.clear(); mesa.clearAll();
  history.replaceState(null, '', location.pathname);
  $('juego').hidden = $('lado').hidden = $('sala').hidden = $('corte').hidden = true;
  $('menu').hidden = false;
  say('');
  scenery();
}
async function loadLink(code) {
  if (linkFor === code) return;
  linkFor = code;
  try {
    const r = await (await fetch(`${serverUrl()}/enlace?juego=acero&sala=${code}`)).json();
    $('qr').src = r.qr; $('copiar').dataset.link = r.link;
  } catch { linkFor = ''; }
}

function lobby(m) {
  const before = L;
  L = m; L.at = performance.now();
  if (room !== m.code) { room = m.code; history.replaceState(null, '', '?sala=' + m.code); loadLink(m.code); say(''); $('menu').hidden = true; }
  $('corte').hidden = true;
  mesa.stats.you = m.you;
  if (picsFor !== m.you) { picsFor = m.you; pics = mesa.portraits(m.you, [...Object.keys(BUILDS), ...Object.keys(UNITS)]); mesa.setSeat(m.you); shopKey = ''; }
  if (m.phase === 'play' && before?.phase !== 'play') { $('sala').hidden = true; started = false; }
  if (m.phase === 'end' && before?.phase !== 'end') {
    const won = m.winner === teamOf(m.mode, m.you);
    if (before) { won ? sound.gana() : sound.no(); speak(won ? 'Misión cumplida' : 'Misión fallida'); }
    setPlacing(null); setMode(''); mesa.setFog(false);
    setTimeout(() => { if (L?.phase === 'end') openRoom(); }, before ? 2200 : 0);
  } else if (m.phase === 'lobby' || !$('sala').hidden) openRoom();
}

function openRoom() {
  const wait = L.phase === 'lobby', end = L.phase === 'end', host = L.host === L.you, won = L.winner === teamOf(L.mode, L.you);
  $('sala').hidden = false;
  $('sala-titulo').textContent = end ? (won ? '¡Victoria!' : 'Derrota') : wait ? (L.isPublic ? 'Partida en línea' : 'Sala de amigos') : 'Partida';
  $('sala-codigo').textContent = L.code;
  $('invitar').hidden = end;
  $('lista').replaceChildren(...MODES[L.mode].seats.slice().sort().map((s) => {
    const p = L.seats[s], li = document.createElement('li'), small = document.createElement('small');
    li.style.setProperty('--c', `var(--j${s})`);
    li.append((p ? p.name + (s === L.you ? ' (tú)' : '') : 'Libre') + (L.mode === 'equipos' ? ` · Equipo ${teamOf(L.mode, s) + 1}` : ''));
    if (!p && wait) { const b = document.createElement('button'); b.textContent = 'Pasar aquí'; b.onclick = () => send({ t: 'lugar', i: s }); li.append(b); return li; }
    small.textContent = !p ? 'bot' : wait ? COLORS[s] : [p.bot ? 'bot' : !p.on ? 'desconectado' : '', p.alive ? '' : 'derrotado', end && p.stats ? `${p.stats.killed} bajas` : ''].filter(Boolean).join(' · ');
    li.append(small);
    return li;
  }));
  $('sala-nota').textContent = wait && !L.isPublic ? (host ? 'Comparte el código y empieza cuando estén listos. Los lugares libres serán bots.' : 'Esperando a que el anfitrión empiece.') : '';
  $('empezar').hidden = !(host && (end || (wait && !L.isPublic)));
  $('empezar').textContent = end ? 'Jugar otra vez' : 'Empezar';
  $('seguir').hidden = wait || end;
  $('sonido').textContent = muted ? 'Activar sonido' : 'Silenciar';
}
setInterval(() => { if (L?.phase === 'lobby' && L.isPublic) $('sala-nota').textContent = `Buscando jugadores. Empieza en ${Math.max(0, Math.ceil((L.at + L.left - performance.now()) / 1000))} s; los lugares libres serán bots.`; }, 250);

// ---------- Estado de la partida ----------

const WHAT = {
  ataque: ([, x, y]) => { notice('¡Nos atacan!', true); sound.alarma(); speak('Nos están atacando'); alarm = { x, y, t: performance.now() }; navigator.vibrate?.(120); },
  listo: ([, k]) => { notice(`${BUILDS[k].name}: listo para colocar`); sound.listo(); speak('Construcción completa'); if (tab !== 'e') drawTabs(); },
  unidad: () => { sound.listo(); },
  dinero: () => { notice('No tienes suficiente dinero', true); sound.no(); },
  lleno: () => { notice('Llegaste al máximo de 40 tropas', true); sound.no(); },
  perdido: ([, k]) => { notice(`¡Capturaron tu ${BUILDS[k].name.toLowerCase()}!`, true); sound.alarma(); },
  capturado: ([, k]) => { notice(`Capturaste: ${BUILDS[k].name.toLowerCase()}`); sound.listo(); speak('Edificio capturado'); },
  misilListo: () => { notice('El misil está listo'); sound.listo(); speak('Misil listo'); },
  misil: ([, a, b, c, d, s]) => { mesa.launch(a, b, c, d); sound.sirena(); notice(s === me() ? 'Misil en camino' : '¡Misil enemigo en camino!', s !== me(), 4500); speak('Alerta. Misil lanzado'); },
  cae: ([, s]) => { notice(s === me() ? 'Perdiste todos tus edificios' : `${L.seats[s]?.name} fue derrotado`, s === me(), 4000); },
  f: ([, k, id, a, b, c, d]) => { mesa.shoot(k, id, a, b, c, d); sound[k](near(k, a, b, k === 'bala' ? 70 : 45)); },
  x: ([, x, y, k]) => { mesa.explosion(x, y, k); if (k > 1) sound.boom(near('x', x, y, 60), k); },
  b: ([, x, y, k]) => { mesa.explosion(x, y, k === 2 ? 4 : 2); sound.boom(k === 2 ? 1 : near('x', x, y, 60), k === 2 ? 3 : 1.5); },
  vende: ([, x, y]) => mesa.explosion(x, y, 2),
};
let alarm = null, lowPower = false;

function snapshot(m) {
  if (!L) return;
  const first = !started;
  if (m.ore) { mesa.clearAll(); mesa.setFog(true); m.fresh = true; for (let i = 0; i < N * N; i++) { mesa.ore[i] = +m.ore[i]; mesa.seen[i] = +m.seen[i]; } mesa.drawOre(); }
  if (m.o) { for (const [i, v] of m.o) mesa.ore[i] = v; mesa.drawOre(); }
  S = m;
  mesa.sync(m, ally);
  for (const id of mesa.selected) if (!mesa.units.has(id) && !(mesa.builds.get(id)?.s === me())) mesa.selected.delete(id);
  if (first) {
    started = true;
    $('juego').hidden = $('lado').hidden = false;
    mesa.selected.clear(); setMode('');
    requestAnimationFrame(goHome);
  }
  if (!document.hidden) for (const e of m.ev) WHAT[e[0]]?.(e);
  const low = m.p[0] < m.p[1];
  if (low && !lowPower) { notice('Energía baja: construye otra central', true, 3500); speak('Energía baja'); sound.no(); }
  lowPower = low;
  drawPanel();
  drawSelection();
  if (placing) showGhost();
}
function goHome() { const b = myBuilds().find((q) => q.type === 'base') || myBuilds()[0]; if (b) { mesa.view.dist = 21; mesa.center(b.cx, b.cy + 1); } }

// ---------- Panel ----------

let shopKey = '';
const CATALOG = { e: Object.keys(BUILDS).filter((k) => k !== 'base'), i: Object.keys(UNITS).filter((k) => UNITS[k].de === 'cuartel'), v: Object.keys(UNITS).filter((k) => UNITS[k].de === 'fabrica') };
const info = (k) => BUILDS[k] || UNITS[k];
const cards = new Map();

function drawTabs() {
  const own = owned();
  document.querySelectorAll('#pestanas button').forEach((b) => {
    const k = b.dataset.k, q = S?.q['eiv'.indexOf(k)];
    b.setAttribute('aria-pressed', k === tab);
    b.classList.toggle('hay', k !== tab && !!(q?.[2] || (k !== 'e' && q?.[0].length)));
    b.style.opacity = k === 'e' || own.has(k === 'i' ? 'cuartel' : 'fabrica') ? 1 : 0.6;
  });
}
function drawPanel() {
  $('dinero').textContent = '$' + S.d;
  const [made, used] = S.p;
  $('luz').classList.toggle('baja', made < used);
  $('luz').firstElementChild.style.transform = `scaleX(${made ? Math.min(1, used / made) : 1})`;
  $('luz').lastElementChild.textContent = `Energía ${used}/${made}`;
  drawTabs();
  if (shopKey !== tab + me()) {
    shopKey = tab + me();
    cards.clear();
    $('tienda').replaceChildren(...CATALOG[tab].map((k) => {
      const d = document.createElement('div'), b = document.createElement('button'), x = document.createElement('button');
      d.className = 'cosa';
      b.innerHTML = `<img alt="" src="${pics[k]}"><u></u><em>${info(k).name}<b>$${info(k).cost}</b></em><strong></strong>`;
      b.title = info(k).text || '';
      x.className = 'fuera'; x.textContent = '×'; x.setAttribute('aria-label', `Cancelar ${info(k).name}`);
      b.onclick = () => tapCard(k);
      x.onclick = () => { send({ t: 'cancelar', k }); sound.no(); if (placing === k) setPlacing(null); };
      d.append(b, x);
      cards.set(k, { d, x, u: b.querySelector('u'), n: b.querySelector('strong') });
      return d;
    }));
    $('tienda').scrollTop = 0;
  }
  const own = owned(), [list, pct, ready] = S.q['eiv'.indexOf(tab)];
  for (const [k, c] of cards) {
    const count = list.filter((q) => q === k).length, first = list[0] === k, lock = missing(k, own).length > 0 || (BUILDS[k]?.unico && own.has(k));
    c.d.className = `cosa${lock && !count ? ' no' : ''}${!count && S.d < info(k).cost ? ' caro' : ''}${first && ready ? ' listo' : ''}`;
    c.x.hidden = !count;
    c.u.style.transform = `scaleY(${count ? (first ? 1 - pct / 100 : 1) : 0})`;
    c.n.textContent = first && ready ? 'LISTO' : count ? (first ? pct + '%' : '') + (count > 1 ? ` ×${count}` : first ? '' : 'espera') : '';
  }
  $('misil').hidden = S.s < 0;
  $('misil').textContent = S.s >= 100 ? (mode === 'misil' ? 'Toca el objetivo' : 'Lanzar misil') : `Misil ${S.s}%`;
  $('misil').style.opacity = S.s >= 100 ? 1 : 0.6;
  $('misil').setAttribute('aria-pressed', mode === 'misil');
  // Guía para la primera partida: siguiente edificio importante
  const step = !own.size ? '' : !own.has('energia') ? 'energia' : !own.has('refineria') ? 'refineria' : !own.has('cuartel') ? 'cuartel' : !own.has('fabrica') ? 'fabrica' : '';
  const q = S.q[0], text = !step ? '' : q[2] ? `Toca ${BUILDS[q[0][0]].name} (LISTO) y elige dónde ponerla` : q[0].length ? '' : `Siguiente paso: construye ${BUILDS[step].name}`;
  $('guia').hidden = !text || !!placing || L.phase !== 'play';
  $('guia').textContent = text;
}
function tapCard(k) {
  unlock();
  const own = owned(), miss = missing(k, own), [list, , ready] = S.q['eiv'.indexOf(queueOf(k))];
  if (BUILDS[k] && ready && list[0] === k) { sound.toque(); return setPlacing(k); }
  if (miss.length) { sound.no(); return notice(`Necesitas: ${miss.map((q) => BUILDS[q].name).join(' y ')}`, true); }
  if (BUILDS[k]?.unico && own.has(k)) { sound.no(); return notice('Solo puedes tener uno', true); }
  if (BUILDS[k] && list.length) { sound.no(); return notice(ready ? `Primero coloca: ${BUILDS[list[0]].name}` : 'Ya hay un edificio en construcción', true); }
  if (S.d < info(k).cost) return WHAT.dinero();
  send({ t: 'crear', k });
  sound.toque();
  if (!list.includes(k)) notice(`${info(k).name}: ${info(k).text}`);
}
document.querySelectorAll('#pestanas button').forEach((b) => { b.onclick = () => { tab = b.dataset.k; sound.toque(); if (S) drawPanel(); }; });

// ---------- Colocar edificios ----------

let spot = [0, 0], spotOk = false;
function setPlacing(k) {
  placing = k;
  $('colocar').hidden = !k;
  $('acciones').hidden = !!k;
  if (!k) { mesa.setGhost(null); if (S) { drawPanel(); drawSelection(); } return; }
  setMode('');
  mesa.selected.clear();
  const d = BUILDS[k], x0 = Math.round(mesa.view.x - d.w / 2), y0 = Math.round(mesa.view.z - d.h / 2);
  // Propone el sitio válido más cercano al centro de la pantalla
  let best = null, top = Infinity;
  const list = plan();
  for (let y = y0 - 12; y <= y0 + 12; y++) for (let x = x0 - 12; x <= x0 + 12; x++) { const s = Math.hypot(x - x0, y - y0); if (s < top && canBuild(k, x, y, list, mesa.ore)) { top = s; best = [x, y]; } }
  spot = best || [x0, y0];
  $('colocar-texto').textContent = `${BUILDS[k].name}: toca o arrastra para elegir el lugar`;
  showGhost();
  drawSelection();
}
const plan = () => [...mesa.builds.values()].map((b) => ({ type: b.type, x: b.x, y: b.y, mine: b.s === me() }));
function showGhost() { spotOk = canBuild(placing, spot[0], spot[1], plan(), mesa.ore); mesa.setGhost(placing, spot[0], spot[1], spotOk); $('c-si').disabled = !spotOk; }
function moveGhost(px, py) {
  const g = mesa.ground(px, py), d = BUILDS[placing];
  if (g) { spot = [Math.round(g[0] - d.w / 2), Math.round(g[1] - d.h / 2)]; showGhost(); }
}
$('c-si').onclick = () => { if (!spotOk) return; send({ t: 'poner', x: spot[0], y: spot[1] }); sound.canon(0.5); setPlacing(null); };
$('c-no').onclick = () => setPlacing(null);

// ---------- Selección y órdenes ----------

const mineSel = () => [...mesa.selected].map((i) => mesa.units.get(i)).filter((u) => u && u.s === me());
function setMode(m) {
  mode = m;
  $('a-caja').setAttribute('aria-pressed', m === 'caja');
  $('a-ataque').setAttribute('aria-pressed', m === 'ataque');
  if (S && !$('lado').hidden) drawPanel();
}
function select(list) { mesa.selected.clear(); for (const u of list) mesa.selected.add(u.id); if (mode === 'ataque') setMode(''); drawSelection(); }
let rallies = {};
function drawSelection() {
  const list = mineSel(), b = [...mesa.selected].map((i) => mesa.builds.get(i)).find(Boolean);
  $('a-ataque').hidden = !list.some((u) => UNITS[u.type].arma);
  $('a-parar').hidden = !list.length;
  $('a-quitar').hidden = !list.length && !b;
  $('ficha').hidden = !!placing || (!b && !list.length);
  $('ficha-botones').hidden = !b;
  mesa.stats.rally = b ? rallies[b.id] : null;
  if (b) {
    $('ficha-nombre').textContent = BUILDS[b.type].name;
    $('ficha-texto').textContent = `Resistencia ${b.hp}%` + (['cuartel', 'fabrica'].includes(b.type) ? '. Toca el suelo para fijar dónde salen las tropas' : '');
    $('f-reparar').textContent = b.fix ? 'Detener' : 'Reparar';
    $('f-reparar').hidden = b.hp >= 100;
  } else if (list.length) {
    const n = {};
    for (const u of list) n[u.type] = (n[u.type] || 0) + 1;
    $('ficha-nombre').textContent = list.length === 1 ? UNITS[list[0].type].name : `${list.length} tropas`;
    $('ficha-texto').textContent = list.length === 1 ? UNITS[list[0].type].text : Object.entries(n).map(([k, v]) => `${UNITS[k].name} ×${v}`).join(', ');
  }
}
$('f-reparar').onclick = () => { for (const id of mesa.selected) send({ t: 'reparar', id }); sound.toque(); };
let sellAt = 0;
$('f-vender').onclick = () => {
  if (performance.now() - sellAt > 2500) { sellAt = performance.now(); $('f-vender').textContent = '¿Seguro?'; setTimeout(() => { $('f-vender').textContent = 'Vender'; }, 2500); return; }
  sellAt = 0; $('f-vender').textContent = 'Vender';
  for (const id of mesa.selected) if (mesa.builds.has(id)) send({ t: 'vender', id });
  mesa.selected.clear(); drawSelection();
};
$('a-todos').onclick = () => { const l = [...mesa.units.values()].filter((u) => u.s === me() && UNITS[u.type].arma); select(l); l.length ? sound.orden() : notice('Todavía no tienes ejército', true); };
$('a-caja').onclick = () => setMode(mode === 'caja' ? '' : 'caja');
$('a-ataque').onclick = () => { setMode(mode === 'ataque' ? '' : 'ataque'); if (mode) notice('Toca hacia dónde avanzar peleando'); };
$('a-parar').onclick = () => { send({ t: 'orden', o: 'p', ids: mineSel().map((u) => u.id) }); sound.toque(); };
$('a-quitar').onclick = () => { select([]); sound.toque(); };
$('misil').onclick = () => { if (S.s < 100) return notice(`El misil se está preparando: ${S.s}%`); setMode(mode === 'misil' ? '' : 'misil'); if (mode) notice('Toca el objetivo en el mapa'); };

let lastTap = { t: 0, id: 0 };
function tap(px, py) {
  if (placing) return moveGhost(px, py);
  const g = mesa.ground(px, py);
  if (!g || g[0] < 0 || g[1] < 0 || g[0] >= N || g[1] >= N || !S || L.phase !== 'play') return;
  if (mode === 'misil') { send({ t: 'misil', x: g[0], y: g[1] }); setMode(''); return; }
  const list = mineSel(), ids = list.map((u) => u.id);
  if (mode === 'ataque' && ids.length) { send({ t: 'orden', o: 'g', ids, x: g[0], y: g[1] }); mesa.ping(g[0], g[1], '#ff5a48'); sound.orden(); setMode(''); return; }
  const foe = mesa.pickUnit(px, py, (u) => !ally(u.s)), own = mesa.pickUnit(px, py, (u) => u.s === me(), 28), build = mesa.pickBuild(px, py);
  const armed = list.some((u) => UNITS[u.type].arma), eng = list.some((u) => UNITS[u.type].captura);
  if (foe && armed) { send({ t: 'orden', o: 'a', ids, id: foe.id }); mesa.ping(foe.x, foe.y, '#ff5a48'); sound.orden(); return; }
  if (own) {
    const now = performance.now(), twice = lastTap.id === own.id && now - lastTap.t < 380;
    lastTap = { t: now, id: own.id };
    sound.toque();
    if (!twice) return select([own]);
    return select([...mesa.units.values()].filter((u) => { if (u.s !== me() || u.type !== own.type) return false; const [a, b] = mesa.toScreen(u.x, u.y); return a > 0 && b > 0 && a < mesa.view.w && b < mesa.view.h; }));
  }
  if (build && list.length) {
    const dock = build.type === 'refineria' && build.s === me() && list.some((u) => UNITS[u.type].carga);
    if ((!ally(build.s) && (armed || eng)) || (ally(build.s) && eng && build.hp < 100) || dock) { send({ t: 'orden', o: 'a', ids, id: build.id }); mesa.ping(build.cx, build.cy, ally(build.s) ? '#6be57c' : '#ff5a48'); sound.orden(); return; }
  }
  if (build?.s === me()) { sound.toque(); select([build]); return; }
  if (ids.length) { send({ t: 'orden', o: 'm', ids, x: g[0], y: g[1] }); mesa.ping(g[0], g[1], '#6be57c'); sound.orden(); return; }
  const from = [...mesa.selected].map((i) => mesa.builds.get(i)).find((b) => b && ['cuartel', 'fabrica'].includes(b.type));
  if (from && !build) { send({ t: 'punto', id: from.id, x: g[0], y: g[1] }); rallies[from.id] = g; mesa.ping(g[0], g[1], '#ffd23d'); sound.orden(); drawSelection(); return; }
  select([]);
}

// Dedos: arrastrar mueve el mapa, dos dedos acercan. Ratón: arrastrar marca.
const canvas = $('mapa'), fingers = new Map();
let start = null, box = null, pinch = 0;
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  unlock();
  if (!S) return;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  const [x, y] = at(e);
  fingers.set(e.pointerId, [x, y]);
  if (fingers.size === 1) { start = { x, y, drag: false, ghost: placing && onGhost(x, y), right: e.button > 0, mouse: e.pointerType === 'mouse' }; box = null; } else { if (start) start.drag = true; endBox(false); pinch = spread(); }
});
const onGhost = (x, y) => { const g = mesa.ground(x, y), d = BUILDS[placing]; return g && g[0] > spot[0] - 1 && g[0] < spot[0] + d.w + 1 && g[1] > spot[1] - 1 && g[1] < spot[1] + d.h + 1; };
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
canvas.addEventListener('pointermove', (e) => {
  const old = fingers.get(e.pointerId);
  if (!old || !start) return;
  const [x, y] = at(e);
  if (fingers.size >= 2) {
    fingers.set(e.pointerId, [x, y]);
    const s = spread();
    mesa.zoom(pinch / s); pinch = s;
    mesa.pan((x + old[0]) / 2 - (x - old[0]) / 2, (y + old[1]) / 2 - (y - old[1]) / 2, (x + old[0]) / 2, (y + old[1]) / 2);
    return;
  }
  if (!start.drag && Math.hypot(x - start.x, y - start.y) > 9) start.drag = true;
  if (start.drag) {
    if (placing && start.ghost) moveGhost(x, y);
    else if (!placing && !start.right && (mode === 'caja' || start.mouse)) { box = [Math.min(x, start.x), Math.min(y, start.y), Math.max(x, start.x), Math.max(y, start.y)]; const c = $('caja'); c.hidden = false; Object.assign(c.style, { left: box[0] + 'px', top: box[1] + 'px', width: box[2] - box[0] + 'px', height: box[3] - box[1] + 'px' }); } else mesa.pan(old[0], old[1], x, y);
  }
  fingers.set(e.pointerId, [x, y]);
});
function endBox(ok) {
  $('caja').hidden = true;
  if (ok && box) {
    const inBox = [...mesa.units.values()].filter((u) => { if (u.s !== me()) return false; const [a, b] = mesa.toScreen(u.x, u.y); return a >= box[0] && a <= box[2] && b >= box[1] && b <= box[3]; });
    const army = inBox.filter((u) => UNITS[u.type].arma);
    select(army.length ? army : inBox);
    if (inBox.length) sound.toque();
    if (mode === 'caja') setMode('');
  }
  box = null;
}
canvas.addEventListener('pointerup', (e) => {
  const p = fingers.get(e.pointerId);
  fingers.delete(e.pointerId);
  if (fingers.size) return;
  if (box) endBox(true); else if (p && start && !start.drag) { if (start.right) select([]); else tap(start.x, start.y); }
  start = null;
});
canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); endBox(false); start = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); mesa.zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
const keys = new Set();
addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' || !S) return; keys.add(e.key.toLowerCase()); if (e.key === 'Escape') { setPlacing(null); setMode(''); select([]); } if (e.key.toLowerCase() === 'g' && mineSel().length) setMode('ataque'); if (e.key.toLowerCase() === 'e') $('a-todos').click(); if (e.key === ' ') goHome(); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
setInterval(() => {
  if (!keys.size) return;
  const has = (...k) => k.some((q) => keys.has(q)), v = mesa.view.dist * 0.018;
  const x = (has('d', 'arrowright') - has('a', 'arrowleft')) * v, z = (has('s', 'arrowdown') - has('w', 'arrowup')) * v;
  if (x || z) mesa.center(mesa.view.x + x, mesa.view.z + z);
}, 16);

// ---------- Minimapa ----------

const mini = $('mini'), mg = mini.getContext('2d'), baseMap = document.createElement('canvas');
baseMap.width = baseMap.height = N;
const bg = baseMap.getContext('2d'), img = bg.createImageData(N, N);
const TINT = { 0: [92, 96, 58], [ROCK]: [118, 110, 96], [WATER]: [40, 92, 108], [TREE]: [44, 66, 36] };
setInterval(() => {
  if (!S || $('lado').hidden || document.hidden) return;
  for (let i = 0; i < N * N; i++) {
    const c = mesa.ore[i] ? [226, 158, 44] : TINT[terrain[i]], k = L.phase === 'end' || mesa.vis[i] ? 1 : mesa.seen[i] ? 0.55 : 0.0;
    img.data[i * 4] = c[0] * k; img.data[i * 4 + 1] = c[1] * k; img.data[i * 4 + 2] = c[2] * k; img.data[i * 4 + 3] = 255;
  }
  bg.putImageData(img, 0, 0);
  const s = mini.width / N;
  mg.imageSmoothingEnabled = false;
  mg.drawImage(baseMap, 0, 0, mini.width, mini.height);
  for (const b of mesa.builds.values()) { mg.fillStyle = PAINT[b.s]; mg.fillRect(b.x * s, b.y * s, BUILDS[b.type].w * s, BUILDS[b.type].h * s); mg.strokeStyle = '#fff8'; mg.strokeRect(b.x * s, b.y * s, BUILDS[b.type].w * s, BUILDS[b.type].h * s); }
  for (const u of mesa.units.values()) { mg.fillStyle = u.s === me() ? '#fff' : PAINT[u.s]; mg.fillRect(u.x * s - 2, u.y * s - 2, 4, 4); }
  if (alarm && performance.now() - alarm.t < 6000) { mg.strokeStyle = '#ff3b2a'; mg.lineWidth = 3; mg.beginPath(); mg.arc(alarm.x * s, alarm.y * s, 8 + ((performance.now() / 40) % 14), 0, 7); mg.stroke(); }
  mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath();
  mesa.corners().forEach(([x, y]) => mg.lineTo(x * s, y * s));
  mg.closePath(); mg.stroke();
}, 200);
const jump = (e) => { const r = mini.getBoundingClientRect(); mesa.center(((e.clientX - r.left) / r.width) * N, ((e.clientY - r.top) / r.height) * N); };
mini.addEventListener('pointerdown', (e) => {
  const r = mini.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * N, y = ((e.clientY - r.top) / r.height) * N;
  if (mode === 'ataque' && mineSel().length) { send({ t: 'orden', o: 'g', ids: mineSel().map((u) => u.id), x, y }); sound.orden(); setMode(''); return; }
  mini.setPointerCapture(e.pointerId); jump(e);
});
mini.addEventListener('pointermove', (e) => { if (e.buttons && mini.hasPointerCapture(e.pointerId)) jump(e); });
$('aviso').onclick = () => { if (alarm) mesa.center(alarm.x, alarm.y); };

// ---------- Menú ----------

function begin(join) { store.set('nombre', $('nombre').value.trim()); unlock(); document.activeElement?.blur(); connect(join); }
$('nombre').value = store.get('nombre') || '';
$('bots').onclick = () => begin({ mode: 'bots' });
$('linea').onclick = () => begin({ mode: 'quick' });
$('crear').onclick = () => begin({ mode: 'create' });
$('entrar').onsubmit = (e) => { e.preventDefault(); const code = $('codigo').value.trim().toUpperCase(); if (code.length !== 4) return say('El código tiene 4 letras.'); begin({ mode: 'code', code }); };
$('tipo').replaceChildren(...Object.entries(MODES).map(([k, d]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = k; b.innerHTML = `<b>${d.name}</b>${d.text}`; return b; }));
const choose = (id, v) => { store.set(id, v); document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', b.dataset.n === String(v))); };
document.querySelectorAll('#tipo button').forEach((b) => { b.onclick = () => { tipo = b.dataset.n; choose('tipo', tipo); }; });
document.querySelectorAll('#nivel button').forEach((b) => { b.onclick = () => { nivel = +b.dataset.n; choose('nivel', nivel); }; });
tipo = MODES[store.get('tipo')] ? store.get('tipo') : 'duelo'; nivel = store.get('nivel') === '2' ? 2 : 1;
choose('tipo', tipo); choose('nivel', nivel);

$('btn-menu').onclick = openRoom;
$('seguir').onclick = () => { $('sala').hidden = true; };
$('empezar').onclick = () => { send({ t: 'empezar' }); };
$('salir').onclick = $('corte-salir').onclick = leave;
$('sonido').onclick = () => { muted = !muted; store.set('mudo', muted ? '1' : '0'); $('sonido').textContent = muted ? 'Activar sonido' : 'Silenciar'; };
$('copiar').onclick = async () => {
  const link = $('copiar').dataset.link || location.href;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch {
    const t = document.createElement('textarea');
    t.value = link; document.body.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch {}
    t.remove();
  }
  $('copiar').textContent = ok ? 'Enlace copiado' : 'Comparte el código';
  setTimeout(() => { $('copiar').textContent = 'Copiar enlace'; }, 1800);
};
const invited = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
if (/^[A-Z]{4}$/.test(invited)) { $('codigo').value = invited; $('bots').textContent = `Entrar a la sala ${invited}`; $('bots').onclick = () => begin({ mode: 'code', code: invited }); }

// Una base de muestra detrás del menú
function scenery() {
  const b = [['base', 8, 8], ['energia', 12, 8], ['refineria', 12, 11], ['fabrica', 8, 12], ['radar', 5, 9], ['silo', 5, 12], ['torreta', 16, 13]], u = [['tanque', 13, 15], ['tanque', 14.5, 15.4], ['pesado', 12.6, 16.6], ['jeep', 16, 16], ['fusilero', 11, 16.6], ['bazuca', 11.6, 17]];
  mesa.setFog(false);
  mesa.sync({ fresh: true, b: b.map(([t, x, y], i) => [i + 1, t, 0, x, y, 100, 10, 0]), u: u.map(([t, x, y], i) => [i + 50, t, 0, x * 50, y * 50, 12, 14, 100, 0]) }, () => true);
  mesa.view.dist = 19; mesa.center(12, 13);
}
scenery();
window.__acero = { mesa, get S() { return S; }, get L() { return L; }, tap };
