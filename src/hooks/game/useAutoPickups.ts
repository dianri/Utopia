import { useEffect } from 'react';
import { getDistanceMeters } from '../../services/geoUtils';
import { applyCratePickup, applyPetCratePickup } from '../../services/lootService';
import { soundEffects } from '../../services/soundEffects';
import { MAX_PETS_PER_PLAYER, PET_ADOPTION_RADIUS_METERS } from '../../services/mapEntities';
import type { Coordinates } from '../../types/game';
import type { GameState } from './useGameState';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { TacticalLogApi } from './useTacticalLog';

/** Suministros y mascotas que se recogen por proximidad, y mascotas que ayudan. */
export function useAutoPickups({
  room, myPlayer, crates, setCrates, syncRoomEntitiesToSupabase, setMyPlayer, addLogRef, realtime,
  wildPets, lastPetCapacityWarningRef, addLog, setWildPets, isCombatArenaOpen,
}: GameState & PlayerPersistenceApi & RealtimeSyncApi & TacticalLogApi) {
  // ==========================================
  // SAQUEO DE AIRDROPS (CAJAS DE SUMINISTROS A 40 METROS)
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
      lat: myPlayer.lat ?? room.centerLat,
      lng: myPlayer.lng ?? room.centerLng,
    };

    crates.forEach((crate) => {
      if (crate.opened) return;
      const dist = getDistanceMeters(myCoord, crate);
      if (dist <= 40) {
        // Saquear caja
        setCrates((prev) => {
          const updated = prev.filter((c) => c.id !== crate.id);
          if (room?.id) {
            syncRoomEntitiesToSupabase(room.id, { crates: updated });
          }
          return updated;
        });

        // 1. RECOLECCIÓN AISLADA DE SUMINISTROS (CURACIÓN ESTRICTAMENTE LIMITADA A BOTIQUINES)
        let lootedName = 'Suministros';
        setMyPlayer((prev) => {
          if (!prev) return null;
          const result = applyCratePickup(crate, prev);
          lootedName = result.lootedItemName;
          addLogRef.current(result.logMessage, result.logType);
          return result.updatedPlayer;
        });

        realtime.broadcastCrateLooted(crate.id, myPlayer.nickname, lootedName);
        realtime.broadcastEntityCollected('crate', crate.id);
        soundEffects.playCrateLoot();
      }
    });
  }, [myPlayer?.lat, myPlayer?.lng, myPlayer?.isAlive, crates, room?.centerLat, room?.centerLng, realtime]);

  // ==========================================
  // ADOPCIÓN AUTOMÁTICA DE MASCOTAS SILVESTRES (<12m)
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
      lat: myPlayer.lat ?? room.centerLat,
      lng: myPlayer.lng ?? room.centerLng,
    };

    const currentPets = myPlayer.pets || [];
    const hasMaxPets = currentPets.length >= MAX_PETS_PER_PLAYER;

    wildPets.forEach((wp) => {
      const dist = getDistanceMeters(myCoord, { lat: wp.lat, lng: wp.lng });
      if (dist <= PET_ADOPTION_RADIUS_METERS) {
        if (hasMaxPets) {
          // Bloquear adopción pero emitir toast informativo sin alarmas sonoras
          const now = Date.now();
          if (now - lastPetCapacityWarningRef.current > 8000) {
            lastPetCapacityWarningRef.current = now;
            addLog('Escuadra completa (3/3 mascotas activas).', 'info');
          }
          return;
        }

        // Adoptar mascota
        setWildPets((prev) => {
          const updated = prev.filter((p) => p.id !== wp.id);
          if (room?.id) {
            syncRoomEntitiesToSupabase(room.id, { wildPets: updated });
          }
          return updated;
        });

        setMyPlayer((prev) => {
          if (!prev) return null;
          const prevPets = prev.pets || [];
          // Si ya la tiene agregada o alcanzó el límite, omitir
          if (prevPets.some((p) => p.id === wp.pet.id) || prevPets.length >= MAX_PETS_PER_PLAYER) return prev;

          const updatedPets = [...prevPets, wp.pet];
          addLog(`¡Has adoptado a ${wp.pet.name}! Te acompañará fielmente en la misión.`, 'loot');
          soundEffects.playCrateLoot();

          // Sincronizar adopción a la sala
          realtime.broadcastPetAdopted(wp.id, prev.nickname, wp.pet);
          realtime.broadcastEntityCollected('pet', wp.id);

          if (prev.lat && prev.lng) {
            realtime.broadcastPlayerMove(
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
      }
    });
  }, [myPlayer?.lat, myPlayer?.lng, myPlayer?.isAlive, myPlayer?.pets, wildPets, room?.centerLat, room?.centerLng, realtime, addLog]);

  // ==========================================
  // RECOGIDA PASIVA AUTOMÁTICA DE SUMINISTROS POR MASCOTAS (FETCH LOOT)
  // ==========================================
  useEffect(() => {
    if (
      room?.status !== 'playing' ||
      !myPlayer?.isAlive ||
      myPlayer?.isCriticallyWounded ||
      myPlayer?.status === 'critically_wounded'
    )
      return;

    const activePets = (myPlayer.pets || []).filter((p) => !p.isWounded && p.hp > 0);
    if (activePets.length === 0) return;

    const myCoord: Coordinates = {
      lat: myPlayer.lat ?? room.centerLat,
      lng: myPlayer.lng ?? room.centerLng,
    };

    crates.forEach((crate) => {
      if (crate.opened) return;
      const dist = getDistanceMeters(myCoord, crate);

      // Comprobar si alguna mascota activa tiene al alcance el suministro según su fetchRadiusMeters
      const fetchingPet = activePets.find((pet) => dist <= pet.fetchRadiusMeters);
      if (fetchingPet) {
        // Marcar caja como abierta
        setCrates((prev) => {
          const updated = prev.filter((c) => c.id !== crate.id);
          if (room?.id) {
            syncRoomEntitiesToSupabase(room.id, { crates: updated });
          }
          return updated;
        });

        let lootedName = 'Suministros';
        setMyPlayer((prev) => {
          if (!prev) return null;
          const result = applyPetCratePickup(crate, prev, fetchingPet);
          lootedName = result.lootedItemName;
          addLogRef.current(result.logMessage, result.logType);
          return result.updatedPlayer;
        });

        realtime.broadcastCrateLooted(crate.id, myPlayer.nickname, lootedName);
        realtime.broadcastEntityCollected('crate', crate.id);
        soundEffects.playCrateLoot();
      }
    });
  }, [myPlayer?.lat, myPlayer?.lng, myPlayer?.isAlive, myPlayer?.pets, crates, room?.centerLat, room?.centerLng, realtime]);

  // ==========================================
  // HABILIDAD PASIVA DEL MINI ROBOT MÉDICO (+2 HP CADA 5S FUERA DE COMBATE)
  // ==========================================
  useEffect(() => {
    if (
      room?.status !== 'playing' ||
      !myPlayer?.isAlive ||
      myPlayer?.isCriticallyWounded ||
      myPlayer?.status === 'critically_wounded' ||
      isCombatArenaOpen
    )
      return;

    const hasActiveMedBot = (myPlayer.pets || []).some((p) => p.type === 'med_bot' && !p.isWounded);
    if (!hasActiveMedBot) return;

    const interval = setInterval(() => {
      setMyPlayer((prev) => {
        if (!prev || prev.hp >= prev.maxHp) return prev;
        const newHp = Math.min(prev.maxHp, prev.hp + 2);
        return {
          ...prev,
          hp: newHp,
        };
      });
    }, 5000);

    return () => clearInterval(interval);
  }, [room?.status, myPlayer?.isAlive, myPlayer?.pets, isCombatArenaOpen]);
}
