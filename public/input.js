// Controles. Mitad izquierda: moverse. Mitad derecha: arrastrar para apuntar y
// disparar, o tocar para disparar al enemigo más cercano.
export const STICK = 56;
const FIRE_AT = 0.5;

export const input = {
  mx: 0, my: 0, angle: 0,
  fire: false, auto: false, aiming: false,
  nade: false, reload: false,
  releaseFire: false, // el francotirador dispara al soltar
  touch: matchMedia('(pointer: coarse)').matches,
  left: null, right: null,
};

const keys = new Set();
const mouse = { x: 0, y: 0, down: false, used: false };
let pulse = 0, pulseAuto = false;

export function setupInput(canvas, isPlaying) {
  canvas.addEventListener('pointerdown', (e) => {
    if (!isPlaying()) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      Object.assign(mouse, { x: e.clientX, y: e.clientY, used: true });
      if (e.button === 0) mouse.down = true;
      if (e.button === 2) input.nade = true;
      return;
    }
    input.touch = true;
    mouse.used = false;
    const side = e.clientX < innerWidth / 2 ? 'left' : 'right';
    if (input[side]) return;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    input[side] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      Object.assign(mouse, { x: e.clientX, y: e.clientY, used: true });
      return;
    }
    for (const side of ['left', 'right']) {
      const s = input[side];
      if (!s || s.id !== e.pointerId) continue;
      s.x = e.clientX;
      s.y = e.clientY;
      // La base del joystick acompaña al dedo si se aleja mucho.
      const dx = s.x - s.x0, dy = s.y - s.y0, d = Math.hypot(dx, dy);
      if (d > STICK * 1.3) {
        s.x0 = s.x - (dx / d) * STICK * 1.3;
        s.y0 = s.y - (dy / d) * STICK * 1.3;
      }
    }
  });
  const up = (e) => {
    if (e.pointerType === 'mouse') { if (e.button === 0) mouse.down = false; return; }
    if (input.left?.id === e.pointerId) input.left = null;
    if (input.right?.id === e.pointerId) {
      if (input.releaseFire && e.type === 'pointerup') {
        pulse = 4;
        pulseAuto = stick(input.right).d < FIRE_AT;
      }
      input.right = null;
    }
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  addEventListener('keydown', (e) => {
    if (!isPlaying() || e.target.tagName === 'INPUT') return;
    keys.add(e.code);
    if (e.code === 'KeyG' || e.code === 'Space') { if (!e.repeat) input.nade = true; e.preventDefault(); }
    if (e.code === 'KeyR') input.reload = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', resetInput);

  const press = (id, field) => document.getElementById(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    input[field] = true;
  });
  press('btn-nade', 'nade');
  press('btn-reload', 'reload');
}

export function resetInput() {
  keys.clear();
  mouse.down = false;
  pulse = 0;
  input.left = input.right = null;
  input.nade = input.reload = false;
}

export function stick(s) {
  let x = (s.x - s.x0) / STICK, y = (s.y - s.y0) / STICK;
  const d = Math.hypot(x, y);
  if (d > 1) { x /= d; y /= d; }
  return { x, y, d: Math.min(1, d) };
}

// Se llama una vez por paso de simulación. (px, py): tu soldado en la pantalla.
export function readInput(px, py) {
  const has = (...c) => c.some((k) => keys.has(k));
  let mx = (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0);
  let my = (has('KeyS', 'ArrowDown') ? 1 : 0) - (has('KeyW', 'ArrowUp') ? 1 : 0);
  if (input.left) {
    const s = stick(input.left);
    mx = s.d < 0.18 ? 0 : s.x;
    my = s.d < 0.18 ? 0 : s.y;
  }
  input.mx = mx;
  input.my = my;
  input.fire = input.auto = input.aiming = false;

  if (input.right) {
    const s = stick(input.right);
    if (s.d > 0.22) { input.angle = Math.atan2(s.y, s.x); input.aiming = true; }
    if (!input.releaseFire) {
      if (s.d >= FIRE_AT) input.fire = true;
      else if (s.d <= 0.22) input.fire = input.auto = true;
    }
  } else if (pulse > 0) {
    pulse--;
    input.fire = true;
    input.auto = pulseAuto;
  } else if (mouse.used) {
    input.angle = Math.atan2(mouse.y - py, mouse.x - px);
    input.aiming = true;
    input.fire = mouse.down;
  } else if (mx || my) {
    input.angle = Math.atan2(my, mx);
  }
}
