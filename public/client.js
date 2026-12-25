import { DT, TICK, WORLD_W, WORLD_H, CLASSES, FLAGS, FLAG_RADIUS, moveBody, clearShot } from './shared.js';
import { input, setupInput, resetInput, readInput } from './input.js';
import { render, view, fx, clearEffects } from './render.js';
import { play, unlockAudio, toggleMute, isMuted } from './audio.js';
import { isApp, serverUrl, saveServer, parseAddress } from './servidor.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem('zg-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('zg-' + k, v); } catch {} },
};

// ms de retraso para suavizar a los demás; crece si la conexión es irregular.
const MIN_DELAY = 110, MAX_DELAY = 320;
let ws = null, session = null, wantRoom = null, retry = 0;
let cls = CLASSES[store.get('cls')] ? store.get('cls') : 'asalto';

// ---------- Selección de soldado ----------

const BLURB = { asalto: 'Versátil', escopeta: 'Letal de cerca', sniper: 'Letal de lejos' };
function buildClasses(box, onPick) {
  for (const [id, c] of Object.entries(CLASSES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.cls = id;
    b.innerHTML = `<b>${c.name}</b><span>${c.gun}</span><span>${BLURB[id]}</span>`;
    b.onclick = () => { cls = id; store.set('cls', id); markClass(); onPick?.(); };
    box.append(b);
  }
}
function markClass() {
  document.querySelectorAll('.classes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cls === cls));
}
buildClasses($('classes'));
buildClasses($('dead-classes'), () => send({ t: 'c', cls }));
markClass();
$('name').value = store.get('name') || '';

// ---------- Conexión ----------

const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };

// El servidor gratuito se duerme sin uso y tarda cerca de un minuto en despertar.
const WAKE_MS = 100_000;
let wakeT = 0;
const waking = () => { $('menu-msg').textContent = 'El servidor está despertando. Puede tardar un minuto…'; };

function connect(join, since = Date.now()) {
  clearTimeout(retry);
  clearTimeout(wakeT);
  if (ws) { ws.onclose = null; ws.close(); }
  if (!serverUrl()) {
    $('menu-msg').textContent = 'Escribe la dirección del servidor o pega el enlace de invitación.';
    $('server').focus();
    return;
  }
  const online = serverUrl().startsWith('https:');
  if (Date.now() - since < 4000) $('menu-msg').textContent = 'Conectando…';
  if (online && !wantRoom) wakeT = setTimeout(waking, 4000);
  const sock = (ws = new WebSocket(serverUrl().replace(/^http/, 'ws')));
  sock.onopen = () => send({ t: 'join', name: $('name').value, cls, ...join });
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 's') onSnapshot(m);
    else if (m.t === 'r') onRoster(m.p);
    else if (m.t === 'hi') onJoined(m);
    else if (m.t === 'error') onRefused(m.msg);
  };
  sock.onclose = () => {
    if (sock !== ws) return;
    ws = null;
    clearTimeout(wakeT);
    if (!wantRoom && online && navigator.onLine && Date.now() - since < WAKE_MS) {
      waking();
      retry = setTimeout(() => connect(join, since), 3000);
      return;
    }
    if (!wantRoom) { $('menu-msg').textContent = isApp ? 'No se pudo conectar. Revisa tu internet y la dirección del servidor.' : 'No se pudo conectar. Revisa que el servidor esté encendido.'; return; }
    session = null;
    $('lost').hidden = false;
    clearTimeout(retry);
    retry = setTimeout(() => connect({ mode: 'code', code: wantRoom }), 1500);
  };
}

function onRefused(msg) {
  clearTimeout(wakeT);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  // La sala se cerró mientras no había conexión: se busca otra partida.
  if (wantRoom) { wantRoom = null; return connect({ mode: 'quick' }); }
  $('menu-msg').textContent = msg;
}

function newSession(m) {
  return {
    id: m.id, team: m.team, code: m.code,
    roster: new Map(), snaps: [], offset: null, jitter: 0, delay: MIN_DELAY, last: null,
    pos: null, prev: null, fix: { x: 0, y: 0 }, pending: [], seq: 0, acc: 0,
    angle: 0, alive: false, cls, hp: 0, reloading: 0, walk: new Map(), events: [], panel: false, killer: null,
  };
}

