import type { Coordinates, GameRoom, Player } from '../../../types/game';
import { getDestinationPoint, getDistanceMeters } from '../../../services/geoUtils';

/**
 * Calendario de eventos de la partida. Sale solo del id de la partida y del tiempo transcurrido, así
 * que todos los móviles calculan lo mismo sin avisarse, también si cambia el anfitrión.
 * No se usa Math.random ni nada propio de un jugador.
 */
export type GameEventType = 'golden_chest' | 'loose_monster' | 'fog';

export interface GameEvent {
  /** Número de evento, desde 1. Identifica el cofre dorado en `claim_golden_chest`. */
  index: number;
  type: GameEventType;
  /** Milisegundos desde el inicio de la partida. */
  startMs: number;
  endMs: number;
}

export const FIRST_EVENT_MS = 120_000;
/** `claim_golden_chest` cuenta con que el evento n no empieza antes de n × este mínimo. */
export const MIN_EVENT_GAP_MS = 120_000;
export const MAX_EVENT_GAP_MS = 180_000;
export const EVENT_DURATION_MS = 60_000;
/** Andando de verdad, o despacio, hace falta más tiempo para llegar al cofre dorado. */
export const SLOW_GOLDEN_CHEST_MS = 300_000;
export const GOLDEN_CHEST_VALUE = 2;
export const GOLDEN_CHEST_RADIUS_METERS = 15;

const EVENT_TYPES: GameEventType[] = ['golden_chest', 'loose_monster', 'fog'];

/** Números pseudoaleatorios iguales en todos los móviles para la misma semilla. */
function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Los tres eventos en orden aleatorio. Una ronda no empieza por el evento con el que acabó la anterior. */
function getRound(gameId: string, round: number): GameEventType[] {
  const random = seededRandom(`${gameId}:round:${round}`);
  const types = [...EVENT_TYPES];
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  return types;
}

const isSlowRoom = (room: Pick<GameRoom, 'movementMode' | 'playerSpeed'>) =>
  room.movementMode === 'gps' || !['agile', 'very_fast'].includes(room.playerSpeed ?? 'normal');

/** Evento activo cuando han pasado `elapsedMs` desde el inicio, o null si no hay ninguno. */
export function getEventAt(
  room: Pick<GameRoom, 'id' | 'movementMode' | 'playerSpeed'>,
  elapsedMs: number
): GameEvent | null {
  const slow = isSlowRoom(room);
  let startMs = FIRST_EVENT_MS;
  let previous: GameEventType | null = null;
  let types: GameEventType[] = [];

  for (let index = 1; startMs <= elapsedMs; index++) {
    const position = (index - 1) % EVENT_TYPES.length;
    if (position === 0) {
      types = getRound(room.id, (index - 1) / EVENT_TYPES.length);
      if (types[0] === previous) types.reverse();
    }
    const type = types[position];
    const randomGap =
      MIN_EVENT_GAP_MS +
      Math.floor(seededRandom(`${room.id}:gap:${index}`)() * (MAX_EVENT_GAP_MS - MIN_EVENT_GAP_MS));
    const gapMs = type === 'golden_chest' && slow ? SLOW_GOLDEN_CHEST_MS : randomGap;

    if (elapsedMs < startMs + gapMs) {
      const endMs = startMs + (type === 'golden_chest' ? gapMs : EVENT_DURATION_MS);
      return elapsedMs < endMs ? { index, type, startMs, endMs } : null;
    }
    startMs += gapMs;
    previous = type;
  }
  return null;
}

/** Dónde aparece el cofre dorado: cerca del centro y, si se puede, lejos de `avoid` (zonas seguras). */
export function getGoldenChestLocation(room: GameRoom, eventIndex: number, avoid: Coordinates[]): Coordinates {
  const random = seededRandom(`${room.id}:golden:${eventIndex}`);
  const center = { lat: room.centerLat, lng: room.centerLng };
  const maxDistance = isSlowRoom(room)
    ? Math.min(room.playAreaRadius * 0.35, 250)
    : Math.min(room.playAreaRadius * 0.6, 500);
  let location = center;
  for (let attempt = 0; attempt < 10; attempt++) {
    location = getDestinationPoint(center, maxDistance * Math.sqrt(random()), random() * 360);
    if (avoid.every((place) => getDistanceMeters(location, place) >= 50)) break;
  }
  return location;
}

/**
 * A quién persigue el monstruo suelto: a quien más cofres tiene entre los que siguen en pie.
 * El empate se deshace igual en todos los móviles.
 */
export function getHuntedPlayer(players: Player[], gameId: string, eventIndex: number): Player | null {
  const chests = (p: Player) => p.chests_opened ?? p.chestsOpened ?? 0;
  const lot = (p: Player) => seededRandom(`${gameId}:hunt:${eventIndex}:${p.id}`)();
  return (
    players
      .filter((p) => p.isAlive && !p.isCriticallyWounded && p.status !== 'critically_wounded')
      .sort((a, b) => chests(b) - chests(a) || lot(a) - lot(b))[0] ?? null
  );
}
