import { between } from './chance';
import type { Point } from './chapter';
import { distance } from './streets';

/** Robar colas de zorro en un prado. Medidas del dibujo, tiempos en segundos y ángulos en radianes. */
export const MEADOW = { width: 360, height: 430 };
/** Posición de quien juega en `runners`. */
export const ME = 0;
/** Colas que se roban de golpe a quien se ha quedado sin aliento, y también las que se dibujan. */
export const MOST_AT_ONCE = 3;
const EDGE = 26;
const MY_SPEED = 138;
const RUN_SPEED = 134;
const STROLL_SPEED = 58;
const TIRED_SPEED = 38;
/** Aliento que se gasta por segundo corriendo y el que se recupera andando o parado, de 0 a 1. */
const MY_EFFORT = 0.4;
const EFFORT = 0.4;
const REST = 0.2;
const MY_REST = 0.45;
/** Quien se queda sin aliento va lento hasta recuperar esto. */
const RECOVERED = 0.5;
/** Lo que gira por segundo quien corre: menos de lo que se tarda en rodearlo. */
const TURN = 3.1;
const MY_TURN = 2;
const SIGHT = 95;
/** Distancia a la que nota que van a por su cola. */
const WARY = 62;
/** Como mucho van estos a la vez a por quien juega, si lleva varias colas. A por el resto va uno. */
const MOST_HUNTERS = 2;
/** Lo que prefieren a quien juega. */
const TEMPTING = 40;
const TAIL_LENGTH = 24;
const MY_REACH = 13;
const THEIR_REACH = 19;
/** Lo que se tarda en poder perder otra cola, y en poder robar otra. */
const TRUCE = 3;
const PAUSE = 0.7;

export interface Runner {
  at: Point;
  heading: number;
  tails: number;
  /** Colas escondidas en la ropa: salen al perder la última. */
  hidden: number;
  stamina: number;
  isTired: boolean;
  truce: number;
  pause: number;
  /** A por una cola; si no, pasea y recupera el aliento. */
  isAlert: boolean;
  untilMood: number;
  goal: Point;
  /** A por quién va. */
  victim: number | null;
  /** Hacia qué lado se escapa. */
  dodge: number;
}

export interface TailHunt {
  runners: Runner[];
}

export interface TailEvent {
  thief: number;
  victim: number;
  taken: number;
  /** Le quedaba otra escondida. */
  hadSpare: boolean;
  isOut: boolean;
}

const somewhere = (): Point => [between(EDGE, MEADOW.width - EDGE), between(EDGE, MEADOW.height - EDGE)];
const newRunner = (at: Point, heading: number, hidden: number): Runner => ({
  at, heading, hidden, tails: 1, stamina: 1, isTired: false, truce: 3, pause: 0,
  isAlert: false, untilMood: between(1, 4), goal: somewhere(), victim: null, dodge: 0,
});

/** Una posición de `cheats` por rival: si lleva una cola escondida. */
export const newTailHunt = (cheats: boolean[]): TailHunt => ({
  runners: [
    newRunner([MEADOW.width / 2, MEADOW.height - 40], -Math.PI / 2, 0),
    ...cheats.map((isCheat, i) =>
      newRunner([((i + 0.5) / cheats.length) * (MEADOW.width - 2 * EDGE) + EDGE, [70, 150, 230][i % 3]], between(0, Math.PI * 2), isCheat ? 1 : 0)
    ),
  ],
});

export const isPlaying = ({ tails }: Runner) => tails > 0;
export const rivalsLeft = ({ runners }: TailHunt) => runners.filter((runner, i) => i !== ME && isPlaying(runner)).length;

export const tailTip = ({ at, heading }: Runner): Point => [
  at[0] - Math.cos(heading) * TAIL_LENGTH,
  at[1] - Math.sin(heading) * TAIL_LENGTH,
];

const headingTo = (from: Point, to: Point) => Math.atan2(to[1] - from[1], to[0] - from[0]);

function turn(runner: Runner, wanted: number, most: number) {
  const gap = Math.atan2(Math.sin(wanted - runner.heading), Math.cos(wanted - runner.heading));
  runner.heading += Math.max(-most, Math.min(most, gap));
}

function move(runner: Runner, meters: number) {
  const clamp = (value: number, size: number) => Math.min(size - EDGE, Math.max(EDGE, value));
  runner.at = [
    clamp(runner.at[0] + Math.cos(runner.heading) * meters, MEADOW.width),
    clamp(runner.at[1] + Math.sin(runner.heading) * meters, MEADOW.height),
  ];
}

function breathe(runner: Runner, change: number) {
  runner.stamina = Math.min(1, Math.max(0, runner.stamina + change));
  if (runner.stamina === 0) runner.isTired = true;
  else if (runner.stamina >= RECOVERED) runner.isTired = false;
}