function onJoined(m) {
  clearTimeout(wakeT);
  session = newSession(m);
  wantRoom = m.code;
  clearEffects();
  resetInput();
  $('menu').hidden = $('lost').hidden = $('panel').hidden = true;
  $('hud').hidden = false;
  $('menu-msg').textContent = '';
  notice(m.team === 0 ? 'Estás en el equipo azul' : 'Estás en el equipo naranja', m.team);
  history.replaceState(null, '', '?sala=' + m.code);
  loadLink(m.code);
}

function leave() {
  wantRoom = null;
  clearTimeout(retry);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  session = null;
  clearEffects();
  history.replaceState(null, '', location.pathname);
  $('hud').hidden = $('dead').hidden = $('panel').hidden = $('lost').hidden = true;
  $('menu').hidden = false;
  $('menu-msg').textContent = '';
}

async function loadLink(code) {
  try {
    const r = await (await fetch(serverUrl() + '/enlace?sala=' + code)).json();
    $('qr').src = r.qr;
    $('room-link').textContent = r.link;
  } catch {}
  $('room-code').textContent = code;
}

function onRoster(list) {
  if (!session) return;
  session.roster = new Map(list.map(([id, name, team, c, bot, k, d, f]) => [id, { id, name, team, cls: c, bot, k, d, f }]));
  if (!$('panel').hidden) drawBoard();
}

function onSnapshot(m) {
  const s = session;
  if (!s) return;
  const now = performance.now(), serverT = (m.n * 1000) / TICK, off = now - serverT;
  s.offset = s.offset === null || off < s.offset || off - s.offset > 1000 ? off : s.offset + (off - s.offset) * 0.02;
  s.jitter = Math.max(off - s.offset, s.jitter * 0.985);
  m.time = serverT;
  m.map = new Map(m.p.map((p) => [p[0], p]));
  s.snaps.push(m);
  if (s.snaps.length > 40) s.snaps.shift();

  const [x, y, hp, ammo, reloading, nades, alive, respawn, c] = m.me;
  const wasAlive = s.alive;
  if (reloading > 0 && s.reloading === 0 && alive) play('reload');
  Object.assign(s, { hp, reloading, alive: !!alive, cls: c, last: m });
  input.releaseFire = c === 'sniper';

  // Predicción: se parte de la posición oficial y se repiten los pasos pendientes.
  s.pending = s.pending.filter((i) => i.s > m.a);
  const pos = { x, y };
  if (alive && m.ph === 'play') for (const i of s.pending) moveBody(pos, i.x, i.y, CLASSES[c].speed);
  if (s.pos && wasAlive && alive) {
    const dx = s.pos.x - pos.x, dy = s.pos.y - pos.y;
    if (Math.hypot(dx, dy) < 140) { s.fix.x += dx; s.fix.y += dy; s.prev.x -= dx; s.prev.y -= dy; }
    else { s.prev = { ...pos }; s.fix = { x: 0, y: 0 }; }
  } else {
    s.prev = { ...pos };
    s.fix = { x: 0, y: 0 };
  }
  s.pos = pos;

  for (const e of m.e) {
    const mine = (e[0] === 'b' && e[2] === s.id) || e[0] === 'h' || e[0] === 'k' || e[0] === 'f' || e[0] === 'r' || (e[0] === 'x' && fx.hasBullet(e[1]));
    if (mine) onEvent(e); else s.events.push([serverT, e]);
  }
  updateHud(m, { ammo, nades, respawn });
}

// ---------- Eventos de la batalla ----------

const placeOf = (id) => (id === session.id ? session.pos : session.shown?.get(id));
function volumeAt(x, y) {
  const p = session.pos;
  return p ? Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / 950) ** 1.5 : 0;
}

