import { DEFAULT_PLAYER_SPEED } from '../../../types/game';
import { supabase } from '../../../lib/supabase';
import type { Player, PlayerSpeed } from '../../../types/game';

export const savePlayerSessionSnapshot = (
  gameId: string,
  player: Player,
  playerSpeed?: PlayerSpeed
) => {
  try {
    let resolvedSpeed: PlayerSpeed = playerSpeed || DEFAULT_PLAYER_SPEED;
    if (!playerSpeed) {
      const prevRaw =
        sessionStorage.getItem(`utopia_player_session_${gameId}`) ||
        localStorage.getItem(`utopia_player_session_${gameId}`);
      if (prevRaw) {
        try {
          const parsed = JSON.parse(prevRaw);
          if (parsed.playerSpeed) {
            resolvedSpeed = parsed.playerSpeed;
          }
        } catch {}
      }
    }

    const snapshot = {
      id: player.id,
      userId: player.userId,
      gameId,
      nickname: player.nickname,
      role: player.role,
      lat: player.lat,
      lng: player.lng,
      hp: player.hp,
      maxHp: player.maxHp,
      status:
        player.status ||
        (player.hp <= 0 || player.isCriticallyWounded
          ? 'critically_wounded'
          : 'active'),
      isCriticallyWounded: !!(
        player.isCriticallyWounded ||
        player.status === 'critically_wounded' ||
        player.hp <= 0
      ),
      isAlive: player.isAlive,
      inventory: player.inventory,
      pets: player.pets,
      equippedWeapon: player.equippedWeapon,
      equippedItemId: player.equippedItemId || player.equippedWeapon?.id,
      playerSpeed: resolvedSpeed,
      updatedAt: Date.now(),
    };
    sessionStorage.setItem(`utopia_player_session_${gameId}`, JSON.stringify(snapshot));
    localStorage.setItem(`utopia_player_session_${gameId}`, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('Error al guardar snapshot de sesión del jugador:', err);
  }
};

const NICKNAME_KEY = 'utopia_nickname';

/** Último apodo usado, para no volver a pedirlo en la siguiente partida. */
export const getRememberedNickname = (): string => {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
};

export const rememberNickname = (nickname: string) => {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // Ignorar
  }
};

/** Si se entró con un enlace `?room=`, lo apunta a la sala actual para que recargar vuelva a ella. */
export const keepRoomInUrl = (code: string) => {
  if (new URLSearchParams(window.location.search).has('room')) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?room=${code}`);
  }
};

export const clearPlayerSessionSnapshot = (gameId: string) => {
  try {
    sessionStorage.removeItem(`utopia_player_session_${gameId}`);
    localStorage.removeItem(`utopia_player_session_${gameId}`);
  } catch {
    // Ignorar
  }
};

/**
 * Guarda las estadísticas personales de la partida terminada mediante la RPC
 * `record_match_stats` (la BD comprueba que perteneces a la partida y calcula la puntuación).
 * La fila puede no estar lista si otro jugador aún no ha cerrado la partida en la BD,
 * así que se reintenta unas veces.
 */
export const recordMyMatchStats = async (gameId: string, player: Player, attempts = 4): Promise<void> => {
  for (let i = 0; i < attempts; i++) {
    const { error } = await (supabase.rpc as any)('record_match_stats', {
      p_game_id: gameId,
      p_damage_dealt: player.damageDealt || 0,
      p_revives_done: player.revivesDone || 0,
      p_crates_opened: player.cratesOpened || 0,
      p_monster_kills: player.monsterKills || 0,
      p_chests_opened: player.chests_opened ?? player.chestsOpened ?? 0,
    });
    if (!error) return;
    if (!String(error.message || '').includes('no ha terminado') || i === attempts - 1) {
      console.warn('No se pudieron guardar las estadísticas de la partida:', error);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
};
