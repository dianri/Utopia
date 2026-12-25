import { between, oneOf } from './chance';
import type { Question } from './chapter';

/** Pasarse un globo que no para de inflarse: quien lo tiene acierta un número para soltarlo. Los tiempos, en segundos. */
export const ME = -1;
export const FLIGHT = 0.45;
export const LIVES = 3;
export const MOST_DIGITS = 4;
/** Lo que se infla por segundo. En manos de quien juega va más despacio, porque hay que leer y escribir. */
const GROWTH = 0.042;
const MY_GROWTH = 0.013;
/** Lo que se acelera con cada persona eliminada. */
const FASTER = 0.12;
/** Probabilidad de que el corro se lo dé a quien juega. */
const TO_ME = 0.4;
const READING = 1.6;
const THINKING = 1.5;
/** Quien copia no piensa tanto. */
const COPYING = 0.8;

export type Answer = 'right' | 'more' | 'less';

export interface HotPotato {
  friends: { isOut: boolean; isCheat: boolean }[];
  /** Posición de quien lo tiene, o `ME`. */
  holder: number;
  from: number;
  /** Lo que le falta para llegar a `holder`. */
  flight: number;
  /** Aire del globo; revienta al llegar a `limit`. */
  air: number;
  limit: number;
  lives: number;
  question: Question;
  /** Preguntas que aún no han salido. */
  deck: Question[];
  questions: Question[];
  /** Último número dicho y lo que ha contestado el árbitro. */
  guess: number | null;
  answer: Answer | null;
  /** Entre qué números está la respuesta, por lo dicho hasta ahora. */
  low: number | null;
  high: number | null;
  /** Lo que falta para que el corro diga otro número, y los que fallará antes de acertar. */
  untilGuess: number;
  misses: number;
}

const alive = ({ friends }: HotPotato) => friends.flatMap(({ isOut }, i) => (isOut ? [] : [i]));
export const isPotatoWon = (game: HotPotato) => alive(game).length <= 2;

function ask(game: HotPotato) {
  if (game.deck.length === 0) game.deck = [...game.questions];
  game.question = game.deck.splice(Math.floor(Math.random() * game.deck.length), 1)[0];
  Object.assign(game, { guess: null, answer: null, low: null, high: null });
}

function give(game: HotPotato, to: number) {
  const isCheat = to !== ME && game.friends[to].isCheat;
  game.from = game.holder;
  game.holder = to;
  game.flight = FLIGHT;
  game.untilGuess = READING;
  game.misses = isCheat ? oneOf([0, 1]) : oneOf([1, 2, 3]);
  ask(game);
}

function newBalloon(game: HotPotato) {
  game.air = 0;
  game.limit = between(0.8, 1);
  game.holder = oneOf(alive(game));
  give(game, game.holder);
}

export function newHotPotato(cheats: boolean[], questions: Question[]): HotPotato {
  const game: HotPotato = {
    friends: cheats.map((isCheat) => ({ isOut: false, isCheat })),
    holder: ME, from: ME, flight: 0, air: 0, limit: 1, lives: LIVES,
    question: questions[0], deck: [], questions, guess: null, answer: null, low: null, high: null, untilGuess: 0, misses: 0,
  };
  newBalloon(game);
  return game;
}

function hear(game: HotPotato, guess: number): Answer {
  const { number } = game.question;
  game.guess = guess;
  game.answer = guess === number ? 'right' : guess < number ? 'more' : 'less';
  if (game.answer === 'more') game.low = Math.max(game.low ?? guess, guess);
  if (game.answer === 'less') game.high = Math.min(game.high ?? guess, guess);
  return game.answer;
}

/** Un número equivocado, pero cada vez más cerca y sin repetir lo que ya se sabe. */
function wrongGuess({ question: { number }, low, high, misses }: HotPotato): number | null {
  const spread = Math.max(3, number > 1000 ? 220 : number * 0.8) * (misses / 3);
  const options = Array.from({ length: 8 }, () => Math.round(number + between(-spread, spread))).filter(
    (guess) => guess !== number && guess > Math.max(0, low ?? 0) && guess < (high ?? Infinity)
  );
  return options[0] ?? null;
}

/** Quien juega dice un número. Null si no lo tiene. */
export function sayNumber(game: HotPotato, guess: number): Answer | null {
  if (game.holder !== ME || game.flight > 0) return null;
  const answer = hear(game, guess);
  if (answer === 'right') give(game, oneOf(alive(game)));
  return answer;
}

export type PotatoEvent = { type: 'burst' | 'guess' | 'passed'; who: number };

/** Pasa el tiempo. Avisa si revienta, si alguien del corro dice un número o si lo suelta. */
export function passPotatoTime(game: HotPotato, seconds: number): PotatoEvent | null {
  if (game.flight > 0) {
    game.flight -= seconds;
    return null;
  }
  const { holder } = game;
  const out = game.friends.filter(({ isOut }) => isOut).length;
  game.air += (holder === ME ? MY_GROWTH : GROWTH) * (1 + out * FASTER) * seconds;
  if (game.air >= game.limit) {
    if (holder === ME) game.lives -= 1;
    else game.friends[holder].isOut = true;
    if (!isPotatoWon(game) && game.lives > 0) newBalloon(game);
    return { type: 'burst', who: holder };
  }
  if (holder === ME) return null;

  game.untilGuess -= seconds;
  if (game.untilGuess > 0) return null;
  if (game.answer === 'right') {
    const others = alive(game).filter((i) => i !== holder);
    give(game, Math.random() < TO_ME ? ME : oneOf(others));
    return { type: 'passed', who: holder };
  }
  const wrong = game.misses > 0 ? wrongGuess(game) : null;
  game.misses -= 1;
  const answer = hear(game, wrong ?? game.question.number);
  game.untilGuess = answer === 'right' ? 0.8 : (game.friends[holder].isCheat ? COPYING : THINKING) + between(0, 0.4);
  return { type: 'guess', who: holder };
}
