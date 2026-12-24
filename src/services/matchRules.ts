import { isMonsterAlive } from '../types/game';
import type { Coordinates, GameRoom, Monster, Player } from '../types/game';
import { getDistanceMeters } from './geoUtils';

/** Radio mínimo de la zona al crear una partida. */
export const MIN_PLAY_AREA_RADIUS_METERS = 500;
/** Radio máximo de la zona: el que admite la base de datos (`games_play_area_radius_check`). */
export const MAX_PLAY_AREA_RADIUS_METERS = 2000;

/** Distancia a la que un monstruo vivo impide abrir el cofre. */
export const CHEST_GUARD_RADIUS_METERS = 25;

/** Solo se puede huir de un combate con menos de esta parte de la vida máxima. */
const FLEE_HP_RATIO = 0.25;

/** Vida por debajo de la cual se activa HUIR, redondeada hacia arriba (la vida es entera). */
export const getFleeHpThreshold = (maxHp: number) => Math.ceil(maxHp * FLEE_HP_RATIO);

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

/** Velocidad base de los monstruos al perseguir, en m/s. */
export const MONSTER_CHASE_SPEED_MPS = 3.2;

/**
 * Multiplicador de velocidad de los monstruos. En «Ágil» persiguen un 12 % más rápido que el jugador:
 * acaban alcanzándolo, pero le da tiempo a llegar a un refugio. En el resto de velocidades y con GPS
 * real no cambian.
 */
export function getMonsterSpeedScale(room: Pick<GameRoom, 'movementMode' | 'playerSpeed'> | null | undefined): number {
  return room?.movementMode === 'manual' && room.playerSpeed === 'agile' ? 2.1 : 1;
}

/** Clasificación final: más cofres, más bajas, más daño y menos caídas. No modifica la lista recibida. */
export function rankPlayers(players: Player[]): Player[] {
  const chests = (p: Player) => p.chests_opened ?? p.chestsOpened ?? 0;
  const kills = (p: any) => p.kills ?? p.monsterKills ?? p.monsters_slain ?? 0;
  const damage = (p: Player) => p.damageDealt ?? 0;
  const wounds = (p: any) => p.times_wounded ?? p.timesWounded ?? (p.isCriticallyWounded ? 1 : 0);
  return [...players].sort(
    (a, b) => chests(b) - chests(a) || kills(b) - kills(a) || damage(b) - damage(a) || wounds(a) - wounds(b)
  );
}
