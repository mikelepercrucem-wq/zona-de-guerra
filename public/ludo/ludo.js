import { COLORS, TRAPS, BASE, GOAL, cellOf, placeOf } from './reglas.js';
import * as mesa from './escena.js';
import { serverUrl } from '../servidor.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('ludo-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('ludo-' + k, v); } catch {} },
};
// Identifica este celular para recuperar el lugar tras un corte.
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
let key;
try { key = sessionStorage.getItem('ludo-key'); if (!key) sessionStorage.setItem('ludo-key', (key = newKey())); } catch { key = newKey(); }

let ws = null, st = null, room = null, retry = 0, tokens = 2, placing = null, deadline = 0, turnMs = 1, linkFor = '';

// ---------- Sonido ----------

let ac = null, noise = null, muted = store.get('mudo') === '1';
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
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  g.connect(ac.destination);
  return [g, t];
}
function thud(vol, dur, freq, type = 'bandpass', delay = 0) {
  if (!ac || muted || vol <= 0) return;
  const [g, t] = env(vol, dur, delay), s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = 2;
  s.connect(f).connect(g); s.start(t, Math.random() * 0.5, dur);
}
function tone(vol, dur, a, b = a, type = 'sine', delay = 0) {
  if (!ac || muted) return;
  const [g, t] = env(vol, dur, delay), o = ac.createOscillator();
  o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur);
  o.connect(g); o.start(t); o.stop(t + dur);
}
const sound = {
  dado: (v) => { thud(1.1 * v, 0.07, 1700); tone(0.25 * v, 0.06, 240, 120); },
  paso: () => { thud(0.55, 0.05, 1100); tone(0.12, 0.05, 420, 260); },
  come: () => { thud(0.9, 0.12, 700); tone(0.3, 0.3, 420, 90, 'triangle'); },
  bomba: () => { thud(1.5, 0.9, 260, 'lowpass'); tone(0.6, 0.5, 110, 30); },
  cepo: () => { thud(1.2, 0.05, 3200); tone(0.2, 0.35, 1900, 1500, 'triangle'); tone(0.12, 0.4, 2700, 2500, 'triangle'); },
  aceite: () => tone(0.25, 0.7, 900, 180),
  sube: () => { thud(0.9, 0.12, 300, 'lowpass'); for (let i = 0; i < 6; i++) thud(0.35, 0.04, 1500, 'bandpass', 0.08 + i * 0.09); },
  tambor: () => { for (let i = 0; i < 20; i++) thud(0.3 + i * 0.035, 0.07, 210, 'lowpass', i * 0.05); },
  cae: () => { thud(1, 0.2, 4200); tone(0.16, 0.18, 2600, 700, 'sawtooth'); },
  corta: () => { thud(1.6, 0.16, 420, 'lowpass'); thud(1.2, 0.06, 3000); tone(0.4, 0.25, 130, 45); [0.52, 0.85, 1.05].forEach((d, i) => thud(0.7 - i * 0.2, 0.07, 500, 'lowpass', d)); },
  alma: () => { tone(0.14, 1.1, 420, 880); tone(0.1, 1.1, 630, 1320, 'sine', 0.08); },
  meta: () => [523, 659, 784, 1046].forEach((f, i) => tone(0.2, 0.3, f, f, 'triangle', i * 0.09)),
  turno: () => { tone(0.14, 0.12, 660, 660, 'triangle'); tone(0.14, 0.18, 880, 880, 'triangle', 0.1); },
  esconde: () => thud(0.6, 0.18, 500, 'lowpass'),
};

// ---------- Conexión ----------

const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const say = (t) => { $('mensaje').textContent = t; };

