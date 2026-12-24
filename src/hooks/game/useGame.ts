import { useGameState } from './useGameState';
import { usePlayerPersistence } from './usePlayerPersistence';
import { useSafeZones } from './useSafeZones';
import { useTacticalLog } from './useTacticalLog';
import { useMapTargets } from './useMapTargets';
import { useSessionBootstrap } from './useSessionBootstrap';
import { useRealtimeSync } from './useRealtimeSync';
import { useMovement } from './useMovement';
import { useDatabaseSync } from './useDatabaseSync';
import { useHostMonsters } from './useHostMonsters';
import { useMonsterCombat } from './useMonsterCombat';
import { usePvPDuel } from './usePvPDuel';
import { useHospital } from './useHospital';
import { useChestAccess } from './useChestAccess';
import { useChestProgress } from './useChestProgress';
import { useShelterHealing } from './useShelterHealing';
import { useAutoPickups } from './useAutoPickups';
import { usePetPowers } from './usePetPowers';
import { useRoleSkill } from './useRoleSkill';
import { useWorldSpawner } from './useWorldSpawner';
import { useRevive } from './useRevive';
import { useLeaveGame } from './useLeaveGame';
import { useInventory } from './useInventory';
import { useCreateRoom } from './useCreateRoom';
import { useJoinRoom } from './useJoinRoom';
import { useRematch } from './useRematch';
import { useMapActions } from './useMapActions';
import { useGameEvents } from './useGameEvents';

/**
 * Reúne la lógica de la partida. Cada hook recibe solo lo que usa de los anteriores.
 * El orden importa: React ejecuta los efectos en el orden en que se llaman los hooks.
 */
export function useGame() {
  const state = useGameState();
  const playerPersistence = usePlayerPersistence(state);
  const safeZones = useSafeZones(state);
  const tacticalLog = useTacticalLog(state);
  const mapTargets = useMapTargets({ ...state, ...tacticalLog, ...safeZones });
  const sessionBootstrap = useSessionBootstrap(state);
  const realtimeSync = useRealtimeSync({ ...state, ...tacticalLog, ...playerPersistence, ...sessionBootstrap, ...safeZones });
  const movement = useMovement({ ...state, ...safeZones, ...tacticalLog, ...realtimeSync, ...mapTargets, ...playerPersistence });
  useDatabaseSync({ ...state, ...playerPersistence, ...tacticalLog, ...sessionBootstrap });
  useHostMonsters({ ...state, ...playerPersistence, ...realtimeSync });
  const monsterCombat = useMonsterCombat({ ...state, ...realtimeSync, ...tacticalLog, ...movement });
  const pvpDuel = usePvPDuel({ ...state, ...tacticalLog, ...playerPersistence });
  const hospital = useHospital({ ...state, ...playerPersistence });
  const chestAccess = useChestAccess({ ...state, ...tacticalLog, ...safeZones, ...mapTargets });
  const chestProgress = useChestProgress({ ...state, ...tacticalLog });
  useShelterHealing({ ...state, ...safeZones, ...realtimeSync, ...playerPersistence, ...hospital });
  useAutoPickups({ ...state, ...playerPersistence, ...realtimeSync, ...tacticalLog });
  const petPowers = usePetPowers({ ...state, ...playerPersistence, ...tacticalLog, ...monsterCombat });
  const roleSkill = useRoleSkill({ ...state, ...realtimeSync, ...tacticalLog });
  useWorldSpawner({ ...state, ...realtimeSync, ...playerPersistence, ...tacticalLog });
  useRevive({ ...state, ...realtimeSync });
  const leaveGame = useLeaveGame({ ...state, ...realtimeSync });
  const inventory = useInventory({ ...state, ...tacticalLog, ...playerPersistence });
  const createRoom = useCreateRoom({ ...state, ...movement });
  const joinRoom = useJoinRoom({ ...state, ...tacticalLog, ...playerPersistence, ...safeZones, ...movement });
  const rematch = useRematch({ ...state, ...realtimeSync, ...createRoom, ...joinRoom });
  const mapActions = useMapActions({ ...state, ...tacticalLog, ...safeZones, ...realtimeSync, ...movement, ...monsterCombat });
  const gameEvents = useGameEvents({ ...state, ...safeZones, ...tacticalLog });

  return {
    ...state,
    ...playerPersistence,
    ...safeZones,
    ...tacticalLog,
    ...mapTargets,
    ...sessionBootstrap,
    ...realtimeSync,
    ...movement,
    ...monsterCombat,
    ...pvpDuel,
    ...hospital,
    ...chestAccess,
    ...chestProgress,
    ...petPowers,
    ...roleSkill,
    ...leaveGame,
    ...inventory,
    ...createRoom,
    ...joinRoom,
    ...rematch,
    ...mapActions,
    ...gameEvents,
  };
}

export type Game = ReturnType<typeof useGame>;
