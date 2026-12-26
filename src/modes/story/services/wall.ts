import { between } from './chance';

/** Pelea contra un muro: se salta cuando la fuerza está en su punto. Todo va de 0 a 1 y en segundos. */
export const HEIGHT = 5;
export const MOST_RIPS = 4;
/** Ancho del punto bueno y lo que tarda la fuerza en ir y volver, según lo que se ha subido. */
const ZONES = [0.3, 0.27, 0.24, 0.21, 0.18];
const SWINGS = [2.1, 1.9, 1.7, 1.5, 1.35];
const NIMBLE = 0.07;

export interface Climb {
  /** Lo que se le ha ganado al muro, de 0 a `HEIGHT`. */
  height: number;
  /** Rotos del pantalón. */
  rips: number;
  clock: number;
  zone: number;
  /** Trepa mejor de lo normal. */
  isNimble: boolean;
}

const newZone = (width: number) => between(0.3, 0.98 - width);

export const widthOf = ({ height, isNimble }: Climb) => ZONES[Math.min(height, ZONES.length - 1)] + (isNimble ? NIMBLE : 0);

export const newClimb = (isNimble = false): Climb => ({ height: 0, rips: 0, clock: 0, zone: newZone(ZONES[0]), isNimble });

/** La fuerza de ahora mismo: sube y baja a ritmo constante. */
export function forceOf({ clock, height }: Climb) {
  const t = (clock / SWINGS[Math.min(height, SWINGS.length - 1)]) % 1;
  return t < 0.5 ? t * 2 : 2 - t * 2;
}

/** Salta. Si se queda corto o se pasa, baja un trozo y se rompe el pantalón. */
export function leap(climb: Climb): 'up' | 'short' | 'far' {
  const force = forceOf(climb);
  const result = force < climb.zone ? 'short' : force > climb.zone + widthOf(climb) ? 'far' : 'up';
  if (result === 'up') climb.height += 1;
  else {
    climb.rips += 1;
    climb.height = Math.max(0, climb.height - 1);
  }
  climb.clock = 0;
  climb.zone = newZone(widthOf(climb));
  return result;
}
