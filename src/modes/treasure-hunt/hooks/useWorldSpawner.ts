import { useEffect } from 'react';
import {
  MAX_UNCLAIMED_LOOT,
  createAirdropCrate,
  MAX_UNCLAIMED_WILD_PETS,
  generateSingleWildPet,
} from '../../../services/mapEntities';
import { soundEffects } from '../../../services/soundEffects';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { TacticalLogApi } from './useTacticalLog';

/** Aparición periódica de suministros y mascotas (anfitrión). */
export function useWorldSpawner({
  room, isHost, cratesRef, droppedItemsRef, setCrates, syncRoomEntitiesToSupabase, realtimeRef,
  addLog, wildPetsRef, setWildPets,
}: GameState & RealtimeSyncApi & PlayerPersistenceApi & TacticalLogApi) {
  // ==========================================
  // GENERACIÓN DINÁMICA PROGRESIVA (HOST AIRDROP Y MASCOTAS CADA INTERVALO)
  // Control estricto de densidad: máx 3 armas/loot y máx 3 mascotas silvestres
  // ==========================================
  useEffect(() => {
    if (!room || room.status !== 'playing' || !isHost) return;

    const AIRDROP_INTERVAL_MS = 50000; // Cada 50 segundos
    const PET_INTERVAL_MS = 95000; // Cada 95 segundos

    const startedAtMs = room.startedAt
      ? new Date(room.startedAt).getTime()
      : room.createdAt
      ? new Date(room.createdAt).getTime()
      : Date.now();

    const elapsedMs = Math.max(0, Date.now() - startedAtMs);

    // Sincronizar el primer disparo con el tiempo transcurrido desde el inicio de la partida
    const initialAirdropDelay = Math.max(
      1000,
      AIRDROP_INTERVAL_MS - (elapsedMs % AIRDROP_INTERVAL_MS)
    );
    const initialPetDelay = Math.max(
      1000,
      PET_INTERVAL_MS - (elapsedMs % PET_INTERVAL_MS)
    );

    let airdropInterval: any = null;
    let petInterval: any = null;

    const dropAirdrop = () => {
      // Filtrar únicamente los objetos/cajas que están actualmente en el suelo del mapa sin recoger
      const activeUnopenedCrates = cratesRef.current.filter((c) => !c.opened).length;
      const activeDroppedItems = droppedItemsRef.current.length;
      const currentLootCount = activeUnopenedCrates + activeDroppedItems;

      if (currentLootCount >= MAX_UNCLAIMED_LOOT) {
        // Hay 3 o más armas/suministros sin recoger en el terreno: pausar lanzamiento de paracaídas
        return;
      }

      const newCrate = createAirdropCrate(
        { lat: room.centerLat, lng: room.centerLng },
        room.playAreaRadius
      );
      setCrates((prev) => {
        const updated = [...prev, newCrate];
        syncRoomEntitiesToSupabase(room.id, { crates: updated });
        return updated;
      });
      realtimeRef.current.broadcastSpawnEntity('crate', newCrate);
      realtimeRef.current.broadcastNewAirdrop(newCrate);
      soundEffects.playCrateLoot();
      addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
    };

    const spawnPet = () => {
      // Filtrar únicamente las mascotas libres en el mapa (no las adoptadas por jugadores)
      const currentWildPetsCount = wildPetsRef.current.length;

      if (currentWildPetsCount >= MAX_UNCLAIMED_WILD_PETS) {
        // Hay 3 o más mascotas libres: no generar nuevas
        return;
      }

      const newPet = generateSingleWildPet(
        { lat: room.centerLat, lng: room.centerLng },
        room.playAreaRadius
      );
      setWildPets((prev) => {
        const updated = [...prev, newPet];
        syncRoomEntitiesToSupabase(room.id, { wildPets: updated });
        return updated;
      });
      realtimeRef.current.broadcastSpawnEntity('pet', newPet);
      realtimeRef.current.broadcastNewWildPet(newPet);
      addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${newPet.pet.name}`, 'info');
    };

    const airdropTimeout = setTimeout(() => {
      dropAirdrop();
      airdropInterval = setInterval(dropAirdrop, AIRDROP_INTERVAL_MS);
    }, initialAirdropDelay);

    const petTimeout = setTimeout(() => {
      spawnPet();
      petInterval = setInterval(spawnPet, PET_INTERVAL_MS);
    }, initialPetDelay);

    return () => {
      clearTimeout(airdropTimeout);
      clearTimeout(petTimeout);
      if (airdropInterval) clearInterval(airdropInterval);
      if (petInterval) clearInterval(petInterval);
    };
  }, [
    room?.id,
    room?.status,
    room?.startedAt,
    room?.createdAt,
    room?.centerLat,
    room?.centerLng,
    room?.playAreaRadius,
    isHost,
    syncRoomEntitiesToSupabase,
    addLog,
  ]);
}