let lastPellet = '';
function onEvent(e) {
  const s = session;
  if (e[0] === 'b') {
    const [, id, owner, x, y, a, c] = e;
    fx.bullet(id, x, y, a, c, s.roster.get(owner)?.team ?? 0);
    // Los perdigones de una misma descarga suenan una sola vez.
    const key = `${owner}:${x}:${y}:${s.last.n}`;
    if (c !== 'escopeta' || key !== lastPellet) {
      play(c, owner === s.id ? 0.8 : volumeAt(x, y) * 0.7);
      if (owner === s.id) fx.shake(c === 'asalto' ? 1.2 : 5);
    }
    lastPellet = key;
  } else if (e[0] === 'x') fx.endBullet(e[1]);
  else if (e[0] === 'h') {
    const [, victim, dmg, by] = e, p = placeOf(victim);
    if (!p) return;
    fx.hit(p.x, p.y);
    if (victim === s.id) { play('hurt'); fx.shake(4); navigator.vibrate?.(30); }
    else if (by === s.id) { fx.text(p.x, p.y, dmg, '#fff3cf'); play('hit'); }
  } else if (e[0] === 'k') {
    const [, by, victim] = e, p = placeOf(victim), k = s.roster.get(by), v = s.roster.get(victim);
    if (p) fx.death(p.x, p.y);
    feed(k, v);
    if (victim === s.id) { s.killer = by === s.id ? null : k; navigator.vibrate?.(120); }
    else if (by === s.id) { play('kill'); notice(`Eliminaste a ${v?.name ?? 'un enemigo'}`, s.team); }
  } else if (e[0] === 'n') fx.grenade(e[2], e[3], e[4], e[5]);
  else if (e[0] === 'e') {
    fx.boom(e[1], e[2]);
    const v = volumeAt(e[1], e[2]);
    play('boom', v);
    fx.shake(v * 14);
  } else if (e[0] === 'p') { if (e[1] === s.id) play('pickup'); }
  else if (e[0] === 'f') {
    const ours = e[2] === s.team;
    play(ours ? 'good' : 'bad');
    notice(ours ? `Tomamos la bandera ${FLAGS[e[1]].name}` : `Perdimos terreno: tomaron la ${FLAGS[e[1]].name}`, e[2]);
  } else if (e[0] === 'r') {
    clearEffects();
    s.panel = false;
    $('panel').hidden = true;
    notice('Nueva batalla', s.team);
  }
}

function feed(k, v) {
  if (!v) return;
  const row = document.createElement('div');
  const name = (p) => { const b = document.createElement('b'); b.className = 't' + p.team; b.textContent = p.name; return b; };
  if (k && k.id !== v.id) { const s = document.createElement('span'); s.textContent = ' eliminó a '; row.append(name(k), s, name(v)); }
  else { const s = document.createElement('span'); s.textContent = ' cayó'; row.append(name(v), s); }
  $('feed').append(row);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
  setTimeout(() => row.remove(), 5000);
}

let noticeT = 0;
function notice(text, team) {
  const n = $('notice');
  n.textContent = text;
  n.style.color = `var(--t${team})`;
  n.classList.add('on');
  clearTimeout(noticeT);
  noticeT = setTimeout(() => n.classList.remove('on'), 1800);
}

// ---------- Marcadores ----------

function updateHud(m, { ammo, nades, respawn }) {
  const s = session, c = CLASSES[s.cls];
  $('score0').textContent = m.sc[0];
  $('score1').textContent = m.sc[1];
  $('clock').textContent = `${Math.floor(m.tm / 60)}:${String(m.tm % 60).padStart(2, '0')}`;
  m.f.forEach(([owner], i) => { $('flags').children[i].className = owner < 0 ? '' : 'o' + owner; });
  $('hp-fill').style.transform = `scaleX(${Math.max(0, s.hp / c.hp)})`;
  $('hp-text').textContent = Math.max(0, Math.round(s.hp));
  $('hp').classList.toggle('low', s.hp < c.hp * 0.35);
  $('ammo').textContent = s.reloading > 0 ? 'Recargando' : `${ammo} / ${c.mag}`;
  $('nades').textContent = nades;
  $('btn-nade').classList.toggle('none', nades === 0);

  const dead = !s.alive && m.ph === 'play';
  if (dead && $('dead').hidden) {
    $('dead-by').textContent = s.killer ? `Te eliminó ${s.killer.name}` : 'Caíste en combate';
    s.killer = null;
  }
  $('dead').hidden = !dead;
  if (dead) $('dead-t').textContent = Math.max(1, Math.ceil(respawn));

  if (m.ph === 'end') {
    if (!s.ended) { s.ended = true; play(m.w === s.team ? 'good' : 'bad'); openPanel(true); }
    const title = m.w < 0 ? 'Empate' : m.w === s.team ? 'Victoria' : 'Derrota';
    $('panel-title').textContent = `${title}. Nueva batalla en ${m.tm}`;
  } else s.ended = false;
}

function openPanel(end = false) {
  $('panel').hidden = false;
  $('panel-title').textContent = 'Partida';
  $('panel-room').hidden = end;
  $('resume').hidden = end;
  $('mute').textContent = isMuted() ? 'Activar sonido' : 'Silenciar';
  resetInput();
  drawBoard();
}

