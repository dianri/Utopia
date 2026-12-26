import { between } from './chance';

/** Voleibol de lado: se llega debajo de la pelota y se devuelve sola. Medidas del dibujo y tiempos en segundos. */
export const COURT = { width: 360, height: 300 };
export const NET_X = 180;
export const GROUND = 262;
/** Altura a la que se golpea. */
export const HANDS = 206;
export const POINTS = 5;
/** Con tan pocos puntos en contra, ha sido una paliza. */
export const EASY_WIN = 1;
const MINE = [26, 156];
const THEIRS = [212, 336];
const MY_SPEED = 250;
const RIVAL_SPEED = 170;
const REACH = 32;
/** Justo debajo de la pelota sale un remate. */
const SMASH_REACH = 9;
const SMASH = { time: 0.85, apex: 95, isMissed: 0.6 };
const BUMP = { time: 1.3, apex: 125, isMissed: 0.24 };
/** Pausa entre un punto y el saque siguiente. */
const REST = 1.2;

export interface Ball {
  from: number;
  to: number;
  clock: number;
  time: number;
  apex: number;
  isMine: boolean;
  /** Quien la espera no va a llegar. */
  isMissed: boolean;
}

export interface Volley {
  x: number;
  rivals: number[];
  ball: Ball;
  mine: number;
  theirs: number;
  /** Toques seguidos: cada uno acelera la pelota. */
  rally: number;
  rest: number;
}

export type VolleyEvent = 'smash' | 'bump' | 'theirBump' | 'mine' | 'theirs';

/** Pelota que viene hacia mi campo. */
function incoming(from: number, { rally, mine }: Pick<Volley, 'rally' | 'mine'>): Ball {
  const time = Math.max(0.85, 1.75 - rally * 0.09 - mine * 0.1);
  return { from, to: between(MINE[0] + 8, MINE[1] - 8), clock: 0, time, apex: between(105, 145), isMine: true, isMissed: false };
}

export const newVolley = (): Volley => ({
  x: 90, rivals: [246, 312], ball: { ...incoming(312, { rally: 0, mine: 0 }), time: 2.2 }, mine: 0, theirs: 0, rally: 0, rest: 0,
});

export function ballAt({ ball: { from, to, clock, time, apex } }: Volley): [x: number, y: number] {
  const k = Math.min(1, clock / time);
  const fall = Math.max(0, clock - time) * 260;
  return [from + (to - from) * k, Math.min(GROUND - 9, HANDS - 4 * apex * k * (1 - k) + fall)];
}

/** Quién del otro campo va a por ella. */
const chaserOf = ({ rivals, ball }: Volley) => (Math.abs(rivals[0] - ball.to) <= Math.abs(rivals[1] - ball.to) ? 0 : 1);
const toward = (from: number, to: number, most: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), most);

export const isVolleyOver = ({ mine, theirs }: Volley) => mine >= POINTS || theirs >= POINTS;

/** `speed` y `reach` multiplican lo que se corre y lo que se alcanza. */
export function passVolleyTime(volley: Volley, goal: number | null, seconds: number, { speed = 1, reach = 1 } = {}): VolleyEvent | null {
  const { ball } = volley;
  if (goal !== null) volley.x = toward(volley.x, Math.min(MINE[1], Math.max(MINE[0], goal)), MY_SPEED * speed * seconds);
  ball.clock += seconds;
  if (volley.rest > 0) {
    volley.rest -= seconds;
    if (volley.rest <= 0) {
      volley.rally = 0;
      volley.ball = incoming(volley.rivals[1], volley);
    }
    return null;
  }
  if (!ball.isMine) {
    const chaser = chaserOf(volley);
    const spot = ball.to + (ball.isMissed ? (ball.to > 274 ? -54 : 54) : 0);
    volley.rivals[chaser] = toward(volley.rivals[chaser], spot, RIVAL_SPEED * seconds);
  }
  if (ball.clock < ball.time) return null;

  if (ball.isMine) {
    const gap = Math.abs(volley.x - ball.to);
    if (gap > REACH * reach) {
      volley.theirs += 1;
      volley.rest = REST;
      return 'theirs';
    }
    const isSmash = gap <= SMASH_REACH && volley.rally > 0;
    const { time, apex, isMissed } = isSmash ? SMASH : BUMP;
    volley.rally += 1;
    volley.ball = { from: ball.to, to: between(THEIRS[0] + 6, THEIRS[1] - 6), clock: 0, time, apex, isMine: false, isMissed: Math.random() < isMissed };
    return isSmash ? 'smash' : 'bump';
  }
  if (ball.isMissed) {
    volley.mine += 1;
    volley.rest = REST;
    return 'mine';
  }
  volley.rally += 1;
  volley.ball = incoming(ball.to, volley);
  return 'theirBump';
}
