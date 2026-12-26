import { between } from './chance';
import type { Point } from './chapter';
import { distance } from './streets';

/** Limpiar un coche sin respirar. Medidas del dibujo y tiempos en segundos. */
export const CAR = { width: 360, height: 380 };
export const MOST_GAGS = 3;
/** Lo que hay que frotar cada mancha, y a qué distancia llega la bayeta. */
const RUB = 500;
const CLOTH = 36;
/** Lo que se aguanta sin respirar, y lo que se tarda en llenar los pulmones. */
const HOLD = 4.2;
const REFILL = 1.7;
/** Lo que dura una arcada. */
const GAG = 1.5;
/** Cada cuánto sale una mancha nueva, y cuántas. */
const RELAPSE = [5, 7] as const;
const MOST_RELAPSES = 4;
const SPOTS: Point[] = [[70, 92], [150, 70], [240, 84], [300, 132], [60, 176], [138, 158], [222, 172], [292, 222], [84, 262], [176, 254]];

export interface Stain {
  id: number;
  at: Point;
  /** De 1, recién caída, a 0, limpia. */
  dirt: number;
}

export interface Scrub {
  stains: Stain[];
  breath: number;
  gags: number;
  /** Lo que queda de arcada: mientras, no se puede limpiar. */
  gagging: number;
  untilRelapse: number;
  relapses: number;
  lastId: number;
}

export type ScrubEvent = 'gag' | 'relapse';

export const newScrub = (): Scrub => ({
  stains: SPOTS.map((at, id) => ({ id, at, dirt: 1 })), breath: 1, gags: 0, gagging: 0,
  untilRelapse: RELAPSE[1], relapses: 0, lastId: SPOTS.length - 1,
});

export const isClean = ({ stains }: Scrub) => stains.length === 0;

function stain(scrub: Scrub) {
  const free = SPOTS.filter((spot) => scrub.stains.every(({ at }) => distance(at, spot) > 20));
  if (free.length === 0) return;
  scrub.lastId += 1;
  scrub.stains.push({ id: scrub.lastId, at: free[Math.floor(Math.random() * free.length)], dirt: 1 });
}

/** Pasa la bayeta de un punto a otro. */
export function rub(scrub: Scrub, from: Point, to: Point): number {
  if (scrub.gagging > 0) return 0;
  const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const before = scrub.stains.length;
  for (const spot of scrub.stains) {
    if (distance(spot.at, middle) < CLOTH) spot.dirt -= Math.min(60, distance(from, to)) / RUB;
  }
  scrub.stains = scrub.stains.filter(({ dirt }) => dirt > 0);
  return before - scrub.stains.length;
}

/** `isInside` mientras el dedo está en la pantalla: dentro del coche no se respira. */
export function passScrubTime(scrub: Scrub, isInside: boolean, seconds: number): ScrubEvent[] {
  const events: ScrubEvent[] = [];
  scrub.gagging = Math.max(0, scrub.gagging - seconds);
  const isHolding = isInside && scrub.gagging === 0;
  scrub.breath = Math.min(1, Math.max(0, scrub.breath + seconds * (isHolding ? -1 / HOLD : 1 / REFILL)));
  if (isHolding && scrub.breath === 0) {
    scrub.gags += 1;
    scrub.gagging = GAG;
    stain(scrub);
    stain(scrub);
    events.push('gag');
  }
  if (scrub.relapses < MOST_RELAPSES && (scrub.untilRelapse -= seconds) <= 0) {
    scrub.relapses += 1;
    scrub.untilRelapse = between(...RELAPSE);
    stain(scrub);
    events.push('relapse');
  }
  return events;
}