function connect(join, since = Date.now()) {
  clearTimeout(retry);
  if (ws) { ws.onclose = null; ws.close(); }
  if (Date.now() - since < 4000) say('Conectando…');
  const sock = (ws = new WebSocket(serverUrl().replace(/^http/, 'ws') + '/ludo'));
  sock.onopen = () => send({ t: 'join', name: $('nombre').value, key, tokens, ...join });
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'l') receive(m);
    else if (m.t === 'error') { leave(); say(m.msg); }
  };
  sock.onclose = () => {
    if (sock !== ws) return;
    ws = null;
    if (room) {
      $('corte').hidden = false;
      retry = setTimeout(() => connect({ mode: 'code', code: room }), 1500);
    } else if (navigator.onLine && Date.now() - since < 100_000 && serverUrl().startsWith('https:')) {
      say('El servidor está despertando. Puede tardar un minuto…');
      retry = setTimeout(() => connect(join, since), 3000);
    } else say('No se pudo conectar. Revisa tu conexión.');
  };
}

function leave() {
  clearTimeout(retry);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  room = st = null;
  queue.length = 0;
  setPlacing(null);
  mesa.setMovable(-1, []);
  history.replaceState(null, '', location.pathname);
  $('juego').hidden = $('sala').hidden = $('corte').hidden = true;
  $('menu').hidden = false;
  say('');
}

async function loadLink(code) {
  if (linkFor === code) return;
  linkFor = code;
  try {
    const r = await (await fetch(`${serverUrl()}/enlace?juego=ludo&sala=${code}`)).json();
    $('qr').src = r.qr;
    $('copiar').dataset.link = r.link;
  } catch { linkFor = ''; }
}

// ---------- Cola de animaciones ----------

const queue = [];
let running = false;

function receive(m) {
  if (room !== m.code) {
    room = m.code;
    queue.length = 0;
    history.replaceState(null, '', '?sala=' + m.code);
    loadLink(m.code);
    say('');
    $('menu').hidden = true;
    m.fresh = true;
  }
  $('corte').hidden = true;
  m.at = performance.now();
  queue.push(m);
  if (!running) drain();
}

async function drain() {
  running = true;
  while (queue.length) {
    const m = queue.shift();
    // Si el celular se quedó atrás (pantalla apagada), salta al presente.
    const skip = m.fresh || queue.length > 3 || document.hidden;
    if (!skip && m.phase !== 'lobby') for (const e of m.ev) { try { await animate(e); } catch (err) { console.error(err); } }
    if (room === m.code) apply(m);
  }
  running = false;
}

const nameOf = (s) => (s === st?.you ? 'Tú' : st?.seats[s]?.name ?? COLORS[s]);
const wait = (ms) => mesa.tween(ms, () => {});

async function animate(e) {
  const [type, s] = e, mine = s === st.you;
  mesa.wake();
  if (type === 'dado') await mesa.rollDice(e[2], sound.dado);
  else if (type === 'mueve') {
    const [, , i, from, to] = e;
    mesa.setMovable(-1, []);
    if (from === BASE) { await mesa.hop(s, i, to, 420, 1.6); sound.paso(); }
    else for (let p = from + 1; p <= to; p++) { await mesa.walk(s, i, p, 215); sound.paso(); }
  } else if (type === 'come') {
    const [, , v, i] = e;
    sound.come();
    if (v === st.you) navigator.vibrate?.(120);
    notice(mine ? `¡Comiste a ${nameOf(v)}!` : v === st.you ? `¡${nameOf(s)} te comió!` : `${nameOf(s)} comió a ${nameOf(v)}`, s);
    await mesa.topple(v, i);
    await mesa.hop(v, i, BASE, 480, 2.6, 'vuela');
  } else if (type === 'trampa') {
    const [, , i, kind, cell, owner, to] = e;
    const whose = owner < 0 ? '' : owner === st.you ? ' ¡Era tu trampa!' : ` La escondió ${nameOf(owner)}.`;
    if (kind === 'guillotina') notice(`¡${mine ? 'Vas' : nameOf(s) + ' va'} a la guillotina!${whose}`, owner < 0 ? s : owner, 3000);
    else notice(`${mine ? 'Caíste' : nameOf(s) + ' cayó'} en: ${TRAPS[kind].name.toLowerCase()}.${whose}`, owner < 0 ? s : owner);
    if (kind === 'guillotina') {
      const corta = () => { sound.corta(); if (mine) navigator.vibrate?.(300); };
      return mesa.behead(s, i, cell, to, { ...sound, corta });
    }
    const hide = mesa.showTrap(kind, cell);
    if (mine) navigator.vibrate?.(kind === 'bomba' ? 250 : 120);
    await wait(450);
    if (kind === 'bomba') { mesa.explode(cell); sound.bomba(); hide(); await mesa.hop(s, i, to, 750, 4.5, 'vuela'); }
    else if (kind === 'cepo') { hide(); sound.cepo(); mesa.setStuck(s, i, true); await wait(700); }
    else { sound.aceite(); await mesa.slide(s, i, to, 850); hide(); }
  } else if (type === 'meta') { sound.meta(); mesa.sparkle(s, e[2]); notice(mine ? '¡Ficha en la meta!' : `${nameOf(s)} llevó una ficha a la meta`, s); await wait(450); }
  else if (type === 'gana') { sound.meta(); mesa.confetti(s); notice(mine ? '¡Ganaste la partida!' : `${nameOf(s)} ganó la partida`, s, 5000); await wait(2400); }
  else if (type === 'esconde') { sound.esconde(); if (!mine) notice(`${nameOf(s)} escondió una trampa…`, s); }
  else if (type === 'tresSeis') notice(mine ? 'Tres 6 seguidos: pierdes el turno' : `${nameOf(s)} sacó tres 6: pierde el turno`, s);
  else if (type === 'nada' && mine) notice('No puedes mover', s);
  else if (type === 'entra') notice(`${e[2]} entró a la partida`, s);
  else if (type === 'sale') notice(`${e[2]} se desconectó`, s);
}

