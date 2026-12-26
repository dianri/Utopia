/** Esconderse de un monstruo con un perro y una bengala. Distancias y medidores de 0 a 1; tiempos en segundos. */
export const NIGHT = 34;
export const MOST_SCARES = 3;
/** Lo que se acerca el monstruo por segundo, al principio y al final, y lo que huye de la bengala. */
const CREEP = [0.25, 0.42];
const FLEE = 0.95;
/** Segundos de luz que da la bengala entera. */
const FUEL = 11;
/** Lo que se pone nervioso el perro por segundo, al principio y al final, y lo que calma una caricia. */
const NERVES = [0.13, 0.25];
const STROKE = 0.2;
/** Donde se planta el monstruo al oír un ladrido. */
const HEARD = 0.12;

export interface Hideout {
  clock: number;
  /** A cuánto está el monstruo: 0 es encima. */
  gap: number;
  fuel: number;
  nerves: number;
  scares: number;
}

export type HideoutEvent = 'bark' | 'scare' | 'burnt';

export const newHideout = (): Hideout => ({ clock: 0, gap: 1, fuel: 1, nerves: 0.2, scares: 0 });
export const isDawn = ({ clock }: Hideout) => clock >= NIGHT;

const ramp = ([from, to]: number[], { clock }: Hideout) => from + (to - from) * Math.min(1, clock / NIGHT);

export const stroke = (hide: Hideout) => {
  hide.nerves = Math.max(0, hide.nerves - STROKE);
};

/** `isLit` mientras se levanta la bengala. */
export function passHideoutTime(hide: Hideout, isLit: boolean, seconds: number): HideoutEvent | null {
  hide.clock += seconds;
  const isBurning = isLit && hide.fuel > 0;
  hide.gap = Math.min(1, hide.gap + (isBurning ? FLEE : -ramp(CREEP, hide)) * seconds);
  hide.nerves += ramp(NERVES, hide) * seconds;
  if (hide.gap <= 0) {
    hide.scares += 1;
    hide.gap = 1;
    return 'scare';
  }
  if (hide.nerves >= 1) {
    hide.nerves = 0.4;
    hide.gap = Math.min(hide.gap, HEARD);
    return 'bark';
  }
  if (isBurning) {
    hide.fuel = Math.max(0, hide.fuel - seconds / FUEL);
    if (hide.fuel === 0) return 'burnt';
  }
  return null;
}
