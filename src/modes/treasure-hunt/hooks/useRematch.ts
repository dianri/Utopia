import { supabase } from '../../../lib/supabase';
import { DEFAULT_PLAYER_SPEED } from '../../../types/game';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { CreateRoomApi } from './useCreateRoom';
import type { JoinRoomApi } from './useJoinRoom';

/**
 * Revancha: todo el grupo acaba en la misma sala nueva, con los mismos ajustes.
 * El primero que la pide la crea; los demás entran en ella. `claim_rematch` decide en la base de
 * datos cuál vale, así que funciona aunque dos la pidan a la vez o alguien no reciba el aviso.
 */
export function useRematch({
  room, myPlayer, realtime, handleCreateRoom, handleJoinRoom, isRematchLoading, setIsRematchLoading,
}: GameState & RealtimeSyncApi & CreateRoomApi & JoinRoomApi) {
  const claimRematch = async (gameId: string, newCode: string | null): Promise<string | null> => {
    const { data, error } = await (supabase.rpc as any)('claim_rematch', {
      p_game_id: gameId,
      p_new_code: newCode,
    });
    if (error) throw new Error(error.message);
    return data ?? null;
  };

  const handleRematch = async () => {
    if (!room || !myPlayer || isRematchLoading) return;
    const { nickname, role } = myPlayer;
    setIsRematchLoading(true);
    try {
      let code = await claimRematch(room.id, null);
      if (!code) {
        await handleCreateRoom(
          {
            roomName: room.name ?? 'Las Meriendas Hunt',
            isPublic: room.isPublic ?? true,
            radiusMeters: room.playAreaRadius,
            movementMode: room.movementMode,
            playerSpeed: room.playerSpeed ?? DEFAULT_PLAYER_SPEED,
            center: { lat: room.centerLat, lng: room.centerLng },
            nickname,
            role,
            eventsEnabled: room.eventsEnabled ?? true,
          },
          async (newCode) => {
            // Si la reserva falla, la sala recién creada se cancela y se avisa más abajo
            const winner = await claimRematch(room.id, newCode).catch(() => null);
            if (winner !== newCode) {
              code = winner;
              if (!winner) alert('No se pudo preparar la revancha. Inténtalo de nuevo.');
              return false;
            }
            // Antes de entrar: al cambiar de sala se cierra el canal de la partida terminada
            await realtime.broadcastRematchReady(newCode, nickname);
            return true;
          }
        );
      }
      if (code) await handleJoinRoom({ code, nickname, role });
    } catch (err) {
      console.warn('Error al pedir la revancha:', err);
      alert('No se pudo preparar la revancha. Inténtalo de nuevo.');
    } finally {
      setIsRematchLoading(false);
    }
  };

  return { handleRematch };
}

export type RematchApi = ReturnType<typeof useRematch>;
