import { between } from './chance';
import type { Point } from './chapter';

/** Ascuas que saltan de la hoguera a una mantita. Medidas del dibujo y tiempos en segundos. */
export const CAMP = { width: 360, height: 430 };
export const FIRE: Point = [180, 150];
/** Esquinas de la mantita. */
export const BLANKET: [Point, Point] = [[34, 272], [326, 408]];
/** Petardos de cada tanda. Desde la segunda, uno es de los gordos: no se puede apagar. */
const ROUNDS = [1, 2, 2, 3, 3, 4];
export const CRACKERS = ROUNDS.reduce((sum, count) => sum + count, 0);
export const MOST_HOLES = 5;
/** Lo que tarda un petardo en caer al fuego, en la primera tanda y en la última, y lo que se llevan entre sí. */
const FUSE = [1.15, 0.85];
const STAGGER = 0.35;
const FLIGHT = [0.8, 1.4] as const;
/** Lo que tarda un ascua posada en quemar la mantita. */
const BURN = 2.2;

export interface Ember {
  id: number;
  to: Point;
  age: number;
  flight: number;
}

export interface Cracker {
  id: number;
  from: Point;
  /** Negativo mientras no ha salido. */
  age: number;
  fuse: number;
  isBig: boolean;
}

export interface EmberWatch {
  round: number;
  /** Petardos ya lanzados. */
  thrown: number;
  /** Los que van por el aire. */
  crackers: Cracker[];
  untilNext: number;
  embers: Ember[];
  holes: Point[];
  lastId: number;
}

export type EmberEvent = 'round' | 'boom' | 'hole';

export const newEmberWatch = (): EmberWatch => ({
  round: 0, thrown: 0, crackers: [], untilNext: 0.6, embers: [], holes: [], lastId: 0,
});

export const isSafe = ({ round, crackers, embers }: EmberWatch) =>
  round >= ROUNDS.length && crackers.length === 0 && embers.length === 0;

function burst(watch: EmberWatch, count: number) {
  const [[left, top], [right, bottom]] = BLANKET;
  for (let i = 0; i < count; i++) {
    watch.lastId += 1;
    // Repartidas a lo ancho, para que no caiga una encima de otra
    const x = left + 24 + ((i + Math.random() * 0.8) / count) * (right - left - 48);
    watch.embers.push({ id: watch.lastId, to: [x, between(top + 22, bottom - 22)], age: 0, flight: between(...FLIGHT) });
  }
}

function throwRound(watch: EmberWatch) {
  const count = ROUNDS[watch.round];
  const progress = watch.round / (ROUNDS.length - 1);
  const isLeftFirst = Math.random() < 0.5;
  for (let i = 0; i < count; i++) {
    watch.lastId += 1;
    const isLeft = (i % 2 === 0) === isLeftFirst;
    watch.crackers.push({
      id: watch.lastId,
      from: [isLeft ? 20 : CAMP.width - 20, between(50, 150)],
      age: -i * STAGGER,
      fuse: FUSE[0] + (FUSE[1] - FUSE[0]) * progress,
      isBig: watch.round > 0 && i === 0,
    });
  }
  watch.thrown += count;
  watch.round += 1;
}

export function crackerAt({ from, age, fuse }: Cracker): Point {
  const t = Math.min(1, Math.max(0, age / fuse));
  return [from[0] + (FIRE[0] - from[0]) * t, from[1] + (FIRE[1] - from[1]) * t - Math.sin(t * Math.PI) * 70];
}

export function emberAt({ to, age, flight }: Ember): Point {
  const t = Math.min(1, age / flight);
  return [FIRE[0] + (to[0] - FIRE[0]) * t, FIRE[1] + (to[1] - FIRE[1]) * t - Math.sin(t * Math.PI) * 95];
}

/** Lo que le falta a un ascua posada para hacer un agujero, de 1 a 0. */
export const charOf = ({ age, flight }: Ember) => Math.min(1, Math.max(0, 1 - (age - flight) / BURN));

export function passEmberTime(watch: EmberWatch, seconds: number): EmberEvent[] {
  const events: EmberEvent[] = [];
  if (watch.crackers.length === 0 && watch.round < ROUNDS.length && (watch.untilNext -= seconds) <= 0) {
    throwRound(watch);
    watch.untilNext = between(1.9, 2.4);
    events.push('round');
  }
  watch.crackers = watch.crackers.filter((cracker) => {
    cracker.age += seconds;
    if (cracker.age < cracker.fuse) return true;
    burst(watch, cracker.isBig ? 3 : 2);
    events.push('boom');
    return false;
  });
  watch.embers = watch.embers.filter((ember) => {
    ember.age += seconds;
    if (charOf(ember) > 0) return true;
    watch.holes.push(ember.to);
    events.push('hole');
    return false;
  });
  return events;
}

export function putOut(watch: EmberWatch, id: number) {
  watch.embers = watch.embers.filter((ember) => ember.id !== id);
}

/** Apagado en el aire no suelta ascuas. Los gordos no se apagan. */
export function catchCracker(watch: EmberWatch, id: number): 'caught' | 'big' | null {
  const cracker = watch.crackers.find((candidate) => candidate.id === id);
  if (!cracker) return null;
  if (cracker.isBig) return 'big';
  watch.crackers = watch.crackers.filter((other) => other !== cracker);
  return 'caught';
}
