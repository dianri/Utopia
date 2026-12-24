import { isMonsterAlive } from '../types/game';
import type { Coordinates, GameRoom, Monster } from '../types/game';
import { getDistanceMeters } from './geoUtils';
import { getModeContent } from './modeContent';

/** Distancia a la que un monstruo vivo impide abrir el cofre. */
export const CHEST_GUARD_RADIUS_METERS = 25;

/** Vida por debajo de la cual se activa HUIR, redondeada hacia arriba (la vida es entera). */
export const getFleeHpThreshold = (maxHp: number) => Math.ceil(maxHp * getModeContent().combat.fleeHpRatio);

export const canFleeWithHp = (hp: number, maxHp: number) => hp < getFleeHpThreshold(maxHp);

const isMonsterDown = (monster: Monster) => {
  const { isDead, state } = monster as any;
  return (
    !isMonsterAlive(monster) ||
    isDead ||
    monster.status === 'defeated' ||
    monster.status === 'wounded' ||
    state === 'defeated' ||
    state === 'wounded' ||
    state === 'dead' ||
    (monster.hp !== undefined && monster.hp <= 0)
  );
};

/** Indica si algún monstruo vivo custodia el cofre. `monster` solo cuenta si la lista está vacía. */
export function isChestGuardedBy(
  chest: Coordinates,
  monsters: Monster[] | null | undefined,
  monster?: Monster | null
): boolean {
  const candidates = monsters && monsters.length > 0 ? monsters : monster ? [monster] : [];
  return candidates.some(
    (m) => !isMonsterDown(m) && getDistanceMeters({ lat: m.lat, lng: m.lng }, chest) <= CHEST_GUARD_RADIUS_METERS
  );
}

/**
 * Multiplicador de velocidad de los monstruos. En «Ágil» persiguen un 12 % más rápido que el jugador:
 * acaban alcanzándolo, pero le da tiempo a llegar a un refugio. En el resto de velocidades y con GPS
 * real no cambian.
 */
export function getMonsterSpeedScale(room: Pick<GameRoom, 'movementMode' | 'playerSpeed'> | null | undefined): number {
  return room?.movementMode === 'manual' && room.playerSpeed === 'agile' ? getModeContent().combat.agileMonsterSpeedScale : 1;
}