function moveMe(hunt: TailHunt, goal: Point | null, seconds: number) {
  const me = hunt.runners[ME];
  if (goal && distance(me.at, goal) > 5) {
    turn(me, headingTo(me.at, goal), 14 * seconds);
    move(me, Math.min((me.isTired ? TIRED_SPEED : MY_SPEED) * seconds, distance(me.at, goal)));
    breathe(me, (me.isTired ? REST / 2 : -MY_EFFORT) * seconds);
    return;
  }
  breathe(me, MY_REST * seconds);
  // Parado, da la cara a quien tiene más cerca, pero despacio
  const [near] = hunt.runners
    .filter((runner, i) => i !== ME && isPlaying(runner) && runner.isAlert && distance(runner.at, me.at) < SIGHT)
    .sort((a, b) => distance(a.at, me.at) - distance(b.at, me.at));
  if (near) turn(me, headingTo(me.at, near.at), MY_TURN * seconds);
}

/** La cola que más apetece: cerca, de quien está sin aliento o lleva muchas, y que no vayan ya otros a por ella. */
function chooseVictim({ runners }: TailHunt, hunter: number, chased: Map<number, number>): number | null {
  const { at } = runners[hunter];
  const appeal = (i: number) => distance(at, runners[i].at) - (runners[i].isTired ? 45 : 0) - runners[i].tails * 8 - (i === ME ? TEMPTING : 0);
  const [best] = runners
    .map((_, i) => i)
    .filter((i) => {
      const other = runners[i];
      const most = i === ME && other.tails > 1 ? MOST_HUNTERS : 1;
      return i !== hunter && isPlaying(other) && other.truce === 0 && distance(at, other.at) < SIGHT && (chased.get(i) ?? 0) < most;
    })
    .sort((a, b) => appeal(a) - appeal(b));
  return best ?? null;
}

function moveRival(hunt: TailHunt, index: number, chased: Map<number, number>, seconds: number) {
  const rival = hunt.runners[index];
  rival.untilMood -= seconds;
  if (rival.untilMood <= 0) {
    rival.isAlert = !rival.isAlert;
    rival.untilMood = rival.isAlert ? between(2.5, 4.5) : between(1.5, 3);
    rival.dodge = between(-0.9, 0.9);
  }
  rival.victim = null;
  // Si quien juega viene por detrás y se da cuenta, sale corriendo hasta quedarse sin aliento
  const { at } = hunt.runners[ME];
  if (rival.isAlert && !rival.isTired && rival.truce === 0 && distance(at, tailTip(rival)) < WARY) {
    turn(rival, headingTo(at, rival.at) + rival.dodge, TURN * seconds);
    move(rival, RUN_SPEED * seconds);
    breathe(rival, -EFFORT * seconds);
    return;
  }
  const victim = rival.isAlert && !rival.isTired && rival.pause === 0 ? chooseVictim(hunt, index, chased) : null;
  if (victim !== null) {
    rival.victim = victim;
    chased.set(victim, (chased.get(victim) ?? 0) + 1);
    turn(rival, headingTo(rival.at, tailTip(hunt.runners[victim])), TURN * seconds);
    move(rival, RUN_SPEED * seconds);
    breathe(rival, -EFFORT * seconds);
    return;
  }
  if (distance(rival.at, rival.goal) < 12) rival.goal = somewhere();
  turn(rival, headingTo(rival.at, rival.goal), TURN * seconds);
  move(rival, (rival.isTired ? TIRED_SPEED : STROLL_SPEED) * seconds);
  breathe(rival, REST * seconds);
}

function steal(hunt: TailHunt, thief: number, victim: number): TailEvent {
  const [from, to] = [hunt.runners[victim], hunt.runners[thief]];
  const taken = from.isTired ? Math.min(MOST_AT_ONCE, from.tails) : 1;
  from.tails -= taken;
  to.tails += taken;
  to.pause = PAUSE;
  from.truce = TRUCE;
  const hadSpare = from.tails === 0 && from.hidden > 0;
  if (hadSpare) {
    from.tails = from.hidden;
    from.hidden = 0;
  }
  return { thief, victim, taken, hadSpare, isOut: from.tails === 0 };
}

/** Pasa el tiempo. `goal` es hacia donde corre quien juega, o null si está parado. */
export function passTailTime(hunt: TailHunt, goal: Point | null, seconds: number): TailEvent | null {
  const { runners } = hunt;
  for (const runner of runners) {
    runner.truce = Math.max(0, runner.truce - seconds);
    runner.pause = Math.max(0, runner.pause - seconds);
  }
  moveMe(hunt, goal, seconds);
  const chased = new Map<number, number>();
  runners.forEach((runner, i) => i !== ME && isPlaying(runner) && moveRival(hunt, i, chased, seconds));

  for (const [thief, runner] of runners.entries()) {
    if (!isPlaying(runner) || runner.pause > 0 || (thief !== ME && (!runner.isAlert || runner.isTired))) continue;
    const reach = thief === ME ? MY_REACH : THEIR_REACH;
    const victim = runners.findIndex(
      (other, i) => i !== thief && isPlaying(other) && other.truce === 0 && distance(runner.at, tailTip(other)) < reach
    );
    if (victim >= 0) return steal(hunt, thief, victim);
  }
  return null;
}