let noticeT = 0;
function notice(text, seat, ms = 2300) {
  const n = $('aviso');
  n.textContent = text;
  n.style.color = `var(--j${seat})`;
  n.classList.add('ver');
  clearTimeout(noticeT);
  noticeT = setTimeout(() => n.classList.remove('ver'), ms);
}

// ---------- Estado en pantalla ----------

function apply(m) {
  const before = st;
  st = m;
  mesa.wake();
  if (before?.you !== m.you || m.fresh) mesa.sit(m.you);
  if (m.phase === 'lobby') { $('juego').hidden = true; openRoom(); return; }
  if (!before || before.phase === 'lobby' || m.fresh) $('sala').hidden = true;
  $('juego').hidden = false;
  mesa.setPawns(m.size);
  m.tokens.forEach((l, s) => l.forEach(([pos, stuck], i) => { mesa.placePawn(s, i, pos); mesa.setStuck(s, i, stuck > 0); }));
  mesa.arrange();
  mesa.setTraps(m.traps);
  mesa.setMovable(m.you, m.moves);
  deadline = m.at + m.left;
  if (before?.phase !== m.phase || before?.turn !== m.turn) turnMs = Math.max(1, m.left);
  if (m.phase === 'roll' && m.turn === m.you && (before?.phase !== 'roll' || before?.turn !== m.you)) sound.turno();
  if (!m.canPlace) setPlacing(null);
  drawPlayers();
  drawControls();
  if (m.phase === 'end' && before?.phase !== 'end') openRoom();
  else if (!$('sala').hidden) openRoom();
}

function drawPlayers() {
  const box = $('jugadores');
  box.replaceChildren(...st.seats.map((p, s) => {
    const d = document.createElement('div');
    d.className = `jugador${s === st.turn && st.phase !== 'end' ? ' turno' : ''}${p.on ? '' : ' ido'}`;
    d.style.setProperty('--c', `var(--j${s})`);
    const dot = document.createElement('i'), n = document.createElement('span'), b = document.createElement('b');
    n.textContent = s === st.you ? 'Tú' : p.name;
    b.textContent = `${st.tokens[s].filter(([q]) => q === GOAL).length}/${st.size}`;
    b.title = 'Fichas en la meta';
    d.append(dot, n, b);
    if (s === st.turn && (st.phase === 'roll' || st.phase === 'move')) d.append(document.createElement('u'));
    return d;
  }));
}

