import { useRef, useCallback, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { savePlayerSessionSnapshot } from '../services/playerSession';
import type { Player, PlayerStatus, SupplyCrate, WildPet, DroppedItem } from '../../../types/game';
import type { GameState } from './useGameState';

/** Guarda al jugador y las entidades de la sala en Supabase y en el navegador. */
export function usePlayerPersistence({
  myPlayerRef, setMyPlayer, setPlayers, myPlayer, room, roomRef,
}: GameState) {
  // ==========================================
  // PERSISTENCIA CONTINUA DE SESIÓN Y SUPABASE
  // ==========================================
  const lastDbSyncTimeRef = useRef<number>(0);
  const dbSyncTimeoutRef = useRef<any>(null);

  const syncPlayerToSupabase = useCallback(
    async (player: Player, immediate = false) => {
      if (!player || !player.id) return;

      const doSync = async (player: Player) => {
        try {
          const updatePayload: Record<string, any> = {
            lat: player.lat,
            lng: player.lng,
            hp: player.hp,
            is_alive: player.isAlive,
            inventory: player.inventory || [],
            pets: player.pets || [],
            damage_dealt: Math.round(player.damageDealt || 0),
            monster_kills: player.monsterKills || 0,
            crates_opened: player.cratesOpened || 0,
            revives_done: player.revivesDone || 0,
            status:
              player.status ||
              (player.hp <= 0 || player.isCriticallyWounded
                ? 'critically_wounded'
                : 'active'),
          };

          await (supabase.from('players') as any)
            .update(updatePayload)
            .eq('id', player.id);
        } catch (err) {
          console.warn('Error al sincronizar estado del jugador con Supabase:', err);
        }
      };

      if (immediate) {
        if (dbSyncTimeoutRef.current) {
          clearTimeout(dbSyncTimeoutRef.current);
          dbSyncTimeoutRef.current = null;
        }
        lastDbSyncTimeRef.current = Date.now();
        await doSync(player);
        return;
      }

      const now = Date.now();
      if (now - lastDbSyncTimeRef.current >= 2000) {
        lastDbSyncTimeRef.current = now;
        if (dbSyncTimeoutRef.current) {
          clearTimeout(dbSyncTimeoutRef.current);
          dbSyncTimeoutRef.current = null;
        }
        doSync(player);
      } else {
        if (!dbSyncTimeoutRef.current) {
          dbSyncTimeoutRef.current = setTimeout(() => {
            dbSyncTimeoutRef.current = null;
            lastDbSyncTimeRef.current = Date.now();
            // Estado actual, no el de cuando se programó: podría revivir a un jugador ya abatido
            if (myPlayerRef.current) {
              doSync(myPlayerRef.current);
            }
          }, 2000);
        }
      }
    },
    []
  );

  // Guardar los méritos en cuanto cambian: los demás los ven en la clasificación final, y cuentan
  // en el Salón de la Fama aunque este móvil no llegue al final de la partida
  const merits = myPlayer
    ? [myPlayer.id, myPlayer.damageDealt, myPlayer.monsterKills, myPlayer.cratesOpened, myPlayer.revivesDone].join()
    : null;
  const savedMeritsRef = useRef<{ id: string; merits: string } | null>(null);
  useEffect(() => {
    if (!myPlayer || !merits) return;
    const saved = savedMeritsRef.current;
    savedMeritsRef.current = { id: myPlayer.id, merits };
    if (saved?.id === myPlayer.id && saved.merits !== merits) {
      syncPlayerToSupabase(myPlayerRef.current ?? myPlayer);
    }
  }, [merits]);

  // Última derrota en duelo registrada en la base de datos que este cliente ya ha aplicado
  const lastPvPDownedAtRef = useRef<string | null>(null);

  // El jugador local cae en un duelo PvP: 0 HP, herido grave y guardado inmediato
  const markMyselfDowned = useCallback(() => {
    const me = myPlayerRef.current;
    if (!me) return;
    const downed = { hp: 0, isAlive: true, isCriticallyWounded: true, status: 'critically_wounded' as PlayerStatus };
    myPlayerRef.current = { ...me, ...downed };
    setMyPlayer((prev) => (prev ? { ...prev, ...downed } : null));
    setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, ...downed } : p)));
    syncPlayerToSupabase(myPlayerRef.current, true);
  }, [syncPlayerToSupabase]);

  const syncRoomEntitiesToSupabase = useCallback(
    async (
      roomId: string,
      entities: {
        crates?: SupplyCrate[];
        wildPets?: WildPet[];
        droppedItems?: DroppedItem[];
      }
    ) => {
      if (!roomId) return;
      try {
        const payload: Record<string, any> = {};
        if (entities.crates !== undefined) {
          const activeCrates = entities.crates.filter((c) => !c.opened);
          payload.active_crates = activeCrates;
          payload.active_loot = activeCrates;
        }
        if (entities.wildPets !== undefined) {
          payload.active_wild_pets = entities.wildPets;
        }
        if (entities.droppedItems !== undefined) {
          payload.active_dropped_items = entities.droppedItems;
        }

        await (supabase.from('games') as any).update(payload).eq('id', roomId);
      } catch (err) {
        console.warn('Error al sincronizar entidades de sala con Supabase:', err);
      }
    },
    []
  );

  // Guardar snapshot local inmediato ante cualquier cambio de estado del jugador
  useEffect(() => {
    if (myPlayer && room?.id) {
      savePlayerSessionSnapshot(room.id, myPlayer, room.playerSpeed);
    }
  }, [myPlayer, room?.id, room?.playerSpeed]);

  // Asegurar persistencia sincrónica ante cierre de pestaña o F5
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (myPlayerRef.current && roomRef.current?.id) {
        savePlayerSessionSnapshot(
          roomRef.current.id,
          myPlayerRef.current,
          roomRef.current.playerSpeed
        );
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

  return {
    syncPlayerToSupabase, lastPvPDownedAtRef, markMyselfDowned, syncRoomEntitiesToSupabase,
  };
}

export type PlayerPersistenceApi = ReturnType<typeof usePlayerPersistence>;
