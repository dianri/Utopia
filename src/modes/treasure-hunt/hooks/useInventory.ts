import { useMemo, useCallback, useEffect } from 'react';
import { getDistanceMeters } from '../../../services/geoUtils';
import {
  inventoryItemToWeapon,
  getDefaultInventoryForRole,
  getBestWeaponInInventory,
} from '../../../services/combatEngine';
import { soundEffects } from '../../../services/soundEffects';
import { applyDroppedItemPickup } from '../../../services/lootService';
import { MAX_PETS_PER_PLAYER, PET_ADOPTION_RADIUS_METERS } from '../../../services/mapEntities';
import type { InventoryItem, DroppedItem, Coordinates, WildPet } from '../../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import { getModeContent } from '../../../services/modeContent';

/** Mochila, objetos del terreno y adopción de mascotas. */
export function useInventory({
  myPlayer, droppedItems, setMyPlayer, addLog, myPlayerRef, roomRef, setDroppedItems, realtimeRef,
  handleMapClickRef, syncRoomEntitiesToSupabase, room, setWildPets,
}: GameState & TacticalLogApi & PlayerPersistenceApi) {
  // ==========================================
  // GESTIÓN DE MOCHILA / INVENTARIO Y OBJETOS DEL TERRENO
  // ==========================================
  const nearbyDroppedItems = useMemo(() => {
    if (!myPlayer?.lat || !myPlayer?.lng) return [];
    const myPos = { lat: myPlayer.lat, lng: myPlayer.lng };
    return droppedItems.filter((d) => {
      const dist = getDistanceMeters(myPos, { lat: d.lat, lng: d.lng });
      return dist <= 20;
    });
  }, [droppedItems, myPlayer?.lat, myPlayer?.lng]);

  const handleEquipItem = useCallback((item: InventoryItem) => {
    setMyPlayer((prev) => {
      if (!prev) return null;
      const weapon = inventoryItemToWeapon(item);
      addLog(`Arma equipada: ${item.name} (Tier ${item.tier}).`, 'info');
      soundEffects.vibrate(30);
      return {
        ...prev,
        equippedWeapon: weapon,
        equippedItemId: item.id,
      };
    });
  }, [addLog]);

  const handleDropItem = useCallback((itemToDrop: InventoryItem) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dropped: DroppedItem = {
      id: crypto.randomUUID(),
      item: itemToDrop,
      lat: myPos.lat,
      lng: myPos.lng,
      droppedAt: Date.now(),
      droppedBy: player.nickname,
    };

    setDroppedItems((prev) => [...prev, dropped]);
    realtimeRef.current.broadcastItemDropped(dropped);
    realtimeRef.current.broadcastSpawnEntity('dropped_item', dropped);

    setMyPlayer((prev) => {
      if (!prev) return null;
      const currentInv = prev.inventory || getDefaultInventoryForRole(prev.role);
      const updatedInv = currentInv.filter((it) => it.id !== itemToDrop.id);

      let nextWeapon = prev.equippedWeapon;
      let nextItemId = prev.equippedItemId;

      if (prev.equippedItemId === itemToDrop.id || updatedInv.length === 0) {
        const nextBest = getBestWeaponInInventory(updatedInv);
        nextWeapon = inventoryItemToWeapon(nextBest);
        nextItemId = nextBest.id;
      }

      addLog(`Has soltado ${itemToDrop.name} (Tier ${itemToDrop.tier}) en el terreno.`, 'info');
      if (updatedInv.length === 0) {
        addLog('Mochila vacía. ¡Combatiendo con Puños (Tier 0)!', 'warning');
      }
      soundEffects.playCrateLoot();

      return {
        ...prev,
        inventory: updatedInv,
        equippedWeapon: nextWeapon,
        equippedItemId: nextItemId,
      };
    });
  }, [addLog]);

  const handlePickDroppedItem = useCallback((dropped: DroppedItem) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dist = getDistanceMeters(myPos, { lat: dropped.lat, lng: dropped.lng });
    if (dist > 25) {
      handleMapClickRef.current?.({ lat: dropped.lat, lng: dropped.lng });
      addLog(`Desplazándose hacia ${dropped.item.name}...`, 'info');
      return;
    }

    setDroppedItems((prev) => {
      const updated = prev.filter((d) => d.id !== dropped.id);
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
      }
      return updated;
    });
    realtimeRef.current.broadcastItemPicked(dropped.id);
    realtimeRef.current.broadcastEntityCollected('dropped_item', dropped.id);

    setMyPlayer((prev) => {
      if (!prev) return null;
      const result = applyDroppedItemPickup(dropped, prev);
      addLog(result.logMessage, result.logType);
      soundEffects.playCrateLoot();
      if (prev.lat && prev.lng) {
        realtimeRef.current.broadcastPlayerMove(
          prev.lat,
          prev.lng,
          result.updatedPlayer.hp,
          true,
          result.updatedPlayer.status,
          result.updatedPlayer.isCriticallyWounded,
          result.updatedPlayer.insideBuildingId,
          result.updatedPlayer.insideBuildingType,
          result.updatedPlayer.pets
        );
      }
      return result.updatedPlayer;
    });
  }, [addLog]);

  // ==========================================
  // RECOGIDA AUTOMÁTICA POR PROXIMIDAD DE OBJETOS EN EL TERRENO (<= 12m)
  // ==========================================
  useEffect(() => {
    if (
      room?.status !== 'playing' ||
      !myPlayer?.isAlive ||
      myPlayer?.isCriticallyWounded ||
      myPlayer?.status === 'critically_wounded'
    )
      return;

    const myCoord: Coordinates = {
      lat: myPlayer.lat ?? room?.centerLat ?? 0,
      lng: myPlayer.lng ?? room?.centerLng ?? 0,
    };
    if (myCoord.lat === 0 && myCoord.lng === 0) return;

    droppedItems.forEach((dropped) => {
      if (dropped.isCollected) return;
      const dist = getDistanceMeters(myCoord, { lat: dropped.lat, lng: dropped.lng });
      if (dist <= 12) {
        handlePickDroppedItem(dropped);
      }
    });
  }, [
    myPlayer?.lat,
    myPlayer?.lng,
    myPlayer?.isAlive,
    myPlayer?.isCriticallyWounded,
    myPlayer?.status,
    droppedItems,
    room?.status,
    room?.centerLat,
    room?.centerLng,
    handlePickDroppedItem,
  ]);

  const handleAdoptWildPet = useCallback((wp: WildPet) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    if (!player.isAlive || player.isCriticallyWounded || player.status === 'critically_wounded') return;

    const currentPets = player.pets || [];
    if (currentPets.length >= MAX_PETS_PER_PLAYER) {
      addLog('Escuadra completa (3/3 mascotas activas).', 'info');
      handleMapClickRef.current?.({ lat: wp.lat, lng: wp.lng });
      return;
    }

    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dist = getDistanceMeters(myPos, { lat: wp.lat, lng: wp.lng });
    if (dist > PET_ADOPTION_RADIUS_METERS) {
      handleMapClickRef.current?.({ lat: wp.lat, lng: wp.lng });
      addLog(`Desplazándose hacia ${wp.pet.name}...`, 'info');
      return;
    }

    setWildPets((prev) => {
      const updated = prev.filter((p) => p.id !== wp.id);
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { wildPets: updated });
      }
      return updated;
    });

    setMyPlayer((prev) => {
      if (!prev) return null;
      const prevPets = prev.pets || [];
      if (prevPets.some((p) => p.id === wp.pet.id) || prevPets.length >= MAX_PETS_PER_PLAYER) return prev;

      const updatedPets = [...prevPets, wp.pet];
      addLog(`¡${wp.pet.name} va contigo! ${getModeContent().pets[wp.pet.type].power.tip}`, 'loot');
      soundEffects.playCrateLoot();

      realtimeRef.current.broadcastPetAdopted(wp.id, prev.nickname, wp.pet);
      realtimeRef.current.broadcastEntityCollected('pet', wp.id);

      if (prev.lat && prev.lng) {
        realtimeRef.current.broadcastPlayerMove(
          prev.lat,
          prev.lng,
          prev.hp,
          true,
          prev.status,
          prev.isCriticallyWounded,
          prev.insideBuildingId,
          prev.insideBuildingType,
          updatedPets
        );
      }

      return {
        ...prev,
        pets: updatedPets,
      };
    });
  }, [addLog]);

  return {
    nearbyDroppedItems, handleEquipItem, handleDropItem, handlePickDroppedItem, handleAdoptWildPet,
  };
}

export type InventoryApi = ReturnType<typeof useInventory>;
