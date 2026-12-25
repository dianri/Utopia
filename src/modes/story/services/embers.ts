import { between } from './chance';
import type { Point } from './chapter';

/** Ascuas que saltan de la hoguera a una mantita. Medidas del dibujo y tiempos en segundos. */
export const CAMP = { width: 360, height: 430 };
export const FIRE: Point = [180, 150];
/** Esquinas de la mantita. */
export const BLANKET: [Point, Point] = [[34, 272], [326, 408]];
export const CRACKERS = 7;
export const MOST_HOLES = 4;
/** Lo que tarda el petardo en caer al fuego, y un ascua en llegar a la mantita y en quemarla. */
const FUSE = 1.25;
const FLIGHT = [1, 1.7] as const;
const BURN = 2;

export interface Ember {
  id: number;
  to: Point;
  age: number;
  flight: number;
}

export interface EmberWatch {
  /** Petardos ya lanzados. */
  thrown: number;
  /** El que va por el aire: desde dónde y cuánto lleva. */
  cracker: { from: Point; age: number } | null;
  untilNext: number;
  embers: Ember[];
  holes: Point[];
  lastId: number;
}

export type EmberEvent = 'cracker' | 'boom' | 'hole';

export const newEmberWatch = (): EmberWatch => ({ thrown: 0, cracker: null, untilNext: 0.6, embers: [], holes: [], lastId: 0 });

export const isSafe = ({ thrown, cracker, embers }: EmberWatch) => thrown >= CRACKERS && !cracker && embers.length === 0;

function burst(watch: EmberWatch, count: number) {
  const [[left, top], [right, bottom]] = BLANKET;
  for (let i = 0; i < count; i++) {
    watch.lastId += 1;
    // Repartidas a lo ancho, para que no caiga una encima de otra
    const x = left + 24 + ((i + Math.random() * 0.8) / count) * (right - left - 48);
    watch.embers.push({ id: watch.lastId, to: [x, between(top + 22, bottom - 22)], age: 0, flight: between(...FLIGHT) });
  }
}

export function crackerAt({ from, age }: NonNullable<EmberWatch['cracker']>): Point {
  const t = Math.min(1, age / FUSE);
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
  if (watch.cracker) {
    watch.cracker.age += seconds;
    if (watch.cracker.age >= FUSE) {
      watch.cracker = null;
      burst(watch, 2 + Math.ceil(watch.thrown / 2));
      watch.untilNext = between(2.4, 3);
      events.push('boom');
    }
  } else if (watch.thrown < CRACKERS && (watch.untilNext -= seconds) <= 0) {
    watch.thrown += 1;
    watch.cracker = { from: [Math.random() < 0.5 ? 20 : CAMP.width - 20, between(60, 130)], age: 0 };
    events.push('cracker');
  }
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

/** Apagado en el aire cae mojado: el siguiente llega antes, pero no saltan ascuas. */
export function catchCracker(watch: EmberWatch) {
  if (!watch.cracker) return false;
  watch.cracker = null;
  watch.untilNext = between(1, 1.6);
  return true;
}