const ICON = {
  guillotina: '<svg viewBox="0 0 24 24" fill="none"><path d="M5 22V2h14v20M3 22h18M7 17h10" stroke="#c98a4e" stroke-width="2" stroke-linejoin="round"/><path d="M7 5h10v7L7 9z" fill="#dfe5ea"/></svg>',
  bomba: '<svg viewBox="0 0 24 24"><circle cx="11" cy="14" r="7" fill="#0d0d0f" stroke="#cbb698"/><path d="M15 8l2-3 3 1" fill="none" stroke="#e2b04a" stroke-width="2" stroke-linecap="round"/></svg>',
  cepo: '<svg viewBox="0 0 24 24" fill="none" stroke="#d5d8dc" stroke-width="2" stroke-linejoin="round"><path d="M3 16a9 9 0 0118 0z"/><path d="M6 16l2-4 2 4 2-5 2 5 2-4 2 4"/></svg>',
  aceite: '<svg viewBox="0 0 24 24"><path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z" fill="#15121c" stroke="#a58be0" stroke-width="1.6"/></svg>',
};
function drawControls() {
  const mine = st.turn === st.you, roll = mine && st.phase === 'roll';
  $('tirar').hidden = !roll || !!placing;
  $('turno').textContent = placing ? `Toca una casilla para esconder: ${TRAPS[placing].name.toLowerCase()}`
    : roll ? 'Es tu turno' : mine && st.phase === 'move' ? `Sacaste ${st.dice}. Toca la ficha que quieres mover`
      : mine || st.phase === 'end' ? '' : `Turno de ${nameOf(st.turn)}`;
  $('mano').hidden = !roll || !Object.values(st.hand).some(Boolean);
  $('mano').replaceChildren(...Object.keys(TRAPS).map((k) => {
    const b = document.createElement('button');
    b.innerHTML = `${ICON[k]}<span>${TRAPS[k].name}</span>`;
    b.title = TRAPS[k].text;
    b.disabled = !st.hand[k] || !st.canPlace;
    b.setAttribute('aria-pressed', placing === k);
    b.onclick = () => setPlacing(placing === k ? null : k);
    return b;
  }));
}

function freeCells() {
  const used = new Set(st.traps.map((t) => t[1]));
  st.tokens.forEach((l, s) => l.forEach(([p]) => used.add(cellOf(s, p))));
  return mesa.safeCells().filter((c) => !used.has(c));
}
function setPlacing(kind) {
  placing = kind;
  mesa.setMarks(kind ? freeCells() : []);
  if (st && !$('juego').hidden) drawControls();
}

setInterval(() => {
  const bar = document.querySelector('.jugador u');
  if (bar) bar.style.transform = `scaleX(${Math.max(0, Math.min(1, (deadline - performance.now()) / turnMs))})`;
  if (st?.phase === 'lobby' && st.isPublic) $('sala-nota').textContent = `Buscando jugadores. Empieza en ${Math.max(0, Math.ceil((st.at + st.left - performance.now()) / 1000))} s; los lugares libres serán bots.`;
}, 200);

function openRoom() {
  const lobby = st.phase === 'lobby', end = st.phase === 'end', host = st.host === st.you;
  $('sala').hidden = false;
  $('sala-titulo').textContent = end ? (st.winner === st.you ? '¡Ganaste!' : `Ganó ${nameOf(st.winner)}`) : lobby ? (st.isPublic ? 'Partida en línea' : 'Sala de amigos') : 'Partida';
  $('sala-codigo').textContent = st.code;
  $('invitar').hidden = end;
  $('lista').replaceChildren(...st.seats.map((p, s) => {
    const li = document.createElement('li'), small = document.createElement('small');
    li.style.setProperty('--c', `var(--j${s})`);
    li.append(p ? p.name + (s === st.you ? ' (tú)' : '') : 'Libre', small);
    small.textContent = !p ? 'bot si nadie entra' : p.bot ? 'bot' : !p.on ? 'desconectado' : lobby ? COLORS[s] : '';
    if (!lobby) small.textContent = `${small.textContent} ${st.tokens[s].filter(([q]) => q === GOAL).length}/${st.size}`;
    return li;
  }));
  $('sala-nota').textContent = lobby && !st.isPublic ? (host ? 'Comparte el código y empieza cuando estén listos.' : 'Esperando a que el anfitrión empiece.') : '';
  $('empezar').hidden = !(host && (end || (lobby && !st.isPublic)));
  $('empezar').textContent = end ? 'Jugar otra vez' : 'Empezar';
  $('seguir').hidden = lobby || end;
  $('sonido').textContent = muted ? 'Activar sonido' : 'Silenciar';
}

