import { soundEffects } from '../../services/soundEffects';
import { supabase } from '../../lib/supabase';
import { clearPlayerSessionSnapshot } from '../../services/playerSession';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';

/** Cancelar o abandonar la partida. */
export function useLeaveGame({
  room, myPlayer, realtime, monsterAIRef, setSavedActiveRoomCode, setRoom, setMyPlayer, setPlayers,
  setCrates, setDroppedItems, setChestPhase, setChestStep, setIsChestLockModalOpen,
  setIsChestInteractedGlobally,
}: GameState & RealtimeSyncApi) {
  // ==========================================
  // CANCELAR Y ABANDONAR PARTIDA
  // ==========================================
  const handleCancelGame = async () => {
    if (!room || !myPlayer?.isHost) return;

    soundEffects.playAlarm();
    const { error: cancelErr } = await (supabase.rpc as any)('set_game_status', {
      p_game_id: room.id,
      p_status: 'cancelled',
    });
    if (cancelErr) {
      console.warn('set_game_status(cancelled) falló:', cancelErr);
    }

    realtime.broadcastGameCancelled('Misión abortada por el anfitrión');
    monsterAIRef.current = null;
    soundEffects.stopAll();

    if (room.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);
    setRoom(null);
    setMyPlayer(null);
    setPlayers([]);
    setCrates([]);
    setDroppedItems([]);
    setChestPhase(1);
    setChestStep(0);
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);
  };

  const handleLeaveGame = async () => {
    if (!room || !myPlayer) return;

    try {
      await (supabase.from('players') as any).delete().eq('id', myPlayer.id);
    } catch (err) {
      console.warn('Error al desvincular jugador de la tabla players:', err);
    }

    monsterAIRef.current = null;
    soundEffects.stopAll();

    if (room.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);
    setRoom(null);
    setMyPlayer(null);
    setPlayers([]);
    setCrates([]);
    setDroppedItems([]);
    setChestPhase(1);
    setChestStep(0);
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);
  };

  return {
    handleCancelGame, handleLeaveGame,
  };
}

export type LeaveGameApi = ReturnType<typeof useLeaveGame>;
