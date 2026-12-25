/** Ventanas que se abren y se cierran con alguien que se asoma. Los tiempos, en segundos. */
export const WINDOWS = 5;
/** Lo que tarda la bola en llegar. */
export const FLIGHT = 0.4;
/** Lo que tarda en subir la persiana, y luego en asomarse alguien. */
const MOVE = 0.22;
/** De cada ventana que se abre, cuántas veces sale quien no tiene la culpa y cuántas nadie. */
const BYSTANDER = 0.16;
const NOBODY = 0.14;

export type Guest = number | 'bystander' | null;

export interface Window {
  /** Empieza en negativo: lo que falta para que se abra. */
  age: number;
  /** Cuánto dura abierta. */
  life: number;
  /** Posición en el equipo rival, quien no tiene la culpa o nadie. */
  guest: Guest;
  isHit: boolean;
}

const between = (min: number, max: number) => min + Math.random() * (max - min);
const ramp = (value: number) => Math.min(1, Math.max(0, value));

function newWindow(others: Window[], team: number, wait: number): Window {
  const seen = others.map(({ guest }) => guest);
  const free = Array.from({ length: team }, (_, i) => i).filter((i) => !seen.includes(i));
  const roll = Math.random();
  let guest: Guest = free[Math.floor(Math.random() * free.length)] ?? null;
  // Siempre hay al menos uno del equipo asomado o a punto
  if (free.length < team) {
    if (roll < NOBODY) guest = null;
    else if (roll < NOBODY + BYSTANDER && !seen.includes('bystander')) guest = 'bystander';
  }
  return { age: -wait, life: between(1.9, 2.8), guest, isHit: false };
}

export function newWindows(team: number): Window[] {
  const windows: Window[] = [];
  for (let i = 0; i < WINDOWS; i++) windows.push(newWindow(windows, team, 0.3 + i * 0.6));
  return windows.sort(() => Math.random() - 0.5);
}

export function passWindows(windows: Window[], team: number, seconds: number): Window[] {
  const next = windows.map((window) => ({ ...window, age: window.age + seconds }));
  next.forEach((window, i) => {
    if (window.age >= window.life) next[i] = newWindow(next.filter((other) => other !== window), team, between(0.5, 1.5));
  });
  return next;
}

/** Persiana subida, de 0 a 1. */
export const openingOf = ({ age, life }: Window) => ramp(Math.min(age, life - age) / MOVE);
/** Cuánto asoma quien está dentro, de 0 a 1. */
export const peekOf = ({ age, life, guest }: Window) => (guest === null ? 0 : ramp(Math.min(age, life - age) / MOVE - 1));

/** Lo que pasa si la bola llega ahora. */
export function landing(window: Window): 'closed' | 'empty' | 'bystander' | 'hit' {
  if (openingOf(window) < 0.5) return 'closed';
  if (peekOf(window) < 0.3 || window.isHit) return 'empty';
  return window.guest === 'bystander' ? 'bystander' : 'hit';
}

/** Le ha dado: tose un momento y se esconde. */
export const hitWindow = (window: Window): Window => ({ ...window, isHit: true, life: window.age + 1.1 });
