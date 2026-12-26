import { between, oneOf } from './chance';
import type { Question } from './chapter';

/** Pasarse un globo que no para de inflarse: quien lo tiene acierta un número para soltarlo. Los tiempos, en segundos. */
export const ME = -1;
export const FLIGHT = 0.45;
/** Lo que se queda quieto antes de volar, para leer lo que acaba de pasar. */
const CHEER = 1;
const BREAK = 1.5;
export const LIVES = 3;
export const MOST_DIGITS = 4;
/** Lo que se infla por segundo en manos del corro. */
const GROWTH = 0.042;
/** Lo mismo en las de quien juega, que tiene que leer y escribir, y los segundos que tiene como poco: según los eliminados. */
const MY_GROWTH = [0.006, 0.009, 0.013];
const MY_SECONDS = [45, 32, 24];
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
  /** Quien juega empieza cada pregunta sabiendo entre qué números está. */
  hasHints: boolean;
  question: Question;
  /** La anterior: se sigue viendo hasta que el globo llega. */
  previous: Question;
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

const countOut = ({ friends }: HotPotato) => friends.filter(({ isOut }) => isOut).length;

/** Cada eliminado sube un nivel las preguntas. */
function ask(game: HotPotato) {
  const level = 1 + countOut(game);
  const ofLevel = (questions: Question[]) => questions.filter((question) => (question.level ?? level) === level);
  if (ofLevel(game.deck).length === 0) game.deck = [...game.questions];
  const options = ofLevel(game.deck);
  game.previous = game.question;
  game.question = oneOf(options.length > 0 ? options : game.deck);
  game.deck = game.deck.filter((question) => question !== game.question);
  Object.assign(game, { guess: null, answer: null, low: null, high: null });
}

function give(game: HotPotato, to: number) {
  const isCheat = to !== ME && game.friends[to].isCheat;
  game.from = game.holder;
  game.holder = to;
  game.flight = FLIGHT;
  game.untilGuess = READING;
  game.misses = isCheat ? oneOf([0, 1]) : oneOf([1, 2, 3]);
  if (to === ME) {
    const out = countOut(game);
    game.limit = Math.max(game.limit, game.air + MY_SECONDS[out] * MY_GROWTH[out]);
  }
  ask(game);
  if (to === ME && game.hasHints) {
    const { number } = game.question;
    const margin = Math.max(3, Math.round(number * 0.08));
    game.low = Math.max(0, number - Math.ceil(between(0, margin)));
    game.high = number + Math.ceil(between(0, margin));
  }
}

function newBalloon(game: HotPotato) {
  game.air = 0;
  game.limit = between(0.8, 1);
  game.holder = oneOf(alive(game));
  give(game, game.holder);
  game.flight += BREAK;
}

export function newHotPotato(cheats: boolean[], questions: Question[], { lives = LIVES, hasHints = false } = {}): HotPotato {
  const game: HotPotato = {
    friends: cheats.map((isCheat) => ({ isOut: false, isCheat })),
    holder: ME, from: ME, flight: 0, air: 0, limit: 1, lives, hasHints,
    question: questions[0], previous: questions[0], deck: [], questions, guess: null, answer: null, low: null, high: null, untilGuess: 0, misses: 0,
  };
  newBalloon(game);
  game.previous = game.question;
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
  if (answer === 'right') {
    give(game, oneOf(alive(game)));
    game.flight += CHEER;
  }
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
  game.air += (holder === ME ? MY_GROWTH[countOut(game)] : GROWTH) * seconds;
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
