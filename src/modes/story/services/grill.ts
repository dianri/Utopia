import { oneOf } from './chance';

/** Barbacoa: cada pieza se hace por un lado, se le da la vuelta, se hace por el otro y se sirve. */
export const SLOTS = 6;
export const TO_SERVE = 12;
export const MOST_BURNT = 4;
const MEATS = ['chorizo', 'morcilla', 'chop'] as const;
/** De 0, cruda, a 1, quemada. */
const DONE = 0.5;
const SMOKING = 0.82;
/** Segundos que tarda en quemarse un lado, al empezar y al final. */
const COOK = [7, 4.8];
const GAP = [2, 1.3];
/** Lo que se ve quemada antes de tirarla. */
const LEFTOVER = 0.9;

export type Meat = (typeof MEATS)[number];
export type Stage = 'raw' | 'done' | 'smoking' | 'burnt';

export interface Piece {
  id: number;
  meat: Meat;
  heat: number;
  /** Ya se le ha dado la vuelta. */
  isTurned: boolean;
  /** Segundos desde que se quemó. */
  gone: number;
}

export interface Grill {
  slots: (Piece | null)[];
  served: number;
  burnt: number;
  untilNext: number;
  count: number;
}

export const newGrill = (): Grill => ({ slots: Array(SLOTS).fill(null), served: 0, burnt: 0, untilNext: 0.2, count: 0 });

export const stageOf = ({ heat }: Piece): Stage => (heat >= 1 ? 'burnt' : heat >= SMOKING ? 'smoking' : heat >= DONE ? 'done' : 'raw');

/** De la primera cifra a la segunda, según lo que se lleva servido. */
const along = ([from, to]: number[], { served }: Grill) => from + (to - from) * Math.min(1, served / TO_SERVE);

/** Pasa el tiempo. Devuelve cuántas se han quemado. `slow` alarga lo que tardan. */
export function passGrillTime(grill: Grill, seconds: number, slow = 1): number {
  let burnt = 0;
  const cook = along(COOK, grill) * slow;
  grill.slots.forEach((piece, i) => {
    if (!piece) return;
    if (piece.heat >= 1) {
      piece.gone += seconds;
      if (piece.gone > LEFTOVER) grill.slots[i] = null;
      return;
    }
    piece.heat += seconds / cook;
    if (piece.heat >= 1) burnt += 1;
  });
  grill.burnt += burnt;
  grill.untilNext -= seconds;
  if (grill.untilNext <= 0) {
    const free = grill.slots.flatMap((piece, i) => (piece ? [] : [i]));
    if (free.length > 0) {
      grill.slots[oneOf(free)] = { id: grill.count++, meat: oneOf(MEATS), heat: 0, isTurned: false, gone: 0 };
      grill.untilNext = along(GAP, grill);
    }
  }
  return burnt;
}

/** Toca una pieza: si está en su punto se le da la vuelta o se sirve. */
export function touchPiece(grill: Grill, slot: number): 'raw' | 'turned' | 'served' | null {
  const piece = grill.slots[slot];
  if (!piece || piece.heat >= 1) return null;
  if (piece.heat < DONE) return 'raw';
  if (!piece.isTurned) {
    Object.assign(piece, { isTurned: true, heat: 0 });
    return 'turned';
  }
  grill.slots[slot] = null;
  grill.served += 1;
  return 'served';
}
