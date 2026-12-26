import { between, oneOf } from './chance';

/** Conducir con cuidado de no despertar a quien duerme. Medidas del dibujo y tiempos en segundos. */
export const ROAD = { width: 360, height: 420 };
export const CAR_Y = 330;
export const MOST_JOLTS = 3;
/** Metros de dibujo hasta la casa. */
export const TRIP = 6200;
const LANES = [96, 180, 264];
const [LEFT, RIGHT] = [78, 282];
/** Lo que corre la carretera, al salir y al llegar. */
const SPEED = [165, 235];
const STEER = 330;
const ROW_GAP = 235;
/** Lo que se perdona al rozar: ancho y largo del choque. */
const HIT_X = 40;
const HIT_Y = 40;
const SHEEP_SPEED = 34;
/** Tras un bote, lo que tarda en poder dar otro. */
const TRUCE = 1.2;

export type HazardKind = 'hole' | 'rock' | 'sheep';

export interface Hazard {
  id: number;
  kind: HazardKind;
  x: number;
  /** Distancia desde la salida. */
  at: number;
  /** Hacia dónde anda, si anda. */
  drift: number;
}

export interface Drive {
  x: number;
  gone: number;
  hazards: Hazard[];
  jolts: number;
  truce: number;
}

export function newDrive(): Drive {
  const hazards: Hazard[] = [];
  let free = 1;
  for (let at = 620; at < TRIP - 350; at += ROW_GAP) {
    // El hueco libre se mueve como mucho un carril cada vez
    free = Math.min(2, Math.max(0, free + oneOf([-1, 0, 1])));
    const blocked = [0, 1, 2].filter((lane) => lane !== free);
    const count = Math.random() < 0.25 + (at / TRIP) * 0.45 ? 2 : 1;
    if (count === 1 && Math.random() < 0.3) {
      hazards.push({ id: hazards.length, kind: 'sheep', x: free === 0 ? RIGHT : LEFT, at, drift: free === 0 ? -1 : 1 });
      continue;
    }
    for (const lane of blocked.sort(() => Math.random() - 0.5).slice(0, count)) {
      hazards.push({ id: hazards.length, kind: oneOf(['hole', 'hole', 'rock'] as const), x: LANES[lane] + between(-8, 8), at, drift: 0 });
    }
  }
  return { x: 180, gone: 0, hazards, jolts: 0, truce: 0 };
}

export const isHome = ({ gone }: Drive) => gone >= TRIP;
/** Altura a la que se ve algo de la carretera. */
export const heightOf = ({ gone }: Drive, { at }: Hazard) => CAR_Y - (at - gone);
export const inSight = (drive: Drive) => drive.hazards.filter((hazard) => heightOf(drive, hazard) > -50 && heightOf(drive, hazard) < ROAD.height + 50);

/** `goal` es hacia donde se gira, o null si se sigue recto. Devuelve con qué se ha dado un bote. */
export function passDriveTime(drive: Drive, goal: number | null, seconds: number): HazardKind | null {
  drive.truce = Math.max(0, drive.truce - seconds);
  drive.gone = Math.min(TRIP, drive.gone + (SPEED[0] + (SPEED[1] - SPEED[0]) * (drive.gone / TRIP)) * seconds);
  if (goal !== null) {
    const gap = Math.min(RIGHT, Math.max(LEFT, goal)) - drive.x;
    drive.x += Math.sign(gap) * Math.min(Math.abs(gap), STEER * seconds);
  }
  for (const hazard of inSight(drive)) hazard.x += hazard.drift * SHEEP_SPEED * seconds;
  if (drive.truce > 0) return null;
  const hit = drive.hazards.find((hazard) => Math.abs(hazard.x - drive.x) < HIT_X && Math.abs(heightOf(drive, hazard) - CAR_Y) < HIT_Y);
  if (!hit) return null;
  drive.jolts += 1;
  drive.truce = TRUCE;
  return hit.kind;
}
