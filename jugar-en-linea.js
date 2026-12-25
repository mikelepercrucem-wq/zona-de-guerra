// Enciende el juego y le da un enlace público temporal con Cloudflare Tunnel.
// Solo se publica el juego, no el resto de la computadora.
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { startServer } from './server.js';

const candidates = [
  'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
  'C:\\Program Files\\cloudflared\\cloudflared.exe',
];
const exe = candidates.find(existsSync) || 'cloudflared';

const port = Number(process.env.PORT) || 3000;
let server;
try { server = await startServer(port); } catch (err) {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error('\n  El juego ya está abierto en otra ventana. Ciérrala e intenta de nuevo.\n');
  process.exit(1);
}

// Configuración vacía: así no se mezcla con otros túneles que tengas.
const config = path.join(tmpdir(), 'zona-de-guerra-tunel.yml');
writeFileSync(config, '');
console.log('\n  Creando el enlace público. Tarda unos segundos...');
const tunnel = spawn(exe, ['tunnel', '--config', config, '--no-autoupdate', '--url', `http://127.0.0.1:${server.port}`], { stdio: ['ignore', 'ignore', 'pipe'] });

const stop = (code = 0) => { tunnel.kill(); server.close(); process.exit(code); };
tunnel.on('error', () => {
  console.error('\n  Falta cloudflared. Instálalo con:  winget install Cloudflare.cloudflared\n');
  stop(1);
});

let link = '', ready = false, log = '';
tunnel.stderr.on('data', async (d) => {
  log = (log + d).slice(-8000);
  link ||= log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] || '';
  if (ready || !link || !/Registered tunnel connection/.test(log)) return;
  ready = true;
  server.setOnlineUrl(link);
  console.log('\n  ZONA DE GUERRA - en línea\n');
  console.log(await QRCode.toString(link, { type: 'terminal', small: true }));
  console.log(`  Comparte este enlace:  ${link}`);
  console.log('\n  Funciona mientras esta ventana siga abierta. El enlace cambia cada vez.\n');
});
tunnel.on('exit', () => {
  console.error(ready ? '\n  Se cerró el enlace público.\n' : `\n  No se pudo crear el enlace público:\n${log}`);
  server.close();
  process.exit(1);
});
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
process.on('SIGHUP', () => stop());