function drawBoard() {
  const board = $('board');
  board.replaceChildren();
  for (const team of [0, 1]) {
    const t = document.createElement('table');
    t.innerHTML = `<tr><th class="t${team}">${team ? 'Naranja' : 'Azul'}</th><th>Bajas</th><th>Caídas</th></tr>`;
    const rows = [...session.roster.values()].filter((p) => p.team === team).sort((a, b) => b.k - a.k || a.d - b.d);
    for (const p of rows) {
      const tr = t.insertRow();
      if (p.id === session.id) tr.className = 'me';
      const n = tr.insertCell();
      n.textContent = p.name;
      if (p.bot) { const i = document.createElement('span'); i.className = 'bot'; i.textContent = ' bot'; n.append(i); }
      tr.insertCell().textContent = p.k;
      tr.insertCell().textContent = p.d;
    }
    board.append(t);
  }
}

// ---------- Bucle principal ----------

const playing = () => !!session && $('panel').hidden && $('lost').hidden;
setupInput($('game'), playing);

const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

function pickAngle(s) {
  const range = CLASSES[s.cls].range;
  let best = null, bestScore = Infinity;
  for (const p of s.shown?.values() ?? []) {
    if (p.team === s.team) continue;
    const d = Math.hypot(p.x - s.pos.x, p.y - s.pos.y);
    if (d > range || !clearShot(s.pos.x, s.pos.y, p.x, p.y)) continue;
    const a = Math.atan2(p.y - s.pos.y, p.x - s.pos.x);
    // Toque: el más cercano. Arrastre: una ayuda leve hacia donde ya apuntas.
    const off = Math.abs(angleDiff(a, input.angle));
    if (!input.auto && off > 0.13) continue;
    const score = input.auto ? d : off;
    if (score < bestScore) { bestScore = score; best = a; }
  }
  if (best === null) return input.auto ? s.angle : input.angle;
  return input.auto ? best : input.angle + angleDiff(best, input.angle) * 0.7;
}

function simulate(s) {
  if (!s.pos || !s.last) return;
  s.prev = { ...s.pos };
  if (!s.alive || s.last.ph !== 'play') { input.nade = input.reload = false; return; }
  const px = (s.pos.x - view.x) * view.scale + view.w / 2, py = (s.pos.y - view.y) * view.scale + view.h / 2;
  if (playing()) readInput(px, py);
  else input.mx = input.my = 0, input.fire = false;
  s.angle = input.right || input.auto ? pickAngle(s) : input.angle;
  const round = (v) => Math.round(v * 100) / 100;
  const i = {
    t: 'i', s: ++s.seq, x: round(input.mx), y: round(input.my), a: +s.angle.toFixed(3),
    f: input.fire ? 1 : 0, g: input.nade ? 1 : 0, r: input.reload ? 1 : 0,
  };
  input.nade = input.reload = false;
  send(i);
  s.pending.push(i);
  if (s.pending.length > 80) s.pending.shift();
  moveBody(s.pos, i.x, i.y, CLASSES[s.cls].speed);
}

function othersAt(s, t) {
  const shown = new Map();
  let a = null, b = null;
  for (const m of s.snaps) { if (m.time <= t) a = m; else { b = m; break; } }
  const base = b || a;
  if (!base) return shown;
  const k = a && b ? (t - a.time) / (b.time - a.time) : 1;
  for (const [id, q] of base.map) {
    if (id === s.id) continue;
    const info = s.roster.get(id);
    if (!info) continue;
    const p = a?.map.get(id) ?? q;
    const jump = Math.hypot(q[1] - p[1], q[2] - p[2]) > 150;
    const f = jump ? 1 : k;
    shown.set(id, {
      id, name: info.name, team: info.team, cls: info.cls,
      x: p[1] + (q[1] - p[1]) * f, y: p[2] + (q[2] - p[2]) * f,
      a: p[3] + angleDiff(q[3], p[3]) * f, hp: q[4], flags: q[5],
    });
  }
  return shown;
}

