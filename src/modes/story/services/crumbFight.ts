import { between } from './chance';

/** Guerra de migas a los dos lados de una mesa. Medidas del dibujo y tiempos en segundos. */
export const TABLE = { width: 360, height: 430 };
export const MY_Y = 372;
export const FOES_Y = 96;
export const HITS_TO_WIN = 25;
export const MOST_SPLATS = 7;
const EDGE = 34;
const MY_SPEED = 420;
const THROW_EVERY = 0.42;
const MY_CRUMB = 340;
const THEIR_CRUMB = 165;
const BOOST_SECONDS = 5;

export interface Foe {
  x: number;
  speed: number;
  /** Agachado detrás de la mesa. */
  isDown: boolean;
  untilMove: number;
}

export interface Crumb {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export type Treat = 'chorizo' | 'morcilla';

export interface CrumbFight {
  x: number;
  foes: Foe[];
  mine: Crumb[];
  theirs: Crumb[];
  /** Comida buena que cae: con el chorizo se tira de tres en tres, y la morcilla quita un golpe. */
  treat: { x: number; y: number; kind: Treat } | null;
  untilTreat: number;
  boost: number;
  untilThrow: number;
  untilTheirs: number;
  hits: number;
  splats: number;
}

export type CrumbEvent = { type: 'hit'; foe: number } | { type: 'splat' | 'thrown' | Treat };

export const newCrumbFight = (foes: number, boost = 0): CrumbFight => ({
  x: TABLE.width / 2,
  foes: Array.from({ length: foes }, (_, i) => ({
    x: ((i + 0.5) / foes) * TABLE.width, speed: (i % 2 ? -1 : 1) * between(38, 62), isDown: false, untilMove: between(1.2, 2.6),
  })),
  mine: [], theirs: [], treat: null, untilTreat: 3, boost, untilThrow: 0.3, untilTheirs: 1.2, hits: 0, splats: 0,
});

/** Pasa el tiempo. Quien juega va hacia `goal` y tira sin parar; la partida acaba al llegar a los topes. */
export function passCrumbTime(fight: CrumbFight, goal: number | null, seconds: number): CrumbEvent[] {
  const events: CrumbEvent[] = [];
  const { width, height } = TABLE;
  if (goal !== null) {
    const gap = Math.min(width - EDGE, Math.max(EDGE, goal)) - fight.x;
    fight.x += Math.sign(gap) * Math.min(Math.abs(gap), MY_SPEED * seconds);
  }

  for (const foe of fight.foes) {
    foe.untilMove -= seconds;
    if (foe.untilMove <= 0) {
      foe.isDown = !foe.isDown;
      foe.untilMove = foe.isDown ? between(0.5, 1) : between(1.6, 3);
    }
    foe.x += foe.speed * seconds;
    if (foe.x < EDGE || foe.x > width - EDGE) {
      foe.speed = Math.abs(foe.speed) * (foe.x < EDGE ? 1 : -1);
      foe.x = Math.min(width - EDGE, Math.max(EDGE, foe.x));
    }
  }

  fight.boost = Math.max(0, fight.boost - seconds);
  fight.untilThrow -= seconds;
  if (fight.untilThrow <= 0) {
    fight.untilThrow = THROW_EVERY;
    const spread = fight.boost > 0 ? [-85, 0, 85] : [0];
    fight.mine.push(...spread.map((vx) => ({ x: fight.x, y: MY_Y - 34, vx, vy: -MY_CRUMB })));
    events.push({ type: 'thrown' });
  }
  fight.untilTheirs -= seconds;
  const standing = fight.foes.filter(({ isDown }) => !isDown);
  if (fight.untilTheirs <= 0 && standing.length > 0) {
    // Cada vez tiran más seguido
    fight.untilTheirs = between(0.75, 1.2) - 0.012 * fight.hits;
    const foe = standing[Math.floor(Math.random() * standing.length)];
    const flight = (MY_Y - FOES_Y) / THEIR_CRUMB;
    fight.theirs.push({ x: foe.x, y: FOES_Y + 20, vx: (fight.x + between(-45, 45) - foe.x) / flight, vy: THEIR_CRUMB });
  }
  fight.untilTreat -= seconds;
  if (!fight.treat && fight.untilTreat <= 0) {
    // La morcilla solo sirve si ya le han dado
    const kind = fight.splats > 0 && Math.random() < 0.5 ? 'morcilla' : 'chorizo';
    fight.treat = { x: between(EDGE + 20, width - EDGE - 20), y: 120, kind };
  }
  if (fight.treat) {
    fight.treat.y += 80 * seconds;
    const isTaken = fight.treat.y > MY_Y - 30 && Math.abs(fight.treat.x - fight.x) < 42;
    if (isTaken) {
      if (fight.treat.kind === 'chorizo') fight.boost = BOOST_SECONDS;
      else fight.splats = Math.max(0, fight.splats - 1);
      events.push({ type: fight.treat.kind });
    }
    if (isTaken || fight.treat.y > height) {
      fight.treat = null;
      fight.untilTreat = between(5, 7);
    }
  }

  const fly = (crumbs: Crumb[]) =>
    crumbs.map((crumb) => ({ ...crumb, x: crumb.x + crumb.vx * seconds, y: crumb.y + crumb.vy * seconds }))
      .filter(({ y }) => y > -20 && y < height + 20);
  fight.mine = fly(fight.mine).filter(({ x, y }) => {
    const foe = fight.foes.findIndex((other) => !other.isDown && Math.abs(other.x - x) < 27 && Math.abs(FOES_Y - y) < 22);
    if (foe < 0) return true;
    fight.hits += 1;
    fight.foes[foe].isDown = true;
    fight.foes[foe].untilMove = between(0.9, 1.4);
    events.push({ type: 'hit', foe });
    return false;
  });
  fight.theirs = fly(fight.theirs).filter(({ x, y }) => {
    if (Math.abs(fight.x - x) > 22 || Math.abs(MY_Y - y) > 26) return true;
    fight.splats += 1;
    events.push({ type: 'splat' });
    return false;
  });
  return events;
}
