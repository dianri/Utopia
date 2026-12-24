import { useCallback } from 'react';
import type { PlayerStatus, Pet } from '../../../types/game';
import type { GameState } from './useGameState';
import type { PlayerPersistenceApi } from './usePlayerPersistence';

/** Curación en la bahía médica del hospital. */
export function useHospital({
  myPlayerRef, setMyPlayer, realtimeRef, setPlayers, syncPlayerToSupabase,
}: GameState & PlayerPersistenceApi) {
  // Manejadores del Hospital de Campaña Táctico
  const handleHospitalHealTick = useCallback(
    (
      newHp: number,
      newStatus: PlayerStatus,
      isCriticallyWounded: boolean,
      newPets: Pet[]
    ) => {
      const prevWounded = Boolean(
        myPlayerRef.current?.isCriticallyWounded ||
        myPlayerRef.current?.status === 'critically_wounded'
      );
      const isNowStabilized = prevWounded && !isCriticallyWounded && newStatus === 'active';

      setMyPlayer((prev) => {
        if (!prev) return null;
        const updated = {
          ...prev,
          hp: newHp,
          status: newStatus,
          isCriticallyWounded,
          pets: newPets,
        };
        if (prev.lat && prev.lng) {
          realtimeRef.current.broadcastPlayerMove(
            prev.lat,
            prev.lng,
            newHp,
            true,
            newStatus,
            isCriticallyWounded,
            prev.insideBuildingId,
            prev.insideBuildingType,
            newPets
          );
        }
        return updated;
      });

      if (isNowStabilized && myPlayerRef.current?.id) {
        realtimeRef.current.broadcastPlayerHealed(
          myPlayerRef.current.id,
          newHp,
          newStatus,
          false,
          newPets
        );
      }

      setPlayers((prev) =>
        prev.map((p) =>
          p.id === myPlayerRef.current?.id
            ? {
                ...p,
                hp: newHp,
                status: newStatus,
                isCriticallyWounded,
                pets: newPets,
              }
            : p
        )
      );

      if (myPlayerRef.current) {
        syncPlayerToSupabase(
          {
            ...myPlayerRef.current,
            hp: newHp,
            status: newStatus,
            isCriticallyWounded,
            pets: newPets,
          },
          isNowStabilized
        );
      }
    },
    [syncPlayerToSupabase]
  );

  const handleHospitalDischargeComplete = useCallback(
    (finalHp: number, finalStatus: PlayerStatus, finalPets: Pet[]) => {
      setMyPlayer((prev) => {
        if (!prev) return null;
        const updated = {
          ...prev,
          hp: finalHp,
          status: finalStatus,
          isCriticallyWounded: false,
          pets: finalPets,
        };
        if (prev.lat && prev.lng) {
          realtimeRef.current.broadcastPlayerMove(
            prev.lat,
            prev.lng,
            finalHp,
            true,
            finalStatus,
            false,
            prev.insideBuildingId,
            prev.insideBuildingType,
            finalPets
          );
        }
        return updated;
      });

      if (myPlayerRef.current?.id) {
        realtimeRef.current.broadcastPlayerHealed(
          myPlayerRef.current.id,
          finalHp,
          finalStatus,
          false,
          finalPets
        );
      }

      setPlayers((prev) =>
        prev.map((p) =>
          p.id === myPlayerRef.current?.id
            ? {
                ...p,
                hp: finalHp,
                status: finalStatus,
                isCriticallyWounded: false,
                pets: finalPets,
              }
            : p
        )
      );

      if (myPlayerRef.current) {
        syncPlayerToSupabase(
          {
            ...myPlayerRef.current,
            hp: finalHp,
            status: finalStatus,
            isCriticallyWounded: false,
            pets: finalPets,
          },
          true
        );
      }
    },
    [syncPlayerToSupabase]
  );

  return {
    handleHospitalHealTick, handleHospitalDischargeComplete,
  };
}

export type HospitalApi = ReturnType<typeof useHospital>;
