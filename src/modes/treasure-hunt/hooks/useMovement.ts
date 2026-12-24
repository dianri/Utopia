import { useRef, useCallback, useMemo } from 'react';
import { getDistanceMeters } from '../../../services/geoUtils';
import { PLAYER_SPEED_MPS, DEFAULT_PLAYER_SPEED } from '../../../types/game';
import { isChestGuardedBy } from '../../../services/matchRules';
import { soundEffects } from '../../../services/soundEffects';
import { PVP_TRIGGER_RADIUS_METERS } from '../../../hooks/usePvPCombat';
import { useGeolocation } from '../../../hooks/useGeolocation';
import type { Coordinates, StructureType, PlayerSpeed } from '../../../types/game';
import type { GameState } from './useGameState';
import type { SafeZonesApi } from './useSafeZones';
import type { TacticalLogApi } from './useTacticalLog';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { MapTargetsApi } from './useMapTargets';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import { getMaxHpForRole } from '../../../services/combatEngine';

/** Posición del jugador (GPS o toque en el mapa) y lo que dispara al moverse. */
export function useMovement({
  myPlayerRef, structuresRef, isHospitalModalOpenRef, cancelMovementRef, setIsHospitalModalOpen,
  addLog, lastShelterHealTickRef, roomRef, isChestTransitioningRef,
  lastDecryptedChestLocationRef, monstersRef, monsterRef, isChestLockModalOpenRef,
  setIsChestLockModalOpen, realtime, hasTriggeredChestOpenRef, isCombatArenaOpenRef,
  isPvPModalOpenRef, fleeImmunityUntilRef, isPlayerEligibleForPvP, playersRef, canEngageInPvP,
  initiatePvPCombatWith, setMyPlayer, setPlayers, syncPlayerToSupabase, room, savedActiveRoomCode,
  myPlayer, fleeImmunityUntil, isCombatArenaOpen, isHospitalModalOpen, isChestLockModalOpen,
  isPvPModalOpen,
}: GameState & SafeZonesApi & TacticalLogApi & RealtimeSyncApi & MapTargetsApi & PlayerPersistenceApi) {
  // ==========================================
  // GEOLOCALIZACIÓN Y MOVIMIENTO (GPS O MANUAL)
  // ==========================================
  const lastMoveBroadcastTimeRef = useRef<number>(0);

  // Apertura inmediata del cofre al llegar a 15 m. Va aparte porque sus salidas anticipadas
  // no deben impedir que handlePositionChange guarde y transmita la posición.
  const openChestInRange = useCallback(
    (coords: Coordinates) => {
      const CHEST_TRIGGER_RADIUS = 15;
      const currentRoom = roomRef.current;
      const currentPlayer = myPlayerRef.current;
      const targetChestLat =
        (currentRoom as any)?.treasure_lat ??
        currentRoom?.treasureLat ??
        (currentRoom as any)?.settings?.treasure_lat ??
        (currentRoom as any)?.settings?.treasureLat ??
        currentRoom?.centerLat;

      const targetChestLng =
        (currentRoom as any)?.treasure_lng ??
        currentRoom?.treasureLng ??
        (currentRoom as any)?.settings?.treasure_lng ??
        (currentRoom as any)?.settings?.treasureLng ??
        currentRoom?.centerLng;

      if (!targetChestLat || !targetChestLng || currentRoom?.status !== 'playing') return;
      if (
        !currentPlayer?.isAlive ||
        currentPlayer.isCriticallyWounded ||
        currentPlayer.status === 'critically_wounded'
      ) {
        return;
      }

      // Enfriamiento entre cofres y obligación de alejarse más de 25 m del cofre anterior
      if (isChestTransitioningRef.current) return;
      if (lastDecryptedChestLocationRef.current) {
        if (getDistanceMeters(coords, lastDecryptedChestLocationRef.current) <= 25) return;
        lastDecryptedChestLocationRef.current = null;
      }

      const chest = { lat: targetChestLat, lng: targetChestLng };
      if (getDistanceMeters(coords, chest) > CHEST_TRIGGER_RADIUS) {
        hasTriggeredChestOpenRef.current = false;
        return;
      }

      if (isChestGuardedBy(chest, monstersRef.current, monsterRef.current)) {
        if (isChestLockModalOpenRef.current) {
          setIsChestLockModalOpen(false);
          isChestLockModalOpenRef.current = false;
          realtime.broadcastChestInteracting(false);
        }
        return;
      }

      if (
        !hasTriggeredChestOpenRef.current &&
        !isChestLockModalOpenRef.current &&
        !isCombatArenaOpenRef.current &&
        !isHospitalModalOpenRef.current &&
        !isPvPModalOpenRef.current
      ) {
        hasTriggeredChestOpenRef.current = true;
        isChestLockModalOpenRef.current = true;
        if (typeof cancelMovementRef.current === 'function') {
          cancelMovementRef.current();
        }
        setIsChestLockModalOpen(true);
        realtime.broadcastChestInteracting(true);
        soundEffects.playCrateLoot();
        addLog('¡En rango del cofre táctico! Iniciando desencriptación de cerrojos.', 'info');
      }
    },
    [realtime, addLog]
  );

  const handlePositionChange = useCallback(
    (coords: Coordinates, isFinal?: boolean) => {
      if (!myPlayerRef.current) return;

      // Detección de entrada/salida a estructuras (Hospital o Refugios)
      let insideId: string | null = null;
      let insideType: StructureType | null = null;
      for (const s of structuresRef.current) {
        const d = getDistanceMeters(coords, { lat: s.lat, lng: s.lng });
        const effectiveRadius = s.radius || (s.type === 'hospital' ? 20 : 14);
        if (d <= effectiveRadius) {
          insideId = s.id;
          insideType = s.type;
          break;
        }
      }

      // Notificación táctica si cambia el estado de interior/cobertura
      if (insideId !== myPlayerRef.current.insideBuildingId) {
        if (insideId) {
          const st = structuresRef.current.find((s) => s.id === insideId);
          if (st?.type === 'hospital') {
            const playerMaxHp = myPlayerRef.current.maxHp || getMaxHpForRole(myPlayerRef.current.role);
            const playerNeedsHealing =
              myPlayerRef.current.hp < playerMaxHp ||
              myPlayerRef.current.isCriticallyWounded ||
              myPlayerRef.current.status === 'critically_wounded';

            const petsNeedHealing = (myPlayerRef.current.pets || []).some(
              (p) => p.hp < (p.maxHp || 100) || p.isWounded
            );

            if (playerNeedsHealing || petsNeedHealing) {
              isHospitalModalOpenRef.current = true;
              if (typeof cancelMovementRef.current === 'function') {
                cancelMovementRef.current();
              }
              setIsHospitalModalOpen(true);
              addLog(`Has entrado a ${st?.name || 'un Hospital de Campaña'}. Iniciando regeneración táctica.`, 'info');
            }
            // Si la escuadra está al 100% no se emite toast flotante redundante;
            // el banner fijo superior IndoorStatusBanner muestra "Todos los signos vitales se encuentran al 100%"
          } else {
            // Entrada a refugio táctico: reiniciar tick para que el primer pulso paulatino inicie de inmediato
            lastShelterHealTickRef.current = 0;
            addLog(`Has entrado a ${st?.name || 'un refugio'}. El monstruo pierde tu rastro.`, 'info');
          }
        } else if (myPlayerRef.current.insideBuildingId) {
          addLog('Has salido a la intemperie. Vuelves a ser visible.', 'info');
          setIsHospitalModalOpen(false);
          isHospitalModalOpenRef.current = false;
        }
      }

      // Verificación directa e inmediata en hospital si necesita curación
      if (insideType === 'hospital') {
        const playerMaxHp = myPlayerRef.current.maxHp || getMaxHpForRole(myPlayerRef.current.role);
        const playerNeedsHealing =
          myPlayerRef.current.hp < playerMaxHp ||
          myPlayerRef.current.isCriticallyWounded ||
          myPlayerRef.current.status === 'critically_wounded';

        const petsNeedHealing = (myPlayerRef.current.pets || []).some(
          (p) => p.hp < (p.maxHp || 100) || p.isWounded
        );

        if ((playerNeedsHealing || petsNeedHealing) && !isHospitalModalOpenRef.current) {
          isHospitalModalOpenRef.current = true;
          if (typeof cancelMovementRef.current === 'function') {
            cancelMovementRef.current();
          }
          setIsHospitalModalOpen(true);
        }
      }

      openChestInRange(coords);

      // Detección y desencadenante de Combate PvP Automático (<= 28 metros)
      const PVP_TRIGGER_RADIUS = PVP_TRIGGER_RADIUS_METERS;
      if (
        roomRef.current?.status === 'playing' &&
        Date.now() >= fleeImmunityUntilRef.current &&
        !isPvPModalOpenRef.current &&
        !isCombatArenaOpenRef.current &&
        !isHospitalModalOpenRef.current &&
        isPlayerEligibleForPvP(myPlayerRef.current, structuresRef.current)
      ) {
        const otherPlayers = playersRef.current.filter((p) => p.id !== myPlayerRef.current?.id);
        for (const other of otherPlayers) {
          if (
            other.lat != null &&
            other.lng != null &&
            canEngageInPvP(myPlayerRef.current, other, structuresRef.current)
          ) {
            const distToOther = getDistanceMeters(coords, { lat: other.lat, lng: other.lng });
            if (distToOther <= PVP_TRIGGER_RADIUS) {
              initiatePvPCombatWith(other);
              break;
            }
          }
        }
      }

      setMyPlayer((prev) =>
        prev
          ? {
              ...prev,
              lat: coords.lat,
              lng: coords.lng,
              insideBuildingId: insideId,
              insideBuildingType: insideType,
            }
          : null
      );
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === myPlayerRef.current?.id
            ? {
                ...p,
                lat: coords.lat,
                lng: coords.lng,
                insideBuildingId: insideId,
                insideBuildingType: insideType,
              }
            : p
        )
      );

      // Transmitir posición a los compañeros de equipo en tiempo real
      // Envío inmediato si es posición final (llegada / fix GPS), o con throttling de 250ms durante animación Tap-to-Move
      const now = performance.now();
      if (isFinal || now - lastMoveBroadcastTimeRef.current >= 250) {
        lastMoveBroadcastTimeRef.current = now;
        realtime.broadcastPlayerMove(
          coords.lat,
          coords.lng,
          myPlayerRef.current.hp,
          myPlayerRef.current.isAlive,
          myPlayerRef.current.status,
          myPlayerRef.current.isCriticallyWounded,
          insideId,
          insideType,
          myPlayerRef.current.pets
        );
      }

      // Sincronizar posición persistente con Supabase (inmediato si es posición final, o throttled cada 2s)
      if (isFinal) {
        syncPlayerToSupabase({ ...myPlayerRef.current, lat: coords.lat, lng: coords.lng }, true);
      } else {
        syncPlayerToSupabase({ ...myPlayerRef.current, lat: coords.lat, lng: coords.lng }, false);
      }
    },
    [realtime, addLog, syncPlayerToSupabase, openChestInRange]
  );

  // Determinar velocidad de sala autoritativa con soporte inmediato para reconexión temprana
  const effectiveBaseSpeedMps = useMemo(() => {
    if (room?.playerSpeed && PLAYER_SPEED_MPS[room.playerSpeed]) {
      return PLAYER_SPEED_MPS[room.playerSpeed];
    }
    // Si la sala está hidratándose tras recarga o reconexión, recuperar velocidad guardada en snapshot local
    if (savedActiveRoomCode) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('utopia_player_session_')) {
            const raw = localStorage.getItem(key);
            if (raw) {
              const snap = JSON.parse(raw);
              if (snap.playerSpeed && PLAYER_SPEED_MPS[snap.playerSpeed as PlayerSpeed]) {
                return PLAYER_SPEED_MPS[snap.playerSpeed as PlayerSpeed];
              }
            }
          }
        }
      } catch {}
    }
    return PLAYER_SPEED_MPS[DEFAULT_PLAYER_SPEED];
  }, [room?.playerSpeed, savedActiveRoomCode]);

  const { setManualDestination, resetPosition, cancelMovement } = useGeolocation({
    mode: room?.movementMode ?? 'manual',
    baseSpeedMps: effectiveBaseSpeedMps,
    initialPosition:
      myPlayer?.lat != null && myPlayer?.lng != null
        ? { lat: myPlayer.lat, lng: myPlayer.lng }
        : room
        ? { lat: room.centerLat, lng: room.centerLng }
        : null,
    positionKey: room?.id ?? null,
    onPositionChange: handlePositionChange,
    isAlive: myPlayer?.isAlive ?? true,
    isSlowed: myPlayer?.isSlowed ?? false,
    speedMultiplier: fleeImmunityUntil > Date.now() ? 1.3 : 1,
    isMovingBlocked: isCombatArenaOpen || isHospitalModalOpen || isChestLockModalOpen || isPvPModalOpen,
  });
  cancelMovementRef.current = cancelMovement;

  return {
    setManualDestination, resetPosition, cancelMovement,
  };
}

export type MovementApi = ReturnType<typeof useMovement>;
