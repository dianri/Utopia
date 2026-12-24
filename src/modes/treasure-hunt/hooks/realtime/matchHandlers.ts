import { soundEffects } from '../../../../services/soundEffects';
import { supabase } from '../../../../lib/supabase';
import { clearPlayerSessionSnapshot, recordMyMatchStats } from '../../services/playerSession';
import type { SupplyCrate } from '../../../../types/game';
import type { RealtimeCallbacks } from '../useGameRealtime';
import type { GameState } from '../useGameState';
import type { TacticalLogApi } from '../useTacticalLog';
import type { SessionBootstrapApi } from '../useSessionBootstrap';

type Context = GameState & TacticalLogApi & SessionBootstrapApi;

/** Cofres, estado completo de la sala y final de la partida. */
export function createMatchHandlers({
  isChestTransitioningRef, setIsChestTransitioning, hasTriggeredChestOpenRef,
  chestTransitionCooldownTimerRef, roomRef, lastDecryptedChestLocationRef, setCurrentChestIndex,
  currentChestIndexRef, setRoom, setChestPhase, setChestStep, chestPhaseRef, chestStepRef,
  setIsChestLockModalOpen, isChestLockModalOpenRef, setIsChestInteractedGlobally, setMonsters,
  monstersRef, setMonster, monsterRef, realtimeRef, activeCombatMonsterIdRef, addLog, setChestCountdown,
  setChestHoldersCount, room, myPlayerRef, cratesRef, chestCountdownRef,
  chestHoldersCountRef, droppedItemsRef, wildPetsRef, setCrates, setDroppedItems, setWildPets,
  handleRemoteGameCancelled, setSavedActiveRoomCode, setPlayers, setRematchInvite,
}: Context) {
  return {
    onChestTransition: (payload) => {
      if (typeof payload.currentChestIndex === 'number') {
        // Activar período de gracia/enfriamiento de 5 segundos para que no se reabra en la posición anterior
        isChestTransitioningRef.current = true;
        setIsChestTransitioning(true);
        hasTriggeredChestOpenRef.current = true;
        if (chestTransitionCooldownTimerRef.current) {
          clearTimeout(chestTransitionCooldownTimerRef.current);
        }
        chestTransitionCooldownTimerRef.current = setTimeout(() => {
          isChestTransitioningRef.current = false;
          setIsChestTransitioning(false);
          hasTriggeredChestOpenRef.current = false;
        }, 5000);

        // Registrar coordenadas del cofre previo para obligar a alejarse > 25m
        const prevLat =
          roomRef.current?.treasureLat ??
          (roomRef.current as any)?.treasure_lat ??
          (roomRef.current as any)?.settings?.treasure_lat;
        const prevLng =
          roomRef.current?.treasureLng ??
          (roomRef.current as any)?.treasure_lng ??
          (roomRef.current as any)?.settings?.treasure_lng;
        if (prevLat && prevLng) {
          lastDecryptedChestLocationRef.current = { lat: prevLat, lng: prevLng };
        }

        setCurrentChestIndex(payload.currentChestIndex);
        currentChestIndexRef.current = payload.currentChestIndex;

        const updatedRoomState = roomRef.current
          ? {
              ...roomRef.current,
              currentChestIndex: payload.currentChestIndex,
              current_chest_index: payload.currentChestIndex,
              treasureLat: payload.treasureLat,
              treasureLng: payload.treasureLng,
              treasure_lat: payload.treasureLat,
              treasure_lng: payload.treasureLng,
              chestPhase: 1,
              chestStep: 0,
              chestUnlockedSteps: 0,
              chestCurrentPhase: 1,
              chestProgressPct: 0,
              settings: {
                ...((roomRef.current as any).settings || {}),
                treasure_lat: payload.treasureLat,
                treasure_lng: payload.treasureLng,
                current_chest_index: payload.currentChestIndex,
              },
            }
          : null;

        if (updatedRoomState) {
          roomRef.current = updatedRoomState;
          setRoom(updatedRoomState);
        } else {
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  currentChestIndex: payload.currentChestIndex,
                  current_chest_index: payload.currentChestIndex,
                  treasureLat: payload.treasureLat,
                  treasureLng: payload.treasureLng,
                  treasure_lat: payload.treasureLat,
                  treasure_lng: payload.treasureLng,
                  chestPhase: 1,
                  chestStep: 0,
                  chestUnlockedSteps: 0,
                  chestCurrentPhase: 1,
                  chestProgressPct: 0,
                  settings: {
                    ...((prev as any).settings || {}),
                    treasure_lat: payload.treasureLat,
                    treasure_lng: payload.treasureLng,
                    current_chest_index: payload.currentChestIndex,
                  },
                }
              : null
          );
        }
        setChestPhase(1);
        setChestStep(0);
        chestPhaseRef.current = 1;
        chestStepRef.current = 0;
        setIsChestLockModalOpen(false);
        isChestLockModalOpenRef.current = false;
        setIsChestInteractedGlobally(false);
      }
      if (payload.monsters && payload.monsters.length > 0) {
        setMonsters(payload.monsters);
        monstersRef.current = payload.monsters;
      } else if (payload.newMonster) {
        setMonsters((prev) => {
          const exists = prev.some((m) => m.id === payload.newMonster!.id);
          const nextList = exists
            ? prev.map((m) => (m.id === payload.newMonster!.id ? payload.newMonster! : m))
            : [...prev, payload.newMonster!];
          monstersRef.current = nextList;
          return nextList;
        });
      }
      if (payload.newMonster) {
        setMonster(payload.newMonster);
        monsterRef.current = payload.newMonster;
        activeCombatMonsterIdRef.current = payload.newMonster.id || null;
      }
      soundEffects.playMonsterRoar();
      addLog(
        `¡Cofre [${payload.currentChestIndex}/3] activo! Ha emergido un nuevo monstruo acechando en el terreno.`,
        'loot'
      );
    },
    onChestCountdown: ({ secondsRemaining, holdersCount }) => {
      setChestCountdown(secondsRemaining);
      setChestHoldersCount(holdersCount);
    },
    onChestProgress: ({ phase, step, updatedByNickname }) => {
      setChestPhase(phase);
      setChestStep(step);
      if (room?.id) {
        try {
          localStorage.setItem(`utopia_chest_progress_${room.id}`, JSON.stringify({ phase, step }));
        } catch {
          // Ignorar error de storage
        }
      }
      if (updatedByNickname) {
        addLog(`¡${updatedByNickname} superó un cerrojo del cofre! (Fase ${phase}, Cerrojo ${step + 1}/2)`, 'loot');
      }
    },
    onChestInteracting: ({ isInteracting }) => {
      setIsChestInteractedGlobally(isInteracting);
      if (isInteracting) {
        addLog('¡Alerta de escuadra! Un compañero está manipulando el cofre. ¡El monstruo defenderá el tesoro!', 'warning');
      }
    },
    onRequestStateSync: () => {
      // Si somos el Host, transmitimos el estado actual del juego al jugador recién incorporado
      if (myPlayerRef.current?.isHost) {
        realtimeRef.current.broadcastFullStateSync({
          monster: monsterRef.current,
          monsters: monstersRef.current,
          crates: cratesRef.current,
          chestCountdown: chestCountdownRef.current,
          holdersCount: chestHoldersCountRef.current,
          chestPhase: chestPhaseRef.current,
          chestStep: chestStepRef.current,
          currentChestIndex: currentChestIndexRef.current,
          treasureLat: roomRef.current?.treasureLat,
          treasureLng: roomRef.current?.treasureLng,
          droppedItems: droppedItemsRef.current,
          wildPets: wildPetsRef.current,
          playerSpeed: roomRef.current?.playerSpeed,
        });
      }
    },
    onFullStateSync: (payload) => {
      // Jugador que se une en partida empezada recibe el estado completo del juego
      if (!myPlayerRef.current?.isHost) {
        if (payload.playerSpeed) {
          setRoom((prev) => (prev ? { ...prev, playerSpeed: payload.playerSpeed } : null));
        }
        if (payload.monster) {
          setMonster(payload.monster);
        }
        if (payload.monsters && payload.monsters.length > 0) {
          setMonsters(payload.monsters);
        }
        if (payload.currentChestIndex) {
          setCurrentChestIndex(payload.currentChestIndex);
          currentChestIndexRef.current = payload.currentChestIndex;
          setRoom((prev) =>
            prev
              ? {
                  ...prev,
                  currentChestIndex: payload.currentChestIndex,
                  ...(payload.treasureLat && payload.treasureLng
                    ? { treasureLat: payload.treasureLat, treasureLng: payload.treasureLng }
                    : {}),
                }
              : null
          );
        }
        if (payload.crates) {
          setCrates(payload.crates.filter((c: SupplyCrate) => !c.opened));
        }
        if (payload.droppedItems) {
          setDroppedItems(payload.droppedItems);
        }
        if (payload.wildPets) {
          setWildPets(payload.wildPets);
        }
        if (typeof payload.chestCountdown === 'number') {
          setChestCountdown(payload.chestCountdown);
        }
        if (typeof payload.holdersCount === 'number') {
          setChestHoldersCount(payload.holdersCount);
        }
        if (typeof payload.chestPhase === 'number') {
          setChestPhase(payload.chestPhase);
        }
        if (typeof payload.chestStep === 'number') {
          setChestStep(payload.chestStep);
        }
        if (room?.id && typeof payload.chestPhase === 'number' && typeof payload.chestStep === 'number') {
          try {
            localStorage.setItem(
              `utopia_chest_progress_${room.id}`,
              JSON.stringify({ phase: payload.chestPhase, step: payload.chestStep })
            );
          } catch {
            // Ignorar error de storage
          }
        }
      }
    },
    onGameCancelled: (payload) => {
      handleRemoteGameCancelled(payload?.reason || 'Misión abortada por el anfitrión');
    },
    onGameVictory: ({ unlockedBy }) => {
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

        // Persistencia autoritativa en DB para sellar la sala desde cualquier peer conectado
        (async () => {
          try {
            const { error: rpcErr } = await (supabase.rpc as any)('finish_game_victory', {
              p_game_id: room.id,
              p_winner_nickname: unlockedBy || 'Escuadra',
            });
            if (rpcErr) {
              // El estado de la partida solo se cambia mediante RPC (RLS por columnas).
              console.warn('onGameVictory finish_game_victory falló:', rpcErr);
            }
            if (myPlayerRef.current) {
              await recordMyMatchStats(room.id, myPlayerRef.current);
            }
          } catch (err) {
            console.warn('Error al persistir victoria desde onGameVictory:', err);
          }
        })();
      }
      localStorage.removeItem('utopia_active_room');
      setSavedActiveRoomCode(null);
      setRoom((prev) => (prev ? { ...prev, status: 'victory', winner: unlockedBy || prev.winner, endedAt: new Date().toISOString() } : null));
      addLog(`¡${unlockedBy || 'La escuadra'} ha desbloqueado el sexto cerrojo! ¡TESORO ASEGURADO!`, 'victory');
      soundEffects.playVictoryFanfare();
    },
    onRematchReady: ({ code, nickname }) => {
      setRematchInvite({ code, nickname });
      soundEffects.playLevelUp();
    },
    onChestClaimed: ({ playerId, playerNickname, chestIndex }) => {
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === playerId
            ? {
                ...p,
                chests_opened: (p.chests_opened || p.chestsOpened || 0) + 1,
                chestsOpened: (p.chests_opened || p.chestsOpened || 0) + 1,
              }
            : p
        )
      );
      addLog(`¡${playerNickname} ha abierto y conquistado el Cofre [${chestIndex}/3]!`, 'loot');
    },
  } satisfies RealtimeCallbacks;
}