function walk(s, p, dt) {
  const w = s.walk.get(p.id) || { x: p.x, y: p.y, w: 0 };
  const d = Math.hypot(p.x - w.x, p.y - w.y);
  w.w = d > 0.2 ? w.w + Math.min(d, 12) * 0.13 : 0;
  w.x = p.x; w.y = p.y;
  s.walk.set(p.id, w);
  p.walk = w.w;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;
  const s = session;
  if (!s || !s.last) {
    const t = now / 14000;
    render({ focus: { x: WORLD_W / 2 + Math.cos(t) * 520, y: WORLD_H / 2 + Math.sin(t * 1.3) * 300 }, players: [], flags: [], pickups: [1, 1, 1, 1], playing: false }, dt, now / 1000);
    return;
  }
  s.acc += dt;
  while (s.acc >= DT) { s.acc -= DT; simulate(s); }

  const wanted = Math.max(MIN_DELAY, Math.min(MAX_DELAY, 60 + s.jitter * 1.2));
  s.delay += (wanted - s.delay) * Math.min(1, dt * 2);
  const t = now - s.offset - s.delay;
  s.shown = othersAt(s, t);
  while (s.events.length && s.events[0][0] <= t) onEvent(s.events.shift()[1]);

  const decay = Math.exp(-14 * dt);
  s.fix.x *= decay;
  s.fix.y *= decay;
  const k = s.acc / DT;
  const x = s.prev.x + (s.pos.x - s.prev.x) * k + s.fix.x, y = s.prev.y + (s.pos.y - s.prev.y) * k + s.fix.y;
  const players = [...s.shown.values()];
  let me = null;
  if (s.alive) {
    const mine = s.last.map.get(s.id);
    me = { id: s.id, name: '', team: s.team, cls: s.cls, x, y, a: s.angle, hp: (s.hp / CLASSES[s.cls].hp) * 100, flags: mine?.[5] ?? 0 };
    players.push(me);
  }
  for (const p of players) walk(s, p, dt);
  render({ focus: { x, y }, players, flags: s.last.f, pickups: s.last.k, meId: s.id, me, playing: true }, dt, now / 1000);
}
requestAnimationFrame(frame);

// ---------- Botones ----------

function start(join) {
  store.set('name', $('name').value.trim());
  unlockAudio();
  wantRoom = null;
  // La app ya se abre en pantalla completa y horizontal.
  if (!isApp && matchMedia('(pointer: coarse)').matches) {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
  document.activeElement?.blur();
  connect(join);
}
$('play').onclick = () => start({ mode: 'quick' });
$('create').onclick = () => start({ mode: 'create', bots: $('bots').checked });
$('join-form').onsubmit = (e) => {
  e.preventDefault();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('menu-msg').textContent = 'El código tiene 4 letras.'; return; }
  start({ mode: 'code', code });
};
$('btn-menu').onclick = () => openPanel();
$('resume').onclick = () => { $('panel').hidden = true; };
$('leave').onclick = $('lost-leave').onclick = leave;
$('mute').onclick = () => { $('mute').textContent = toggleMute() ? 'Activar sonido' : 'Silenciar'; };
$('copy').onclick = async () => {
  const link = $('room-link').textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch {
    // Sin https el portapapeles moderno no está disponible.
    const t = document.createElement('textarea');
    t.value = link;
    document.body.append(t);
    t.select();
    try { ok = document.execCommand('copy'); } catch {}
    t.remove();
  }
  $('copy').textContent = ok ? 'Enlace copiado' : 'Copia el enlace a mano';
  setTimeout(() => { $('copy').textContent = 'Copiar enlace'; }, 1800);
};
addEventListener('pointerdown', unlockAudio);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); unlockAudio(); } });

// Un enlace de invitación deja el código listo.
const invited = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
if (/^[A-Z]{4}$/.test(invited)) {
  $('code').value = invited;
  $('play').textContent = `Entrar a la sala ${invited}`;
  $('play').onclick = () => start({ mode: 'code', code: $('code').value.trim().toUpperCase() });
}
// En la app se puede escribir el servidor o pegar un enlace de invitación.
if (isApp) {
  $('server-box').hidden = false;
  $('server').value = serverUrl().replace(/^https:\/\//, '');
  $('server').onchange = () => {
    const a = parseAddress($('server').value);
    if (!a) {
      $('menu-msg').textContent = $('server').value.trim() ? 'Esa dirección no es válida.' : '';
      saveServer('');
      $('server').value = serverUrl().replace(/^https:\/\//, '');
      return;
    }
    saveServer(a.url);
    $('server').value = a.url.replace(/^https:\/\//, '');
    $('menu-msg').textContent = '';
    if (a.code) { $('code').value = a.code; $('menu-msg').textContent = `Invitación a la sala ${a.code}. Toca Entrar.`; }
  };
}
// En la computadora se muestra el QR para pasar el juego al celular.
if (!isApp &&matchMedia('(hover: hover) and (pointer: fine)').matches) {
  fetch('/enlace').then((r) => r.json()).then((r) => {
    const box = $('share-home');
    box.querySelector('img').src = r.qr;
    box.querySelector('b').textContent = r.link;
    if (r.online) box.querySelector('span').textContent = 'Funciona desde cualquier lugar con internet.';
    box.hidden = false;
  }).catch(() => {});
}
