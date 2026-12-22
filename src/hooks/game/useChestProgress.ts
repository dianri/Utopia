import { useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { soundEffects } from '../../services/soundEffects';
import { generateNextChestLocation, createSequentialMonster } from '../../services/mapEntities';
import { clearPlayerSessionSnapshot, recordMyMatchStats } from '../../services/playerSession';
import type { Coordinates } from '../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';

/** Cerrojos, paso al siguiente cofre y victoria. */
export function useChestProgress({
  setChestPhase, setChestStep, chestPhaseRef, chestStepRef, room, realtimeRef, myPlayerRef, addLog,
  setIsChestLockModalOpen, isChestLockModalOpenRef, setIsChestInteractedGlobally,
  setSavedActiveRoomCode, playersRef, setRoom, currentChestIndexRef, roomRef,
  isChestTransitioningRef, setIsChestTransitioning, hasTriggeredChestOpenRef,
  chestTransitionCooldownTimerRef, setMyPlayer, setPlayers, setCurrentChestIndex,
  lastDecryptedChestLocationRef, monstersRef, monsterRef, setMonsters, setMonster,
  activeCombatMonsterIdRef,
}: GameState & TacticalLogApi) {
  const handleChestStepSuccess = useCallback(
    (nextPhase: number, nextStep: number) => {
      setChestPhase(nextPhase);
      setChestStep(nextStep);
      chestPhaseRef.current = nextPhase;
      chestStepRef.current = nextStep;

      if (room?.id) {
        const totalCompleted = (nextPhase - 1) * 2 + nextStep;
        const progressPct = Math.min(100, Math.round((totalCompleted / 6) * 100));

        // Persistir en localStorage aislado por game.id
        try {
          localStorage.setItem(
            `utopia_chest_progress_${room.id}`,
            JSON.stringify({ phase: nextPhase, step: nextStep })
          );
        } catch {
          // Ignorar error de storage
        }

        // Persistir en base de datos si la sala está activa (RPC autoritativa con SECURITY DEFINER + Fallback)
        (async () => {
          try {
            const { error: rpcErr } = await (supabase.rpc as any)('update_chest_progress', {
              p_game_id: room.id,
              p_unlocked_steps: totalCompleted,
              p_current_phase: nextPhase,
              p_progress_pct: progressPct,
            });
            if (rpcErr) {
              console.warn('update_chest_progress falló:', rpcErr);
            }
          } catch (err) {
            console.warn('Error al actualizar progreso del cofre en DB:', err);
          }
        })();
      }

      realtimeRef.current.broadcastChestProgress(nextPhase, nextStep, myPlayerRef.current?.nickname);
      addLog(`¡Cerrojo del cofre superado! (Fase ${nextPhase}, Cerrojo ${nextStep + 1}/2)`, 'loot');
    },
    [room?.id, addLog]
  );

  const handleChestVictory = useCallback(async (finalWinnerNickname?: string) => {
    // 1. Asegurar estado local en 6/6 y cerrar modal de cofre
    setChestPhase(3);
    setChestStep(2);
    chestPhaseRef.current = 3;
    chestStepRef.current = 2;
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    setIsChestInteractedGlobally(false);

    if (room?.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);

    const endedAt = new Date().toISOString();

    // 2. Determinar vencedor oficial de la partida por mayoría de cofres conquistados
    let winnerNickname = finalWinnerNickname;
    if (!winnerNickname) {
      const allSorted = [...playersRef.current].sort((a, b) => {
        const aChests = a.chests_opened ?? a.chestsOpened ?? 0;
        const bChests = b.chests_opened ?? b.chestsOpened ?? 0;
        if (bChests !== aChests) return bChests - aChests;

        const killsA = (a as any).kills ?? a.monsterKills ?? (a as any).monsters_slain ?? 0;
        const killsB = (b as any).kills ?? b.monsterKills ?? (b as any).monsters_slain ?? 0;
        if (killsB !== killsA) return killsB - killsA;

        const dmgA = a.damageDealt ?? 0;
        const dmgB = b.damageDealt ?? 0;
        if (dmgB !== dmgA) return dmgB - dmgA;

        const woundsA = (a as any).times_wounded ?? (a as any).timesWounded ?? (a.isCriticallyWounded ? 1 : 0);
        const woundsB = (b as any).times_wounded ?? (b as any).timesWounded ?? (b.isCriticallyWounded ? 1 : 0);
        return woundsA - woundsB;
      });
      winnerNickname = allSorted[0]?.nickname || myPlayerRef.current?.nickname || 'Vencedor';
    }

    // 3. Transición inmediata de estado de sala a 'victory'
    setRoom((prev) => (prev ? { ...prev, status: 'victory', winner: winnerNickname, endedAt } : null));

    // 4. Emitir broadcast a todos los jugadores conectados
    realtimeRef.current.broadcastGameVictory(true, winnerNickname);
    addLog(`¡Competencia finalizada! Vencedor de la partida: ¡${winnerNickname}!`, 'victory');
    soundEffects.playVictoryFanfare();

    // 5. Actualizar base de datos de forma autoritativa (RPC SECURITY DEFINER, solo miembros)
    if (room?.id) {
      try {
        const { error: rpcErr } = await (supabase.rpc as any)('finish_game_victory', {
          p_game_id: room.id,
          p_winner_nickname: winnerNickname,
        });
        if (rpcErr) {
          console.warn('finish_game_victory RPC falló, intentando set_game_status:', rpcErr);
          const { error: statusErr } = await (supabase.rpc as any)('set_game_status', {
            p_game_id: room.id,
            p_status: 'victory',
          });
          if (statusErr) {
            console.warn('set_game_status(victory) falló:', statusErr);
          }
        }
      } catch (err) {
        console.warn('Excepción al invocar finish_game_victory:', err);
      }

      // Estadísticas personales en match_stats (puntuación calculada en la BD)
      if (myPlayerRef.current) {
        await recordMyMatchStats(room.id, myPlayerRef.current);
      }
    }
  }, [room?.id, addLog]);

  const handleChestDecrypted = useCallback(async () => {
    const currentChestIdx = currentChestIndexRef.current;
    const currentRoom = roomRef.current;
    if (!currentRoom) return;

    // 1. Liberar de inmediato banderas de interacción y cerrar modal sin bloqueos de movimiento
    isChestTransitioningRef.current = false;
    setIsChestTransitioning(false);
    hasTriggeredChestOpenRef.current = false;
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    setIsChestInteractedGlobally(false);
    realtimeRef.current.broadcastChestInteracting(false);
    setChestPhase(1);
    setChestStep(0);
    chestPhaseRef.current = 1;
    chestStepRef.current = 0;

    if (chestTransitionCooldownTimerRef.current) {
      clearTimeout(chestTransitionCooldownTimerRef.current);
      chestTransitionCooldownTimerRef.current = null;
    }

    // 2. Incrementar chests_opened localmente
    const myId = myPlayerRef.current?.id;
    const updatedChests = (myPlayerRef.current?.chests_opened || myPlayerRef.current?.chestsOpened || 0) + 1;
    setMyPlayer((prev) => (prev ? { ...prev, chests_opened: updatedChests, chestsOpened: updatedChests } : null));
    if (myPlayerRef.current) {
      myPlayerRef.current.chests_opened = updatedChests;
      myPlayerRef.current.chestsOpened = updatedChests;
    }
    setPlayers((prev) =>
      prev.map((p) =>
        p.id === myId
          ? { ...p, chests_opened: updatedChests, chestsOpened: updatedChests }
          : p
      )
    );

    // Transmitir reclamo del cofre a la sala
    if (myPlayerRef.current) {
      realtimeRef.current.broadcastChestClaimed({
        playerId: myPlayerRef.current.id,
        playerNickname: myPlayerRef.current.nickname,
        chestIndex: currentChestIdx,
      });
    }

    if (currentChestIdx < 3) {
      // 3. Avanzar al siguiente cofre secuencial (Cofre 2 o Cofre 3)
      const nextChestIdx = currentChestIdx + 1;
      setCurrentChestIndex(nextChestIdx);
      currentChestIndexRef.current = nextChestIdx;

      // 4. Registrar coordenadas del cofre recién resuelto para exigir salida física (> 25m)
      const centerCoord: Coordinates = {
        lat: currentRoom.centerLat ?? (currentRoom as any).center_lat ?? (myPlayerRef.current?.lat || 0),
        lng: currentRoom.centerLng ?? (currentRoom as any).center_lng ?? (myPlayerRef.current?.lng || 0),
      };
      const currentChestLocation: Coordinates = {
        lat: (currentRoom as any)?.treasure_lat ?? currentRoom?.treasureLat ?? (currentRoom as any)?.settings?.treasure_lat ?? centerCoord.lat,
        lng: (currentRoom as any)?.treasure_lng ?? currentRoom?.treasureLng ?? (currentRoom as any)?.settings?.treasure_lng ?? centerCoord.lng,
      };
      const playerCoord: Coordinates = {
        lat: myPlayerRef.current?.lat ?? currentChestLocation.lat,
        lng: myPlayerRef.current?.lng ?? currentChestLocation.lng,
      };
      lastDecryptedChestLocationRef.current = {
        lat: currentChestLocation.lat || playerCoord.lat,
        lng: currentChestLocation.lng || playerCoord.lng,
      };

      // 5. Reubicar cofre forzando distancia mínima sustancial (>= 70m)
      const gameRadius = currentRoom.playAreaRadius ?? (currentRoom as any).play_area_radius ?? 100;
      const nextCoords = generateNextChestLocation(
        currentChestLocation,
        centerCoord,
        gameRadius,
        playerCoord
      );

      // 6. Invocar/desplegar el monstruo secuencial de la siguiente fase (anclado en el nuevo cofre)
      // Preservando intactos todos los monstruos de fases previas con sus coordenadas y estados de baja
      const newMonster = createSequentialMonster(nextChestIdx, nextCoords, gameRadius);
      const existingMonsters = monstersRef.current && monstersRef.current.length > 0 ? monstersRef.current : [monsterRef.current];
      const filteredPrevious = existingMonsters.filter((m) => m.id !== newMonster.id);
      const updatedMonsters = [...filteredPrevious, newMonster];
      monstersRef.current = updatedMonsters;
      setMonsters(updatedMonsters);
      setMonster(newMonster);
      monsterRef.current = newMonster;
      activeCombatMonsterIdRef.current = newMonster.id || null;

      // 7. Actualizar de forma inmediata y sincrónica roomRef.current y estado local
      const updatedRoom = {
        ...currentRoom,
        currentChestIndex: nextChestIdx,
        current_chest_index: nextChestIdx,
        treasureLat: nextCoords.lat,
        treasureLng: nextCoords.lng,
        treasure_lat: nextCoords.lat,
        treasure_lng: nextCoords.lng,
        chestPhase: 1,
        chestStep: 0,
        chestUnlockedSteps: 0,
        chestCurrentPhase: 1,
        chestProgressPct: 0,
        settings: {
          ...((currentRoom as any).settings || {}),
          treasure_lat: nextCoords.lat,
          treasure_lng: nextCoords.lng,
          current_chest_index: nextChestIdx,
          chest_locks: [false, false, false, false, false, false],
        },
      };
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);

      // 8. Transmitir transición a la escuadra
      realtimeRef.current.broadcastChestTransition({
        currentChestIndex: nextChestIdx,
        treasureLat: nextCoords.lat,
        treasureLng: nextCoords.lng,
        newMonster,
        monsters: updatedMonsters,
      });

      soundEffects.playLevelUp();
      addLog(
        `¡Cofre [${currentChestIdx}/3] conquistado por ti (+1 punto)! Se ha detectado la señal del Cofre [${nextChestIdx}/3]. Ha emergido ${newMonster.name || 'un nuevo monstruo'}.`,
        'loot'
      );

      // 9. Persistir de forma asíncrona en LocalStorage y Supabase sin bloquear el flujo
      try {
        localStorage.setItem(`utopia_chest_progress_${currentRoom.id}`, JSON.stringify({ phase: 1, step: 0 }));
      } catch {
        // Ignorar
      }

      (async () => {
        try {
          if (myId) {
            await (supabase.from('players') as any)
              .update({ chests_opened: updatedChests })
              .eq('id', myId);
          }
          // Transición autoritativa (solo miembros; idempotente si otro jugador ya la hizo)
          const { error: rpcError } = await (supabase.rpc as any)('transition_to_next_chest', {
            p_game_id: currentRoom.id,
            p_chest_index: nextChestIdx,
            p_treasure_lat: nextCoords.lat,
            p_treasure_lng: nextCoords.lng,
          });
          if (rpcError) {
            console.error('Error en RPC transition_to_next_chest:', rpcError);
          }
        } catch (err) {
          console.error('Excepción al reubicar cofre:', err);
        }
      })();
    } else {
      // Tercer y último cofre resuelto: calcular vencedor por mayoría de cofres
      try {
        if (myId) {
          await (supabase.from('players') as any)
            .update({ chests_opened: updatedChests })
            .eq('id', myId);
        }
      } catch (err) {
        console.warn('Error al persistir chests_opened final en DB:', err);
      }

      const allPlayersRanked = [...playersRef.current].map((p) =>
        p.id === myId ? { ...p, chests_opened: updatedChests, chestsOpened: updatedChests } : p
      ).sort((a, b) => {
        const aChests = a.chests_opened ?? a.chestsOpened ?? 0;
        const bChests = b.chests_opened ?? b.chestsOpened ?? 0;
        if (bChests !== aChests) return bChests - aChests;

        const killsA = (a as any).kills ?? a.monsterKills ?? (a as any).monsters_slain ?? 0;
        const killsB = (b as any).kills ?? b.monsterKills ?? (b as any).monsters_slain ?? 0;
        if (killsB !== killsA) return killsB - killsA;

        const dmgA = a.damageDealt ?? 0;
        const dmgB = b.damageDealt ?? 0;
        if (dmgB !== dmgA) return dmgB - dmgA;

        const woundsA = (a as any).times_wounded ?? (a as any).timesWounded ?? (a.isCriticallyWounded ? 1 : 0);
        const woundsB = (b as any).times_wounded ?? (b as any).timesWounded ?? (b.isCriticallyWounded ? 1 : 0);
        return woundsA - woundsB;
      });

      const champion = allPlayersRanked[0];
      const championNickname = champion?.nickname || myPlayerRef.current?.nickname || 'Vencedor';
      await handleChestVictory(championNickname);
    }
  }, [handleChestVictory, addLog]);

  return {
    handleChestStepSuccess, handleChestDecrypted,
  };
}

export type ChestProgressApi = ReturnType<typeof useChestProgress>;