// ---------- Controles ----------

const canvas = $('mesa');
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (st) down = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, drag: false }; });
canvas.addEventListener('pointermove', (e) => {
  if (!down || down.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.drag = true;
  if (down.drag) mesa.orbit(e.clientX - down.last);
  down.last = e.clientX;
});
canvas.addEventListener('pointerup', (e) => {
  const d = down;
  down = null;
  if (!d || d.drag || !st || st.turn !== st.you) return;
  if (placing) {
    const cell = mesa.pickCell(e.clientX, e.clientY, freeCells());
    if (cell >= 0) { send({ t: 'trampa', tipo: placing, cell }); setPlacing(null); notice('Trampa escondida. Solo tú la ves', st.you); }
  } else if (st.phase === 'move') {
    const i = mesa.pickPawn(e.clientX, e.clientY);
    if (i !== null) { send({ t: 'mover', i }); mesa.setMovable(-1, []); }
  } else if (st.phase === 'roll' && mesa.pickDice(e.clientX, e.clientY)) roll();
});
canvas.addEventListener('pointercancel', () => { down = null; });
function roll() { send({ t: 'tirar' }); $('tirar').hidden = $('mano').hidden = true; $('turno').textContent = ''; }
$('tirar').onclick = roll;

function start(join) {
  store.set('nombre', $('nombre').value.trim());
  unlock();
  document.activeElement?.blur();
  connect(join);
}
$('nombre').value = store.get('nombre') || '';
$('bots').onclick = () => start({ mode: 'bots' });
$('linea').onclick = () => start({ mode: 'quick' });
$('crear').onclick = () => start({ mode: 'create' });
$('entrar').onsubmit = (e) => {
  e.preventDefault();
  const code = $('codigo').value.trim().toUpperCase();
  if (code.length !== 4) return say('El código tiene 4 letras.');
  start({ mode: 'code', code });
};
function pickSize(n) {
  tokens = n;
  store.set('fichas', n);
  document.querySelectorAll('#fichas button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.n === n));
}
document.querySelectorAll('#fichas button').forEach((b) => { b.onclick = () => pickSize(+b.dataset.n); });
pickSize(store.get('fichas') === '4' ? 4 : 2);

$('btn-menu').onclick = openRoom;
$('seguir').onclick = () => { $('sala').hidden = true; };
$('empezar').onclick = () => { send({ t: 'empezar' }); $('sala').hidden = true; };
$('salir').onclick = $('corte-salir').onclick = leave;
$('sonido').onclick = () => { muted = !muted; store.set('mudo', muted ? '1' : '0'); $('sonido').textContent = muted ? 'Activar sonido' : 'Silenciar'; };
$('copiar').onclick = async () => {
  const link = $('copiar').dataset.link || location.href;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch {
    const t = document.createElement('textarea');
    t.value = link;
    document.body.append(t);
    t.select();
    try { ok = document.execCommand('copy'); } catch {}
    t.remove();
  }
  $('copiar').textContent = ok ? 'Enlace copiado' : 'Comparte el código';
  setTimeout(() => { $('copiar').textContent = 'Copiar enlace'; }, 1800);
};
addEventListener('pointerdown', unlock);

const invited = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
if (/^[A-Z]{4}$/.test(invited)) {
  $('codigo').value = invited;
  $('bots').textContent = `Entrar a la sala ${invited}`;
  $('bots').onclick = () => start({ mode: 'code', code: invited });
}
// Mesa puesta detrás del menú
mesa.setPawns(4);
mesa.sit(3);
[[0, 0, 5], [1, 1, 20], [2, 0, 33], [3, 2, 9]].forEach(([s, i, p]) => mesa.placePawn(s, i, p));
mesa.arrange();
mesa.setTraps([[-4, 24, 'guillotina', -1], [-1, 11, 'bomba', -1], [-2, 30, 'cepo', -1], [-3, 44, 'aceite', -1]]);
window.__ludo = { get st() { return st; }, mesa, placeOf };
