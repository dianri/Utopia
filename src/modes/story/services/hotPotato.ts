import { between, oneOf } from './chance';

/** Pasarse un globo que no para de inflarse. Los tiempos, en segundos. */
export const ME = -1;
export const FLIGHT = 0.32;
export const LIVES = 3;
/** Lo que se infla por segundo, y lo que se acelera con cada globo reventado. */
const GROWTH = 0.11;
const FASTER = 0.015;
/** Lo que se infla de golpe por dárselo a quien no puede cogerlo. */
const FUMBLE = 0.12;

export interface Friend {
  isOut: boolean;
  /** Con las manos libres para cogerlo. */
  isReady: boolean;
  untilChange: number;
  /** Lo devuelve enseguida, y casi siempre a quien juega. */
  isCheat: boolean;
}

export interface HotPotato {
  friends: Friend[];
  /** Posición de quien lo tiene, o `ME`. */
  holder: number;
  from: number;
  /** Lo que le falta para llegar a `holder`. */
  flight: number;
  /** Aire del globo; revienta al llegar a `limit`. */
  air: number;
  limit: number;
  /** Lo que tarda en soltarlo quien lo tiene, si no es quien juega. */
  hold: number;
  lives: number;
}

const alive = ({ friends }: HotPotato) => friends.flatMap(({ isOut }, i) => (isOut ? [] : [i]));
export const isPotatoWon = (game: HotPotato) => alive(game).length <= 2;

function give(game: HotPotato, to: number) {
  game.from = game.holder;
  game.holder = to;
  game.flight = FLIGHT;
  game.hold = to === ME ? 0 : game.friends[to].isCheat ? between(0.15, 0.4) : between(0.5, 1.2);
}

function newBalloon(game: HotPotato) {
  game.air = 0;
  game.limit = between(0.78, 1);
  game.holder = oneOf(alive(game));
  give(game, game.holder);
}

export function newHotPotato(cheats: boolean[]): HotPotato {
  const game: HotPotato = {
    friends: cheats.map((isCheat, i) => ({ isOut: false, isReady: i % 2 === 0, untilChange: between(0.8, 2), isCheat })),
    holder: ME, from: ME, flight: 0, air: 0, limit: 1, hold: 0, lives: LIVES,
  };
  newBalloon(game);
  return game;
}

/** Quien juega se lo da a alguien. Null si no lo tiene o ese ya no juega. */
export function passBalloon(game: HotPotato, to: number): 'passed' | 'busy' | null {
  if (game.holder !== ME || game.flight > 0 || game.friends[to].isOut) return null;
  if (!game.friends[to].isReady) {
    game.air += FUMBLE;
    return 'busy';
  }
  give(game, to);
  return 'passed';
}

/** Pasa el tiempo. Devuelve a quién le ha reventado, si ha reventado. */
export function passPotatoTime(game: HotPotato, seconds: number): number | null {
  game.friends.forEach((friend, i) => {
    friend.untilChange -= seconds;
    if (friend.isOut || friend.untilChange > 0) return;
    // Siempre queda alguien a quien dárselo
    const isLast = !game.friends.some((other, j) => j !== i && !other.isOut && other.isReady);
    friend.isReady = !friend.isReady || isLast;
    friend.untilChange = friend.isReady ? between(1.2, 2.4) : between(0.9, 1.9);
  });
  if (game.flight > 0) {
    game.flight -= seconds;
    return null;
  }

  const out = game.friends.filter(({ isOut }) => isOut).length;
  game.air += (GROWTH + out * FASTER) * seconds;
  if (game.air >= game.limit) {
    const { holder } = game;
    if (holder === ME) game.lives -= 1;
    else game.friends[holder].isOut = true;
    if (!isPotatoWon(game) && game.lives > 0) newBalloon(game);
    return holder;
  }
  if (game.holder === ME) return null;
  game.hold -= seconds;
  if (game.hold <= 0) {
    const others = alive(game).filter((i) => i !== game.holder);
    const isMine = Math.random() < (game.friends[game.holder].isCheat ? 0.6 : 0.28);
    give(game, isMine || others.length === 0 ? ME : oneOf(others));
  }
  return null;
}
