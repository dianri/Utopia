import { useRef, useEffect } from 'react';
import { useGameRealtime } from '../useGameRealtime';
import { useHostElection } from '../useHostElection';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { SessionBootstrapApi } from './useSessionBootstrap';
import type { SafeZonesApi } from './useSafeZones';
import { createMonsterHandlers } from './realtime/monsterHandlers';
import { createPlayerHandlers } from './realtime/playerHandlers';
import { createWorldHandlers } from './realtime/worldHandlers';
import { createMatchHandlers } from './realtime/matchHandlers';
import { createPvPHandlers } from './realtime/pvpHandlers';

/** Canal Realtime de la sala y elección de anfitrión. */
export function useRealtimeSync(context: GameState & TacticalLogApi & PlayerPersistenceApi & SessionBootstrapApi & SafeZonesApi) {
  const {
    room, myPlayer, currentUserId, realtimeEpoch, realtimeRef, addLog, setPlayers, setMyPlayer,
    myPlayerRef, setRoom, isHostRef,
  } = context;

  // ==========================================
  // REALTIME SYNCHRONIZATION
  // ==========================================
  const realtime = useGameRealtime(
    room?.code ?? null,
    myPlayer?.id ?? null,
    currentUserId,
    {
      ...createMonsterHandlers(context),
      ...createPlayerHandlers(context),
      ...createWorldHandlers(context),
      ...createMatchHandlers(context),
      ...createPvPHandlers(context),
    },
    !!myPlayer?.isHost,
    room?.id ?? null,
    room?.status ?? null,
    realtimeEpoch
  );

  realtimeRef.current = realtime;

  const addLogRef = useRef(addLog);
  addLogRef.current = addLog;

  // Protocolo determinista de elección y failover de host vía Presence
  const { isElectedHost, electedHostId } = useHostElection({
    room,
    myPlayer,
    presenceState: realtime.presenceState,
    onHostClaimed: (newHostPlayerId, isMe) => {
      setPlayers((prev) =>
        prev.map((p) => ({
          ...p,
          isHost: p.id === newHostPlayerId,
        }))
      );
      if (isMe) {
        setMyPlayer((prev) => (prev ? { ...prev, isHost: true } : null));
        if (myPlayerRef.current) myPlayerRef.current.isHost = true;
        setRoom((prev) => (prev && myPlayer ? { ...prev, hostId: myPlayer.userId } : prev));
        addLog('👑 Has sido designado nuevo Anfitrión de la sala. Bucle de IA y monstruos activado.', 'info');
      } else {
        setMyPlayer((prev) => (prev ? { ...prev, isHost: false } : null));
        if (myPlayerRef.current) myPlayerRef.current.isHost = false;
      }
    },
    broadcastHostMigrated: realtime.broadcastHostMigrated,
  });

  const isHost = Boolean(
    isElectedHost ||
    (electedHostId && myPlayer && electedHostId === myPlayer.id) ||
    myPlayer?.isHost ||
    (room && myPlayer && room.hostId === myPlayer.userId)
  );
  isHostRef.current = isHost;

  // Solicitar sincronización de partida al conectarse al canal Realtime si la partida está en curso
  useEffect(() => {
    if (room?.status === 'playing' && !isHost && realtime.isConnected) {
      realtime.broadcastRequestStateSync();
    }
  }, [room?.status, isHost, realtime.isConnected]);

  return {
    realtime, addLogRef, isHost,
  };
}

export type RealtimeSyncApi = ReturnType<typeof useRealtimeSync>;
