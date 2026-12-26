import { between, oneOf } from './chance';

/** Escalada: en cada fila solo una piedra está firme, y cambia. Todo va en segundos. */
export const HEIGHT = 10;
export const MOST_RIPS = 4;
/** Lo que se aguanta agarrado y cada cuánto cambia la piedra firme, al principio y al final. */
const GRIP = [3.6, 2.1];
const TURN = [2, 0.98];
/** Hasta esta fila la piedra firme no cambia. */
const CALM_ROWS = 3;
const NIMBLE = 1.4;
/** Quien ya iba a por una piedra cuando ha cambiado llega a tiempo. */
const GRACE = 0.2;

export interface Climb {
  /** Filas subidas, de 0 a `HEIGHT`. */
  height: number;
  /** Rotos del pantalón. */
  rips: number;
  /** La piedra firme de la fila siguiente y la que lo era antes. */
  firm: number;
  before: number | null;
  sinceTurn: number;
  /** Fuerza que queda, de 1 a 0. */
  grip: number;
  /** Trepa mejor de lo normal. */
  isNimble: boolean;
}

/** Piedras a las que se puede agarrar en una fila: más arriba hay una más. */
export const holdsIn = (row: number) => (row < 5 ? 3 : 4);

const ramp = ([from, to]: number[], height: number) => from + (to - from) * Math.min(1, height / (HEIGHT - 1));

const another = (row: number, not: number | null) => oneOf([...Array(holdsIn(row)).keys()].filter((hold) => hold !== not));

function settle(climb: Climb, height: number) {
  climb.height = height;
  climb.firm = another(height, null);
  climb.before = null;
  climb.sinceTurn = between(0, 0.3);
  climb.grip = 1;
}

export function newClimb(isNimble = false): Climb {
  const climb: Climb = { height: 0, rips: 0, firm: 0, before: null, sinceTurn: 0, grip: 1, isNimble };
  settle(climb, 0);
  return climb;
}

/** Se cae una fila y se rompe el pantalón. */
function fall(climb: Climb) {
  climb.rips += 1;
  settle(climb, Math.max(0, climb.height - 1));
}

/** Pasa el tiempo: puede cambiar la piedra firme o acabarse la fuerza. */
export function passClimbTime(climb: Climb, seconds: number): 'turn' | 'slip' | null {
  climb.grip -= seconds / (ramp(GRIP, climb.height) * (climb.isNimble ? NIMBLE : 1));
  if (climb.grip <= 0) {
    fall(climb);
    return 'slip';
  }
  climb.sinceTurn += seconds;
  if (climb.height < CALM_ROWS || climb.sinceTurn < ramp(TURN, climb.height)) return null;
  climb.before = climb.firm;
  climb.firm = another(climb.height, climb.firm);
  climb.sinceTurn = 0;
  return 'turn';
}

/** Se agarra a una piedra. Si no es la firme, se suelta. */
export function grab(climb: Climb, hold: number): 'up' | 'loose' {
  const isFirm = hold === climb.firm || (hold === climb.before && climb.sinceTurn < GRACE);
  if (isFirm) settle(climb, climb.height + 1);
  else fall(climb);
  return isFirm ? 'up' : 'loose';
}
