import type { Player } from '../../../types/game';

/** Radio mínimo de la zona al crear una partida. */
export const MIN_PLAY_AREA_RADIUS_METERS = 500;
/** Radio máximo de la zona: el que admite la base de datos (`games_play_area_radius_check`). */
export const MAX_PLAY_AREA_RADIUS_METERS = 2000;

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
