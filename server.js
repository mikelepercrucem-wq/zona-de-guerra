import http from 'node:http';
import dgram from 'node:dgram';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Room, MAX_HUMANS, SNAPSHOT_EVERY } from './game/room.js';
import { createLudo } from './game/ludo.js';
import { createAcero } from './game/acero.js';
import { TICK } from './public/shared.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const MAX_ROOMS = 50;
const MAX_CLIENTS = 300;
const MAX_MESSAGES_PER_SECOND = 150; // el juego envía 40
const KEEP_EMPTY_MS = 60_000; // la sala espera un minuto por si se cortó la señal
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

// IP de la tarjeta de red que sale a internet (la del Wi-Fi, normalmente).
// "connect" en UDP solo consulta la ruta: no envía ningún paquete.
function lanAddress() {
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const done = (ip) => { try { s.close(); } catch {} resolve(ip); };
    s.once('error', () => done('localhost'));
    s.connect(53, '1.1.1.1', () => done(s.address().address));
  });
}

export async function startServer(port = 3000, { keepEmptyMs = KEEP_EMPTY_MS } = {}) {
  const rooms = new Map();
  const ludo = createLudo({ keepEmptyMs });
  const acero = createAcero({ keepEmptyMs });
  const lan = await lanAddress();

  let onlineUrl = null; // enlace público cuando se usa jugar-en-linea.js

  const publicUrl = (req) => {
    if (onlineUrl) return onlineUrl;
    const host = req.headers.host || '';
    const actual = server.address().port;
    if (/^(localhost|127\.|\[::1\])/.test(host) || !/^[\w.:-]+$/.test(host)) return `http://${lan}:${actual}`;
    return `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`;
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/enlace') {
        const code = (url.searchParams.get('sala') || '').toUpperCase();
        const game = url.searchParams.get('juego'), base = ['ludo', 'acero'].includes(game) ? `/${game}/` : '/';
        const link = publicUrl(req) + base + (/^[A-Z]{4}$/.test(code) ? `?sala=${code}` : '');
        const svg = await QRCode.toString(link, { type: 'svg', margin: 2 });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify({ link, online: link.startsWith('https:'), qr: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg) }));
      }
      if (url.pathname === '/ludo' || url.pathname === '/acero') {
        res.writeHead(302, { Location: url.pathname + '/' + url.search });
        return res.end();
      }
      const wanted = decodeURIComponent(url.pathname);
      const file = path.join(PUBLIC, wanted.endsWith('/') ? wanted + 'index.html' : wanted);
      const type = TYPES[path.extname(file)];
      if (!file.startsWith(PUBLIC + path.sep) || !type) throw new Error('no permitido');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': wanted.includes('/vendor/') ? 'public, max-age=604800' : 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
    }
  });

  function createRoom(options) {
    if (rooms.size >= MAX_ROOMS) return null;
    let code;
    do code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    while (rooms.has(code));
    const room = new Room(code, options);
    rooms.set(code, room);
    return room;
  }

  function findRoom(m) {
    if (m.mode === 'create') return createRoom({ bots: m.bots !== false }) || 'El servidor está lleno. Intenta más tarde.';
    if (m.mode === 'code') {
      const room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return 'No existe una sala con ese código.';
      if (room.humans >= MAX_HUMANS) return 'Esa sala ya está completa.';
      return room;
    }
    const open = [...rooms.values()].filter((r) => r.isPublic && r.humans < MAX_HUMANS);
    open.sort((a, b) => b.humans - a.humans);
    return open[0] || createRoom({ isPublic: true }) || 'El servidor está lleno. Intenta más tarde.';
  }

  const wss = new WebSocketServer({ server, maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    if (wss.clients.size > MAX_CLIENTS) return ws.close(1013);
    const guest = req.url.startsWith('/ludo') ? ludo.connect(ws) : req.url.startsWith('/acero') ? acero.connect(ws) : null;
    let room = null, player = null, windowStart = 0, count = 0;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data) => {
      const now = Date.now();
      if (now - windowStart > 1000) { windowStart = now; count = 0; }
      if (++count > MAX_MESSAGES_PER_SECOND) return;
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (guest) return guest.message(m);
      if (player) {
        if (m.t === 'i') room.pushInput(player, m);
        else if (m.t === 'c' && ['asalto', 'escopeta', 'sniper'].includes(m.cls)) player.nextCls = m.cls;
        return;
      }
      if (m.t !== 'join') return;
      const found = findRoom(m);
      if (typeof found === 'string') return ws.send(JSON.stringify({ t: 'error', msg: found }));
      room = found;
      room.emptySince = 0;
      const name = String(m.name || '').replace(/[\p{C}<>]/gu, '').trim().slice(0, 12) || 'Soldado';
      player = room.addPlayer({
        name, cls: String(m.cls),
        send: (s) => { if (ws.readyState === 1 && ws.bufferedAmount < 200_000) ws.send(s); },
      });
      ws.send(JSON.stringify({ t: 'hi', id: player.id, team: player.team, code: room.code }));
      ws.send(room.roster());
    });
    ws.on('close', () => {
      guest?.close();
      if (!player) return;
      room.removePlayer(player.id);
      if (room.humans === 0) room.emptySince = Date.now();
    });
  });

  const ludoClock = setInterval(() => ludo.tick(Date.now()), 100);
  const aceroClock = setInterval(() => acero.tick(Date.now()), 25);

  const heartbeat = setInterval(() => {
    for (const [code, room] of rooms) if (room.emptySince && Date.now() - room.emptySince > keepEmptyMs) rooms.delete(code);
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, Math.min(10_000, keepEmptyMs));

  // Reloj de paso fijo: compensa la imprecisión de los temporizadores de Windows.
  const stepMs = 1000 / TICK;
  let last = performance.now(), acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc = Math.min(acc + now - last, 250);
    last = now;
    while (acc >= stepMs) {
      acc -= stepMs;
      for (const room of rooms.values()) {
        if (room.emptySince) continue;
        try {
          room.step();
          if (room.tick % SNAPSHOT_EVERY === 0) room.broadcast();
        } catch (err) { console.error(`Error en la sala ${room.code}:`, err); }
      }
    }
  }, 5);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    wss.on('error', () => {});
    server.listen(port, '0.0.0.0', resolve);
  });

  return {
    rooms, ludo, acero, lan, wss, port: server.address().port,
    setOnlineUrl(url) { onlineUrl = url; },
    close() {
      clearInterval(loop);
      clearInterval(ludoClock);
      clearInterval(aceroClock);
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      server.close();
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  try {
    const s = await startServer(port);
    const link = `http://${s.lan}:${s.port}`;
    console.log('\n  ZONA DE GUERRA - servidor encendido\n');
    console.log(await QRCode.toString(link, { type: 'terminal', small: true }));
    console.log(`  Celulares (mismo Wi-Fi):  ${link}`);
    console.log(`  Esta computadora:         http://localhost:${s.port}`);
    console.log('\n  Para apagarlo cierra esta ventana o pulsa Ctrl+C.\n');
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    console.error(`\n  El puerto ${port} ya está en uso. ¿El juego ya está abierto en otra ventana?\n`);
    process.exit(1);
  }
}
