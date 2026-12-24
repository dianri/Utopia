import { useCallback, useMemo } from 'react';
import { supabase } from '../../../lib/supabase';
import { getDistanceMeters, getBearing, getDestinationPoint } from '../../../services/geoUtils';
import { soundEffects } from '../../../services/soundEffects';
import type { Coordinates, GhostPing } from '../../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { SafeZonesApi } from './useSafeZones';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { MovementApi } from './useMovement';
import type { MonsterCombatApi } from './useMonsterCombat';
import { getMaxHpForRole } from '../../../services/combatEngine';

/** Iniciar la partida, tocar el mapa y datos derivados para pintarlo. */
export function useMapActions({
  room, myPlayer, setRoom, addLog, isCombatArenaOpen, isHospitalModalOpen, structuresRef,
  setGhostPings, realtime, setManualDestination, handleMapClickRef, activeOrTargetMonster,
}: GameState & TacticalLogApi & SafeZonesApi & RealtimeSyncApi & MovementApi & MonsterCombatApi) {
  const handleStartGame = async () => {
    if (!room || !myPlayer?.isHost) return;

    const nowIso = new Date().toISOString();
    // set_game_status también fija started_at en la BD
    const { error: startErr } = await (supabase.rpc as any)('set_game_status', {
      p_game_id: room.id,
      p_status: 'playing',
    });
    if (startErr) {
      console.error('set_game_status(playing) falló:', startErr);
      alert('No se pudo iniciar la partida. Inténtalo de nuevo.');
      return;
    }

    setRoom((prev) => (prev ? { ...prev, status: 'playing', startedAt: nowIso } : null));
    addLog('¡OPERACIÓN INICIADA! Buscad suministros y asegurad el tesoro.', 'info');
  };

  const handleMapClick = useCallback((coords: Coordinates) => {
    if (!room || isCombatArenaOpen || isHospitalModalOpen) return;

    // IMÁN TÁCTICO AL HOSPITAL DE CAMPAÑA ÚNICO (SNAP-TO-CENTER):
    // Si el clic se produce dentro o en las inmediaciones del Hospital de Campaña (<= 22-25 metros),
    // o el jugador está herido/incapacitado y toca en la zona, forzar que las coordenadas de destino
    // se fijen exactamente en el centro geográfico del hospital para garantizar la entrada y curación al 100%.
    let targetCoords = coords;
    const hospital = structuresRef.current.find((s) => s.type === 'hospital');
    if (hospital) {
      const distToHosp = getDistanceMeters(coords, { lat: hospital.lat, lng: hospital.lng });
      const playerMaxHp = myPlayer?.maxHp || getMaxHpForRole(myPlayer?.role);
      const isWounded = Boolean(
        myPlayer?.isCriticallyWounded ||
        myPlayer?.status === 'critically_wounded' ||
        (myPlayer?.hp ?? playerMaxHp) < playerMaxHp
      );
      if (distToHosp <= 22 || (isWounded && distToHosp <= 25)) {
        targetCoords = { lat: hospital.lat, lng: hospital.lng };
      }
    }

    if (myPlayer && !myPlayer.isAlive) {
      // MODO FANTASMA: EMITIR PING TÁCTICO
      const ping: GhostPing = {
        id: crypto.randomUUID(),
        lat: targetCoords.lat,
        lng: targetCoords.lng,
        timestamp: Date.now(),
        playerNickname: myPlayer.nickname,
        type: 'danger',
      };
      setGhostPings((prev) => [...prev, ping]);
      realtime.broadcastGhostPing(ping);
      soundEffects.playGhostPing();
    } else if (room.movementMode === 'manual' && myPlayer?.isAlive) {
      // MODO MANUAL: MOVERSE AL PUNTO SELECCIONADO
      // Si el toque es fuera del perímetro de juego, reajustar hacia el límite interior (95% del radio)
      const clickDist = getDistanceMeters(targetCoords, { lat: room.centerLat, lng: room.centerLng });
      if (clickDist > room.playAreaRadius) {
        addLog('Destino fuera del área de operaciones. Reajustando al límite.', 'warning');
        const bearing = getBearing({ lat: room.centerLat, lng: room.centerLng }, targetCoords);
        const clampedTarget = getDestinationPoint(
          { lat: room.centerLat, lng: room.centerLng },
          room.playAreaRadius * 0.95,
          bearing
        );
        setManualDestination(clampedTarget);
      } else {
        setManualDestination(targetCoords);
      }
    }
  }, [room, myPlayer, addLog, realtime]);
  handleMapClickRef.current = handleMapClick;

  const handleGhostPing = (type: GhostPing['type']) => {
    if (!myPlayer) return;
    const ping: GhostPing = {
      id: crypto.randomUUID(),
      lat: myPlayer.lat ?? room?.centerLat ?? 0,
      lng: myPlayer.lng ?? room?.centerLng ?? 0,
      timestamp: Date.now(),
      playerNickname: myPlayer.nickname,
      type,
    };
    setGhostPings((prev) => [...prev, ping]);
    realtime.broadcastGhostPing(ping);
    soundEffects.playGhostPing();
  };

  const distToMonster = myPlayer
    ? getDistanceMeters(
        { lat: myPlayer.lat ?? room?.centerLat ?? 0, lng: myPlayer.lng ?? room?.centerLng ?? 0 },
        activeOrTargetMonster
      )
    : 999;

  const distToCenter =
    room && myPlayer?.lat != null && myPlayer?.lng != null
      ? getDistanceMeters(
          { lat: myPlayer.lat, lng: myPlayer.lng },
          { lat: room.centerLat, lng: room.centerLng }
        )
      : 0;
  const isOutOfPlayArea = room ? distToCenter > room.playAreaRadius : false;
  const outOfAreaMeters = room ? Math.round(distToCenter - room.playAreaRadius) : 0;

  const mapCenter = useMemo(
    () => ({
      lat:
        typeof room?.centerLat === 'number' && !isNaN(room.centerLat) && Math.abs(room.centerLat) > 0.0001
          ? room.centerLat
          : 37.4018,
      lng:
        typeof room?.centerLng === 'number' && !isNaN(room.centerLng) && Math.abs(room.centerLng) > 0.0001
          ? room.centerLng
          : -2.1565,
    }),
    [room?.centerLat, room?.centerLng]
  );
  const mapTreasureLocation = useMemo(
    () => ({
      lat:
        (room as any)?.treasure_lat ??
        room?.treasureLat ??
        (room as any)?.settings?.treasure_lat ??
        (room as any)?.settings?.treasureLat ??
        room?.centerLat ??
        0,
      lng:
        (room as any)?.treasure_lng ??
        room?.treasureLng ??
        (room as any)?.settings?.treasure_lng ??
        (room as any)?.settings?.treasureLng ??
        room?.centerLng ??
        0,
    }),
    [
      room?.treasureLat,
      (room as any)?.treasure_lat,
      room?.treasureLng,
      (room as any)?.treasure_lng,
      room?.centerLat,
      room?.centerLng,
      (room as any)?.settings,
    ]
  );

  return {
    handleStartGame, handleMapClick, handleGhostPing, distToMonster, isOutOfPlayArea,
    outOfAreaMeters, mapCenter, mapTreasureLocation,
  };
}

export type MapActionsApi = ReturnType<typeof useMapActions>;
