import { useMemo, useRef, useCallback } from 'react';
import { generateMapStructures } from '../../services/mapStructures';
import { getDistanceMeters } from '../../services/geoUtils';
import type { MapStructure, Player } from '../../types/game';
import type { GameState } from './useGameState';

/** Hospital, refugios y reglas de zona segura y elegibilidad para duelos. */
export function useSafeZones({
  room, myPlayer,
}: GameState) {
  // ESTRUCTURAS TÁCTICAS INMUTABLES DE SALA (1 HOSPITAL Y 4 REFUGIOS)
  // Desacopladas absolutamente de las coordenadas de fase del cofre del tesoro para garantizar inmutabilidad geográfica
  const structures = useMemo<MapStructure[]>(() => {
    if (!room) return [];
    const center = {
      lat: room.centerLat ?? (room as any).center_lat ?? 37.4018,
      lng: room.centerLng ?? (room as any).center_lng ?? -2.1565,
    };
    const radius = room.playAreaRadius ?? (room as any).play_area_radius ?? 350;
    const initialTreasure = {
      lat: (room as any)?.settings?.initial_treasure_lat ?? (room as any)?.settings?.treasure_lat ?? room.treasureLat ?? center.lat,
      lng: (room as any)?.settings?.initial_treasure_lng ?? (room as any)?.settings?.treasure_lng ?? room.treasureLng ?? center.lng,
    };
    return generateMapStructures(center, radius, initialTreasure);
  }, [room?.id, room?.centerLat, room?.centerLng, room?.playAreaRadius]);

  const structuresRef = useRef<MapStructure[]>(structures);
  structuresRef.current = structures;

  const isPlayerInSafeZone = useCallback((player: Player | null, mapStructures: MapStructure[]): boolean => {
    if (!player) return false;
    if (player.insideBuildingId) return true;
    if (player.insideBuildingType === 'hospital' || player.insideBuildingType === 'shelter') return true;
    if (player.lat == null || player.lng == null) return false;
    return mapStructures.some((s) => {
      const d = getDistanceMeters({ lat: player.lat, lng: player.lng }, { lat: s.lat, lng: s.lng });
      const effectiveRadius = s.radius || (s.type === 'hospital' ? 20 : 14);
      return d <= effectiveRadius;
    });
  }, []);

  const isPlayerEligibleForPvP = useCallback((player: Player | null, mapStructures: MapStructure[]): boolean => {
    if (!player) return false;

    // Ningún combatiente puede estar abatido, muerto ni en estado herido grave
    if (!player.isAlive || player.hp <= 0 || player.isCriticallyWounded || player.status === 'critically_wounded') {
      return false;
    }

    // Estado operativo activo
    if (player.status && player.status !== 'active') return false;

    // Zonas seguras (Refugios y Hospital de Campaña)
    if ((player as any).in_safe_zone || isPlayerInSafeZone(player, mapStructures)) {
      return false;
    }

    return true;
  }, [isPlayerInSafeZone]);

  const canEngageInPvP = useCallback((playerA: Player | null, playerB: Player | null, mapStructures: MapStructure[]): boolean => {
    if (!playerA || !playerB) return false;
    if (playerA.id === playerB.id) return false;
    return isPlayerEligibleForPvP(playerA, mapStructures) && isPlayerEligibleForPvP(playerB, mapStructures);
  }, [isPlayerEligibleForPvP]);

  const hospitalStructure = useMemo(
    () => structures.find((s) => s.type === 'hospital') || null,
    [structures]
  );
  const hospitalStructureRef = useRef<MapStructure | null>(hospitalStructure);
  hospitalStructureRef.current = hospitalStructure;

  const nearestHospital = useMemo(() => {
    return hospitalStructure;
  }, [hospitalStructure]);

  const currentBuilding = useMemo(
    () => structures.find((s) => s.id === myPlayer?.insideBuildingId) || null,
    [structures, myPlayer?.insideBuildingId]
  );

  const isSquadFullyHealed = useMemo(() => {
    if (!myPlayer) return false;
    const playerMaxHp = myPlayer.maxHp || (myPlayer.role === 'tank' ? 450 : 300);
    const playerFull =
      myPlayer.hp >= playerMaxHp &&
      !myPlayer.isCriticallyWounded &&
      myPlayer.status !== 'critically_wounded';
    const petsFull =
      !myPlayer.pets ||
      myPlayer.pets.length === 0 ||
      myPlayer.pets.every((p) => !p.isWounded && p.hp >= (p.maxHp || 100));
    return playerFull && petsFull;
  }, [myPlayer]);

  return {
    structures, structuresRef, isPlayerInSafeZone, isPlayerEligibleForPvP, canEngageInPvP,
    hospitalStructure, nearestHospital, currentBuilding, isSquadFullyHealed,
  };
}

export type SafeZonesApi = ReturnType<typeof useSafeZones>;
