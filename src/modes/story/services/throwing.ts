/** Física del lanzamiento, en las unidades del dibujo (360 × 300). */
export const HAND = { x: 74, y: 206 };
export const WINDOW = { x: 222, y: 98, width: 78, height: 66 };
const GRAVITY = 420;
const POWER = 4.6;
const MAX_PULL = 110;
const FLOOR = 262;

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Tirar hacia atrás y soltar, como un tirachinas. */
export function launch(dx: number, dy: number): Ball {
  const pull = Math.hypot(dx, dy) || 1;
  const strength = (Math.min(pull, MAX_PULL) / pull) * POWER;
  return { ...HAND, vx: -dx * strength, vy: -dy * strength };
}

export function fly(ball: Ball, seconds: number): Ball {
  return {
    x: ball.x + ball.vx * seconds,
    y: ball.y + ball.vy * seconds + (GRAVITY * seconds * seconds) / 2,
    vx: ball.vx,
    vy: ball.vy + GRAVITY * seconds,
  };
}

/** Parte abierta de la ventana, de 0 a 1. La persiana baja desde arriba y da tiempo a apuntar. */
export const opening = (clock: number) => Math.min(1, Math.max(0, 0.75 + Math.sin(clock * 1.7) * 0.9));

/** Qué le ha pasado a la bola al ir de `from` a `to`. */
export function landing(from: Ball, to: Ball, open: number): 'in' | 'wall' | 'floor' | null {
  // La fachada está en el plano del dibujo: cuenta cuando la bola cae sobre la ventana
  if (to.y > FLOOR) return 'floor';
  if (to.x > 372 || to.x < -12) return 'wall';
  const isOver = to.x > WINDOW.x + 6 && to.x < WINDOW.x + WINDOW.width - 6 && to.y > WINDOW.y && to.y < WINDOW.y + WINDOW.height;
  if (!isOver || to.vy < 0 || from === to) return null;
  return to.y > WINDOW.y + WINDOW.height * (1 - open) ? 'in' : 'wall';
}
