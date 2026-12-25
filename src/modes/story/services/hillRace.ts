import type { Point } from './chapter';

/** Subir un cerro, beber arriba y bajar. Distancias en metros y tiempos en segundos. */
const PROFILE: Point[] = [[-60, 0], [0, 0], [16, 5], [34, 27], [50, 31], [70, 56], [84, 60], [100, 80], [108, 80], [205, 0], [280, 0]];
export const TOP = 103;
export const FINISH = 205;
export const ROCKS = [124, 138, 150, 163, 175, 189];

const RUN = 9;
const WALK = 2.4;
const DOWNHILL = 13;
const JUMP_SECONDS = 0.62;
const RIVAL_UP = 5.9;
const RIVAL_DRINK = 3.5;
const RIVAL_DOWN = 10.5;
/** Tramo del chorro, de 0 a 1, en el que se bebe. */
export const SIP: Point = [0.32, 0.62];

export interface HillRace {
  x: number;
  phase: 'up' | 'drink' | 'down' | 'won' | 'lost';
  isRunning: boolean;
  /** Fuerzas, de 0 a 1. */
  strength: number;
  /** Lo que falta para volver a moverse tras quedarse sin fuerzas, tropezar o llevarse el chorro. */
  stun: number;
  /** Lo que queda en el aire. */
  air: number;
  clock: number;
  rival: number;
  rivalDrink: number;
  passed: number;
}

export type HillEvent = 'exhausted' | 'arrived' | 'tripped';

export const newHillRace = (): HillRace => ({
  x: 0, phase: 'up', isRunning: false, strength: 1, stun: 0, air: 0, clock: 0, rival: 3, rivalDrink: RIVAL_DRINK, passed: 0,
});

export function heightAt(x: number) {
  const next = Math.max(1, PROFILE.findIndex(([at]) => at >= x));
  const [[fromX, fromY], [toX, toY]] = [PROFILE[next - 1], PROFILE[next]];
  return fromY + ((toY - fromY) * (x - fromX)) / (toX - fromX);
}

/** En una cuesta fuerte cansa el doble correr. */
export const isSteep = (x: number) => heightAt(x + 0.5) - heightAt(x - 0.5) > 0.9;

/** Altura del salto, de 0 a 1. */
export const liftOf = ({ air }: HillRace) => (air > 0 ? Math.sin((air / JUMP_SECONDS) * Math.PI) : 0);

/** Fuerza del chorro de la fuente, de 0 a 1: sube y baja sin un ritmo fijo. */
export const jetOf = ({ clock }: HillRace) => 0.5 + 0.5 * Math.sin(clock * 2 + Math.sin(clock * 1.1) * 1.2);

export function passHillTime(race: HillRace, seconds: number): HillEvent | null {
  race.clock += seconds;
  if (race.rival < TOP) race.rival += RIVAL_UP * seconds;
  else if (race.rivalDrink > 0) race.rivalDrink -= seconds;
  else race.rival += RIVAL_DOWN * seconds;
  if (race.rival >= FINISH) {
    race.phase = 'lost';
    return null;
  }

  if (race.stun > 0) {
    race.stun -= seconds;
    if (race.phase === 'up') race.strength = Math.min(1, race.strength + 0.25 * seconds);
    return null;
  }
  if (race.phase === 'up') {
    race.x += (race.isRunning ? RUN : WALK) * seconds;
    race.strength += (race.isRunning ? (isSteep(race.x) ? -0.42 : -0.2) : 0.34) * seconds;
    race.strength = Math.min(1, race.strength);
    if (race.x >= TOP) {
      race.phase = 'drink';
      race.x = TOP;
      return 'arrived';
    }
    if (race.strength <= 0) {
      race.strength = 0;
      race.stun = 2;
      return 'exhausted';
    }
  } else if (race.phase === 'down') {
    race.air = Math.max(0, race.air - seconds);
    race.x += DOWNHILL * seconds;
    if (race.x >= FINISH) race.phase = 'won';
    else if (race.x >= ROCKS[race.passed]) {
      race.passed += 1;
      if (liftOf(race) < 0.35) {
        race.stun = 1.2;
        race.air = 0;
        return 'tripped';
      }
    }
  }
  return null;
}

/** Bebe de la fuente. Null si no es el momento de beber. */
export function drink(race: HillRace): 'sip' | 'eye' | 'dry' | null {
  if (race.phase !== 'drink' || race.stun > 0) return null;
  const jet = jetOf(race);
  if (jet >= SIP[0] && jet <= SIP[1]) {
    race.phase = 'down';
    return 'sip';
  }
  race.stun = jet > SIP[1] ? 1.3 : 0.6;
  return jet > SIP[1] ? 'eye' : 'dry';
}

export function jump(race: HillRace) {
  if (race.phase !== 'down' || race.air > 0 || race.stun > 0) return false;
  race.air = JUMP_SECONDS;
  return true;
}
