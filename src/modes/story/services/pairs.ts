/** Parejas de cartas que, de vez en cuando, cambian de sitio. */
export const MOST_MISSES = 18;
/** Con tan pocos fallos, menuda memoria. */
export const FEW_MISSES = 9;
/** Cada cuántos fallos se cambian dos de sitio. */
const MISSES_TO_SWAP = 3;

export interface Card {
  id: number;
  picture: number;
  isFound: boolean;
}

export interface Pairs {
  /** Por orden de sitio. */
  cards: Card[];
  /** Las que están boca arriba sin pareja. */
  open: number[];
  misses: number;
}

function shuffle<T>(items: T[]): T[] {
  const all = [...items];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

export const newPairs = (pictures: number): Pairs => ({
  cards: shuffle(Array.from({ length: pictures * 2 }, (_, id) => ({ id, picture: id >> 1, isFound: false }))),
  open: [],
  misses: 0,
});

export const isAllPaired = ({ cards }: Pairs) => cards.every(({ isFound }) => isFound);

/** Levanta una carta. Con dos distintas arriba hay que esperar a `cover`. */
export function turnUp(pairs: Pairs, id: number): [Pairs, 'first' | 'pair' | 'miss' | null] {
  const card = pairs.cards.find((candidate) => candidate.id === id)!;
  if (card.isFound || pairs.open.includes(id) || pairs.open.length === 2) return [pairs, null];
  if (pairs.open.length === 0) return [{ ...pairs, open: [id] }, 'first'];
  const first = pairs.cards.find((candidate) => candidate.id === pairs.open[0])!;
  if (first.picture !== card.picture) return [{ ...pairs, open: [first.id, id], misses: pairs.misses + 1 }, 'miss'];
  return [{ ...pairs, open: [], cards: pairs.cards.map((other) => (other.picture === card.picture ? { ...other, isFound: true } : other)) }, 'pair'];
}

export const isSwapDue = ({ misses, cards }: Pairs) => misses > 0 && misses % MISSES_TO_SWAP === 0 && cards.filter(({ isFound }) => !isFound).length > 2;

/** Pone boca abajo las dos que no eran pareja y, si toca, cambia dos de sitio. */
export function cover(pairs: Pairs): Pairs {
  const next = { ...pairs, open: [] };
  if (!isSwapDue(pairs)) return next;
  const [a, b] = shuffle(pairs.cards.flatMap(({ isFound }, i) => (isFound ? [] : [i])));
  const cards = [...pairs.cards];
  [cards[a], cards[b]] = [cards[b], cards[a]];
  return { ...next, cards };
}
