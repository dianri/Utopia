import { soundEffects } from '../../../services/soundEffects';
import type { RealtimeCallbacks } from '../../useGameRealtime';
import type { GameState } from '../useGameState';
import type { SafeZonesApi } from '../useSafeZones';
import type { TacticalLogApi } from '../useTacticalLog';
import type { PlayerPersistenceApi } from '../usePlayerPersistence';

type Context = GameState & SafeZonesApi & TacticalLogApi & PlayerPersistenceApi;

/** Duelos entre jugadores. */
export function createPvPHandlers({
  myPlayerRef, structuresRef, isPlayerInSafeZone, setIsChestLockModalOpen, isChestLockModalOpenRef,
  realtimeRef, cancelMovementRef, setPvpCombatId, pvpCombatIdRef, setPvpOpponentPlayerId,
  pvpOpponentPlayerIdRef, setIsPvPModalOpen, isPvPModalOpenRef, playersRef, addLog, setPlayers,
  markMyselfDowned,
}: Context) {
  return {
    onPvPEncounter: ({ combatId, player1Id, player2Id, attackerId, defenderId }: any) => {
      const me = myPlayerRef.current;
      if (!me) return;
      const p1 = player1Id || attackerId;
      const p2 = player2Id || defenderId;
      if (p1 === me.id || p2 === me.id) {
        const oppId = p1 === me.id ? p2 : p1;
        const allStructures = structuresRef.current;
        if (isPlayerInSafeZone(me, allStructures)) return; // Protección estricta en zonas seguras

        // 1. Expulsar de inmediato de la pantalla de desencriptación
        setIsChestLockModalOpen(false);
        isChestLockModalOpenRef.current = false;
        realtimeRef.current.broadcastChestInteracting(false);

        // 2. Detener cualquier desplazamiento residual
        if (typeof cancelMovementRef.current === 'function') {
          cancelMovementRef.current();
        }

        // 3. Abrir la arena de combate PvP fijando al rival
        setPvpCombatId(combatId);
        pvpCombatIdRef.current = combatId;
        setPvpOpponentPlayerId(oppId);
        pvpOpponentPlayerIdRef.current = oppId;
        setIsPvPModalOpen(true);
        isPvPModalOpenRef.current = true;

        // 4. Feedback sonoro y táctico de interrupción
        soundEffects.playAlarm();
        soundEffects.vibrate([100, 50, 150]);

        const opp = playersRef.current.find((p) => p.id === oppId);
        addLog(`¡EMBOSCADA! Duelo PvP iniciado por ${opp?.nickname || 'un agente rival'}. ¡Descifrado interrumpido!`, 'combat');
      }
    },
    onPvPEncounterEnd: ({ combatId }) => {
      if (pvpCombatIdRef.current === combatId) {
        setIsPvPModalOpen(false);
        isPvPModalOpenRef.current = false;
        setPvpCombatId(null);
        pvpCombatIdRef.current = null;
        setPvpOpponentPlayerId(null);
        pvpOpponentPlayerIdRef.current = null;
      }
    },
    onPvPPlayerDefeated: ({ winnerId, loserId }: any) => {
      // Actualizar el estado local de los jugadores al instante
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === loserId
            ? { ...p, hp: 0, isCriticallyWounded: true, status: 'critically_wounded' }
            : p
        )
      );

      if (myPlayerRef.current?.id === loserId) {
        markMyselfDowned();
        // Si el canal del duelo falló, la arena seguiría abierta contra un duelo ya perdido
        if (pvpOpponentPlayerIdRef.current === winnerId) {
          setIsPvPModalOpen(false);
          isPvPModalOpenRef.current = false;
          setPvpCombatId(null);
          pvpCombatIdRef.current = null;
          setPvpOpponentPlayerId(null);
          pvpOpponentPlayerIdRef.current = null;
        }
      }

      // Si el usuario local estaba combatiendo contra este rival, cerrar la arena y declarar victoria de duelo
      if (myPlayerRef.current?.id === winnerId && pvpOpponentPlayerIdRef.current === loserId) {
        setIsPvPModalOpen(false);
        isPvPModalOpenRef.current = false;
        setPvpCombatId(null);
        pvpCombatIdRef.current = null;
        setPvpOpponentPlayerId(null);
        pvpOpponentPlayerIdRef.current = null;
        soundEffects.playVictoryFanfare();
        addLog('¡ENEMIGO NEUTRALIZADO! El agente rival ha caído en combate.', 'combat');
      }
    },
  } satisfies RealtimeCallbacks;
}
