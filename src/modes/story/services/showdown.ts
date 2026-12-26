import { between } from './chance';

/** Última pelea: caen piedras, que se cogen y salen lanzadas, y niebla, que hay que esquivar. */
export const RING = { width: 360, height: 430 };
export const FOE_Y = 128;
export const MY_Y = 384;
export const MOST_HURTS = 4;
/** Con tan pocos golpes, no se ha apagado casi nada. */
export const FEW_HURTS = 5;
const [LEFT, RIGHT] = [30, 330];
const MY_SPEED = 420;
const CATCH = 36;
const FOG_X = 31;
const FOG_Y = 34;
const TRUCE = 1.3;
/** Por ronda, de la primera a la última. */
const FALL = [2.6, 1.55];
const GAP = [0.86, 0.5];
const FOG = [0.52, 0.68];
/** Golpes por ronda sin ninguna piedra ganada, y como poco. */
const HITS = 10;
const FEWEST_HITS = 7;
/** Cada cuántas piedras ganadas hace falta un golpe menos. */
const STONES_PER_HIT = 4;
const HELP_EVERY = 7;

export interface Drop {
  id: number;
  isFog: boolean;
  from: number;
  to: number;
  /** De 0, arriba, a 1, a mi altura. */
  fallen: number;
  tint: number;
}

export interface Showdown {
  x: number;
  clock: number;
  round: number;
  rounds: number;
  hits: number;
  hurts: number;
  truce: number;
  drops: Drop[];
  untilDrop: number;
  untilHelp: number;
  count: number;
  hitsPerRound: number;
}

export type ShowdownEvent = { type: 'hit'; at: number; tint: number } | { type: 'help' | 'hurt' | 'round' };

export const newShowdown = (rounds: number, stones: number, round = 0): Showdown => ({
  x: 180, clock: 0, round, rounds, hits: 0, hurts: 0, truce: 0, drops: [], untilDrop: 0.6, untilHelp: HELP_EVERY, count: 0,
  hitsPerRound: Math.max(FEWEST_HITS, HITS - Math.floor(stones / STONES_PER_HIT)),
});

export const foeX = ({ clock }: Showdown) => 180 + Math.sin(clock * 0.9) * 74;
export const isBeaten = ({ round, rounds }: Showdown) => round >= rounds;
export const spotOf = ({ from, to, fallen }: Drop): [x: number, y: number] => [from + (to - from) * Math.min(1, fallen), FOE_Y + 20 + (MY_Y - 44 - FOE_Y) * fallen];

const along = ([first, last]: number[], { round, rounds }: Showdown) => first + ((last - first) * round) / Math.max(1, rounds - 1);

function strike(fight: Showdown, force: number): boolean {
  fight.hits += force;
  if (fight.hits < fight.hitsPerRound) return false;
  Object.assign(fight, { hits: 0, round: fight.round + 1, drops: [], untilDrop: 0.8, untilHelp: HELP_EVERY });
  return true;
}

/** `helpers` es cuánta gente ayuda: cuanta más, más a menudo. `first` es la fuerza del primer golpe de cada ronda. */
export function passShowdownTime(fight: Showdown, goal: number | null, seconds: number, { helpers = 0, first = 1 } = {}): ShowdownEvent[] {
  const events: ShowdownEvent[] = [];
  fight.clock += seconds;
  fight.truce = Math.max(0, fight.truce - seconds);
  if (goal !== null) {
    const gap = Math.min(RIGHT, Math.max(LEFT, goal)) - fight.x;
    fight.x += Math.sign(gap) * Math.min(Math.abs(gap), MY_SPEED * seconds);
  }

  fight.untilDrop -= seconds;
  if (fight.untilDrop <= 0) {
    const isFog = Math.random() < along(FOG, fight);
    // La niebla busca a quien juega; las piedras caen donde quieren
    const to = isFog && Math.random() < 0.45 ? fight.x : between(LEFT, RIGHT);
    fight.drops.push({ id: fight.count++, isFog, from: foeX(fight), to, fallen: 0, tint: fight.count });
    fight.untilDrop = along(GAP, fight) * between(0.8, 1.2);
  }

  const fall = along(FALL, fight);
  for (const drop of fight.drops) drop.fallen += seconds / fall;
  let force = 0;
  fight.drops = fight.drops.filter((drop) => {
    const [x, y] = spotOf(drop);
    const gapY = Math.abs(y - (MY_Y - 30));
    if (drop.isFog) {
      if (fight.truce === 0 && Math.abs(x - fight.x) < FOG_X && gapY < FOG_Y) {
        fight.hurts += 1;
        fight.truce = TRUCE;
        events.push({ type: 'hurt' });
        return false;
      }
    } else if (Math.abs(x - fight.x) < CATCH && gapY < CATCH) {
      force += fight.hits + force === 0 ? first : 1;
      events.push({ type: 'hit', at: x, tint: drop.tint });
      return false;
    }
    return drop.fallen < 1.2;
  });

  if (helpers > 0) {
    fight.untilHelp -= seconds * (1 + Math.min(10, helpers) * 0.06);
    if (fight.untilHelp <= 0) {
      fight.untilHelp = HELP_EVERY;
      force += 1;
      events.push({ type: 'help' });
    }
  }
  if (force > 0 && fight.hurts < MOST_HURTS && strike(fight, force)) events.push({ type: 'round' });
  return events;
}
