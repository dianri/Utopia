import { useCallback, useEffect, useMemo } from 'react';
import { getDistanceMeters } from '../../services/geoUtils';
import { isMonsterAlive } from '../../types/game';
import { soundEffects } from '../../services/soundEffects';
import { PVP_TRIGGER_RADIUS_METERS } from '../usePvPCombat';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { SafeZonesApi } from './useSafeZones';
import type { MapTargetsApi } from './useMapTargets';

/** Apertura y bloqueo del cofre por proximidad, y duelos de jugadores parados. */
export function useChestAccess({
  roomRef, myPlayerRef, isChestTransitioningRef, isChestTransitioning, handleMapClickRef, addLog,
  lastDecryptedChestLocationRef, monsters, monster, setIsChestLockModalOpen,
  isChestLockModalOpenRef, realtimeRef, hasTriggeredChestOpenRef, cancelMovementRef, room,
  myPlayer, isChestLockModalOpen, isCombatArenaOpen, isHospitalModalOpen, isPvPModalOpen,
  fleeImmunityUntilRef, isPvPModalOpenRef, isCombatArenaOpenRef, isHospitalModalOpenRef,
  isPlayerEligibleForPvP, structuresRef, players, canEngageInPvP, initiatePvPCombatWith,
}: GameState & TacticalLogApi & SafeZonesApi & MapTargetsApi) {
  // Manejadores del Cofre Cooperativo
  const handleOpenChestModal = useCallback(() => {
    const currentRoom = roomRef.current;
    const player = myPlayerRef.current;
    if (!currentRoom || !player) return;
    if (isChestTransitioningRef.current || isChestTransitioning) return;

    const chestLat =
      (currentRoom as any)?.treasure_lat ??
      currentRoom?.treasureLat ??
      (currentRoom as any)?.settings?.treasure_lat ??
      (currentRoom as any)?.settings?.treasureLat ??
      currentRoom?.centerLat ??
      0;

    const chestLng =
      (currentRoom as any)?.treasure_lng ??
      currentRoom?.treasureLng ??
      (currentRoom as any)?.settings?.treasure_lng ??
      (currentRoom as any)?.settings?.treasureLng ??
      currentRoom?.centerLng ??
      0;

    const pCoord = {
      lat: player.lat ?? currentRoom.centerLat,
      lng: player.lng ?? currentRoom.centerLng,
    };

    const treasureCoord = {
      lat: chestLat,
      lng: chestLng,
    };
    const distToChest = getDistanceMeters(pCoord, treasureCoord);

    if (distToChest > 15) {
      handleMapClickRef.current?.(treasureCoord);
      addLog('Desplazándose hacia las coordenadas del cofre del tesoro...', 'info');
      return;
    }

    if (lastDecryptedChestLocationRef.current) {
      const distToOldChest = getDistanceMeters(pCoord, lastDecryptedChestLocationRef.current);
      if (distToOldChest <= 25) return;
      lastDecryptedChestLocationRef.current = null;
    }

    // COMPROBACIÓN DE MONSTRUO GUARDIÁN EN EL PERÍMETRO DEL COFRE (<= 25m)
    const allActiveMonsters = monsters && monsters.length > 0 ? monsters : (monster ? [monster] : []);
    const isGuarded = allActiveMonsters.some((m) => {
      if (
        !isMonsterAlive(m) ||
        (m as any).isDead ||
        m.status === 'defeated' ||
        m.status === 'wounded' ||
        (m as any).state === 'defeated' ||
        (m as any).state === 'wounded' ||
        (m as any).state === 'dead' ||
        (m.hp !== undefined && m.hp <= 0)
      ) {
        return false;
      }
      const distMonsterToChest = getDistanceMeters(
        { lat: m.lat, lng: m.lng },
        treasureCoord
      );
      return distMonsterToChest <= 25;
    });

    if (isGuarded) {
      setIsChestLockModalOpen(false);
      isChestLockModalOpenRef.current = false;
      realtimeRef.current.broadcastChestInteracting(false);
      soundEffects.playAlarm();
      addLog(
        'ACCESO DENEGADO // Zona hostil activa: debes abatir o alejar al monstruo guardián para descifrar el cofre.',
        'warning'
      );
      return;
    }

    if (!hasTriggeredChestOpenRef.current || !isChestLockModalOpenRef.current) {
      hasTriggeredChestOpenRef.current = true;
      isChestLockModalOpenRef.current = true;
      if (typeof cancelMovementRef.current === 'function') {
        cancelMovementRef.current();
      }
      setIsChestLockModalOpen(true);
      realtimeRef.current.broadcastChestInteracting(true);
      soundEffects.playCrateLoot();
      addLog('Iniciando desencriptación del cofre táctico. ¡La escuadra debe proteger el perímetro!', 'info');
    }
  }, [addLog, isChestTransitioning]);

  // Apertura automática e imperativa del cofre por proximidad de coordenadas (<= 15m)
  const activeChestLat =
    (room as any)?.treasure_lat ??
    room?.treasureLat ??
    (room as any)?.settings?.treasure_lat ??
    (room as any)?.settings?.treasureLat ??
    room?.centerLat ??
    0;

  const activeChestLng =
    (room as any)?.treasure_lng ??
    room?.treasureLng ??
    (room as any)?.settings?.treasure_lng ??
    (room as any)?.settings?.treasureLng ??
    room?.centerLng ??
    0;

  useEffect(() => {
    if (!activeChestLat || !activeChestLng || !myPlayer?.lat || !myPlayer?.lng) return;
    if (room?.status !== 'playing') return;
    if (!myPlayer.isAlive || myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded') return;

    if (isChestTransitioningRef.current || isChestTransitioning) return;
    if (lastDecryptedChestLocationRef.current) {
      const distToOldChest = getDistanceMeters(
        { lat: myPlayer.lat, lng: myPlayer.lng },
        lastDecryptedChestLocationRef.current
      );
      if (distToOldChest <= 25) return;
      lastDecryptedChestLocationRef.current = null;
    }

    const dist = getDistanceMeters(
      { lat: myPlayer.lat, lng: myPlayer.lng },
      { lat: activeChestLat, lng: activeChestLng }
    );

    // Si está a 15 metros o menos, abrir imperativamente una sola vez (si no está en período de transición)
    if (dist <= 15) {
      // Comprobar si hay un monstruo hostil defendiendo el perímetro del cofre (<= 25m)
      const allActiveMonsters = monsters && monsters.length > 0 ? monsters : (monster ? [monster] : []);
      const isGuarded = allActiveMonsters.some((m) => {
        if (
        !isMonsterAlive(m) ||
        (m as any).isDead ||
        m.status === 'defeated' ||
        m.status === 'wounded' ||
        (m as any).state === 'defeated' ||
        (m as any).state === 'wounded' ||
        (m as any).state === 'dead' ||
        (m.hp !== undefined && m.hp <= 0)
      ) {
        return false;
      }
        const distMonsterToChest = getDistanceMeters(
          { lat: m.lat, lng: m.lng },
          { lat: activeChestLat, lng: activeChestLng }
        );
        return distMonsterToChest <= 25;
      });

      if (isGuarded) {
        if (isChestLockModalOpenRef.current) {
          setIsChestLockModalOpen(false);
          isChestLockModalOpenRef.current = false;
          realtimeRef.current.broadcastChestInteracting(false);
        }
        return;
      }

      if (
        !isChestTransitioningRef.current &&
        !isChestTransitioning &&
        !hasTriggeredChestOpenRef.current &&
        !isChestLockModalOpen &&
        !isCombatArenaOpen &&
        !isHospitalModalOpen &&
        !isPvPModalOpen
      ) {
        hasTriggeredChestOpenRef.current = true;
        isChestLockModalOpenRef.current = true;
        if (typeof cancelMovementRef.current === 'function') {
          cancelMovementRef.current();
        }
        setIsChestLockModalOpen(true);
        realtimeRef.current.broadcastChestInteracting(true);
        soundEffects.playCrateLoot();
        addLog('¡En rango del cofre táctico! Iniciando desencriptación de cerrojos.', 'info');
      }
    } else if (!isChestTransitioningRef.current && !isChestTransitioning) {
      // Resetear la bandera únicamente cuando el jugador se aleja a más de 15m y no está en transición
      hasTriggeredChestOpenRef.current = false;
    }
  }, [
    myPlayer?.lat,
    myPlayer?.lng,
    myPlayer?.isAlive,
    myPlayer?.isCriticallyWounded,
    myPlayer?.status,
    activeChestLat,
    activeChestLng,
    room?.status,
    isChestLockModalOpen,
    isCombatArenaOpen,
    isHospitalModalOpen,
    isPvPModalOpen,
    isChestTransitioning,
    addLog,
  ]);

  const handleCloseChestModal = useCallback(() => {
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    realtimeRef.current.broadcastChestInteracting(false);
  }, []);

  // Estado memorizado del perímetro custodiado del cofre (<= 25m)
  const isChestGuarded = useMemo(() => {
    if (!activeChestLat || !activeChestLng) return false;
    const allActiveMonsters = monsters && monsters.length > 0 ? monsters : (monster ? [monster] : []);
    return allActiveMonsters.some((m) => {
      if (
        !isMonsterAlive(m) ||
        (m as any).isDead ||
        m.status === 'defeated' ||
        m.status === 'wounded' ||
        (m as any).state === 'defeated' ||
        (m as any).state === 'wounded' ||
        (m as any).state === 'dead' ||
        (m.hp !== undefined && m.hp <= 0)
      ) {
        return false;
      }
      const distMonsterToChest = getDistanceMeters(
        { lat: m.lat, lng: m.lng },
        { lat: activeChestLat, lng: activeChestLng }
      );
      return distMonsterToChest <= 25;
    });
  }, [monsters, monster, activeChestLat, activeChestLng]);

  // Monitor continuo del perímetro defensivo del cofre: si un monstruo vivo entra a <= 25m, expulsar de inmediato
  useEffect(() => {
    if (!isChestLockModalOpen || !activeChestLat || !activeChestLng) return;

    if (isChestGuarded) {
      setIsChestLockModalOpen(false);
      isChestLockModalOpenRef.current = false;
      realtimeRef.current.broadcastChestInteracting(false);
      soundEffects.playAlarm();
      addLog(
        'ACCESO DENEGADO // Zona hostil activa: el monstruo guardián ha penetrado el perímetro (<= 25m). ¡Descifrado interrumpido!',
        'warning'
      );
    }
  }, [
    isChestLockModalOpen,
    isChestGuarded,
    activeChestLat,
    activeChestLng,
    addLog,
  ]);

  // Salvaguarda reactiva global: ningún modal de hackeo de cofre puede coexistir con combate activo (PvE o PvP)
  useEffect(() => {
    if (isCombatArenaOpen || isPvPModalOpen) {
      if (isChestLockModalOpenRef.current || isChestLockModalOpen) {
        setIsChestLockModalOpen(false);
        isChestLockModalOpenRef.current = false;
        realtimeRef.current.broadcastChestInteracting(false);
      }
    }
  }, [isCombatArenaOpen, isPvPModalOpen, isChestLockModalOpen]);

  // Detección reactiva de encuentro PvP para jugadores estáticos (ej. manipulando el cofre)
  useEffect(() => {
    if (
      room?.status !== 'playing' ||
      Date.now() < fleeImmunityUntilRef.current ||
      isPvPModalOpenRef.current ||
      isCombatArenaOpenRef.current ||
      isHospitalModalOpenRef.current ||
      !myPlayer?.lat ||
      !myPlayer?.lng ||
      !isPlayerEligibleForPvP(myPlayer, structuresRef.current)
    ) {
      return;
    }

    const myCoord = { lat: myPlayer.lat, lng: myPlayer.lng };
    const otherPlayers = players.filter((p) => p.id !== myPlayer.id);

    for (const other of otherPlayers) {
      if (
        other.lat != null &&
        other.lng != null &&
        canEngageInPvP(myPlayer, other, structuresRef.current)
      ) {
        const dist = getDistanceMeters(myCoord, { lat: other.lat, lng: other.lng });
        if (dist <= PVP_TRIGGER_RADIUS_METERS) {
          initiatePvPCombatWith(other);
          break;
        }
      }
    }
  }, [
    players,
    myPlayer?.lat,
    myPlayer?.lng,
    myPlayer?.isAlive,
    myPlayer?.isCriticallyWounded,
    myPlayer?.status,
    room?.status,
    isPlayerEligibleForPvP,
    canEngageInPvP,
    initiatePvPCombatWith,
  ]);

  return {
    handleOpenChestModal, handleCloseChestModal, isChestGuarded,
  };
}

export type ChestAccessApi = ReturnType<typeof useChestAccess>;
