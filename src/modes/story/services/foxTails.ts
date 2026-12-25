import { between } from './chance';
import type { Point } from './chapter';
import { distance } from './streets';

/** Robar colas de zorro en un prado. Medidas del dibujo, tiempos en segundos y ángulos en radianes. */
export const MEADOW = { width: 360, height: 430 };
const EDGE = 26;
export const TAILS_TO_WIN = 10;
const MY_SPEED = 165;
const ROAM_SPEED = 80;
const HUNT_SPEED = 100;
/** Lo que gira por segundo quien vigila su cola: menos de lo que se tarda en rodearlo. */
const TURN = 3.1;
const SIGHT = 105;
/** Como mucho van dos a la vez a por quien juega. */
const MOST_HUNTERS = 2;
const TAIL_LENGTH = 24;
const MY_REACH = 18;
const THEIR_REACH = 14;
/** Lo que se tarda en poder perder otra cola. */
const TRUCE = 2.6;
/** Lo que tarda en ponerse la cola de repuesto quien se ha quedado sin ella. */
const SPARE_TAIL = 4;

export interface Runner {
  at: Point;
  heading: number;
  /** Lo que le falta para volver a llevar cola; con 0 la lleva puesta. */
  untilTail: number;
  /** Vigilando su cola y buscando la de quien juega; si no, pasea distraído. */
  isAlert: boolean;
  untilMood: number;
  goal: Point;
}

export interface TailHunt {
  me: Runner;
  rivals: Runner[];
  truce: number;
  won: number;
}

export type TailEvent = { type: 'stole' | 'lost'; rival: number };

const somewhere = (): Point => [between(EDGE, MEADOW.width - EDGE), between(EDGE, MEADOW.height - EDGE)];
const newRunner = (at: Point, heading: number): Runner => ({
  at, heading, untilTail: 0, isAlert: false, untilMood: between(0.8, 2.4), goal: somewhere(),
});

export const newTailHunt = (rivals: number): TailHunt => ({
  me: newRunner([MEADOW.width / 2, MEADOW.height - 50], -Math.PI / 2),
  rivals: Array.from({ length: rivals }, (_, i) =>
    newRunner([((i + 0.5) / rivals) * (MEADOW.width - 2 * EDGE) + EDGE, i % 2 ? 150 : 80], between(0, Math.PI * 2))
  ),
  truce: 1,
  won: 0,
});

export const tailTip = ({ at, heading }: Runner): Point => [
  at[0] - Math.cos(heading) * TAIL_LENGTH,
  at[1] - Math.sin(heading) * TAIL_LENGTH,
];

const headingTo = (from: Point, to: Point) => Math.atan2(to[1] - from[1], to[0] - from[0]);

function turn(runner: Runner, wanted: number, most: number) {
  const gap = Math.atan2(Math.sin(wanted - runner.heading), Math.cos(wanted - runner.heading));
  runner.heading += Math.max(-most, Math.min(most, gap));
}

function run(runner: Runner, meters: number) {
  const clamp = (value: number, size: number) => Math.min(size - EDGE, Math.max(EDGE, value));
  runner.at = [
    clamp(runner.at[0] + Math.cos(runner.heading) * meters, MEADOW.width),
    clamp(runner.at[1] + Math.sin(runner.heading) * meters, MEADOW.height),
  ];
}

/** Pasa el tiempo. `goal` es hacia donde corre quien juega, o null si está quieto. */
export function passTailTime(hunt: TailHunt, goal: Point | null, seconds: number): TailEvent | null {
  const { me, rivals } = hunt;
  hunt.truce = Math.max(0, hunt.truce - seconds);
  if (goal && distance(me.at, goal) > 5) {
    turn(me, headingTo(me.at, goal), 14 * seconds);
    run(me, Math.min(MY_SPEED * seconds, distance(me.at, goal)));
  }

  const hunters = rivals
    .filter(({ isAlert, at }) => isAlert && distance(at, me.at) < SIGHT)
    .sort((a, b) => distance(a.at, me.at) - distance(b.at, me.at))
    .slice(0, MOST_HUNTERS);
  for (const rival of rivals) {
    rival.untilMood -= seconds;
    rival.untilTail = Math.max(0, rival.untilTail - seconds);
    if (rival.untilMood <= 0) {
      rival.isAlert = !rival.isAlert;
      rival.untilMood = rival.isAlert ? between(2, 3.2) : between(1.2, 2.2);
    }
    if (hunters.includes(rival)) {
      // Tras robar, un respiro: lo miran pero no lo persiguen
      const isResting = hunt.truce > 0;
      turn(rival, headingTo(rival.at, isResting ? me.at : tailTip(me)), TURN * seconds);
      if (!isResting) run(rival, HUNT_SPEED * seconds);
    } else {
      if (distance(rival.at, rival.goal) < 12) rival.goal = somewhere();
      turn(rival, headingTo(rival.at, rival.goal), TURN * seconds);
      run(rival, ROAM_SPEED * seconds);
    }
  }

  const caught = rivals.findIndex((rival) => rival.untilTail === 0 && distance(me.at, tailTip(rival)) < MY_REACH);
  if (caught >= 0) {
    rivals[caught].untilTail = SPARE_TAIL;
    hunt.won += 1;
    hunt.truce = Math.max(hunt.truce, 0.8);
    return { type: 'stole', rival: caught };
  }
  if (hunt.truce > 0) return null;
  const thief = rivals.findIndex((rival) => hunters.includes(rival) && distance(rival.at, tailTip(me)) < THEIR_REACH);
  if (thief < 0) return null;
  hunt.truce = TRUCE;
  hunt.won = Math.max(0, hunt.won - 1);
  return { type: 'lost', rival: thief };
}
