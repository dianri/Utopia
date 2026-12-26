import { between } from './chance';
import type { Point } from './chapter';
import { distance } from './streets';

/** Deshacer un lío de hilos: hay que mover los nudos hasta que ningún hilo se cruce. */
export const YARN = { width: 360, height: 400 };
/** Nudos, hilos y segundos de cada ronda. */
export const ROUNDS = [
  { knots: 5, threads: 6, seconds: 45 },
  { knots: 7, threads: 9, seconds: 60 },
  { knots: 8, threads: 11, seconds: 80 },
];
/** Cada cuánto vuelve a enredar el monstruo, desde la segunda ronda. */
const MEDDLE = 17;
const EDGE = 34;
/** Con menos cruces que estos, el lío sale regalado. */
const FEWEST_CROSSINGS = 3;

export type Thread = [from: number, to: number];

export interface Tangle {
  round: number;
  knots: Point[];
  threads: Thread[];
  left: number;
  untilMeddle: number;
}

/** De qué lado de la recta a-b queda c. */
const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Los hilos que comparten nudo no se cruzan. */
export function isCrossing(knots: Point[], one: Thread, other: Thread) {
  if (one.some((knot) => other.includes(knot))) return false;
  const [a, b, c, d] = [...one, ...other].map((knot) => knots[knot]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Los hilos que se cruzan con alguno. */
export const crossed = ({ knots, threads }: Pick<Tangle, 'knots' | 'threads'>) =>
  threads.map((one) => threads.some((other) => other !== one && isCrossing(knots, one, other)));

export const isUntangled = (tangle: Tangle) => !crossed(tangle).includes(true);

export const inYarn = ([x, y]: Point): Point => [
  Math.min(YARN.width - EDGE, Math.max(EDGE, x)),
  Math.min(YARN.height - EDGE, Math.max(EDGE, y)),
];

/** Hilos sin ningún cruce sobre unos nudos colocados: así siempre tiene solución. */
function weave(solved: Point[], wanted: number): Thread[] {
  const all: Thread[] = solved.flatMap((_, i) => solved.slice(i + 1).map((_, j): Thread => [i, i + 1 + j]));
  const threads: Thread[] = [];
  // Primero los que dejan menos nudos sueltos, y de esos los más cortos
  const degree = (knot: number) => threads.filter((thread) => thread.includes(knot)).length;
  while (threads.length < wanted) {
    const [next] = all
      .filter((thread) => !threads.includes(thread) && threads.every((other) => !isCrossing(solved, thread, other)))
      .sort((a, b) => degree(a[0]) + degree(a[1]) - degree(b[0]) - degree(b[1]) || distance(solved[a[0]], solved[a[1]]) - distance(solved[b[0]], solved[b[1]]));
    if (!next) break;
    threads.push(next);
  }
  return threads;
}

export function newTangle(round: number, extraSeconds = 0): Tangle {
  const { knots, threads: wanted, seconds } = ROUNDS[round];
  const solved = Array.from({ length: knots }, (): Point => [between(0, 1), between(0, 1)]);
  const threads = weave(solved, wanted);
  const onRing = (slot: number): Point => {
    const angle = (slot / knots) * Math.PI * 2 - Math.PI / 2;
    return [YARN.width / 2 + Math.cos(angle) * 132, YARN.height / 2 + Math.sin(angle) * 146];
  };
  let best: Point[] = [];
  let most = -1;
  for (let i = 0; i < 40 && most < FEWEST_CROSSINGS + round * 2; i++) {
    const order = solved.map((_, slot) => slot).sort(() => Math.random() - 0.5);
    const placed = order.map(onRing);
    const count = crossed({ knots: placed, threads }).filter(Boolean).length;
    if (count > most) [best, most] = [placed, count];
  }
  return { round, knots: best, threads, left: seconds + extraSeconds, untilMeddle: MEDDLE };
}

/** Pasa el tiempo. Devuelve verdadero si el monstruo acaba de enredar. `held` es el nudo que se está moviendo. */
export function passTangleTime(tangle: Tangle, held: number | null, seconds: number): boolean {
  tangle.left = Math.max(0, tangle.left - seconds);
  if (tangle.round === 0 || (tangle.untilMeddle -= seconds) > 0) return false;
  tangle.untilMeddle = MEDDLE;
  const free = tangle.knots.map((_, knot) => knot).filter((knot) => knot !== held);
  const [a, b] = free.sort(() => Math.random() - 0.5);
  [tangle.knots[a], tangle.knots[b]] = [tangle.knots[b], tangle.knots[a]];
  return true;
}
