import { soundEffects } from '../../../../services/soundEffects';
import type { PlayerStatus } from '../../../../types/game';
import type { RealtimeCallbacks } from '../useGameRealtime';
import type { GameState } from '../useGameState';
import type { TacticalLogApi } from '../useTacticalLog';

type Context = GameState & TacticalLogApi;

/** Compañeros: movimiento, daño, curación, señales y relevo de anfitrión. */
export function createPlayerHandlers({
  setPlayers, myPlayerRef, setMyPlayer, setIsCombatArenaOpen, setActiveCombatMonsterId,
  activeCombatMonsterIdRef, addLog, setGhostPings, setIsRadarActive, setRadarRemaining, setRoom,
}: Context) {
  return {
    onPlayerMove: ({
      playerId,
      userId,
      lat,
      lng,
      hp,
      isAlive,
      status,
      isCriticallyWounded,
      insideBuildingId,
      insideBuildingType,
      pets,
    }) => {
      setPlayers((prev) =>
        prev.map((p) => {
          const matches =
            (playerId && p.id === playerId) ||
            (userId && p.userId === userId);
          if (!matches) return p;
          // Permitir aumento de HP si el jugador está en una zona de curación (hospital o refugio) o si explícitamente se le envía curado/activo
          const isHealStructure =
            insideBuildingType === 'hospital' ||
            p.insideBuildingType === 'hospital' ||
            insideBuildingType === 'shelter' ||
            p.insideBuildingType === 'shelter';
          const isHealingOrRevived =
            isHealStructure ||
            (status === 'active' && isCriticallyWounded === false) ||
            (hp !== undefined && hp > p.hp && isCriticallyWounded === false);
          const resolvedHp =
            hp !== undefined
              ? isHealingOrRevived
                ? hp
                : Math.min(p.hp, hp)
              : p.hp;
          const resolvedCriticallyWounded =
            isCriticallyWounded !== undefined
              ? isCriticallyWounded
              : (status === 'active' && resolvedHp > 1 ? false : p.isCriticallyWounded);
          const resolvedStatus =
            status !== undefined
              ? status
              : (!resolvedCriticallyWounded && resolvedHp > 1 && p.status === 'critically_wounded' ? 'active' : p.status);
          return {
            ...p,
            lat,
            lng,
            hp: resolvedHp,
            isAlive: isAlive !== undefined ? isAlive : p.isAlive,
            status: resolvedStatus,
            isCriticallyWounded: resolvedCriticallyWounded,
            isWounded: resolvedCriticallyWounded,
            insideBuildingId:
              insideBuildingId !== undefined ? insideBuildingId : p.insideBuildingId,
            insideBuildingType:
              insideBuildingType !== undefined ? insideBuildingType : p.insideBuildingType,
            pets: pets !== undefined ? pets : p.pets,
          };
        })
      );
    },
    onPlayerDamaged: ({ playerId, damage, currentHp }) => {
      setPlayers((prev) =>
        prev.map((p) => {
          if (p.id === playerId) {
            // Monotónico: el daño NUNCA puede aumentar la vida actual
            const newHp = Math.min(p.hp, currentHp <= 0 ? 1 : currentHp);
            const criticallyWounded = newHp <= 1 || p.isCriticallyWounded;
            return {
              ...p,
              hp: newHp,
              isAlive: true,
              isCriticallyWounded: criticallyWounded,
              status: criticallyWounded ? 'critically_wounded' : (p.status || 'active'),
            };
          }
          return p;
        })
      );
      if (myPlayerRef.current?.id === playerId) {
        setMyPlayer((prev) => {
          if (!prev) return null;
          // Monotónico para jugador local: nunca sobreescribir con valor mayor
          const newHp = Math.min(prev.hp, currentHp <= 0 ? 1 : currentHp);
          const isWoundedLocal = newHp <= 1;
          if (isWoundedLocal) {
            setIsCombatArenaOpen(false);
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          }
          return {
            ...prev,
            hp: newHp,
            isAlive: true,
            isCriticallyWounded: isWoundedLocal || prev.isCriticallyWounded,
            status:
              isWoundedLocal || prev.isCriticallyWounded
                ? 'critically_wounded'
                : (prev.status || 'active'),
          };
        });
        soundEffects.triggerDamageHaptics();
        soundEffects.playAlarm();
        if (currentHp <= 1) {
          addLog('¡ATAQUE CRÍTICO! Has quedado Herido de Muerte. ¡Corre al Hospital!', 'warning');
        } else {
          addLog(`¡Has recibido ${damage} de daño!`, 'combat');
        }
      }
    },
    onGhostPing: (ping) => {
      setGhostPings((prev) => [...prev, ping]);
      addLog(`Ping táctico de ${ping.playerNickname}`, 'info');
    },
    onRadarActivated: ({ activatedBy, expiresAt }) => {
      setIsRadarActive(true);
      const durationSec = Math.max(1, Math.round((expiresAt - Date.now()) / 1000));
      setRadarRemaining(durationSec);
      addLog(`¡${activatedBy} activó el Radar Táctico! Monstruo revelado`, 'info');
    },
    onPlayerRevived: ({ revivedPlayerId, reviverNickname }) => {
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === revivedPlayerId
            ? { ...p, hp: Math.round(p.maxHp / 2), isAlive: true }
            : p
        )
      );
      if (myPlayerRef.current?.id === revivedPlayerId) {
        setMyPlayer((prev) =>
          prev ? { ...prev, hp: Math.round(prev.maxHp / 2), isAlive: true } : null
        );
        soundEffects.vibrate([100, 50, 100]);
        addLog(`¡Has sido reanimado por ${reviverNickname}!`, 'info');
      } else {
        addLog(`${reviverNickname} reanimó a un compañero de escuadra`, 'info');
      }
    },
    onPlayerHealed: ({ id, playerId, userId, hp, isWounded, status, isCriticallyWounded, pets }) => {
      const targetId = playerId || id;
      setPlayers((prev) =>
        prev.map((p) => {
          const matches =
            (targetId && p.id === targetId) ||
            (userId && p.userId === userId);
          if (!matches) return p;
          const updatedStatus: PlayerStatus = (status as PlayerStatus) || 'active';
          const updatedHp = hp !== undefined ? hp : Math.max(p.hp, 20);
          return {
            ...p,
            hp: updatedHp,
            isAlive: true,
            status: updatedStatus,
            isCriticallyWounded: false,
            isWounded: false,
            pets: pets !== undefined ? pets : p.pets,
          };
        })
      );
    },
    onHostMigrated: ({ newHostPlayerId, newHostUserId, newHostNickname }) => {
      addLog(`📡 Relevo de anfitrión: ${newHostNickname} asume el control de la misión.`, 'info');
      setRoom((prev) => (prev ? { ...prev, hostId: newHostUserId } : null));
      setPlayers((prev) =>
        prev.map((p) => ({
          ...p,
          isHost: p.id === newHostPlayerId,
        }))
      );
      if (myPlayerRef.current?.id === newHostPlayerId) {
        setMyPlayer((prev) => (prev ? { ...prev, isHost: true } : null));
        if (myPlayerRef.current) myPlayerRef.current.isHost = true;
      } else {
        setMyPlayer((prev) => (prev ? { ...prev, isHost: false } : null));
        if (myPlayerRef.current) myPlayerRef.current.isHost = false;
      }
    },
  } satisfies RealtimeCallbacks;
}
