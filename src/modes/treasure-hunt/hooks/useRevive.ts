import { useEffect } from 'react';
import { getDistanceMeters } from '../../../services/geoUtils';
import { getReviveDistanceMeters, getReviveDurationSeconds } from '../../../services/combatEngine';
import type { Coordinates } from '../../../types/game';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';

/** Reanimación de compañeros caídos. */
export function useRevive({
  room, myPlayer, setRevivingPlayerId, setReviveProgress, players, monster, realtime, setMyPlayer,
}: GameState & RealtimeSyncApi) {
  // ==========================================
  // REANIMACIÓN DE COMPAÑEROS CAÍDOS
  // ==========================================
  useEffect(() => {
    if (
      room?.status !== 'playing' ||
      !myPlayer?.isAlive ||
      myPlayer?.isCriticallyWounded ||
      myPlayer?.status === 'critically_wounded'
    ) {
      setRevivingPlayerId(null);
      setReviveProgress(0);
      return;
    }

    const myCoord: Coordinates = {
      lat: myPlayer.lat ?? room.centerLat,
      lng: myPlayer.lng ?? room.centerLng,
    };

    const fallenTeammate = players.find(
      (p) => (!p.isAlive || p.isCriticallyWounded) && p.id !== myPlayer.id && p.lat && p.lng
    );

    if (!fallenTeammate) {
      setRevivingPlayerId(null);
      setReviveProgress(0);
      return;
    }

    const distToTomb = getDistanceMeters(myCoord, {
      lat: fallenTeammate.lat!,
      lng: fallenTeammate.lng!,
    });

    const maxReviveDist = getReviveDistanceMeters(myPlayer.role);
    const requiredDuration = getReviveDurationSeconds(myPlayer.role);

    if (distToTomb <= maxReviveDist) {
      // Comprobar si el monstruo está a menos de 40m para congelar
      const distToMonster = getDistanceMeters(myCoord, monster);
      if (distToMonster < 40) {
        // Congelado
        return;
      }

      setRevivingPlayerId(fallenTeammate.id);
      const interval = window.setInterval(() => {
        setReviveProgress((prev) => {
          const next = prev + 1;
          if (next >= requiredDuration) {
            // Completado
            realtime.broadcastPlayerRevived(fallenTeammate.id, myPlayer.nickname);
            setMyPlayer((p) => (p ? { ...p, revivesDone: p.revivesDone + 1 } : null));
            setRevivingPlayerId(null);
            return 0;
          }
          return next;
        });
      }, 1000);

      return () => {
        clearInterval(interval);
      };
    } else {
      setRevivingPlayerId(null);
      setReviveProgress(0);
    }
  }, [myPlayer?.lat, myPlayer?.lng, myPlayer?.isAlive, myPlayer?.role, players, monster, room?.centerLat, room?.centerLng, realtime]);
}
