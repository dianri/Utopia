import { between } from './chance';

/** Cruzar una cueva de techo bajo. Medidas del dibujo y tiempos en segundos. */
export const CAVE = { width: 360, height: 300 };
/** Lo que se avanza de punta a punta, y dónde se despiertan. */
export const LENGTH = 4200;
const WAKE_AT = 1100;
/** Dónde se ve a quien juega. */
export const MY_X = 130;
const RUN = 168;
const CROUCH = 108;
/** Lo que se queda atontado al darse en el techo. */
const STUN = 0.75;
/** Las de detrás: por dónde empiezan y lo que corren. */
const START_GAP = 330;
const SWARM = 121;

/** Un trozo de techo bajo. */
export interface Low {
  from: number;
  to: number;
}

export interface CaveRun {
  x: number;
  lows: Low[];
  isCrouched: boolean;
  stun: number;
  bumps: number;
  /** Por dónde van, o null si aún duermen. */
  swarm: number | null;
  /** Lo que corren respecto a lo normal. */
  pace: number;
}

export type CaveEvent = 'bump' | 'woken';

export function newCaveRun(pace = 1): CaveRun {
  const lows: Low[] = [];
  for (let x = 420; x < LENGTH - 250; ) {
    const to = x + between(70, 190);
    lows.push({ from: x, to });
    x = to + between(140, 300);
  }
  return { x: 0, lows, isCrouched: false, stun: 0, bumps: 0, swarm: null, pace };
}

export const isOut = ({ x }: CaveRun) => x >= LENGTH;
export const isCaught = ({ x, swarm }: CaveRun) => swarm !== null && swarm >= x - 24;
export const isUnderLow = ({ x, lows }: CaveRun) => lows.some(({ from, to }) => x > from - 12 && x < to + 12);

export function passCaveTime(run: CaveRun, isHolding: boolean, seconds: number): CaveEvent | null {
  run.stun = Math.max(0, run.stun - seconds);
  // Tras el golpe se queda en cuclillas, y debajo del techo no se puede poner de pie sin darse
  run.isCrouched = isHolding || run.stun > 0;
  if (run.swarm !== null) run.swarm += SWARM * run.pace * seconds;
  if (run.stun === 0) run.x = Math.min(LENGTH, run.x + (run.isCrouched ? CROUCH : RUN) * seconds);
  if (run.swarm === null && run.x > WAKE_AT) {
    run.swarm = run.x - START_GAP;
    return 'woken';
  }
  if (!run.isCrouched && isUnderLow(run)) {
    run.stun = STUN;
    run.bumps += 1;
    return 'bump';
  }
  return null;
}
