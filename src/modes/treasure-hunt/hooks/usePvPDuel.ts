import { useCallback } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { isMonsterAlive } from '../../../types/game';
import { getDistanceMeters } from '../../../services/geoUtils';
import type { Player } from '../../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { PlayerPersistenceApi } from './usePlayerPersistence';

/** Final de un duelo entre jugadores: victoria, derrota y huida. */
export function usePvPDuel({
  setIsPvPModalOpen, isPvPModalOpenRef, setPvpCombatId, pvpCombatIdRef, setPvpOpponentPlayerId,
  pvpOpponentPlayerIdRef, setPlayers, realtimeRef, myPlayerRef, addLog, queuedMonsterRef,
  setQueuedMonster, roomRef, setActiveCombatMonsterId, activeCombatMonsterIdRef, setMonster,
  setIsCombatArenaOpen, cancelMovementRef, markMyselfDowned, setFleeImmunityUntil,
  fleeImmunityUntilRef,
}: GameState & TacticalLogApi & PlayerPersistenceApi) {
  // Manejadores del Duelo PvP en Tiempo Real
  const handlePvPVictory = useCallback(
    (opponent: Player) => {
      setIsPvPModalOpen(false);
      isPvPModalOpenRef.current = false;
      setPvpCombatId(null);
      pvpCombatIdRef.current = null;
      setPvpOpponentPlayerId(null);
      pvpOpponentPlayerIdRef.current = null;

      // 1. Actualizar inmediatamente el estado local del oponente vencido como abatido con 0 HP
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === opponent.id
            ? { ...p, hp: 0, isCriticallyWounded: true, status: 'critically_wounded' }
            : p
        )
      );

      // 2. Difundir broadcast de derrota a toda la sala
      realtimeRef.current.broadcastPvPPlayerDefeated({
        winnerId: myPlayerRef.current?.id || '',
        loserId: opponent.id,
      });

      // La derrota ya quedó guardada en Supabase por la RPC resolve_pvp_duel (PvPArena)

      soundEffects.playVictoryFanfare();
      addLog(`¡Victoria en duelo táctico! Has neutralizado a ${opponent.nickname}.`, 'combat');

      // Si había un monstruo en cola de combate exterior, iniciar duelo 1 vs 1 con el vencedor
      const queued = queuedMonsterRef.current;
      queuedMonsterRef.current = null;
      setQueuedMonster(null);

      if (queued && isMonsterAlive(queued)) {
        const playerCoord = {
          lat: myPlayerRef.current?.lat ?? roomRef.current?.centerLat ?? 0,
          lng: myPlayerRef.current?.lng ?? roomRef.current?.centerLng ?? 0,
        };
        const distToQueued = getDistanceMeters(playerCoord, queued);
        if (distToQueued <= 20) {
          setTimeout(() => {
            setActiveCombatMonsterId(queued.id || null);
            activeCombatMonsterIdRef.current = queued.id || null;
            setMonster(queued);
            setIsCombatArenaOpen(true);
            if (typeof cancelMovementRef.current === 'function') {
              cancelMovementRef.current();
            }
            addLog(`¡Duelo PvP concluido! ${queued.name || 'El monstruo en espera'} inicia combate inmediato contra ti.`, 'combat');
          }, 400);
        }
      }
    },
    [addLog]
  );

  const handlePvPDefeat = useCallback(
    (opponent: Player) => {
      setIsPvPModalOpen(false);
      isPvPModalOpenRef.current = false;
      setPvpCombatId(null);
      pvpCombatIdRef.current = null;
      setPvpOpponentPlayerId(null);
      pvpOpponentPlayerIdRef.current = null;
      queuedMonsterRef.current = null;
      setQueuedMonster(null);

      // El perdedor queda abatido con 0 HP y estado críticamente herido
      markMyselfDowned();

      // Difundir broadcast de derrota a toda la sala
      realtimeRef.current.broadcastPvPPlayerDefeated({
        winnerId: opponent.id,
        loserId: myPlayerRef.current?.id || '',
      });

      addLog(`Has caído en duelo ante ${opponent.nickname}. Corre al Hospital para reanimarte.`, 'warning');
    },
    [markMyselfDowned, addLog]
  );

  const handlePvPFlee = useCallback(() => {
    setIsPvPModalOpen(false);
    isPvPModalOpenRef.current = false;
    setPvpCombatId(null);
    pvpCombatIdRef.current = null;
    setPvpOpponentPlayerId(null);
    pvpOpponentPlayerIdRef.current = null;
    queuedMonsterRef.current = null;
    setQueuedMonster(null);

    const immunityEnd = Date.now() + 8000;
    setFleeImmunityUntil(immunityEnd);
    fleeImmunityUntilRef.current = immunityEnd;
    soundEffects.vibrate([100, 50, 100]);
    addLog('¡RETIRADA TÁCTICA! Has huido del duelo PvP. Inmunidad concedida por 8 segundos.', 'warning');
  }, [addLog]);

  return {
    handlePvPVictory, handlePvPDefeat, handlePvPFlee,
  };
}

export type PvPDuelApi = ReturnType<typeof usePvPDuel>;
