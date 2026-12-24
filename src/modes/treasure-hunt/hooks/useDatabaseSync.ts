import { useEffect } from 'react';
import { supabase, supabaseSchema } from '../../../lib/supabase';
import type { PlayerRole, PlayerStatus, PlayerSpeed } from '../../../types/game';
import type { GameState } from './useGameState';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { TacticalLogApi } from './useTacticalLog';
import type { SessionBootstrapApi } from './useSessionBootstrap';

/** Cambios de `games` y `players` recibidos de la base de datos. */
export function useDatabaseSync({
  room, myPlayerRef, lastPvPDownedAtRef, markMyselfDowned, addLog, setPlayers, roomRef,
  currentChestIndexRef, lastDecryptedChestLocationRef, isChestTransitioningRef,
  setIsChestTransitioning, hasTriggeredChestOpenRef, setIsChestLockModalOpen,
  isChestLockModalOpenRef, chestTransitionCooldownTimerRef, setCurrentChestIndex, setRoom,
  setMyPlayer, handleRemoteGameCancelled,
}: GameState & PlayerPersistenceApi & TacticalLogApi & SessionBootstrapApi) {
  // ==========================================
  // ESCUCHAR CAMBIOS EN BASE DE DATOS (SUPABASE REALTIME POSTGRES CHANGES)
  // ==========================================
  useEffect(() => {
    if (!room?.id) return;

    // Recargar lista de jugadores cuando alguien se une o actualiza, y al (re)conectar el canal
    const reloadPlayers = async () => {
      const { data } = await (supabase.from('players') as any)
        .select('*')
        .eq('game_id', room.id);
      if (data) {
        // Derrota en duelo registrada por el rival cuyo aviso en tiempo real no llegó
        const myRow = (data as any[]).find((d) => d.id === myPlayerRef.current?.id);
        if (myRow?.pvp_downed_at && myRow.pvp_downed_at !== lastPvPDownedAtRef.current) {
          lastPvPDownedAtRef.current = myRow.pvp_downed_at;
          if (myPlayerRef.current?.status !== 'critically_wounded') {
            markMyselfDowned();
            addLog('Has caído en duelo. Corre al Hospital para reanimarte.', 'warning');
          }
        }
        setPlayers((prev) =>
          (data as any[]).map((d) => {
            if (myPlayerRef.current && (d.id === myPlayerRef.current.id || d.user_id === myPlayerRef.current.userId)) {
              return myPlayerRef.current;
            }
            const existing = prev.find(
              (p) => p.id === d.id || (d.user_id && p.userId === d.user_id)
            );
            // Lo que haya sumado en una partida anterior no cuenta en esta
            const sameGame = existing?.gameId === d.game_id ? existing : undefined;
            const teammateRole = (d.role as PlayerRole) || existing?.role || 'medic';
            const dbStatus = (d.status as PlayerStatus) || (d.hp <= 0 ? 'critically_wounded' : 'active');
            const isHealedInDb = dbStatus === 'active' && d.hp > 1;
            // La base de datos manda: un aviso atrasado del propio jugador podría darlo aún por sano
            const isDownedInDb = dbStatus === 'critically_wounded';
            const teammateStatus = isHealedInDb ? 'active' : isDownedInDb ? dbStatus : (existing?.status || dbStatus);
            const teammateHp = isHealedInDb
              ? Math.max(existing?.hp || 0, d.hp)
              : isDownedInDb
              ? d.hp
              : (existing ? existing.hp : d.hp);
            const teammateCriticallyWounded = isHealedInDb
              ? false
              : isDownedInDb || (existing?.isCriticallyWounded ?? (teammateStatus === 'critically_wounded' || teammateHp <= 1));
            return {
              id: d.id,
              userId: d.user_id,
              gameId: d.game_id,
              nickname: d.nickname,
              role: teammateRole,
              hp: teammateHp,
              maxHp: d.max_hp,
              isAlive: existing ? existing.isAlive : d.is_alive,
              status: teammateStatus,
              isCriticallyWounded: teammateCriticallyWounded,
              lat: existing?.lat ?? d.lat ?? room.centerLat,
              lng: existing?.lng ?? d.lng ?? room.centerLng,
              damageDealt: Math.max(sameGame?.damageDealt ?? 0, d.damage_dealt ?? 0),
              revivesDone: Math.max(sameGame?.revivesDone ?? 0, d.revives_done ?? 0),
              cratesOpened: Math.max(sameGame?.cratesOpened ?? 0, d.crates_opened ?? 0),
              monsterKills: Math.max(sameGame?.monsterKills ?? 0, d.monster_kills ?? 0),
              chestsOpened: d.chests_opened ?? existing?.chestsOpened ?? existing?.chests_opened ?? 0,
              chests_opened: d.chests_opened ?? existing?.chests_opened ?? existing?.chestsOpened ?? 0,
              isHost: d.user_id === (roomRef.current?.hostId || room.hostId),
              pets: existing?.pets ?? d.pets ?? [],
              inventory: existing?.inventory ?? d.inventory ?? [],
              equippedWeapon: existing?.equippedWeapon,
              equippedItemId: existing?.equippedItemId,
            };
          })
        );
      }
    };

    const channel = supabase
      .channel(`db_sync:${room.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: supabaseSchema, table: 'games', filter: `id=eq.${room.id}` },
        (payload) => {
          if (payload.new) {
            const updated = payload.new as any;
            // Un cambio de la partida anterior puede llegar cuando ya se ha pasado a la revancha
            if (roomRef.current?.id !== updated.id) return;
            const updatedSpeed: PlayerSpeed | undefined =
              (updated?.settings?.player_speed as PlayerSpeed) ??
              (updated?.player_speed as PlayerSpeed) ??
              undefined;
            const updatedChestIndex: number | undefined =
              typeof updated?.current_chest_index === 'number'
                ? updated.current_chest_index
                : typeof updated?.settings?.current_chest_index === 'number'
                ? updated.settings.current_chest_index
                : undefined;
            if (updatedChestIndex && updatedChestIndex > currentChestIndexRef.current) {
              const oldLat = roomRef.current?.treasureLat ?? (roomRef.current as any)?.treasure_lat;
              const oldLng = roomRef.current?.treasureLng ?? (roomRef.current as any)?.treasure_lng;
              if (oldLat && oldLng) {
                lastDecryptedChestLocationRef.current = { lat: oldLat, lng: oldLng };
              }
              isChestTransitioningRef.current = true;
              setIsChestTransitioning(true);
              hasTriggeredChestOpenRef.current = true;
              setIsChestLockModalOpen(false);
              isChestLockModalOpenRef.current = false;
              if (chestTransitionCooldownTimerRef.current) {
                clearTimeout(chestTransitionCooldownTimerRef.current);
              }
              chestTransitionCooldownTimerRef.current = setTimeout(() => {
                isChestTransitioningRef.current = false;
                setIsChestTransitioning(false);
                hasTriggeredChestOpenRef.current = false;
              }, 5000);
              setCurrentChestIndex(updatedChestIndex);
              currentChestIndexRef.current = updatedChestIndex;
            } else if (updatedChestIndex && updatedChestIndex !== currentChestIndexRef.current) {
              setCurrentChestIndex(updatedChestIndex);
              currentChestIndexRef.current = updatedChestIndex;
            }
            setRoom((prev) => {
              if (!prev || prev.id !== updated.id) return prev;
              const nextRoom = {
                ...prev,
                status: updated.status,
                ...(updated.host_id ? { hostId: updated.host_id } : {}),
                ...(updated.started_at ? { startedAt: updated.started_at } : {}),
                ...(updated.golden_claims ? { goldenClaims: updated.golden_claims } : {}),
                ...(updated.winner ? { winner: updated.winner } : {}),
                ...(updated.ended_at ? { endedAt: updated.ended_at } : {}),
                ...(updatedSpeed ? { playerSpeed: updatedSpeed } : {}),
                ...(updated?.treasure_lat && updated?.treasure_lng
                  ? {
                      treasureLat: updated.treasure_lat,
                      treasureLng: updated.treasure_lng,
                      treasure_lat: updated.treasure_lat,
                      treasure_lng: updated.treasure_lng,
                    }
                  : {}),
                ...(updatedChestIndex
                  ? { currentChestIndex: updatedChestIndex, current_chest_index: updatedChestIndex }
                  : {}),
                ...(typeof updated?.chest_current_phase === 'number'
                  ? { chestPhase: updated.chest_current_phase, chestCurrentPhase: updated.chest_current_phase }
                  : {}),
                ...(typeof updated?.chest_unlocked_steps === 'number'
                  ? { chestUnlockedSteps: updated.chest_unlocked_steps, chestStep: updated.chest_unlocked_steps % 2 }
                  : {}),
                ...(typeof updated?.chest_progress_pct === 'number'
                  ? { chestProgressPct: updated.chest_progress_pct }
                  : {}),
              };
              roomRef.current = nextRoom;
              return nextRoom;
            });
            if (updated.host_id) {
              setPlayers((prev) =>
                prev.map((p) => ({
                  ...p,
                  isHost: p.userId === updated.host_id,
                }))
              );
              if (myPlayerRef.current) {
                const isMeHost = myPlayerRef.current.userId === updated.host_id;
                setMyPlayer((prev) => (prev ? { ...prev, isHost: isMeHost } : null));
                myPlayerRef.current.isHost = isMeHost;
              }
            }
            if (updated.status === 'cancelled') {
              handleRemoteGameCancelled('Misión abortada por el anfitrión');
            } else if (updated.status === 'victory' || updated.status === 'defeat') {
              addLog(`Estado de partida: ${updated.status.toUpperCase()}`, 'info');
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: supabaseSchema, table: 'players', filter: `game_id=eq.${room.id}` },
        () => {
          reloadPlayers();
        }
      )
      .subscribe((status) => {
        // Lo ocurrido durante un corte de red no se reenvía: hay que releerlo
        if (status === 'SUBSCRIBED') reloadPlayers();
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id, addLog]);
}
