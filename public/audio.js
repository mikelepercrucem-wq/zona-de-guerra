// Efectos de sonido generados en el momento: no hace falta descargar archivos.
let ctx = null, master = null, noise = null;
let muted = false;
try { muted = localStorage.getItem('zg-mute') === '1'; } catch {}

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('zg-mute', muted ? '1' : '0'); } catch {}
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function burst(vol, dur, freq, end) {
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(end, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5, dur);
}

function tone(vol, dur, from, to, type = 'sine', delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}

const SOUNDS = {
  asalto: (v) => { burst(0.5 * v, 0.11, 4200, 500); tone(0.3 * v, 0.07, 190, 60); },
  escopeta: (v) => { burst(0.9 * v, 0.28, 3000, 200); tone(0.5 * v, 0.16, 140, 40); },
  sniper: (v) => { burst(0.9 * v, 0.45, 6500, 250); tone(0.45 * v, 0.2, 260, 40); },
  boom: (v) => { burst(1.2 * v, 0.8, 1400, 60); tone(0.9 * v, 0.5, 110, 28); },
  hit: (v) => tone(0.22 * v, 0.05, 1500, 900, 'square'),
  hurt: (v) => tone(0.4 * v, 0.14, 220, 90, 'sawtooth'),
  kill: (v) => { tone(0.3 * v, 0.09, 660, 660, 'triangle'); tone(0.3 * v, 0.16, 990, 990, 'triangle', 0.08); },
  pickup: (v) => { tone(0.25 * v, 0.08, 520, 700, 'triangle'); tone(0.25 * v, 0.1, 780, 1000, 'triangle', 0.07); },
  good: (v) => [440, 554, 659].forEach((f, i) => tone(0.25 * v, 0.2, f, f, 'triangle', i * 0.1)),
  bad: (v) => [330, 262].forEach((f, i) => tone(0.25 * v, 0.24, f, f, 'triangle', i * 0.14)),
  reload: (v) => { burst(0.2 * v, 0.05, 5000, 2000); tone(0.1 * v, 0.04, 900, 500, 'square', 0.1); },
};

export function play(name, vol = 1) {
  if (!ctx || muted || vol < 0.03 || ctx.state !== 'running') return;
  SOUNDS[name]?.(vol);
}
