/** Reglas del duelo de cuerda: al mejor de tres, con tirones a ritmo, aguantes, resbalones y peleas del rival. */
export const WINS_NEEDED = 2;
/** Cada ronda es más rápida, con menos zona verde y un rival más fuerte. */
const ROUNDS = [
  { swing: 1.7, zone: 0.28, drag: 5 },
  { swing: 1.45, zone: 0.24, drag: 6.5 },
  { swing: 1.25, zone: 0.21, drag: 8 },
];
/** Entre un tirón y el siguiente: aporrear la pantalla no sirve, salvo cuando el rival está a otra cosa. */
const REST = 0.32;
const FREE_REST = 0.09;
const FREE_GAIN = 6;
const MISS = 9;
/** Lo que se pierde por segundo cuando pegan el tirón: sin clavar los pies y clavándolos. */
const YANK = { loose: 34, braced: 3 };

const SECONDS = { calm: 3, warning: 1, yank: 1.7, slipping: 1.9, fighting: 2.2 };
export type TugMoment = keyof typeof SECONDS;
/** Lo que hace el rival entre ratos de calma. Cada ronda empieza dos más adelante, para verlo todo. */
const TURNS: TugMoment[] = ['warning', 'slipping', 'warning', 'fighting'];
/** El rival no tira: vale tocar muy rápido. */
export const isDistracted = (moment: TugMoment) => moment === 'slipping' || moment === 'fighting';

export interface TugState {
  round: number;
  /** De −100 (pierdes) a 100 (ganas). */
  pull: number;
  moment: TugMoment;
  momentClock: number;
  /** Por dónde va de `TURNS`. */
  turns: number;
  clock: number;
  lastTug: number;
  streak: number;
  zoneAt: number;
  isBracing: boolean;
}

export const newTug = (round: number): TugState => ({
  round, pull: 0, moment: 'calm', momentClock: 0, turns: round * 2, clock: 0, lastTug: -1, streak: 0, zoneAt: 0.5, isBracing: false,
});

const rules = ({ round }: TugState) => ROUNDS[Math.min(round, ROUNDS.length - 1)];

/** Zona verde, de 0 a 1. */
export function zoneOf(state: TugState): [number, number] {
  const half = rules(state).zone / 2;
  return [state.zoneAt - half, state.zoneAt + half];
}

/** Posición de la marca, de 0 a 1. */
export function markOf(state: TugState) {
  const turn = (state.clock / rules(state).swing) % 1;
  return turn < 0.5 ? turn * 2 : 2 - turn * 2;
}

export function passTime(state: TugState, seconds: number) {
  state.clock += seconds;
  state.momentClock += seconds;
  if (state.momentClock >= SECONDS[state.moment]) {
    state.momentClock = 0;
    if (state.moment === 'calm') state.moment = TURNS[state.turns++ % TURNS.length];
    else state.moment = state.moment === 'warning' ? 'yank' : 'calm';
  }
  if (state.moment === 'yank') state.pull -= (state.isBracing ? YANK.braced : YANK.loose) * seconds;
  else if (!isDistracted(state.moment)) state.pull -= rules(state).drag * seconds;
}

/** Un toque. Devuelve cómo ha ido, o `null` si no cuenta como tirón. */
export function tug(state: TugState, random = Math.random()): 'good' | 'bad' | null {
  const isFree = isDistracted(state.moment);
  // Mientras el rival tira fuerte solo sirve aguantar
  if (state.moment === 'warning' || state.moment === 'yank') return null;
  if (state.clock - state.lastTug < (isFree ? FREE_REST : REST)) return null;
  state.lastTug = state.clock;
  if (isFree) {
    state.pull += FREE_GAIN;
    return 'good';
  }
  const [from, to] = zoneOf(state);
  const mark = markOf(state);
  if (mark < from || mark > to) {
    state.streak = 0;
    state.pull -= MISS;
    return 'bad';
  }
  state.streak += 1;
  state.pull += 12 + 3 * Math.min(state.streak, 4);
  state.zoneAt = 0.22 + random * 0.56;
  return 'good';
}
