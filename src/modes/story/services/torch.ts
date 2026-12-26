import { between } from './chance';
import type { Point } from './chapter';
import { distance } from './streets';

/** Sombras en la oscuridad y una linterna. Medidas del dibujo y tiempos en segundos. */
export const FIELD = { width: 360, height: 430 };
export const HERE: Point = [180, 404];
export const MOST_SCARES = 3;
/** Radio de la luz, y el del detective. */
export const LIGHT = 58;
export const WIDE_LIGHT = 78;
/** Lo que hay que alumbrar una sombra para saber qué es. */
const LOOK = 1.7;
/** El monstruo se acerca cuando no le da la luz, más deprisa cuantas más sombras se han descubierto. */
const CREEP = [48, 74];
const RETREAT = 330;
const TOUCH = 62;
/** Sitios de las sombras. Se reparten al azar. */
const SPOTS: Point[] = [[62, 92], [178, 70], [298, 104], [110, 186], [250, 196], [58, 282], [302, 290]];
export const MOST_SHADES = SPOTS.length;

export interface Shade {
  at: Point;
  /** De 0 a 1: en 1 ya se sabe qué es. */
  seen: number;
}

export interface TorchHunt {
  shades: Shade[];
  monster: Point;
  /** Si le está dando la luz. */
  isLit: boolean;
  scares: number;
  radius: number;
  /** Lo que corre el monstruo respecto a lo normal. */
  pace: number;
}

export type TorchEvent = { type: 'found'; shade: number } | { type: 'repelled' } | { type: 'scare' };

/** Sale por arriba, lejos de quien juega. */
const lair = (): Point => [between(40, FIELD.width - 40), 24];

export function newTorchHunt(shades: number, { radius = LIGHT, pace = 1 } = {}): TorchHunt {
  const spots = [...SPOTS].sort(() => Math.random() - 0.5).slice(0, shades);
  return { shades: spots.map((at) => ({ at, seen: 0 })), monster: lair(), isLit: false, scares: 0, radius, pace };
}

export const isFound = ({ seen }: Shade) => seen >= 1;
export const isAllFound = ({ shades }: TorchHunt) => shades.every(isFound);

/** `light` es a dónde apunta la linterna, o null si está apagada. */
export function passTorchTime(hunt: TorchHunt, light: Point | null, seconds: number): TorchEvent | null {
  let event: TorchEvent | null = null;
  hunt.shades.forEach((shade, i) => {
    if (isFound(shade)) return;
    if (light && distance(light, shade.at) < hunt.radius * 0.6) shade.seen += seconds / LOOK;
    else shade.seen = Math.max(0, shade.seen - seconds / (LOOK * 3));
    if (isFound(shade)) event = { type: 'found', shade: i };
  });

  const wasLit = hunt.isLit;
  hunt.isLit = light !== null && distance(light, hunt.monster) < hunt.radius * 0.85;
  const [x, y] = hunt.monster;
  const gap = distance(hunt.monster, HERE);
  const toMe: Point = [(HERE[0] - x) / (gap || 1), (HERE[1] - y) / (gap || 1)];
  if (hunt.isLit) {
    hunt.monster = [Math.min(FIELD.width - 30, Math.max(30, x - toMe[0] * RETREAT * seconds)), Math.max(24, y - toMe[1] * RETREAT * seconds)];
    return event ?? (wasLit ? null : { type: 'repelled' });
  }
  const found = hunt.shades.filter(isFound).length / hunt.shades.length;
  const speed = (CREEP[0] + (CREEP[1] - CREEP[0]) * found) * hunt.pace;
  hunt.monster = [x + toMe[0] * speed * seconds, y + toMe[1] * speed * seconds];
  if (gap < TOUCH) {
    hunt.scares += 1;
    hunt.monster = lair();
    // Con el susto se vuelve a dudar de una
    const doubted = hunt.shades.filter(isFound).at(-1);
    if (doubted) doubted.seen = 0;
    return { type: 'scare' };
  }
  return event;
}
