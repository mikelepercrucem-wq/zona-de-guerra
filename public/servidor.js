// A qué servidor se conecta el juego.
// En el navegador es siempre la misma dirección de la página. La app trae los
// archivos dentro del celular, así que necesita saber dónde está el servidor.

// Servidor permanente. Si cambia, hay que volver a crear la app.
export const DEFAULT_SERVER = 'https://zona-de-guerra.onrender.com';

export const isApp = !!window.Capacitor?.isNativePlatform?.();

// Acepta "midominio.com", "192.168.1.5:3000" o un enlace completo con ?sala=ABCD.
export function parseAddress(text) {
  let s = String(text).trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    const local = /^(localhost|10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s);
    s = (local ? 'http://' : 'https://') + s;
  }
  try {
    const u = new URL(s);
    if (!/[.:]|^localhost$/.test(u.hostname)) return null;
    const code = (u.searchParams.get('sala') || '').toUpperCase();
    return { url: u.origin, code: /^[A-Z]{4}$/.test(code) ? code : '' };
  } catch { return null; }
}

let saved = '';
try { saved = localStorage.getItem('zg-server') || ''; } catch {}
// Los enlaces temporales dejan de servir: al abrir la app se vuelve al permanente.
if (saved.endsWith('.trycloudflare.com')) saved = '';

export const serverUrl = () => (isApp ? saved || DEFAULT_SERVER : location.origin);
export function saveServer(url) {
  saved = url;
  try { localStorage.setItem('zg-server', url); } catch {}
}
