import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase, supabaseSchema, ensureAnonymousAuth } from './lib/supabase';
import type {
  GameRoom,
  Player,
  Monster,
  SupplyCrate,
  CrateType,
  GhostPing,
  TacticalLogMessage,
  MovementMode,
  PlayerRole,
  PlayerSpeed,
  Coordinates,
  MapStructure,
  StructureType,
  Weapon,
  WeaponType,
  InventoryItem,
  DroppedItem,
  Pet,
  WildPet,
  PlayerStatus,
} from './types/game';
import { PLAYER_SPEED_MPS, DEFAULT_PLAYER_SPEED, isMonsterAlive } from './types/game';
import {
  DEFAULT_WEAPONS_BY_ROLE,
  WEAPON_REGISTRY,
  getMaxHpForRole,
  getModifiedWeaponStats,
  getReviveDistanceMeters,
  getReviveDurationSeconds,
  createInventoryItem,
  inventoryItemToWeapon,
  getDefaultInventoryForRole,
  getBestWeaponInInventory,
  WEAPON_TIER_CONFIG,
} from './services/combatEngine';
import {
  applyCratePickup,
  applyPetCratePickup,
  applyDroppedItemPickup,
} from './services/lootService';
import {
  getDistanceMeters,
  getRandomPointInCircle,
  getRandomSpawnPointInPlayArea,
  getBearing,
  getDestinationPoint,
} from './services/geoUtils';
import { generateMapStructures } from './services/mapStructures';
import {
  generateWildPets,
  generateSingleWildPet,
  createAirdropCrate,
  generateInitialCrates,
  createSequentialMonster,
  generateMonsterLootDrop,
  generateNextChestLocation,
  resolveNearestHospital,
  PET_ADOPTION_RADIUS_METERS,
  MAX_PETS_PER_PLAYER,
  MAX_UNCLAIMED_LOOT,
  MAX_UNCLAIMED_WILD_PETS,
  SHELTER_HEAL_PER_SECOND,
  WOUNDED_SURVIVAL_THRESHOLD,
} from './services/mapEntities';
import { soundEffects } from './services/soundEffects';
import { MonsterAIController } from './services/monsterAI';
import { useGameRealtime } from './hooks/useGameRealtime';
import { useGeolocation } from './hooks/useGeolocation';
import { useCombatLoop } from './hooks/useCombatLoop';
import { useHostElection } from './hooks/useHostElection';
import { useMonsterAI } from './hooks/useMonsterAI';
import { PVP_TRIGGER_RADIUS_METERS } from './hooks/usePvPCombat';

import { GameMap } from './components/LazyMap';
import { TacticalHeader } from './components/HUD/TacticalHeader';
import { WeaponWheel } from './components/HUD/WeaponWheel';
import { RoleSkillButton } from './components/HUD/RoleSkillButton';
import { ChestCountdown } from './components/HUD/ChestCountdown';
import { CombatLog } from './components/HUD/CombatLog';
import { GhostOverlay } from './components/HUD/GhostOverlay';
import { CriticallyWoundedOverlay } from './components/HUD/CriticallyWoundedOverlay';
import { IndoorStatusBanner } from './components/HUD/IndoorStatusBanner';
import { BackpackModal } from './components/HUD/BackpackModal';

import { CreateRoomModal } from './components/Lobby/CreateRoomModal';
import { JoinRoomModal } from './components/Lobby/JoinRoomModal';
import { WaitingRoom } from './components/Lobby/WaitingRoom';
import { GameExplorer, type ActiveGameItem } from './components/Lobby/GameExplorer';

import { VictoryModal } from './components/PostGame/VictoryModal';
import { DefeatModal } from './components/PostGame/DefeatModal';
import { LeaderboardModal } from './components/PostGame/LeaderboardModal';

import { CombatArena } from './components/Combat/CombatArena';
import { PvPArena } from './components/Combat/PvPArena';
import { HospitalModal } from './components/Hospital/HospitalModal';
import { ChestLockModal } from './components/Chest/ChestLockModal';

import { Play, Users, Footprints } from 'lucide-react';

export const savePlayerSessionSnapshot = (
  gameId: string,
  player: Player,
  playerSpeed?: PlayerSpeed
) => {
  try {
    let resolvedSpeed: PlayerSpeed = playerSpeed || DEFAULT_PLAYER_SPEED;
    if (!playerSpeed) {
      const prevRaw =
        sessionStorage.getItem(`utopia_player_session_${gameId}`) ||
        localStorage.getItem(`utopia_player_session_${gameId}`);
      if (prevRaw) {
        try {
          const parsed = JSON.parse(prevRaw);
          if (parsed.playerSpeed) {
            resolvedSpeed = parsed.playerSpeed;
          }
        } catch {}
      }
    }

    const snapshot = {
      id: player.id,
      userId: player.userId,
      gameId,
      nickname: player.nickname,
      role: player.role,
      lat: player.lat,
      lng: player.lng,
      hp: player.hp,
      maxHp: player.maxHp,
      status:
        player.status ||
        (player.hp <= 0 || player.isCriticallyWounded
          ? 'critically_wounded'
          : 'active'),
      isCriticallyWounded: !!(
        player.isCriticallyWounded ||
        player.status === 'critically_wounded' ||
        player.hp <= 0
      ),
      isAlive: player.isAlive,
      inventory: player.inventory,
      pets: player.pets,
      equippedWeapon: player.equippedWeapon,
      equippedItemId: player.equippedItemId || player.equippedWeapon?.id,
      playerSpeed: resolvedSpeed,
      updatedAt: Date.now(),
    };
    sessionStorage.setItem(`utopia_player_session_${gameId}`, JSON.stringify(snapshot));
    localStorage.setItem(`utopia_player_session_${gameId}`, JSON.stringify(snapshot));
  } catch (err) {
    console.warn('Error al guardar snapshot de sesión del jugador:', err);
  }
};

export const clearPlayerSessionSnapshot = (gameId: string) => {
  try {
    sessionStorage.removeItem(`utopia_player_session_${gameId}`);
    localStorage.removeItem(`utopia_player_session_${gameId}`);
  } catch {
    // Ignorar
  }
};

/**
 * Guarda las estadísticas personales de la partida terminada mediante la RPC
 * `record_match_stats` (la BD comprueba que perteneces a la partida y calcula la puntuación).
 * La fila puede no estar lista si otro jugador aún no ha cerrado la partida en la BD,
 * así que se reintenta unas veces.
 */
const recordMyMatchStats = async (gameId: string, player: Player, attempts = 4): Promise<void> => {
  for (let i = 0; i < attempts; i++) {
    const { error } = await (supabase.rpc as any)('record_match_stats', {
      p_game_id: gameId,
      p_damage_dealt: player.damageDealt || 0,
      p_revives_done: player.revivesDone || 0,
      p_crates_opened: player.cratesOpened || 0,
      p_monster_kills: player.monsterKills || 0,
      p_chests_opened: player.chests_opened ?? player.chestsOpened ?? 0,
    });
    if (!error) return;
    if (!String(error.message || '').includes('no ha terminado') || i === attempts - 1) {
      console.warn('No se pudieron guardar las estadísticas de la partida:', error);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
};

export const App: React.FC = () => {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myPlayer, setMyPlayer] = useState<Player | null>(null);

  // MONSTRUO Y ESTADO (SISTEMA SECUENCIAL)
  const [monster, setMonster] = useState<Monster>({
    id: 'monster_1',
    name: 'Rastreador Sombrío',
    type: 'stalker',
    lat: 0,
    lng: 0,
    hp: 1200,
    maxHp: 1200,
    state: 'patrol',
    targetPlayerId: null,
    speedMps: 2.8,
    isEnraged: false,
  });
  const [monsters, setMonsters] = useState<Monster[]>([
    {
      id: 'monster_1',
      name: 'Rastreador Sombrío',
      type: 'stalker',
      lat: 0,
      lng: 0,
      hp: 1200,
      maxHp: 1200,
      state: 'patrol',
      targetPlayerId: null,
      speedMps: 2.8,
      isEnraged: false,
    },
  ]);
  const monstersRef = useRef<Monster[]>(monsters);
  monstersRef.current = monsters;

  const [activeCombatMonsterId, setActiveCombatMonsterId] = useState<string | null>(null);
  const activeCombatMonsterIdRef = useRef<string | null>(null);
  activeCombatMonsterIdRef.current = activeCombatMonsterId;
  const monsterAIsRef = useRef<Map<string, MonsterAIController>>(new Map());

  const [crates, setCrates] = useState<SupplyCrate[]>([]);
  const [wildPets, setWildPets] = useState<WildPet[]>([]);
  const wildPetsRef = useRef<WildPet[]>([]);
  wildPetsRef.current = wildPets;
  const [droppedItems, setDroppedItems] = useState<DroppedItem[]>([]);
  const droppedItemsRef = useRef<DroppedItem[]>([]);
  droppedItemsRef.current = droppedItems;
  const [isBackpackOpen, setIsBackpackOpen] = useState<boolean>(false);
  const [ghostPings, setGhostPings] = useState<GhostPing[]>([]);
  const [combatLogs, setCombatLogs] = useState<TacticalLogMessage[]>([]);

  // RADAR Y HABILIDADES DE CLASE
  const [isRadarActive, setIsRadarActive] = useState<boolean>(false);
  const [radarCooldown, setRadarCooldown] = useState<number>(0);
  const [radarRemaining, setRadarRemaining] = useState<number>(0);
  const [isRoleSkillActive, setIsRoleSkillActive] = useState<boolean>(false);
  const [roleSkillCooldown, setRoleSkillCooldown] = useState<number>(0);
  const [roleSkillRemaining, setRoleSkillRemaining] = useState<number>(0);

  const isRoleSkillActiveRef = useRef<boolean>(false);
  isRoleSkillActiveRef.current = isRoleSkillActive;
  const lastMapAttackTimeRef = useRef<number>(0);
  const [isMapShooting, setIsMapShooting] = useState<boolean>(false);

  // COFRE Y EXTRACCIÓN (30s)
  const [chestCountdown, setChestCountdown] = useState<number>(30);
  const [chestHoldersCount, setChestHoldersCount] = useState<number>(0);

  // MODO ARENA DE COMBATE TÁCTICO Y HUIDA
  const [isCombatArenaOpen, setIsCombatArenaOpen] = useState<boolean>(false);
  const isCombatArenaOpenRef = useRef<boolean>(false);
  isCombatArenaOpenRef.current = isCombatArenaOpen;
  const [fleeImmunityUntil, setFleeImmunityUntil] = useState<number>(0);
  const fleeImmunityUntilRef = useRef<number>(0);
  fleeImmunityUntilRef.current = fleeImmunityUntil;

  // MODO DUELO PVP JUGADOR CONTRA JUGADOR (TIEMPO REAL)
  const [isPvPModalOpen, setIsPvPModalOpen] = useState<boolean>(false);
  const isPvPModalOpenRef = useRef<boolean>(false);
  isPvPModalOpenRef.current = isPvPModalOpen;

  const [pvpOpponentPlayerId, setPvpOpponentPlayerId] = useState<string | null>(null);
  const pvpOpponentPlayerIdRef = useRef<string | null>(null);
  pvpOpponentPlayerIdRef.current = pvpOpponentPlayerId;

  // RECONEXIÓN Y CONTROL DE TIEMPO REAL
  const [realtimeEpoch, setRealtimeEpoch] = useState<number>(Date.now());
  const [lastExternalMonsterTick, setLastExternalMonsterTick] = useState<number>(Date.now());

  const [pvpCombatId, setPvpCombatId] = useState<string | null>(null);
  const pvpCombatIdRef = useRef<string | null>(null);
  pvpCombatIdRef.current = pvpCombatId;

  const queuedMonsterRef = useRef<Monster | null>(null);
  const [queuedMonster, setQueuedMonster] = useState<Monster | null>(null);

  // MODAL TÁCTICO DEL HOSPITAL DE CAMPAÑA
  const [isHospitalModalOpen, setIsHospitalModalOpen] = useState<boolean>(false);
  const isHospitalModalOpenRef = useRef<boolean>(false);
  isHospitalModalOpenRef.current = isHospitalModalOpen;
  const lastShelterHealTickRef = useRef<number>(0);

  // COFRE MULTI-FASE COOPERATIVO (3 FASES, 2 PASOS C/U = 6 CERROJOS)
  const [currentChestIndex, setCurrentChestIndex] = useState<number>(1);
  const currentChestIndexRef = useRef<number>(1);
  currentChestIndexRef.current = currentChestIndex;

  const [chestPhase, setChestPhase] = useState<number>(1);
  const [chestStep, setChestStep] = useState<number>(0);
  const [isChestLockModalOpen, setIsChestLockModalOpen] = useState<boolean>(false);
  const [isChestInteractedGlobally, setIsChestInteractedGlobally] = useState<boolean>(false);

  const chestPhaseRef = useRef<number>(chestPhase);
  chestPhaseRef.current = chestPhase;
  const chestStepRef = useRef<number>(chestStep);
  chestStepRef.current = chestStep;
  const isChestLockModalOpenRef = useRef<boolean>(isChestLockModalOpen);
  isChestLockModalOpenRef.current = isChestLockModalOpen;
  const isChestInteractedGloballyRef = useRef<boolean>(isChestInteractedGlobally);
  isChestInteractedGloballyRef.current = isChestInteractedGlobally;
  const hasTriggeredChestOpenRef = useRef<boolean>(false);
  const [isChestTransitioning, setIsChestTransitioning] = useState<boolean>(false);
  const isChestTransitioningRef = useRef<boolean>(false);
  const chestTransitionCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDecryptedChestLocationRef = useRef<Coordinates | null>(null);

  // Reseteo y aislamiento estricto del progreso del cofre por partida (game.id)
  useEffect(() => {
    if (!room?.id) {
      setChestPhase(1);
      setChestStep(0);
      setIsChestLockModalOpen(false);
      setIsChestInteractedGlobally(false);
      hasTriggeredChestOpenRef.current = false;
      isChestTransitioningRef.current = false;
      setIsChestTransitioning(false);
      lastDecryptedChestLocationRef.current = null;
      if (chestTransitionCooldownTimerRef.current) {
        clearTimeout(chestTransitionCooldownTimerRef.current);
      }
      return;
    }

    const storageKey = `utopia_chest_progress_${room.id}`;
    let savedProgress: { phase: number; step: number } | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) savedProgress = JSON.parse(raw);
    } catch {
      // Ignorar error de parsing
    }

    // Inicializar fase y paso: prioridad a datos de la sala en DB, luego storage local de esa sala, o 1/0 por defecto
    const initialPhase = room.chestCurrentPhase ?? room.chestPhase ?? savedProgress?.phase ?? 1;
    const initialStep = room.chestUnlockedSteps ?? room.chestStep ?? savedProgress?.step ?? 0;

    setChestPhase(initialPhase);
    setChestStep(initialStep);
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);
  }, [room?.id]);

  // REANIMACIÓN
  const [revivingPlayerId, setRevivingPlayerId] = useState<string | null>(null);
  const [reviveProgress, setReviveProgress] = useState<number>(0);

  // MODALES
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [showJoinModal, setShowJoinModal] = useState<boolean>(false);
  const [joinModalInitialCode, setJoinModalInitialCode] = useState<string>('');
  const [targetPrivateGame, setTargetPrivateGame] = useState<{ id: string; code: string; name?: string } | null>(null);
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(false);
  const [stealthMode, setStealthMode] = useState<boolean>(soundEffects.isStealth());
  const [cancelledAlertMessage, setCancelledAlertMessage] = useState<string | null>(null);
  const [savedActiveRoomCode, setSavedActiveRoomCode] = useState<string | null>(() => {
    return localStorage.getItem('utopia_active_room');
  });

  const handleJoinRoomRef = useRef<((config: { code: string; nickname?: string; role?: PlayerRole }) => Promise<void>) | null>(null);
  const handleMapClickRef = useRef<((coords: Coordinates) => void) | null>(null);

  // REF DE LA IA DEL MONSTRUO (HOST)
  const monsterAIRef = useRef<MonsterAIController | null>(null);
  const monsterRef = useRef<Monster>(monster);
  monsterRef.current = monster;

  const playersRef = useRef<Player[]>(players);
  playersRef.current = players;

  const myPlayerRef = useRef<Player | null>(myPlayer);
  myPlayerRef.current = myPlayer;

  const roomRef = useRef<GameRoom | null>(room);
  roomRef.current = room;

  const cratesRef = useRef<SupplyCrate[]>(crates);
  cratesRef.current = crates;

  const chestCountdownRef = useRef<number>(chestCountdown);
  chestCountdownRef.current = chestCountdown;

  const chestHoldersCountRef = useRef<number>(chestHoldersCount);
  chestHoldersCountRef.current = chestHoldersCount;

  const lastPetCapacityWarningRef = useRef<number>(0);
  const isHostRef = useRef<boolean>(false);
  const droppedMonsterLootIdsRef = useRef<Set<string>>(new Set());
  const handleHostMonsterLootDropRef = useRef<((monster: Monster) => void) | null>(null);

  // ==========================================
  // PERSISTENCIA CONTINUA DE SESIÓN Y SUPABASE
  // ==========================================
  const lastDbSyncTimeRef = useRef<number>(0);
  const dbSyncTimeoutRef = useRef<any>(null);

  const syncPlayerToSupabase = useCallback(
    async (player: Player, immediate = false) => {
      if (!player || !player.id) return;

      const doSync = async (player: Player) => {
        try {
          const updatePayload: Record<string, any> = {
            lat: player.lat,
            lng: player.lng,
            hp: player.hp,
            is_alive: player.isAlive,
            inventory: player.inventory || [],
            pets: player.pets || [],
            status:
              player.status ||
              (player.hp <= 0 || player.isCriticallyWounded
                ? 'critically_wounded'
                : 'active'),
          };

          await (supabase.from('players') as any)
            .update(updatePayload)
            .eq('id', player.id);
        } catch (err) {
          console.warn('Error al sincronizar estado del jugador con Supabase:', err);
        }
      };

      if (immediate) {
        if (dbSyncTimeoutRef.current) {
          clearTimeout(dbSyncTimeoutRef.current);
          dbSyncTimeoutRef.current = null;
        }
        lastDbSyncTimeRef.current = Date.now();
        await doSync(player);
        return;
      }

      const now = Date.now();
      if (now - lastDbSyncTimeRef.current >= 2000) {
        lastDbSyncTimeRef.current = now;
        if (dbSyncTimeoutRef.current) {
          clearTimeout(dbSyncTimeoutRef.current);
          dbSyncTimeoutRef.current = null;
        }
        doSync(player);
      } else {
        if (!dbSyncTimeoutRef.current) {
          dbSyncTimeoutRef.current = setTimeout(() => {
            dbSyncTimeoutRef.current = null;
            lastDbSyncTimeRef.current = Date.now();
            // Estado actual, no el de cuando se programó: podría revivir a un jugador ya abatido
            if (myPlayerRef.current) {
              doSync(myPlayerRef.current);
            }
          }, 2000);
        }
      }
    },
    []
  );

  // Última derrota en duelo registrada en la base de datos que este cliente ya ha aplicado
  const lastPvPDownedAtRef = useRef<string | null>(null);

  // El jugador local cae en un duelo PvP: 0 HP, herido grave y guardado inmediato
  const markMyselfDowned = useCallback(() => {
    const me = myPlayerRef.current;
    if (!me) return;
    const downed = { hp: 0, isAlive: true, isCriticallyWounded: true, status: 'critically_wounded' as PlayerStatus };
    myPlayerRef.current = { ...me, ...downed };
    setMyPlayer((prev) => (prev ? { ...prev, ...downed } : null));
    setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, ...downed } : p)));
    syncPlayerToSupabase(myPlayerRef.current, true);
  }, [syncPlayerToSupabase]);

  const syncRoomEntitiesToSupabase = useCallback(
    async (
      roomId: string,
      entities: {
        crates?: SupplyCrate[];
        wildPets?: WildPet[];
        droppedItems?: DroppedItem[];
      }
    ) => {
      if (!roomId) return;
      try {
        const payload: Record<string, any> = {};
        if (entities.crates !== undefined) {
          const activeCrates = entities.crates.filter((c) => !c.opened);
          payload.active_crates = activeCrates;
          payload.active_loot = activeCrates;
        }
        if (entities.wildPets !== undefined) {
          payload.active_wild_pets = entities.wildPets;
        }
        if (entities.droppedItems !== undefined) {
          payload.active_dropped_items = entities.droppedItems;
        }

        await (supabase.from('games') as any).update(payload).eq('id', roomId);
      } catch (err) {
        console.warn('Error al sincronizar entidades de sala con Supabase:', err);
      }
    },
    []
  );

  // Guardar snapshot local inmediato ante cualquier cambio de estado del jugador
  useEffect(() => {
    if (myPlayer && room?.id) {
      savePlayerSessionSnapshot(room.id, myPlayer, room.playerSpeed);
    }
  }, [myPlayer, room?.id, room?.playerSpeed]);

  // Asegurar persistencia sincrónica ante cierre de pestaña o F5
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (myPlayerRef.current && roomRef.current?.id) {
        savePlayerSessionSnapshot(
          roomRef.current.id,
          myPlayerRef.current,
          roomRef.current.playerSpeed
        );
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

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

  // Logging táctico con descarte de duplicados y contador acumulativo
  const addLog = useCallback((text: string, type: TacticalLogMessage['type'] = 'info') => {
    setCombatLogs((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.text === text && last.type === type) {
        // Actualizar timestamp y contador acumulativo sin apilar avisos repetidos
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          timestamp: Date.now(),
          count: (last.count || 1) + 1,
        };
        return updated;
      }
      const newMsg: TacticalLogMessage = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        text,
        type,
        count: 1,
      };
      return [...prev.slice(-19), newMsg];
    });
  }, []);

  const handleDismissLog = useCallback((id: string) => {
    setCombatLogs((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const initiatePvPCombatWith = useCallback((target: Player) => {
    const me = myPlayerRef.current;
    if (!me || target.id === me.id) return;

    const combatId = [me.id, target.id].sort().join('_');
    setPvpCombatId(combatId);
    pvpCombatIdRef.current = combatId;
    setPvpOpponentPlayerId(target.id);
    pvpOpponentPlayerIdRef.current = target.id;
    setIsPvPModalOpen(true);
    isPvPModalOpenRef.current = true;

    // Expulsar de cualquier modal de desencriptación
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    realtimeRef.current.broadcastChestInteracting(false);

    if (typeof cancelMovementRef.current === 'function') {
      cancelMovementRef.current();
    }

    realtimeRef.current.broadcastPvPEncounter({
      combatId,
      player1Id: me.id,
      player2Id: target.id,
      attackerId: me.id,
      defenderId: target.id,
    });
    soundEffects.playAlarm();
    soundEffects.vibrate([100, 50, 150]);
    addLog(`¡Duelo PvP iniciado contra ${target.nickname}!`, 'combat');
  }, [addLog]);

  const handlePlayerMarkerClick = useCallback(
    (targetPlayerId: string) => {
      const me = myPlayerRef.current;
      if (!me || targetPlayerId === me.id) return;

      const target = playersRef.current.find((p) => p.id === targetPlayerId);
      if (!target) return;

      const allStructures = structuresRef.current;

      // 1. Validar que ninguno esté en zona segura ni caído
      const meInSafeZone = isPlayerInSafeZone(me, allStructures) || (me as any).in_safe_zone;
      const targetInSafeZone = isPlayerInSafeZone(target, allStructures) || (target as any).in_safe_zone;

      if (meInSafeZone || targetInSafeZone) {
        addLog('No se permite el combate en zona segura.', 'warning');
        soundEffects.playAlarm();
        return;
      }

      if (
        me.hp <= 0 ||
        me.status === 'critically_wounded' ||
        me.isCriticallyWounded ||
        target.hp <= 0 ||
        target.status === 'critically_wounded' ||
        target.isCriticallyWounded
      ) {
        addLog('El agente objetivo o tú estáis fuera de combate.', 'warning');
        return;
      }

      if (me.lat == null || me.lng == null || target.lat == null || target.lng == null) return;

      // 2. Comprobar distancia física (<= 28m para combate cuerpo a cuerpo / PvP)
      const dist = getDistanceMeters(
        { lat: me.lat, lng: me.lng },
        { lat: target.lat, lng: target.lng }
      );

      if (dist <= PVP_TRIGGER_RADIUS_METERS) {
        initiatePvPCombatWith(target);
      } else {
        // Si está lejos, trazar movimiento hacia el rival
        addLog(`Fijando objetivo táctico: ${target.nickname}. Desplazándose hacia su posición...`, 'info');
        if (handleMapClickRef.current) {
          handleMapClickRef.current({ lat: target.lat, lng: target.lng });
        }
      }
    },
    [isPlayerInSafeZone, addLog, initiatePvPCombatWith]
  );

  const handleMonsterMarkerClick = useCallback(
    (targetMonster: Monster) => {
      // 1. Obtener la entidad más reciente desde monstersRef para evitar stale closures
      const currentList =
        monstersRef.current && monstersRef.current.length > 0
          ? monstersRef.current
          : [monsterRef.current];
      const liveMonster = currentList.find((m) => m.id === targetMonster.id) || targetMonster;

      const isWounded =
        liveMonster.status === 'wounded' ||
        liveMonster.status === 'defeated' ||
        liveMonster.state === 'wounded' ||
        liveMonster.state === 'defeated' ||
        liveMonster.state === 'dead' ||
        liveMonster.hp <= 0;

      if (isWounded) {
        soundEffects.vibrate(20);
        addLog(`Monstruo ${liveMonster.name || 'objetivo'} neutralizado y herido de gravedad.`, 'info');
        return;
      }

      const player = myPlayerRef.current;
      if (
        !player ||
        !player.isAlive ||
        player.isCriticallyWounded ||
        player.status === 'critically_wounded' ||
        !!player.insideBuildingId
      ) {
        soundEffects.vibrate(20);
        addLog('No puedes atacar en tu estado actual.', 'warning');
        return;
      }

      // Validar si el jugador está en zona segura (Refugios u Hospital)
      const allStructures = structuresRef.current;
      if (isPlayerInSafeZone(player, allStructures) || (player as any).in_safe_zone) {
        soundEffects.vibrate(20);
        addLog('No puedes atacar mientras te encuentras dentro de una zona segura.', 'warning');
        return;
      }

      const center = roomRef.current
        ? { lat: roomRef.current.centerLat, lng: roomRef.current.centerLng }
        : { lat: 37.4018, lng: -2.1565 };
      const playerCoords: Coordinates = {
        lat: player.lat ?? center.lat,
        lng: player.lng ?? center.lng,
      };
      const monsterCoords: Coordinates = {
        lat: liveMonster.lat,
        lng: liveMonster.lng,
      };
      const dist = getDistanceMeters(playerCoords, monsterCoords);

      const equippedWeapon =
        player.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[player.role] || WEAPON_REGISTRY.combat_knife;
      const baseStats = getModifiedWeaponStats(equippedWeapon, player.role);
      const isMarksmanBoosted = isRoleSkillActiveRef.current && player.role === 'marksman';
      const rangeMeters = isMarksmanBoosted ? Math.round(baseStats.rangeMeters * 1.5) : baseStats.rangeMeters;
      const damage = isMarksmanBoosted ? Math.round(baseStats.damage * 1.25) : baseStats.damage;
      const isRangedWeapon = equippedWeapon.type !== 'melee';

      // 2. DISPARO CON ARMA A DISTANCIA DESDE EL MAPA EXTERIOR
      if (isRangedWeapon) {
        if (dist <= rangeMeters) {
          const now = Date.now();
          const fireRate = equippedWeapon.fireRateMs || 400;
          if (now - lastMapAttackTimeRef.current < fireRate) {
            return; // Respetar cadencia de fuego
          }
          lastMapAttackTimeRef.current = now;

          // Verificación de munición
          if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
            soundEffects.vibrate(25);
            addLog(`¡${equippedWeapon.name} sin munición! Cambiando a arma de emergencia.`, 'warning');
            const fallback = WEAPON_REGISTRY.baseball_bat;
            setMyPlayer((prev) => (prev ? { ...prev, equippedWeapon: fallback } : null));
            return;
          }

          // Consumo de munición
          if (equippedWeapon.ammo > 0) {
            const updatedWeapon = { ...equippedWeapon, ammo: Math.max(0, equippedWeapon.ammo - 1) };
            setMyPlayer((prev) => (prev ? { ...prev, equippedWeapon: updatedWeapon } : null));
          }

          // Efectos de sonido y vibración táctica
          soundEffects.playGunshot(equippedWeapon.type === 'melee' ? 'melee' : 'rifle');
          soundEffects.vibrate(35);
          setIsMapShooting(true);
          setTimeout(() => setIsMapShooting(false), 220);

          const newHp = Math.max(0, liveMonster.hp - damage);
          const isDefeated = newHp <= 0;
          const monsterId = liveMonster.id || 'monster_1';

          // Emitir evento de daño por Supabase Realtime con el ID dinámico de la entidad
          realtimeRef.current.broadcastMonsterDamaged(damage, newHp, monsterId);

          if (isDefeated) {
            realtimeRef.current.broadcastMonsterStatusUpdated(
              monsterId,
              'wounded',
              0,
              player.nickname || 'Cazador'
            );
            addLog(`¡${liveMonster.name || 'Monstruo'} abatido a distancia con ${equippedWeapon.name}!`, 'loot');
            setMyPlayer((prev) => (prev ? { ...prev, monsterKills: (prev.monsterKills || 0) + 1 } : null));
            if (activeCombatMonsterIdRef.current === monsterId) {
              setIsCombatArenaOpen(false);
            }
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          } else {
            addLog(
              `🎯 Impacto a distancia con ${equippedWeapon.name} (${Math.round(dist)}m): -${damage} HP (${liveMonster.name}: ${newHp}/${liveMonster.maxHp} HP)`,
              'combat'
            );
            // Actualizar objetivo activo solo si el monstruo sigue con vida
            setActiveCombatMonsterId(monsterId);
            activeCombatMonsterIdRef.current = monsterId;
          }

          const updatedMonsterData: Monster = {
            ...liveMonster,
            hp: newHp,
            ...(isDefeated
              ? {
                  status: 'wounded',
                  state: 'wounded',
                  defeatedAt: now,
                  defeatedBy: player.nickname || 'Cazador',
                  isGuardingChest: false,
                }
              : {}),
          };
          setMonster((prev) => {
            if (prev.id !== monsterId) return prev;
            return updatedMonsterData;
          });
          monsterRef.current = updatedMonsterData;

          setMonsters((prev) =>
            prev.map((m) =>
              (m.id || 'default') === monsterId
                ? {
                    ...m,
                    hp: newHp,
                    ...(isDefeated
                      ? {
                          status: 'wounded',
                          state: 'wounded',
                          defeatedAt: now,
                          defeatedBy: player.nickname || 'Cazador',
                          isGuardingChest: false,
                        }
                      : {}),
                  }
                : m
            )
          );

          // Aggro reactivo hacia el tirador
          const ai = monsterAIsRef.current.get(monsterId) || monsterAIRef.current;
          if (ai && !isDefeated) {
            ai.setAggroTarget(player.id);
          }
          return;
        } else {
          // Fuera de alcance
          soundEffects.vibrate(20);
          addLog(
            `Monstruo fuera de alcance (${Math.round(dist)}m / alcance del arma: ${rangeMeters}m). Acércate a tiro.`,
            'warning'
          );
          if (handleMapClickRef.current) {
            handleMapClickRef.current({ lat: liveMonster.lat, lng: liveMonster.lng });
          }
          return;
        }
      }

      // 3. APERTURA DE ARENA O COMBATE CUERPO A CUERPO COMO RESPALDO
      if (dist <= 5) {
        setActiveCombatMonsterId(liveMonster.id || null);
        activeCombatMonsterIdRef.current = liveMonster.id || null;
        setMonster(liveMonster);
        monsterRef.current = liveMonster;
        setIsCombatArenaOpen(true);
        if (typeof cancelMovementRef.current === 'function') {
          cancelMovementRef.current();
        }
        addLog(`Iniciando combate cuerpo a cuerpo con ${liveMonster.name || 'la criatura'}...`, 'combat');
        return;
      }

      addLog(
        `Avanzando hacia ${liveMonster.name || 'el objetivo'} para combate cuerpo a cuerpo (${Math.round(dist)}m)...`,
        'info'
      );
      if (handleMapClickRef.current) {
        handleMapClickRef.current({ lat: liveMonster.lat, lng: liveMonster.lng });
      }
    },
    [isPlayerInSafeZone, addLog]
  );

  // 1. INICIALIZAR SESIÓN ANÓNIMA, VERIFICAR SESIÓN ACTIVA Y DETECTAR URL PARAM ?room=CODE
  useEffect(() => {
    // Limpieza oportunista de partidas inactivas en segundo plano al cargar el lobby principal
    const runStaleCleanup = async () => {
      const { error } = await (supabase.rpc as any)('cleanup_stale_games');
      if (error) {
        console.warn('No se pudo ejecutar cleanup_stale_games:', error);
      }
    };
    runStaleCleanup();

    ensureAnonymousAuth().then(async (uid) => {
      setCurrentUserId(uid);

      // Comprobar si existe una sala activa guardada en localStorage
      const activeCode = localStorage.getItem('utopia_active_room');
      if (activeCode) {
        try {
          const { data: activeGame } = await (supabase
            .from('games') as any)
            .select('id, code, status, ended_at')
            .eq('code', activeCode.toUpperCase())
            .in('status', ['lobby', 'playing'])
            .is('ended_at', null)
            .maybeSingle();

          if (activeGame && !activeGame.ended_at && (activeGame.status === 'playing' || activeGame.status === 'lobby')) {
            const { data: existingPlayer } = await (supabase
              .from('players') as any)
              .select('id')
              .eq('game_id', activeGame.id)
              .eq('user_id', uid)
              .maybeSingle();

            if (existingPlayer) {
              setSavedActiveRoomCode(activeGame.code);
            } else {
              localStorage.removeItem('utopia_active_room');
              if (activeGame.id) clearPlayerSessionSnapshot(activeGame.id);
              setSavedActiveRoomCode(null);
            }
          } else {
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
          }
        } catch (err) {
          console.warn('Error al verificar sesión activa previa:', err);
        }
      }

      // Comprobar parámetro ?room=CODE en la URL
      const params = new URLSearchParams(window.location.search);
      const roomCodeParam = params.get('room');
      if (roomCodeParam) {
        const codeUpper = roomCodeParam.toUpperCase();
        try {
          const { data: urlGame } = await (supabase
            .from('games') as any)
            .select('id, code, status, ended_at')
            .eq('code', codeUpper)
            .in('status', ['lobby', 'playing'])
            .is('ended_at', null)
            .maybeSingle();

          if (urlGame && !urlGame.ended_at && (urlGame.status === 'playing' || urlGame.status === 'lobby')) {
            const { data: existingPlayer } = await (supabase
              .from('players') as any)
              .select('id')
              .eq('game_id', urlGame.id)
              .eq('user_id', uid)
              .maybeSingle();

            if (existingPlayer && handleJoinRoomRef.current) {
              // Reconexión automática directa si ya es participante registrado
              handleJoinRoomRef.current({ code: codeUpper });
              return;
            }
          } else {
            // La partida ya concluyó o no existe, limpiar parámetro de URL
            window.history.replaceState({}, '', window.location.pathname);
          }
        } catch {
          // continuar a abrir el modal
        }
        setJoinModalInitialCode(codeUpper);
        setShowJoinModal(true);
      }
    });
  }, []);

  // Reacción ante cancelación remota de la partida por el anfitrión
  const handleRemoteGameCancelled = useCallback((reason: string = 'Misión abortada por el anfitrión') => {
    soundEffects.playAlarm();
    setCancelledAlertMessage(reason);
    monsterAIRef.current = null;
    soundEffects.stopAll();
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);

    setTimeout(() => {
      setRoom(null);
      setMyPlayer(null);
      setPlayers([]);
      setCrates([]);
      setCancelledAlertMessage(null);
    }, 2000);
  }, []);

  // ==========================================
  // REALTIME SYNCHRONIZATION
  // ==========================================
  const realtime = useGameRealtime(
    room?.code ?? null,
    myPlayer?.id ?? null,
    currentUserId,
    {
      onMonsterUpdate: (updatedMonster) => {
        setLastExternalMonsterTick(Date.now());
        setMonster(updatedMonster);
        setMonsters((prev) => {
          const idx = prev.findIndex((m) => (m.id || 'default') === (updatedMonster.id || 'default'));
          if (idx !== -1) {
            const next = [...prev];
            next[idx] = updatedMonster;
            return next;
          }
          return [updatedMonster];
        });
      },
      onMonstersUpdate: (updatedMonsters) => {
        setLastExternalMonsterTick(Date.now());

        // Detección de reanimación para feedback sensorial y auditivo en clientes remotos
        const prevMonsters = monstersRef.current;
        const justRevivedMonster = updatedMonsters.find((m) => {
          const prev = prevMonsters.find((p) => p.id === m.id);
          const wasWounded = prev && (prev.hp <= 0 || prev.status === 'wounded' || prev.status === 'defeated');
          const isNowAlive = m.hp > 0 && m.status !== 'wounded' && m.status !== 'defeated';
          return wasWounded && isNowAlive;
        });

        if (justRevivedMonster) {
          soundEffects.playMonsterRoar();
          addLog(
            `¡ALERTA TÁCTICA! ${justRevivedMonster.name || 'El monstruo'} se ha reanimado completamente con salud al 100%. ¡Reanudando hostilidad!`,
            'warning'
          );
        }

        setMonsters(updatedMonsters);
        if (activeCombatMonsterIdRef.current) {
          const duelMonster = updatedMonsters.find((m) => m.id === activeCombatMonsterIdRef.current);
          if (duelMonster) setMonster(duelMonster);
        } else if (updatedMonsters.length > 0) {
          const livingMonster = updatedMonsters.find(
            (m) =>
              m.hp > 0 &&
              m.status !== 'wounded' &&
              m.status !== 'defeated' &&
              m.state !== 'dead' &&
              m.state !== 'defeated' &&
              m.state !== 'wounded'
          );
          if (livingMonster) {
            setMonster(livingMonster);
          } else {
            setMonster(updatedMonsters[updatedMonsters.length - 1]);
          }
        }
      },
      onMonsterStatusUpdated: ({ monsterId, status, hp, defeatedBy }) => {
        if (!monsterId) return;
        const isWounded = status === 'wounded' || status === 'defeated' || hp <= 0;
        setMonsters((prev) =>
          prev.map((m) => {
            if (m.id === monsterId) {
              return {
                ...m,
                status: status as any,
                state: (isWounded ? 'wounded' : 'patrol') as any,
                hp,
                defeatedAt: isWounded ? (m.defeatedAt || Date.now()) : undefined,
                defeatedBy: isWounded ? (defeatedBy || m.defeatedBy) : undefined,
                isGuardingChest: !isWounded,
              };
            }
            return m;
          })
        );
        setMonster((prev) => {
          if (prev.id === monsterId) {
            return {
              ...prev,
              status: status as any,
              state: (isWounded ? 'wounded' : 'patrol') as any,
              hp,
              defeatedAt: isWounded ? (prev.defeatedAt || Date.now()) : undefined,
              defeatedBy: isWounded ? (defeatedBy || prev.defeatedBy) : undefined,
              isGuardingChest: !isWounded,
            };
          }
          return prev;
        });
        if (isWounded) {
          addLog(`¡Monstruo neutralizado! Yace herido en el terreno.${defeatedBy ? ` Abatido por ${defeatedBy}.` : ''}`, 'loot');
          if (activeCombatMonsterIdRef.current === monsterId) {
            setIsCombatArenaOpen(false);
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          }
          // Disparador soberano de botín táctico en el Host
          if (isHostRef.current) {
            const currentList = monstersRef.current && monstersRef.current.length > 0 ? monstersRef.current : [monsterRef.current];
            const liveM = currentList.find((m) => m.id === monsterId) || monsterRef.current;
            handleHostMonsterLootDropRef.current?.(liveM);
          }
        } else {
          soundEffects.playMonsterRoar();
          addLog(`¡El monstruo se ha reanimado completamente con salud al 100%! Reanudando hostilidad.`, 'warning');
          droppedMonsterLootIdsRef.current.delete(monsterId);
        }
      },
      onChestTransition: (payload) => {
        if (typeof payload.currentChestIndex === 'number') {
          // Activar período de gracia/enfriamiento de 5 segundos para que no se reabra en la posición anterior
          isChestTransitioningRef.current = true;
          setIsChestTransitioning(true);
          hasTriggeredChestOpenRef.current = true;
          if (chestTransitionCooldownTimerRef.current) {
            clearTimeout(chestTransitionCooldownTimerRef.current);
          }
          chestTransitionCooldownTimerRef.current = setTimeout(() => {
            isChestTransitioningRef.current = false;
            setIsChestTransitioning(false);
            hasTriggeredChestOpenRef.current = false;
          }, 5000);

          // Registrar coordenadas del cofre previo para obligar a alejarse > 25m
          const prevLat =
            roomRef.current?.treasureLat ??
            (roomRef.current as any)?.treasure_lat ??
            (roomRef.current as any)?.settings?.treasure_lat;
          const prevLng =
            roomRef.current?.treasureLng ??
            (roomRef.current as any)?.treasure_lng ??
            (roomRef.current as any)?.settings?.treasure_lng;
          if (prevLat && prevLng) {
            lastDecryptedChestLocationRef.current = { lat: prevLat, lng: prevLng };
          }

          setCurrentChestIndex(payload.currentChestIndex);
          currentChestIndexRef.current = payload.currentChestIndex;

          const updatedRoomState = roomRef.current
            ? {
                ...roomRef.current,
                currentChestIndex: payload.currentChestIndex,
                current_chest_index: payload.currentChestIndex,
                treasureLat: payload.treasureLat,
                treasureLng: payload.treasureLng,
                treasure_lat: payload.treasureLat,
                treasure_lng: payload.treasureLng,
                chestPhase: 1,
                chestStep: 0,
                chestUnlockedSteps: 0,
                chestCurrentPhase: 1,
                chestProgressPct: 0,
                settings: {
                  ...((roomRef.current as any).settings || {}),
                  treasure_lat: payload.treasureLat,
                  treasure_lng: payload.treasureLng,
                  current_chest_index: payload.currentChestIndex,
                },
              }
            : null;

          if (updatedRoomState) {
            roomRef.current = updatedRoomState;
            setRoom(updatedRoomState);
          } else {
            setRoom((prev) =>
              prev
                ? {
                    ...prev,
                    currentChestIndex: payload.currentChestIndex,
                    current_chest_index: payload.currentChestIndex,
                    treasureLat: payload.treasureLat,
                    treasureLng: payload.treasureLng,
                    treasure_lat: payload.treasureLat,
                    treasure_lng: payload.treasureLng,
                    chestPhase: 1,
                    chestStep: 0,
                    chestUnlockedSteps: 0,
                    chestCurrentPhase: 1,
                    chestProgressPct: 0,
                    settings: {
                      ...((prev as any).settings || {}),
                      treasure_lat: payload.treasureLat,
                      treasure_lng: payload.treasureLng,
                      current_chest_index: payload.currentChestIndex,
                    },
                  }
                : null
            );
          }
          setChestPhase(1);
          setChestStep(0);
          chestPhaseRef.current = 1;
          chestStepRef.current = 0;
          setIsChestLockModalOpen(false);
          isChestLockModalOpenRef.current = false;
          setIsChestInteractedGlobally(false);
        }
        if (payload.monsters && payload.monsters.length > 0) {
          setMonsters(payload.monsters);
          monstersRef.current = payload.monsters;
        } else if (payload.newMonster) {
          setMonsters((prev) => {
            const exists = prev.some((m) => m.id === payload.newMonster!.id);
            const nextList = exists
              ? prev.map((m) => (m.id === payload.newMonster!.id ? payload.newMonster! : m))
              : [...prev, payload.newMonster!];
            monstersRef.current = nextList;
            return nextList;
          });
        }
        if (payload.newMonster) {
          setMonster(payload.newMonster);
          monsterRef.current = payload.newMonster;
          activeCombatMonsterIdRef.current = payload.newMonster.id || null;
        }
        soundEffects.playMonsterRoar();
        addLog(
          `¡Cofre [${payload.currentChestIndex}/3] activo! Ha emergido un nuevo monstruo acechando en el terreno.`,
          'loot'
        );
      },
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
      onMonsterDamaged: ({ damage, fromPlayerId, currentHp, monsterId }) => {
        if (!monsterId) return;
        const isDefeated = currentHp <= 0;
        setMonsters((prev) =>
          prev.map((m) => {
            if (m.id === monsterId) {
              return {
                ...m,
                hp: currentHp,
                ...(isDefeated
                  ? {
                      status: 'wounded',
                      state: 'wounded',
                      defeatedAt: Date.now(),
                      isGuardingChest: false,
                    }
                  : {}),
              };
            }
            return m;
          })
        );
        if (monsterId === activeCombatMonsterIdRef.current || monsterId === monsterRef.current.id) {
          setMonster((prev) => {
            if (prev.id !== monsterId) return prev;
            return {
              ...prev,
              hp: currentHp,
              ...(isDefeated
                ? {
                    status: 'wounded',
                    state: 'wounded',
                    defeatedAt: Date.now(),
                    isGuardingChest: false,
                  }
                : {}),
            };
          });
        }
        if (currentHp <= 0) {
          addLog('¡Monstruo abatido en combate! La criatura yace herida en el terreno.', 'loot');
          if (fromPlayerId && fromPlayerId === myPlayerRef.current?.id) {
            setMyPlayer((prev) => (prev ? { ...prev, monsterKills: prev.monsterKills + 1 } : null));
          }
          if (activeCombatMonsterIdRef.current === monsterId) {
            setIsCombatArenaOpen(false);
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          }
        }
        if (fromPlayerId) {
          const targetMonsterAI = monsterId ? monsterAIsRef.current.get(monsterId) : monsterAIRef.current;
          if (targetMonsterAI) {
            targetMonsterAI.setAggroTarget(fromPlayerId);
          }
        }
        setPlayers((prev) =>
          prev.map((p) =>
            p.id === fromPlayerId
              ? { ...p, damageDealt: p.damageDealt + damage }
              : p
          )
        );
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
      onCrateLooted: ({ crateId, playerNickname, weaponName }) => {
        setCrates((prev) => {
          const updated = prev.filter((c) => c.id !== crateId);
          if (roomRef.current?.id && myPlayerRef.current?.isHost) {
            syncRoomEntitiesToSupabase(roomRef.current.id, { crates: updated });
          }
          return updated;
        });
        addLog(`${playerNickname} saqueó un airdrop: ${weaponName}`, 'loot');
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
      onChestCountdown: ({ secondsRemaining, holdersCount }) => {
        setChestCountdown(secondsRemaining);
        setChestHoldersCount(holdersCount);
      },
      onChestProgress: ({ phase, step, updatedByNickname }) => {
        setChestPhase(phase);
        setChestStep(step);
        if (room?.id) {
          try {
            localStorage.setItem(`utopia_chest_progress_${room.id}`, JSON.stringify({ phase, step }));
          } catch {
            // Ignorar error de storage
          }
        }
        if (updatedByNickname) {
          addLog(`¡${updatedByNickname} superó un cerrojo del cofre! (Fase ${phase}, Cerrojo ${step + 1}/2)`, 'loot');
        }
      },
      onChestInteracting: ({ isInteracting }) => {
        setIsChestInteractedGlobally(isInteracting);
        if (isInteracting) {
          addLog('¡Alerta de escuadra! Un compañero está manipulando el cofre. ¡El monstruo defenderá el tesoro!', 'warning');
        }
      },
      onItemDropped: (dropped) => {
        setDroppedItems((prev) => [...prev.filter((d) => d.id !== dropped.id), dropped]);
        soundEffects.playCrateLoot();
        addLog(`Objeto en el terreno: ${dropped.item.name} (T${dropped.item.tier}) soltado por ${dropped.droppedBy || 'un aliado'}.`, 'loot');
      },
      onItemPicked: ({ droppedItemId, playerId }) => {
        setDroppedItems((prev) => {
          const updated = prev.filter((d) => d.id !== droppedItemId);
          if (roomRef.current?.id && myPlayerRef.current?.isHost) {
            syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
          }
          return updated;
        });
        const picker = playersRef.current.find((p) => p.id === playerId);
        if (picker && picker.id !== myPlayerRef.current?.id) {
          addLog(`${picker.nickname} recogió un objeto del terreno.`, 'info');
        }
      },
      onPetAdopted: ({ wildPetId, playerId, playerNickname, pet }) => {
        setWildPets((prev) => prev.filter((wp) => wp.id !== wildPetId));
        if (playerId !== myPlayerRef.current?.id) {
          addLog(`🐾 ${playerNickname} ha adoptado a ${pet.name}!`, 'info');
          setPlayers((prev) =>
            prev.map((p) => {
              if (p.id === playerId) {
                const existingPets = p.pets || [];
                return {
                  ...p,
                  pets: [...existingPets.filter((ep) => ep.id !== pet.id), pet],
                };
              }
              return p;
            })
          );
        }
      },
      onEntitySpawned: ({ type, entity }) => {
        console.log(`📦 [App] Nueva entidad recibida en tiempo real [${type}]:`, entity);
        if (!entity || !entity.id) return;
        if (type === 'crate') {
          setCrates((prev) => {
            if (prev.some((c) => c.id === entity.id)) return prev;
            return [...prev, entity];
          });
          soundEffects.playCrateLoot();
          addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
        } else if (type === 'pet') {
          setWildPets((prev) => {
            if (prev.some((p) => p.id === entity.id)) return prev;
            return [...prev, entity];
          });
          addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${entity.pet?.name || 'Mascota silvestre'}`, 'info');
        } else if (type === 'dropped_item') {
          setDroppedItems((prev) => {
            if (prev.some((i) => i.id === entity.id)) return prev;
            return [...prev, entity];
          });
        }
      },
      onEntityCollected: ({ type, entityId }) => {
        console.log(`🗑️ [App] Entidad retirada/recogida en tiempo real [${type}]:`, entityId);
        if (!entityId) return;
        if (type === 'crate') {
          setCrates((prev) => prev.filter((c) => c.id !== entityId));
        } else if (type === 'pet') {
          setWildPets((prev) => prev.filter((p) => p.id !== entityId));
        } else if (type === 'dropped_item') {
          setDroppedItems((prev) => prev.filter((i) => i.id !== entityId));
        }
      },
      onNewAirdrop: ({ crate }) => {
        if (!crate || !crate.id) return;
        setCrates((prev) => {
          if (prev.some((c) => c.id === crate.id)) return prev;
          return [...prev, crate];
        });
        soundEffects.playCrateLoot();
        addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
      },
      onNewWildPet: ({ wildPet }) => {
        if (!wildPet || !wildPet.id) return;
        setWildPets((prev) => {
          if (prev.some((p) => p.id === wildPet.id)) return prev;
          return [...prev, wildPet];
        });
        addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${wildPet.pet?.name || 'Mascota silvestre'}`, 'info');
      },
      onRequestStateSync: () => {
        // Si somos el Host, transmitimos el estado actual del juego al jugador recién incorporado
        if (myPlayerRef.current?.isHost) {
          realtime.broadcastFullStateSync({
            monster: monsterRef.current,
            monsters: monstersRef.current,
            crates: cratesRef.current,
            chestCountdown: chestCountdownRef.current,
            holdersCount: chestHoldersCountRef.current,
            chestPhase: chestPhaseRef.current,
            chestStep: chestStepRef.current,
            currentChestIndex: currentChestIndexRef.current,
            treasureLat: roomRef.current?.treasureLat,
            treasureLng: roomRef.current?.treasureLng,
            droppedItems: droppedItemsRef.current,
            wildPets: wildPetsRef.current,
            playerSpeed: roomRef.current?.playerSpeed,
          });
        }
      },
      onFullStateSync: (payload) => {
        // Jugador que se une en partida empezada recibe el estado completo del juego
        if (!myPlayerRef.current?.isHost) {
          if (payload.playerSpeed) {
            setRoom((prev) => (prev ? { ...prev, playerSpeed: payload.playerSpeed } : null));
          }
          if (payload.monster) {
            setMonster(payload.monster);
          }
          if (payload.monsters && payload.monsters.length > 0) {
            setMonsters(payload.monsters);
          }
          if (payload.currentChestIndex) {
            setCurrentChestIndex(payload.currentChestIndex);
            currentChestIndexRef.current = payload.currentChestIndex;
            setRoom((prev) =>
              prev
                ? {
                    ...prev,
                    currentChestIndex: payload.currentChestIndex,
                    ...(payload.treasureLat && payload.treasureLng
                      ? { treasureLat: payload.treasureLat, treasureLng: payload.treasureLng }
                      : {}),
                  }
                : null
            );
          }
          if (payload.crates) {
            setCrates(payload.crates.filter((c: SupplyCrate) => !c.opened));
          }
          if (payload.droppedItems) {
            setDroppedItems(payload.droppedItems);
          }
          if (payload.wildPets) {
            setWildPets(payload.wildPets);
          }
          if (typeof payload.chestCountdown === 'number') {
            setChestCountdown(payload.chestCountdown);
          }
          if (typeof payload.holdersCount === 'number') {
            setChestHoldersCount(payload.holdersCount);
          }
          if (typeof payload.chestPhase === 'number') {
            setChestPhase(payload.chestPhase);
          }
          if (typeof payload.chestStep === 'number') {
            setChestStep(payload.chestStep);
          }
          if (room?.id && typeof payload.chestPhase === 'number' && typeof payload.chestStep === 'number') {
            try {
              localStorage.setItem(
                `utopia_chest_progress_${room.id}`,
                JSON.stringify({ phase: payload.chestPhase, step: payload.chestStep })
              );
            } catch {
              // Ignorar error de storage
            }
          }
        }
      },
      onGameCancelled: (payload) => {
        handleRemoteGameCancelled(payload?.reason || 'Misión abortada por el anfitrión');
      },
      onGameVictory: ({ unlockedBy }) => {
        setChestPhase(3);
        setChestStep(2);
        chestPhaseRef.current = 3;
        chestStepRef.current = 2;
        setIsChestLockModalOpen(false);
        isChestLockModalOpenRef.current = false;
        setIsChestInteractedGlobally(false);
        if (room?.id) {
          try {
            localStorage.removeItem(`utopia_chest_progress_${room.id}`);
            clearPlayerSessionSnapshot(room.id);
          } catch {
            // Ignorar
          }

          // Persistencia autoritativa en DB para sellar la sala desde cualquier peer conectado
          (async () => {
            try {
              const { error: rpcErr } = await (supabase.rpc as any)('finish_game_victory', {
                p_game_id: room.id,
                p_winner_nickname: unlockedBy || 'Escuadra',
              });
              if (rpcErr) {
                // El estado de la partida solo se cambia mediante RPC (RLS por columnas).
                console.warn('onGameVictory finish_game_victory falló:', rpcErr);
              }
              if (myPlayerRef.current) {
                await recordMyMatchStats(room.id, myPlayerRef.current);
              }
            } catch (err) {
              console.warn('Error al persistir victoria desde onGameVictory:', err);
            }
          })();
        }
        localStorage.removeItem('utopia_active_room');
        setSavedActiveRoomCode(null);
        setRoom((prev) => (prev ? { ...prev, status: 'victory', winner: unlockedBy || prev.winner, endedAt: new Date().toISOString() } : null));
        addLog(`¡${unlockedBy || 'La escuadra'} ha desbloqueado el sexto cerrojo! ¡TESORO ASEGURADO!`, 'victory');
        soundEffects.playVictoryFanfare();
      },
      onPvPEncounter: ({ combatId, player1Id, player2Id, attackerId, defenderId }: any) => {
        const me = myPlayerRef.current;
        if (!me) return;
        const p1 = player1Id || attackerId;
        const p2 = player2Id || defenderId;
        if (p1 === me.id || p2 === me.id) {
          const oppId = p1 === me.id ? p2 : p1;
          const allStructures = structuresRef.current;
          if (isPlayerInSafeZone(me, allStructures)) return; // Protección estricta en zonas seguras

          // 1. Expulsar de inmediato de la pantalla de desencriptación
          setIsChestLockModalOpen(false);
          isChestLockModalOpenRef.current = false;
          realtimeRef.current.broadcastChestInteracting(false);

          // 2. Detener cualquier desplazamiento residual
          if (typeof cancelMovementRef.current === 'function') {
            cancelMovementRef.current();
          }

          // 3. Abrir la arena de combate PvP fijando al rival
          setPvpCombatId(combatId);
          pvpCombatIdRef.current = combatId;
          setPvpOpponentPlayerId(oppId);
          pvpOpponentPlayerIdRef.current = oppId;
          setIsPvPModalOpen(true);
          isPvPModalOpenRef.current = true;

          // 4. Feedback sonoro y táctico de interrupción
          soundEffects.playAlarm();
          soundEffects.vibrate([100, 50, 150]);

          const opp = playersRef.current.find((p) => p.id === oppId);
          addLog(`¡EMBOSCADA! Duelo PvP iniciado por ${opp?.nickname || 'un agente rival'}. ¡Descifrado interrumpido!`, 'combat');
        }
      },
      onPvPEncounterEnd: ({ combatId }) => {
        if (pvpCombatIdRef.current === combatId) {
          setIsPvPModalOpen(false);
          isPvPModalOpenRef.current = false;
          setPvpCombatId(null);
          pvpCombatIdRef.current = null;
          setPvpOpponentPlayerId(null);
          pvpOpponentPlayerIdRef.current = null;
        }
      },
      onPvPPlayerDefeated: ({ winnerId, loserId }: any) => {
        // Actualizar el estado local de los jugadores al instante
        setPlayers((prev) =>
          prev.map((p) =>
            p.id === loserId
              ? { ...p, hp: 0, isCriticallyWounded: true, status: 'critically_wounded' }
              : p
          )
        );

        if (myPlayerRef.current?.id === loserId) {
          markMyselfDowned();
          // Si el canal del duelo falló, la arena seguiría abierta contra un duelo ya perdido
          if (pvpOpponentPlayerIdRef.current === winnerId) {
            setIsPvPModalOpen(false);
            isPvPModalOpenRef.current = false;
            setPvpCombatId(null);
            pvpCombatIdRef.current = null;
            setPvpOpponentPlayerId(null);
            pvpOpponentPlayerIdRef.current = null;
          }
        }

        // Si el usuario local estaba combatiendo contra este rival, cerrar la arena y declarar victoria de duelo
        if (myPlayerRef.current?.id === winnerId && pvpOpponentPlayerIdRef.current === loserId) {
          setIsPvPModalOpen(false);
          isPvPModalOpenRef.current = false;
          setPvpCombatId(null);
          pvpCombatIdRef.current = null;
          setPvpOpponentPlayerId(null);
          pvpOpponentPlayerIdRef.current = null;
          soundEffects.playVictoryFanfare();
          addLog('¡ENEMIGO NEUTRALIZADO! El agente rival ha caído en combate.', 'combat');
        }
      },
      onChestClaimed: ({ playerId, playerNickname, chestIndex }) => {
        setPlayers((prev) =>
          prev.map((p) =>
            p.id === playerId
              ? {
                  ...p,
                  chests_opened: (p.chests_opened || p.chestsOpened || 0) + 1,
                  chestsOpened: (p.chests_opened || p.chestsOpened || 0) + 1,
                }
              : p
          )
        );
        addLog(`¡${playerNickname} ha abierto y conquistado el Cofre [${chestIndex}/3]!`, 'loot');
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
      onMonsterAIHeartbeat: () => {
        setLastExternalMonsterTick(Date.now());
      },
    },
    !!myPlayer?.isHost,
    room?.id ?? null,
    room?.status ?? null,
    realtimeEpoch
  );

  const realtimeRef = useRef(realtime);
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

  // ==========================================
  // GEOLOCALIZACIÓN Y MOVIMIENTO (GPS O MANUAL)
  // ==========================================
  const lastMoveBroadcastTimeRef = useRef<number>(0);
  const cancelMovementRef = useRef<() => void>(() => {});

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
            const playerMaxHp = myPlayerRef.current.maxHp || (myPlayerRef.current.role === 'tank' ? 450 : 300);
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
        const playerMaxHp = myPlayerRef.current.maxHp || (myPlayerRef.current.role === 'tank' ? 450 : 300);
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

      // Detección y apertura inmediata del cofre por proximidad táctica (<= 15m)
      const CHEST_TRIGGER_RADIUS = 15;
      const currentRoom = roomRef.current;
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

      const isAliveAndActive =
        myPlayerRef.current.isAlive &&
        !myPlayerRef.current.isCriticallyWounded &&
        myPlayerRef.current.status !== 'critically_wounded';

      if (
        targetChestLat != null &&
        targetChestLng != null &&
        targetChestLat !== 0 &&
        targetChestLng !== 0 &&
        currentRoom?.status === 'playing' &&
        isAliveAndActive
      ) {
        // Enfriamiento de transición de cofres o barrera de salida física del cofre previo (> 25m)
        if (isChestTransitioningRef.current || isChestTransitioning) {
          return;
        }
        if (lastDecryptedChestLocationRef.current) {
          const distToOldChest = getDistanceMeters(coords, lastDecryptedChestLocationRef.current);
          if (distToOldChest <= 25) {
            return;
          }
          // El jugador se ha desplazado más de 25m del cofre previo: liberar barrera
          lastDecryptedChestLocationRef.current = null;
        }

        const distanceToChest = getDistanceMeters(coords, { lat: targetChestLat, lng: targetChestLng });
        if (distanceToChest <= CHEST_TRIGGER_RADIUS) {
          // Comprobar si hay un monstruo hostil custodiando el perímetro del cofre (<= 25m)
          const allActiveMonsters =
            monstersRef.current && monstersRef.current.length > 0
              ? monstersRef.current
              : (monsterRef.current ? [monsterRef.current] : []);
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
              { lat: targetChestLat, lng: targetChestLng }
            );
            return distMonsterToChest <= 25;
          });

          if (isGuarded) {
            if (isChestLockModalOpenRef.current) {
              setIsChestLockModalOpen(false);
              isChestLockModalOpenRef.current = false;
              realtime.broadcastChestInteracting(false);
            }
            return;
          }

          if (
            !isChestTransitioningRef.current &&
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
        } else if (distanceToChest > CHEST_TRIGGER_RADIUS && !isChestTransitioningRef.current) {
          hasTriggeredChestOpenRef.current = false;
        }
      }

      // Detección y desencadenante de Combate PvP Automático (<= 28 metros)
      const PVP_TRIGGER_RADIUS = PVP_TRIGGER_RADIUS_METERS;
      if (
        currentRoom?.status === 'playing' &&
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
    [realtime, addLog, syncPlayerToSupabase]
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

  // ==========================================
  // ESCUCHAR CAMBIOS EN BASE DE DATOS (SUPABASE REALTIME POSTGRES CHANGES)
  // ==========================================
  useEffect(() => {
    if (!room?.id) return;

    // Recargar lista de jugadores cuando alguien se une o actualiza, y al (re)conectar el canal
    const reloadPlayers = async () => {
      const { data } = await (supabase.from('players') as any)
        .select('*')
        .eq('game_id', room.id);
      if (data) {
        // Derrota en duelo registrada por el rival cuyo aviso en tiempo real no llegó
        const myRow = (data as any[]).find((d) => d.id === myPlayerRef.current?.id);
        if (myRow?.pvp_downed_at && myRow.pvp_downed_at !== lastPvPDownedAtRef.current) {
          lastPvPDownedAtRef.current = myRow.pvp_downed_at;
          if (myPlayerRef.current?.status !== 'critically_wounded') {
            markMyselfDowned();
            addLog('Has caído en duelo. Corre al Hospital para reanimarte.', 'warning');
          }
        }
        setPlayers((prev) =>
          (data as any[]).map((d) => {
            if (myPlayerRef.current && (d.id === myPlayerRef.current.id || d.user_id === myPlayerRef.current.userId)) {
              return myPlayerRef.current;
            }
            const existing = prev.find(
              (p) => p.id === d.id || (d.user_id && p.userId === d.user_id)
            );
            const teammateRole = (d.role as PlayerRole) || existing?.role || 'medic';
            const dbStatus = (d.status as PlayerStatus) || (d.hp <= 0 ? 'critically_wounded' : 'active');
            const isHealedInDb = dbStatus === 'active' && d.hp > 1;
            // La base de datos manda: un aviso atrasado del propio jugador podría darlo aún por sano
            const isDownedInDb = dbStatus === 'critically_wounded';
            const teammateStatus = isHealedInDb ? 'active' : isDownedInDb ? dbStatus : (existing?.status || dbStatus);
            const teammateHp = isHealedInDb
              ? Math.max(existing?.hp || 0, d.hp)
              : isDownedInDb
              ? d.hp
              : (existing ? existing.hp : d.hp);
            const teammateCriticallyWounded = isHealedInDb
              ? false
              : isDownedInDb || (existing?.isCriticallyWounded ?? (teammateStatus === 'critically_wounded' || teammateHp <= 1));
            return {
              id: d.id,
              userId: d.user_id,
              gameId: d.game_id,
              nickname: d.nickname,
              role: teammateRole,
              hp: teammateHp,
              maxHp: d.max_hp,
              isAlive: existing ? existing.isAlive : d.is_alive,
              status: teammateStatus,
              isCriticallyWounded: teammateCriticallyWounded,
              lat: existing?.lat ?? d.lat ?? room.centerLat,
              lng: existing?.lng ?? d.lng ?? room.centerLng,
              damageDealt: existing ? existing.damageDealt : d.damage_dealt,
              revivesDone: existing ? existing.revivesDone : d.revives_done,
              cratesOpened: existing ? existing.cratesOpened : d.crates_opened,
              monsterKills: existing ? existing.monsterKills : d.monster_kills,
              chestsOpened: d.chests_opened ?? existing?.chestsOpened ?? existing?.chests_opened ?? 0,
              chests_opened: d.chests_opened ?? existing?.chests_opened ?? existing?.chestsOpened ?? 0,
              isHost: d.user_id === (roomRef.current?.hostId || room.hostId),
              pets: existing?.pets ?? d.pets ?? [],
              inventory: existing?.inventory ?? d.inventory ?? [],
              equippedWeapon: existing?.equippedWeapon,
              equippedItemId: existing?.equippedItemId,
            };
          })
        );
      }
    };

    const channel = supabase
      .channel(`db_sync:${room.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: supabaseSchema, table: 'games', filter: `id=eq.${room.id}` },
        (payload) => {
          if (payload.new) {
            const updated = payload.new as any;
            const updatedSpeed: PlayerSpeed | undefined =
              (updated?.settings?.player_speed as PlayerSpeed) ??
              (updated?.player_speed as PlayerSpeed) ??
              undefined;
            const updatedChestIndex: number | undefined =
              typeof updated?.current_chest_index === 'number'
                ? updated.current_chest_index
                : typeof updated?.settings?.current_chest_index === 'number'
                ? updated.settings.current_chest_index
                : undefined;
            if (updatedChestIndex && updatedChestIndex > currentChestIndexRef.current) {
              const oldLat = roomRef.current?.treasureLat ?? (roomRef.current as any)?.treasure_lat;
              const oldLng = roomRef.current?.treasureLng ?? (roomRef.current as any)?.treasure_lng;
              if (oldLat && oldLng) {
                lastDecryptedChestLocationRef.current = { lat: oldLat, lng: oldLng };
              }
              isChestTransitioningRef.current = true;
              setIsChestTransitioning(true);
              hasTriggeredChestOpenRef.current = true;
              setIsChestLockModalOpen(false);
              isChestLockModalOpenRef.current = false;
              if (chestTransitionCooldownTimerRef.current) {
                clearTimeout(chestTransitionCooldownTimerRef.current);
              }
              chestTransitionCooldownTimerRef.current = setTimeout(() => {
                isChestTransitioningRef.current = false;
                setIsChestTransitioning(false);
                hasTriggeredChestOpenRef.current = false;
              }, 5000);
              setCurrentChestIndex(updatedChestIndex);
              currentChestIndexRef.current = updatedChestIndex;
            } else if (updatedChestIndex && updatedChestIndex !== currentChestIndexRef.current) {
              setCurrentChestIndex(updatedChestIndex);
              currentChestIndexRef.current = updatedChestIndex;
            }
            setRoom((prev) => {
              if (!prev) return null;
              const nextRoom = {
                ...prev,
                status: updated.status,
                ...(updated.host_id ? { hostId: updated.host_id } : {}),
                ...(updated.winner ? { winner: updated.winner } : {}),
                ...(updated.ended_at ? { endedAt: updated.ended_at } : {}),
                ...(updatedSpeed ? { playerSpeed: updatedSpeed } : {}),
                ...(updated?.treasure_lat && updated?.treasure_lng
                  ? {
                      treasureLat: updated.treasure_lat,
                      treasureLng: updated.treasure_lng,
                      treasure_lat: updated.treasure_lat,
                      treasure_lng: updated.treasure_lng,
                    }
                  : {}),
                ...(updatedChestIndex
                  ? { currentChestIndex: updatedChestIndex, current_chest_index: updatedChestIndex }
                  : {}),
                ...(typeof updated?.chest_current_phase === 'number'
                  ? { chestPhase: updated.chest_current_phase, chestCurrentPhase: updated.chest_current_phase }
                  : {}),
                ...(typeof updated?.chest_unlocked_steps === 'number'
                  ? { chestUnlockedSteps: updated.chest_unlocked_steps, chestStep: updated.chest_unlocked_steps % 2 }
                  : {}),
                ...(typeof updated?.chest_progress_pct === 'number'
                  ? { chestProgressPct: updated.chest_progress_pct }
                  : {}),
              };
              roomRef.current = nextRoom;
              return nextRoom;
            });
            if (updated.host_id) {
              setPlayers((prev) =>
                prev.map((p) => ({
                  ...p,
                  isHost: p.userId === updated.host_id,
                }))
              );
              if (myPlayerRef.current) {
                const isMeHost = myPlayerRef.current.userId === updated.host_id;
                setMyPlayer((prev) => (prev ? { ...prev, isHost: isMeHost } : null));
                myPlayerRef.current.isHost = isMeHost;
              }
            }
            if (updated.status === 'cancelled') {
              handleRemoteGameCancelled('Misión abortada por el anfitrión');
            } else if (updated.status === 'victory' || updated.status === 'defeat') {
              addLog(`Estado de partida: ${updated.status.toUpperCase()}`, 'info');
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: supabaseSchema, table: 'players', filter: `game_id=eq.${room.id}` },
        () => {
          reloadPlayers();
        }
      )
      .subscribe((status) => {
        // Lo ocurrido durante un corte de red no se reenvía: hay que releerlo
        if (status === 'SUBSCRIBED') reloadPlayers();
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id, addLog]);

  // ==========================================
  // GENERACIÓN DE BOTÍN TÁCTICO AL ABATIR AL MONSTRUO (ARMA + BOTIQUÍN)
  // ==========================================
  const handleHostMonsterLootDrop = useCallback((monsterToDrop: Monster) => {
    if (!isHostRef.current) return;
    const monsterKey = monsterToDrop.id || monsterToDrop.name || 'monster_1';
    if (droppedMonsterLootIdsRef.current.has(monsterKey)) return;
    droppedMonsterLootIdsRef.current.add(monsterKey);

    const drops = generateMonsterLootDrop(monsterToDrop, chestPhaseRef.current);
    if (drops.length === 0) return;

    setDroppedItems((prev) => {
      const updated = [...prev, ...drops];
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
      }
      return updated;
    });

    drops.forEach((drop) => {
      realtimeRef.current.broadcastSpawnEntity('dropped_item', drop);
      realtimeRef.current.broadcastItemDropped(drop);
    });

    addLogRef.current?.(
      `¡${monsterToDrop.name || 'El monstruo'} abatido! Ha soltado un arma táctica y un botiquín en el terreno.`,
      'loot'
    );
    soundEffects.playCrateLoot();
  }, []);
  handleHostMonsterLootDropRef.current = handleHostMonsterLootDrop;

  // ==========================================
  // BUCLE DE IA DEL MONSTRUO (CON PROTOCOLO DE FAILOVER Y MIGRACIÓN DETERMINISTA DE HOST)
  // ==========================================
  useMonsterAI({
    room,
    isHost,
    presenceState: realtime.presenceState,
    lastExternalTick: lastExternalMonsterTick,
    onBroadcastHostHeartbeat: realtime.broadcastMonsterAIHeartbeat,
    onMonsterDefeatedLootDrop: handleHostMonsterLootDrop,
    myPlayer,
    players,
    monsters,
    monster,
    isChestInteractedGlobally,
    isChestLockModalOpen,
    isCombatArenaOpen,
    isRoleSkillActive,
    activeCombatMonsterId,
    onMonstersUpdated: (updatedMonsters) => {
      setMonsters(updatedMonsters);
    },
    onMonsterUpdated: (focusedMonster) => {
      setMonster(focusedMonster);
    },
    onPlayerDamagedLocally: (newHp, isWounded, damageApplied, monsterName) => {
      const newStatus: PlayerStatus = isWounded ? 'critically_wounded' : 'active';
      setMyPlayer((prev) =>
        prev
          ? {
              ...prev,
              hp: newHp,
              isAlive: true,
              isCriticallyWounded: isWounded || prev.isCriticallyWounded,
              status: newStatus,
            }
          : null
      );
      if (myPlayerRef.current) {
        myPlayerRef.current.hp = newHp;
        myPlayerRef.current.isCriticallyWounded = isWounded || myPlayerRef.current.isCriticallyWounded;
        myPlayerRef.current.status = newStatus;
      }
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === myPlayerRef.current?.id
            ? { ...p, hp: newHp, isCriticallyWounded: isWounded || p.isCriticallyWounded, status: newStatus }
            : p
        )
      );
      soundEffects.triggerDamageHaptics();
      soundEffects.playAlarm();
      if (isWounded) {
        addLogRef.current?.('¡ATAQUE CRÍTICO! Has quedado Herido de Muerte. ¡Corre al Hospital!', 'warning');
      } else {
        addLogRef.current?.(`¡Has recibido ${damageApplied} de daño de ${monsterName}!`, 'combat');
      }
    },
    onPetDamagedLocally: (victimId, updatedPets, targetPetName, damageApplied, monsterName, petIsWounded) => {
      if (victimId === myPlayerRef.current?.id) {
        setMyPlayer((prev) => (prev ? { ...prev, pets: updatedPets } : null));
        if (myPlayerRef.current) {
          myPlayerRef.current = { ...myPlayerRef.current, pets: updatedPets };
        }
        soundEffects.triggerDamageHaptics();
        soundEffects.playAlarm();
        addLogRef.current?.(`¡${monsterName} atacó a tu mascota ${targetPetName}! (-${damageApplied} HP)`, 'combat');
        if (petIsWounded) {
          addLogRef.current?.(`¡${targetPetName} ha caído herida! 💫 El escudo táctico pasa a la siguiente mascota.`, 'warning');
        }
      }
      setPlayers((prev) =>
        prev.map((p) => (p.id === victimId ? { ...p, pets: updatedPets } : p))
      );
    },
    onBroadcastMonstersUpdate: (updatedMonsters) => {
      realtimeRef.current.broadcastMonstersUpdate(updatedMonsters);
    },
    onBroadcastMonsterUpdate: (focusedMonster) => {
      realtimeRef.current.broadcastMonsterUpdate(focusedMonster);
    },
    onBroadcastPlayerHit: (victimId, damage, newHp) => {
      realtimeRef.current.broadcastPlayerHit(victimId, damage, newHp);
    },
    onLog: (msg, type) => {
      addLogRef.current?.(msg, type);
    },
  });

  // ==========================================
  // SELECCIÓN UNIVERSAL DE OBJETIVO ACTIVO / VIVO
  // ==========================================
  const activeOrTargetMonster = useMemo(() => {
    const list = monsters && monsters.length > 0 ? monsters : [monster];
    if (activeCombatMonsterId) {
      const activeM = list.find((m) => m.id === activeCombatMonsterId);
      if (activeM) return activeM;
    }
    const living = list.filter(
      (m) =>
        m.hp > 0 &&
        m.status !== 'wounded' &&
        m.status !== 'defeated' &&
        m.state !== 'dead' &&
        m.state !== 'defeated' &&
        m.state !== 'wounded'
    );
    if (living.length === 0) return monster;
    if (living.length === 1 || !myPlayer?.lat || !myPlayer?.lng) return living[0];

    const myPos = { lat: myPlayer.lat, lng: myPlayer.lng };
    return living.reduce((closest, curr) => {
      const distClosest = getDistanceMeters(myPos, closest);
      const distCurr = getDistanceMeters(myPos, curr);
      return distCurr < distClosest ? curr : closest;
    }, living[0]);
  }, [monsters, monster, activeCombatMonsterId, myPlayer?.lat, myPlayer?.lng]);

  // ==========================================
  // OBJETIVO EXCLUSIVO Y ESTRICTO DEL DUELO EN ARENA
  // ==========================================
  const currentDuelMonster = useMemo(() => {
    if (!activeCombatMonsterId) return null;
    const list = monsters && monsters.length > 0 ? monsters : (monster ? [monster] : []);
    return list.find((m) => m.id === activeCombatMonsterId) || null;
  }, [monsters, monster, activeCombatMonsterId]);

  // ==========================================
  // BUCLE DE COMBATE CONTINUO EN MOVIMIENTO (MANUAL Y AUTOMÁTICO)
  // ==========================================
  const { isFiringWeapon, manualAttack } = useCombatLoop({
    isPlaying: room?.status === 'playing' && !!myPlayer?.isAlive,
    myPlayer,
    monster: activeOrTargetMonster,
    roomCenter: room ? { lat: room.centerLat, lng: room.centerLng } : undefined,
    isRoleSkillActive,
    onAttackMonster: (damage, newHp, weapon, now) => {
      const targetId = activeOrTargetMonster.id || monster.id;
      if (!targetId) return;
      const isDefeated = newHp <= 0;
      realtimeRef.current.broadcastMonsterDamaged(damage, newHp, targetId);
      if (isDefeated) {
        realtimeRef.current.broadcastMonsterStatusUpdated(
          targetId,
          'wounded',
          0,
          myPlayerRef.current?.nickname || 'Cazador'
        );
      }
      setMonster((prev) => {
        if (prev.id !== targetId) return prev;
        return {
          ...prev,
          hp: newHp,
          ...(isDefeated
            ? {
                status: 'wounded',
                state: 'wounded',
                defeatedAt: now,
                defeatedBy: myPlayerRef.current?.nickname || 'Cazador',
                isGuardingChest: false,
              }
            : {}),
        };
      });
      setMonsters((prev) =>
        prev.map((m) =>
          (m.id || 'default') === targetId
            ? {
                ...m,
                hp: newHp,
                ...(isDefeated
                  ? {
                      status: 'wounded',
                      state: 'wounded',
                      defeatedAt: now,
                      defeatedBy: myPlayerRef.current?.nickname || 'Cazador',
                      isGuardingChest: false,
                    }
                  : {}),
              }
            : m
        )
      );
      if (isDefeated) {
        addLogRef.current('¡Monstruo abatido en combate! La criatura yace herida en el terreno.', 'loot');
        setMyPlayer((prev) => (prev ? { ...prev, monsterKills: (prev.monsterKills || 0) + 1 } : null));
        if (activeCombatMonsterIdRef.current === targetId) {
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
        }
      }

      if (myPlayerRef.current) {
        const ai = monsterAIsRef.current.get(targetId) || monsterAIRef.current;
        if (ai && !isDefeated) {
          ai.setAggroTarget(myPlayerRef.current.id);
        }
      }

      setMyPlayer((prev) => {
        if (!prev) return null;

        const isInfinite = weapon.isInfinite || weapon.ammo === -1;
        const currentAmmo = weapon.ammo;
        const newAmmo = isInfinite ? -1 : Math.max(0, currentAmmo - 1);

        const currentInventory =
          prev.inventory && prev.inventory.length > 0
            ? prev.inventory
            : getDefaultInventoryForRole(prev.role);

        // Desgaste dinámico: si el arma no es infinita y agotó su munición/durabilidad
        if (!isInfinite && newAmmo <= 0) {
          const updatedInventory = currentInventory.filter((it) => it.id !== weapon.id);
          const nextWeaponItem = getBestWeaponInInventory(updatedInventory);
          const nextWeapon = inventoryItemToWeapon(nextWeaponItem);

          soundEffects.playAlarm();
          addLogRef.current(
            `¡${weapon.name} se ha roto/agotado! Equipando automáticamente ${nextWeaponItem.name} (Tier ${nextWeaponItem.tier}).`,
            'warning'
          );

          return {
            ...prev,
            lastAttackTime: now,
            damageDealt: prev.damageDealt + damage,
            inventory: updatedInventory,
            equippedWeapon: nextWeapon,
            equippedItemId: nextWeaponItem.id,
          };
        }

        // Actualizar munición restante en el inventario
        const updatedInventory = currentInventory.map((it) =>
          it.id === weapon.id
            ? {
                ...it,
                ammo: newAmmo,
                durability:
                  it.durability !== -1 && it.durability !== undefined
                    ? newAmmo
                    : it.durability,
              }
            : it
        );

        const updatedWeapon: Weapon = {
          ...weapon,
          ammo: newAmmo,
          durability:
            weapon.durability !== -1 && weapon.durability !== undefined
              ? newAmmo
              : weapon.durability,
        };

        return {
          ...prev,
          lastAttackTime: now,
          damageDealt: prev.damageDealt + damage,
          inventory: updatedInventory,
          equippedWeapon: updatedWeapon,
          equippedItemId: weapon.id,
        };
      });
    },
    onOutOfAmmo: (fallbackWeapon) => {
      setMyPlayer((prev) => {
        if (!prev) return null;
        const inv =
          prev.inventory && prev.inventory.length > 0
            ? prev.inventory
            : getDefaultInventoryForRole(prev.role);
        const nextWeaponItem = getBestWeaponInInventory(inv);
        const nextWeapon = inventoryItemToWeapon(nextWeaponItem);
        return {
          ...prev,
          equippedWeapon: nextWeapon,
          equippedItemId: nextWeaponItem.id,
        };
      });
    },
    onLog: (text, type) => {
      addLog(text, type);
    },
  });

  // ==========================================
  // ARENA DE COMBATE TÁCTICO: DETECCIÓN Y ENGANCHE EN TIEMPO REAL (< 20M)
  // COLA ESTRICTA 1V1 Y TRANSICIÓN SECUENCIAL
  // ==========================================
  useEffect(() => {
    if (room?.status !== 'playing' || !myPlayer?.isAlive) return;

    const interval = setInterval(() => {
      const player = myPlayerRef.current;
      const allMonsters = monstersRef.current.length > 0 ? monstersRef.current : [monsterRef.current];

      if (
        !player ||
        !player.isAlive ||
        player.isCriticallyWounded ||
        player.status === 'critically_wounded' ||
        !!player.insideBuildingId
      ) {
        if (isCombatArenaOpen) setIsCombatArenaOpen(false);
        setActiveCombatMonsterId(null);
        activeCombatMonsterIdRef.current = null;
        return;
      }

      const now = Date.now();
      const inImmunity = fleeImmunityUntilRef.current > now;

      if (inImmunity) {
        if (isCombatArenaOpen) setIsCombatArenaOpen(false);
        setActiveCombatMonsterId(null);
        activeCombatMonsterIdRef.current = null;
        return;
      }

      const playerCoord: Coordinates = {
        lat: player.lat ?? room.centerLat,
        lng: player.lng ?? room.centerLng,
      };

      // Si actualmente está en combate en la arena (1v1 estricto)
      if (isCombatArenaOpen) {
        const currentDuelMonster = activeCombatMonsterIdRef.current
          ? allMonsters.find((m) => m.id === activeCombatMonsterIdRef.current) || null
          : null;

        if (!currentDuelMonster) {
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
          return;
        }

        const isCurrentAlive = isMonsterAlive(currentDuelMonster);
        const distToCurrent = getDistanceMeters(playerCoord, currentDuelMonster);

        if (!isCurrentAlive) {
          // El monstruo actual ha caído. Transición secuencial si hay otro monstruo en rango <= 20m
          const otherLiving = allMonsters
            .filter((m) => m.id !== currentDuelMonster.id && isMonsterAlive(m))
            .map((m) => ({ monster: m, dist: getDistanceMeters(playerCoord, m) }))
            .filter((item) => item.dist <= 20)
            .sort((a, b) => a.dist - b.dist);

          if (otherLiving.length > 0) {
            const nextMonster = otherLiving[0].monster;
            setActiveCombatMonsterId(nextMonster.id || null);
            activeCombatMonsterIdRef.current = nextMonster.id || null;
            setMonster(nextMonster);
            soundEffects.playAlarm();
            addLog(`¡Monstruo caído! Transición táctica inmediata contra ${nextMonster.name || 'siguiente amenaza'}.`, 'combat');
          } else {
            setIsCombatArenaOpen(false);
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          }
        } else if (distToCurrent > 25) {
          // El monstruo o el jugador se han alejado más de 25m
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
        }
        return;
      }

      // Si NO está en combate: seleccionar el monstruo vivo más cercano a <= 20m
      const livingMonstersInRange = allMonsters
        .filter((m) => isMonsterAlive(m))
        .map((m) => ({ monster: m, dist: getDistanceMeters(playerCoord, m) }))
        .filter((item) => item.dist <= 20)
        .sort((a, b) => a.dist - b.dist);

      if (livingMonstersInRange.length > 0) {
        const targetMonster = livingMonstersInRange[0].monster;

        // Aislamiento Táctico y Burbuja de Duelo PvP: los monstruos no pueden interrumpir la pelea
        if (isPvPModalOpenRef.current) {
          if (queuedMonsterRef.current?.id !== targetMonster.id) {
            queuedMonsterRef.current = targetMonster;
            setQueuedMonster(targetMonster);
          }
          return;
        }

        setActiveCombatMonsterId(targetMonster.id || null);
        activeCombatMonsterIdRef.current = targetMonster.id || null;
        setMonster(targetMonster);
        setIsCombatArenaOpen(true);
        cancelMovement();

        if (isChestLockModalOpenRef.current) {
          setIsChestLockModalOpen(false);
          isChestLockModalOpenRef.current = false;
          realtimeRef.current.broadcastChestInteracting(false);
          addLog(
            `¡${targetMonster.name || 'El monstruo'} interrumpió la desencriptación del cofre! Entrando en combate táctico.`,
            'combat'
          );
        }
      }
    }, 300);

    return () => clearInterval(interval);
  }, [room?.status, room?.centerLat, room?.centerLng, isCombatArenaOpen, addLog]);

  // Manejadores de la Arena de Combate Táctico
  const handleArenaAttack = useCallback(
    (damage: number, newHp: number, weapon: Weapon) => {
      const now = Date.now();
      const currentTargetId = activeCombatMonsterIdRef.current;
      if (!currentTargetId) return; // Aislamiento estricto de duelo

      const isDefeated = newHp <= 0;
      realtimeRef.current.broadcastMonsterDamaged(damage, newHp, currentTargetId);
      if (isDefeated) {
        realtimeRef.current.broadcastMonsterStatusUpdated(
          currentTargetId,
          'wounded',
          0,
          myPlayerRef.current?.nickname || 'Cazador'
        );
      }
      setMonster((prev) => {
        if (prev.id !== currentTargetId) return prev;
        return {
          ...prev,
          hp: newHp,
          ...(isDefeated
            ? {
                status: 'wounded',
                state: 'wounded',
                defeatedAt: now,
                defeatedBy: myPlayerRef.current?.nickname || 'Cazador',
                isGuardingChest: false,
              }
            : {}),
        };
      });
      setMonsters((prev) =>
        prev.map((m) =>
          m.id === currentTargetId
            ? {
                ...m,
                hp: newHp,
                ...(isDefeated
                  ? {
                      status: 'wounded',
                      state: 'wounded',
                      defeatedAt: now,
                      defeatedBy: myPlayerRef.current?.nickname || 'Cazador',
                      isGuardingChest: false,
                    }
                  : {}),
              }
            : m
        )
      );
      if (isDefeated) {
        addLogRef.current('¡Monstruo abatido en combate! La criatura yace herida en el terreno.', 'loot');
        setMyPlayer((prev) => (prev ? { ...prev, monsterKills: prev.monsterKills + 1 } : null));
      }

      if (myPlayerRef.current) {
        const ai = monsterAIsRef.current.get(currentTargetId);
        if (ai) {
          ai.setAggroTarget(myPlayerRef.current.id);
        }
      }

      setMyPlayer((prev) => {
        if (!prev) return null;

        const isInfinite = weapon.isInfinite || weapon.ammo === -1;
        const currentAmmo = weapon.ammo;
        const newAmmo = isInfinite ? -1 : Math.max(0, currentAmmo - 1);

        const currentInventory =
          prev.inventory && prev.inventory.length > 0
            ? prev.inventory
            : getDefaultInventoryForRole(prev.role);

        if (!isInfinite && newAmmo <= 0) {
          const updatedInventory = currentInventory.filter((it) => it.id !== weapon.id);
          const nextWeaponItem = getBestWeaponInInventory(updatedInventory);
          const nextWeapon = inventoryItemToWeapon(nextWeaponItem);

          soundEffects.playAlarm();
          addLogRef.current(
            `¡${weapon.name} agotada en la arena! Equipando ${nextWeaponItem.name} (Tier ${nextWeaponItem.tier}).`,
            'warning'
          );

          return {
            ...prev,
            lastAttackTime: now,
            damageDealt: prev.damageDealt + damage,
            inventory: updatedInventory,
            equippedWeapon: nextWeapon,
            equippedItemId: nextWeaponItem.id,
          };
        }

        const updatedInventory = currentInventory.map((it) =>
          it.id === weapon.id
            ? {
                ...it,
                ammo: newAmmo,
                durability:
                  it.durability !== -1 && it.durability !== undefined
                    ? newAmmo
                    : it.durability,
              }
            : it
        );

        const updatedWeapon: Weapon = {
          ...weapon,
          ammo: newAmmo,
          durability:
            weapon.durability !== -1 && weapon.durability !== undefined
              ? newAmmo
              : weapon.durability,
        };

        return {
          ...prev,
          lastAttackTime: now,
          damageDealt: prev.damageDealt + damage,
          inventory: updatedInventory,
          equippedWeapon: updatedWeapon,
          equippedItemId: weapon.id,
        };
      });
    },
    []
  );

  const handleArenaPlayerDamaged = useCallback(
    (damage: number) => {
      let resultingHp = 1;
      let resultingStatus: PlayerStatus = 'active';
      let resultingWounded = false;
      let actualDamage = damage;

      setMyPlayer((prev) => {
        if (!prev) return null;
        const isShielded = isRoleSkillActiveRef.current && prev.role === 'tank';
        actualDamage = isShielded ? Math.round(damage * 0.5) : damage;
        const calculatedHp = Math.max(0, prev.hp - actualDamage);
        resultingWounded = calculatedHp <= 0 || calculatedHp === 1;
        resultingHp = resultingWounded ? 1 : calculatedHp;
        resultingStatus = resultingWounded ? 'critically_wounded' : (prev.status || 'active');

        // Transmitir daño a compañeros de escuadra
        realtimeRef.current.broadcastPlayerHit(prev.id, actualDamage, resultingHp);

        if (resultingWounded) {
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
          soundEffects.triggerDamageHaptics();
          soundEffects.playAlarm();
          addLog('¡ATAQUE CRÍTICO EN LA ARENA! Has quedado Herido de Muerte. ¡Huye al Hospital!', 'combat');
        } else {
          addLog(`¡El monstruo te golpeó por ${actualDamage} de daño!`, 'combat');
        }

        return {
          ...prev,
          hp: resultingHp,
          isCriticallyWounded: resultingWounded || prev.isCriticallyWounded,
          status: resultingStatus,
        };
      });

      // Sincronizar simultáneamente la lista de jugadores local para que playersRef esté alineado
      setPlayers((prev) =>
        prev.map((p) => {
          if (p.id === myPlayerRef.current?.id) {
            return {
              ...p,
              hp: resultingHp,
              isCriticallyWounded: resultingWounded || p.isCriticallyWounded,
              status: resultingStatus,
            };
          }
          return p;
        })
      );
    },
    [addLog]
  );

  const handleArenaClose = useCallback(() => {
    // Si el jugador local está herido de muerte o neutralizado, cerrar inmediatamente sin buscar nuevos objetivos
    const isWounded =
      myPlayerRef.current?.isCriticallyWounded ||
      myPlayerRef.current?.status === 'critically_wounded' ||
      (myPlayerRef.current?.hp ?? 300) <= 1;

    if (isWounded) {
      setIsCombatArenaOpen(false);
      setActiveCombatMonsterId(null);
      activeCombatMonsterIdRef.current = null;
      return;
    }

    const playerCoord: Coordinates = {
      lat: myPlayerRef.current?.lat ?? roomRef.current?.centerLat ?? 0,
      lng: myPlayerRef.current?.lng ?? roomRef.current?.centerLng ?? 0,
    };
    const otherLiving = monstersRef.current
      .filter((m) => m.id !== activeCombatMonsterIdRef.current && isMonsterAlive(m))
      .map((m) => ({ monster: m, dist: getDistanceMeters(playerCoord, m) }))
      .filter((item) => item.dist <= 20)
      .sort((a, b) => a.dist - b.dist);

    if (otherLiving.length > 0) {
      const nextM = otherLiving[0].monster;
      setActiveCombatMonsterId(nextM.id || null);
      activeCombatMonsterIdRef.current = nextM.id || null;
      setMonster(nextM);
      soundEffects.playAlarm();
      addLog(`¡Monstruo derrotado! Siguiente enfrentamiento inmediato: ${nextM.name || 'Enemigo'}`, 'combat');
    } else {
      setIsCombatArenaOpen(false);
      setActiveCombatMonsterId(null);
      activeCombatMonsterIdRef.current = null;
    }
  }, [addLog]);

  const handleArenaFlee = useCallback(() => {
    const immunityEnd = Date.now() + 5000;
    setFleeImmunityUntil(immunityEnd);
    fleeImmunityUntilRef.current = immunityEnd;
    setActiveCombatMonsterId(null);
    activeCombatMonsterIdRef.current = null;
    setIsCombatArenaOpen(false);
    soundEffects.vibrate([100, 50, 100]);
    addLog('¡HUIDA ACTIVA! Aléjate del monstruo (Sprint +30% durante 5 segundos)', 'warning');
  }, [addLog]);

  // Manejadores del Duelo PvP en Tiempo Real
  const handlePvPVictory = useCallback(
    (opponent: Player) => {
      setIsPvPModalOpen(false);
      isPvPModalOpenRef.current = false;
      setPvpCombatId(null);
      pvpCombatIdRef.current = null;
      setPvpOpponentPlayerId(null);
      pvpOpponentPlayerIdRef.current = null;

      // 1. Actualizar inmediatamente el estado local del oponente vencido como abatido con 0 HP
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === opponent.id
            ? { ...p, hp: 0, isCriticallyWounded: true, status: 'critically_wounded' }
            : p
        )
      );

      // 2. Difundir broadcast de derrota a toda la sala
      realtimeRef.current.broadcastPvPPlayerDefeated({
        winnerId: myPlayerRef.current?.id || '',
        loserId: opponent.id,
      });

      // La derrota ya quedó guardada en Supabase por la RPC resolve_pvp_duel (PvPArena)

      soundEffects.playVictoryFanfare();
      addLog(`¡Victoria en duelo táctico! Has neutralizado a ${opponent.nickname}.`, 'combat');

      // Si había un monstruo en cola de combate exterior, iniciar duelo 1 vs 1 con el vencedor
      const queued = queuedMonsterRef.current;
      queuedMonsterRef.current = null;
      setQueuedMonster(null);

      if (queued && isMonsterAlive(queued)) {
        const playerCoord = {
          lat: myPlayerRef.current?.lat ?? roomRef.current?.centerLat ?? 0,
          lng: myPlayerRef.current?.lng ?? roomRef.current?.centerLng ?? 0,
        };
        const distToQueued = getDistanceMeters(playerCoord, queued);
        if (distToQueued <= 20) {
          setTimeout(() => {
            setActiveCombatMonsterId(queued.id || null);
            activeCombatMonsterIdRef.current = queued.id || null;
            setMonster(queued);
            setIsCombatArenaOpen(true);
            if (typeof cancelMovementRef.current === 'function') {
              cancelMovementRef.current();
            }
            addLog(`¡Duelo PvP concluido! ${queued.name || 'El monstruo en espera'} inicia combate inmediato contra ti.`, 'combat');
          }, 400);
        }
      }
    },
    [addLog]
  );

  const handlePvPDefeat = useCallback(
    (opponent: Player) => {
      setIsPvPModalOpen(false);
      isPvPModalOpenRef.current = false;
      setPvpCombatId(null);
      pvpCombatIdRef.current = null;
      setPvpOpponentPlayerId(null);
      pvpOpponentPlayerIdRef.current = null;
      queuedMonsterRef.current = null;
      setQueuedMonster(null);

      // El perdedor queda abatido con 0 HP y estado críticamente herido
      markMyselfDowned();

      // Difundir broadcast de derrota a toda la sala
      realtimeRef.current.broadcastPvPPlayerDefeated({
        winnerId: opponent.id,
        loserId: myPlayerRef.current?.id || '',
      });

      addLog(`Has caído en duelo ante ${opponent.nickname}. Corre al Hospital para reanimarte.`, 'warning');
    },
    [markMyselfDowned, addLog]
  );

  const handlePvPFlee = useCallback(() => {
    setIsPvPModalOpen(false);
    isPvPModalOpenRef.current = false;
    setPvpCombatId(null);
    pvpCombatIdRef.current = null;
    setPvpOpponentPlayerId(null);
    pvpOpponentPlayerIdRef.current = null;
    queuedMonsterRef.current = null;
    setQueuedMonster(null);

    const immunityEnd = Date.now() + 8000;
    setFleeImmunityUntil(immunityEnd);
    fleeImmunityUntilRef.current = immunityEnd;
    soundEffects.vibrate([100, 50, 100]);
    addLog('¡RETIRADA TÁCTICA! Has huido del duelo PvP. Inmunidad concedida por 8 segundos.', 'warning');
  }, [addLog]);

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

  const handleChestStepSuccess = useCallback(
    (nextPhase: number, nextStep: number) => {
      setChestPhase(nextPhase);
      setChestStep(nextStep);
      chestPhaseRef.current = nextPhase;
      chestStepRef.current = nextStep;

      if (room?.id) {
        const totalCompleted = (nextPhase - 1) * 2 + nextStep;
        const progressPct = Math.min(100, Math.round((totalCompleted / 6) * 100));

        // Persistir en localStorage aislado por game.id
        try {
          localStorage.setItem(
            `utopia_chest_progress_${room.id}`,
            JSON.stringify({ phase: nextPhase, step: nextStep })
          );
        } catch {
          // Ignorar error de storage
        }

        // Persistir en base de datos si la sala está activa (RPC autoritativa con SECURITY DEFINER + Fallback)
        (async () => {
          try {
            const { error: rpcErr } = await (supabase.rpc as any)('update_chest_progress', {
              p_game_id: room.id,
              p_unlocked_steps: totalCompleted,
              p_current_phase: nextPhase,
              p_progress_pct: progressPct,
            });
            if (rpcErr) {
              console.warn('update_chest_progress falló:', rpcErr);
            }
          } catch (err) {
            console.warn('Error al actualizar progreso del cofre en DB:', err);
          }
        })();
      }

      realtimeRef.current.broadcastChestProgress(nextPhase, nextStep, myPlayerRef.current?.nickname);
      addLog(`¡Cerrojo del cofre superado! (Fase ${nextPhase}, Cerrojo ${nextStep + 1}/2)`, 'loot');
    },
    [room?.id, addLog]
  );

  const handleChestVictory = useCallback(async (finalWinnerNickname?: string) => {
    // 1. Asegurar estado local en 6/6 y cerrar modal de cofre
    setChestPhase(3);
    setChestStep(2);
    chestPhaseRef.current = 3;
    chestStepRef.current = 2;
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    setIsChestInteractedGlobally(false);

    if (room?.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);

    const endedAt = new Date().toISOString();

    // 2. Determinar vencedor oficial de la partida por mayoría de cofres conquistados
    let winnerNickname = finalWinnerNickname;
    if (!winnerNickname) {
      const allSorted = [...playersRef.current].sort((a, b) => {
        const aChests = a.chests_opened ?? a.chestsOpened ?? 0;
        const bChests = b.chests_opened ?? b.chestsOpened ?? 0;
        if (bChests !== aChests) return bChests - aChests;

        const killsA = (a as any).kills ?? a.monsterKills ?? (a as any).monsters_slain ?? 0;
        const killsB = (b as any).kills ?? b.monsterKills ?? (b as any).monsters_slain ?? 0;
        if (killsB !== killsA) return killsB - killsA;

        const dmgA = a.damageDealt ?? 0;
        const dmgB = b.damageDealt ?? 0;
        if (dmgB !== dmgA) return dmgB - dmgA;

        const woundsA = (a as any).times_wounded ?? (a as any).timesWounded ?? (a.isCriticallyWounded ? 1 : 0);
        const woundsB = (b as any).times_wounded ?? (b as any).timesWounded ?? (b.isCriticallyWounded ? 1 : 0);
        return woundsA - woundsB;
      });
      winnerNickname = allSorted[0]?.nickname || myPlayerRef.current?.nickname || 'Vencedor';
    }

    // 3. Transición inmediata de estado de sala a 'victory'
    setRoom((prev) => (prev ? { ...prev, status: 'victory', winner: winnerNickname, endedAt } : null));

    // 4. Emitir broadcast a todos los jugadores conectados
    realtimeRef.current.broadcastGameVictory(true, winnerNickname);
    addLog(`¡Competencia finalizada! Vencedor de la partida: ¡${winnerNickname}!`, 'victory');
    soundEffects.playVictoryFanfare();

    // 5. Actualizar base de datos de forma autoritativa (RPC SECURITY DEFINER, solo miembros)
    if (room?.id) {
      try {
        const { error: rpcErr } = await (supabase.rpc as any)('finish_game_victory', {
          p_game_id: room.id,
          p_winner_nickname: winnerNickname,
        });
        if (rpcErr) {
          console.warn('finish_game_victory RPC falló, intentando set_game_status:', rpcErr);
          const { error: statusErr } = await (supabase.rpc as any)('set_game_status', {
            p_game_id: room.id,
            p_status: 'victory',
          });
          if (statusErr) {
            console.warn('set_game_status(victory) falló:', statusErr);
          }
        }
      } catch (err) {
        console.warn('Excepción al invocar finish_game_victory:', err);
      }

      // Estadísticas personales en match_stats (puntuación calculada en la BD)
      if (myPlayerRef.current) {
        await recordMyMatchStats(room.id, myPlayerRef.current);
      }
    }
  }, [room?.id, addLog]);

  const handleChestDecrypted = useCallback(async () => {
    const currentChestIdx = currentChestIndexRef.current;
    const currentRoom = roomRef.current;
    if (!currentRoom) return;

    // 1. Liberar de inmediato banderas de interacción y cerrar modal sin bloqueos de movimiento
    isChestTransitioningRef.current = false;
    setIsChestTransitioning(false);
    hasTriggeredChestOpenRef.current = false;
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    setIsChestInteractedGlobally(false);
    realtimeRef.current.broadcastChestInteracting(false);
    setChestPhase(1);
    setChestStep(0);
    chestPhaseRef.current = 1;
    chestStepRef.current = 0;

    if (chestTransitionCooldownTimerRef.current) {
      clearTimeout(chestTransitionCooldownTimerRef.current);
      chestTransitionCooldownTimerRef.current = null;
    }

    // 2. Incrementar chests_opened localmente
    const myId = myPlayerRef.current?.id;
    const updatedChests = (myPlayerRef.current?.chests_opened || myPlayerRef.current?.chestsOpened || 0) + 1;
    setMyPlayer((prev) => (prev ? { ...prev, chests_opened: updatedChests, chestsOpened: updatedChests } : null));
    if (myPlayerRef.current) {
      myPlayerRef.current.chests_opened = updatedChests;
      myPlayerRef.current.chestsOpened = updatedChests;
    }
    setPlayers((prev) =>
      prev.map((p) =>
        p.id === myId
          ? { ...p, chests_opened: updatedChests, chestsOpened: updatedChests }
          : p
      )
    );

    // Transmitir reclamo del cofre a la sala
    if (myPlayerRef.current) {
      realtimeRef.current.broadcastChestClaimed({
        playerId: myPlayerRef.current.id,
        playerNickname: myPlayerRef.current.nickname,
        chestIndex: currentChestIdx,
      });
    }

    if (currentChestIdx < 3) {
      // 3. Avanzar al siguiente cofre secuencial (Cofre 2 o Cofre 3)
      const nextChestIdx = currentChestIdx + 1;
      setCurrentChestIndex(nextChestIdx);
      currentChestIndexRef.current = nextChestIdx;

      // 4. Registrar coordenadas del cofre recién resuelto para exigir salida física (> 25m)
      const centerCoord: Coordinates = {
        lat: currentRoom.centerLat ?? (currentRoom as any).center_lat ?? (myPlayerRef.current?.lat || 0),
        lng: currentRoom.centerLng ?? (currentRoom as any).center_lng ?? (myPlayerRef.current?.lng || 0),
      };
      const currentChestLocation: Coordinates = {
        lat: (currentRoom as any)?.treasure_lat ?? currentRoom?.treasureLat ?? (currentRoom as any)?.settings?.treasure_lat ?? centerCoord.lat,
        lng: (currentRoom as any)?.treasure_lng ?? currentRoom?.treasureLng ?? (currentRoom as any)?.settings?.treasure_lng ?? centerCoord.lng,
      };
      const playerCoord: Coordinates = {
        lat: myPlayerRef.current?.lat ?? currentChestLocation.lat,
        lng: myPlayerRef.current?.lng ?? currentChestLocation.lng,
      };
      lastDecryptedChestLocationRef.current = {
        lat: currentChestLocation.lat || playerCoord.lat,
        lng: currentChestLocation.lng || playerCoord.lng,
      };

      // 5. Reubicar cofre forzando distancia mínima sustancial (>= 70m)
      const gameRadius = currentRoom.playAreaRadius ?? (currentRoom as any).play_area_radius ?? 100;
      const nextCoords = generateNextChestLocation(
        currentChestLocation,
        centerCoord,
        gameRadius,
        playerCoord
      );

      // 6. Invocar/desplegar el monstruo secuencial de la siguiente fase (anclado en el nuevo cofre)
      // Preservando intactos todos los monstruos de fases previas con sus coordenadas y estados de baja
      const newMonster = createSequentialMonster(nextChestIdx, nextCoords, gameRadius);
      const existingMonsters = monstersRef.current && monstersRef.current.length > 0 ? monstersRef.current : [monsterRef.current];
      const filteredPrevious = existingMonsters.filter((m) => m.id !== newMonster.id);
      const updatedMonsters = [...filteredPrevious, newMonster];
      monstersRef.current = updatedMonsters;
      setMonsters(updatedMonsters);
      setMonster(newMonster);
      monsterRef.current = newMonster;
      activeCombatMonsterIdRef.current = newMonster.id || null;

      // 7. Actualizar de forma inmediata y sincrónica roomRef.current y estado local
      const updatedRoom = {
        ...currentRoom,
        currentChestIndex: nextChestIdx,
        current_chest_index: nextChestIdx,
        treasureLat: nextCoords.lat,
        treasureLng: nextCoords.lng,
        treasure_lat: nextCoords.lat,
        treasure_lng: nextCoords.lng,
        chestPhase: 1,
        chestStep: 0,
        chestUnlockedSteps: 0,
        chestCurrentPhase: 1,
        chestProgressPct: 0,
        settings: {
          ...((currentRoom as any).settings || {}),
          treasure_lat: nextCoords.lat,
          treasure_lng: nextCoords.lng,
          current_chest_index: nextChestIdx,
          chest_locks: [false, false, false, false, false, false],
        },
      };
      roomRef.current = updatedRoom;
      setRoom(updatedRoom);

      // 8. Transmitir transición a la escuadra
      realtimeRef.current.broadcastChestTransition({
        currentChestIndex: nextChestIdx,
        treasureLat: nextCoords.lat,
        treasureLng: nextCoords.lng,
        newMonster,
        monsters: updatedMonsters,
      });

      soundEffects.playLevelUp();
      addLog(
        `¡Cofre [${currentChestIdx}/3] conquistado por ti (+1 punto)! Se ha detectado la señal del Cofre [${nextChestIdx}/3]. Ha emergido ${newMonster.name || 'un nuevo monstruo'}.`,
        'loot'
      );

      // 9. Persistir de forma asíncrona en LocalStorage y Supabase sin bloquear el flujo
      try {
        localStorage.setItem(`utopia_chest_progress_${currentRoom.id}`, JSON.stringify({ phase: 1, step: 0 }));
      } catch {
        // Ignorar
      }

      (async () => {
        try {
          if (myId) {
            await (supabase.from('players') as any)
              .update({ chests_opened: updatedChests })
              .eq('id', myId);
          }
          // Transición autoritativa (solo miembros; idempotente si otro jugador ya la hizo)
          const { error: rpcError } = await (supabase.rpc as any)('transition_to_next_chest', {
            p_game_id: currentRoom.id,
            p_chest_index: nextChestIdx,
            p_treasure_lat: nextCoords.lat,
            p_treasure_lng: nextCoords.lng,
          });
          if (rpcError) {
            console.error('Error en RPC transition_to_next_chest:', rpcError);
          }
        } catch (err) {
          console.error('Excepción al reubicar cofre:', err);
        }
      })();
    } else {
      // Tercer y último cofre resuelto: calcular vencedor por mayoría de cofres
      try {
        if (myId) {
          await (supabase.from('players') as any)
            .update({ chests_opened: updatedChests })
            .eq('id', myId);
        }
      } catch (err) {
        console.warn('Error al persistir chests_opened final en DB:', err);
      }

      const allPlayersRanked = [...playersRef.current].map((p) =>
        p.id === myId ? { ...p, chests_opened: updatedChests, chestsOpened: updatedChests } : p
      ).sort((a, b) => {
        const aChests = a.chests_opened ?? a.chestsOpened ?? 0;
        const bChests = b.chests_opened ?? b.chestsOpened ?? 0;
        if (bChests !== aChests) return bChests - aChests;

        const killsA = (a as any).kills ?? a.monsterKills ?? (a as any).monsters_slain ?? 0;
        const killsB = (b as any).kills ?? b.monsterKills ?? (b as any).monsters_slain ?? 0;
        if (killsB !== killsA) return killsB - killsA;

        const dmgA = a.damageDealt ?? 0;
        const dmgB = b.damageDealt ?? 0;
        if (dmgB !== dmgA) return dmgB - dmgA;

        const woundsA = (a as any).times_wounded ?? (a as any).timesWounded ?? (a.isCriticallyWounded ? 1 : 0);
        const woundsB = (b as any).times_wounded ?? (b as any).timesWounded ?? (b.isCriticallyWounded ? 1 : 0);
        return woundsA - woundsB;
      });

      const champion = allPlayersRanked[0];
      const championNickname = champion?.nickname || myPlayerRef.current?.nickname || 'Vencedor';
      await handleChestVictory(championNickname);
    }
  }, [handleChestVictory, addLog]);

  const handleChestCompletion = handleChestDecrypted;

  // ==========================================
  // ESTADO DE PARTIDA CONTINUO (SIN DERROTA GLOBAL)
  // ==========================================
  // No existe condición de fin de partida por derrota del equipo ('defeat').
  // Si todos los jugadores caen heridos de muerte simultáneamente, todos pueden
  // desplazarse al Hospital de Campaña para recuperar salud al 100% y reanimarse.
  // La partida continúa en bucle indefinido en estado 'playing' hasta que la escuadra
  // consiga descifrar y abrir el cofre del tesoro para alcanzar 'victory'.

  // ==========================================
  // HOSPITAL DE CAMPAÑA: DETECCIÓN CONTINUA Y APERTURA DE BAHÍA MÉDICA (< 40M)
  // Toda la curación hospitalaria ocurre exclusivamente a través de HospitalModal
  // ==========================================
  const hasShownFullHealthNoticeRef = useRef(false);

  useEffect(() => {
    if (room?.status !== 'playing' || !myPlayer?.isAlive) return;

    const interval = setInterval(() => {
      const player = myPlayerRef.current;
      if (!player) return;

      const pCoord: Coordinates = {
        lat: player.lat ?? room.centerLat,
        lng: player.lng ?? room.centerLng,
      };

      const hospital = structuresRef.current.find((s) => s.type === 'hospital');
      if (!hospital) return;

      // Buscar si el jugador se encuentra dentro del radio del Hospital de Campaña único (20m)
      const dist = getDistanceMeters(pCoord, { lat: hospital.lat, lng: hospital.lng });
      const radius = hospital.radius || 20;
      const activeHospital = dist <= radius ? hospital : null;

      const playerMaxHp = player.maxHp || (player.role === 'tank' ? 450 : 300);
      const playerNeedsHealing =
        player.hp < playerMaxHp ||
        player.status === 'critically_wounded' ||
        player.isCriticallyWounded;

      const petsNeedHealing = (player.pets || []).some(
        (p) => p.hp < (p.maxHp || 100) || p.isWounded
      );

      const needsHealing = playerNeedsHealing || petsNeedHealing;

      if (activeHospital) {
        if (needsHealing && !isHospitalModalOpenRef.current) {
          hasShownFullHealthNoticeRef.current = false;
          // Detener movimiento y abrir de inmediato la interfaz táctica del hospital
          cancelMovementRef.current();
          setIsHospitalModalOpen(true);
          isHospitalModalOpenRef.current = true;
          addLogRef.current?.(`Has entrado a ${activeHospital.name || 'un Hospital de Campaña'}. Iniciando regeneración táctica.`, 'info');
        } else if (!needsHealing) {
          // Si toda la escuadra está sana (100% HP y sin mascotas heridas),
          // NO emitir toasts repetitivos ni mensajes parpadeantes; el banner fijo permanente se encarga.
          hasShownFullHealthNoticeRef.current = true;
        }
      } else {
        // Al alejarse más allá del radio de cualquier instalación médica
        hasShownFullHealthNoticeRef.current = false;
        if (isHospitalModalOpenRef.current) {
          setIsHospitalModalOpen(false);
          isHospitalModalOpenRef.current = false;
        }
      }

      // ==========================================
      // REFUGIOS TÁCTICOS: REGENERACIÓN PAULATINA (+15 HP/s, +5 HP/s MASCOTAS)
      // ==========================================
      const shelter = structuresRef.current.find((s) => {
        if (s.type !== 'shelter') return false;
        if (player.insideBuildingId === s.id) return true;
        const d = getDistanceMeters(pCoord, { lat: s.lat, lng: s.lng });
        return d <= (s.radius || 14);
      });

      if (shelter && !isHospitalModalOpenRef.current) {
        const maxHp = player.maxHp || (player.role === 'tank' ? 450 : 300);
        const prevHp = player.hp ?? 0;
        const prevWounded = Boolean(
          player.isCriticallyWounded || player.status === 'critically_wounded'
        );
        const playerNeedsHealing = prevHp < maxHp || prevWounded;

        const prevPets = player.pets || [];
        const petsNeedHealing = prevPets.some(
          (p) => p.hp < (p.maxHp || 100) || p.isWounded
        );

        if (playerNeedsHealing || petsNeedHealing) {
          const now = Date.now();
          if (now - lastShelterHealTickRef.current >= 1000) {
            lastShelterHealTickRef.current = now;

            // 1. Curación paulatina del jugador (+15 HP/s)
            let nextHp = Math.min(maxHp, prevHp + SHELTER_HEAL_PER_SECOND);
            // Si estaba herido, asegurar que supere el umbral vital de supervivencia (20 HP) para restaurar operatividad
            if (prevWounded && nextHp < WOUNDED_SURVIVAL_THRESHOLD) {
              nextHp = WOUNDED_SURVIVAL_THRESHOLD;
            }
            const nowCured = prevWounded && nextHp >= WOUNDED_SURVIVAL_THRESHOLD;
            const nextWounded = nowCured ? false : prevWounded;
            const nextStatus: PlayerStatus = nowCured ? 'active' : (player.status as PlayerStatus);

            // 2. Curación paulatina de mascotas (+5 HP/s)
            let anyPetHealed = false;
            const nextPets = prevPets.map((pet) => {
              const petMaxHp = pet.maxHp || 100;
              const needsPetHeal = pet.hp < petMaxHp || pet.isWounded;
              if (needsPetHeal) {
                anyPetHealed = true;
                const updatedHp = Math.min(petMaxHp, pet.hp + 5);
                const isFullyRevived = updatedHp >= petMaxHp;
                return {
                  ...pet,
                  hp: updatedHp,
                  isWounded: isFullyRevived ? false : pet.isWounded,
                };
              }
              return pet;
            });

            // Feedback sensorial sutil
            soundEffects.playMedicalTick?.();
            soundEffects.vibrate?.(15);

            if (nowCured) {
              addLogRef.current?.(
                '¡HAS SIDO ESTABILIZADO! Has superado el umbral crítico en el refugio y recuperado la movilidad.',
                'info'
              );
              realtimeRef.current.broadcastPlayerHealed(
                player.id,
                nextHp,
                'active',
                false,
                anyPetHealed ? nextPets : prevPets
              );
              syncPlayerToSupabase(
                {
                  ...player,
                  hp: nextHp,
                  status: 'active',
                  isCriticallyWounded: false,
                  pets: anyPetHealed ? nextPets : prevPets,
                },
                true
              );
            }

            // Aplicar curación progresiva al estado del jugador y sincronizar
            handleHospitalHealTick(
              nextHp,
              nextStatus,
              nextWounded,
              anyPetHealed ? nextPets : prevPets
            );
          }
        }
      }
    }, 250);

    return () => clearInterval(interval);
  }, [room?.status, room?.centerLat, room?.centerLng, handleHospitalHealTick]);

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

  // ==========================================
  // HABILIDADES ACTIVAS DE ROL / ACCIONES ESPECIALES
  // ==========================================
  const handleActivateRoleSkill = useCallback(() => {
    if (
      roleSkillCooldown > 0 ||
      !myPlayer ||
      !myPlayer.isAlive ||
      myPlayer.isCriticallyWounded ||
      myPlayer.status === 'critically_wounded'
    )
      return;

    if (myPlayer.role === 'scout') {
      // EXPLORADOR: RADAR TÁCTICO (revela al monstruo 10s, cooldown 60s)
      setIsRadarActive(true);
      setIsRoleSkillActive(true);
      setRadarRemaining(10);
      setRoleSkillRemaining(10);
      setRoleSkillCooldown(60);

      realtime.broadcastRadarActivated(myPlayer.nickname, Date.now() + 10000);
      soundEffects.playRadarPing();
      addLog('¡Radar Táctico activado! Monstruo revelado a la escuadra.', 'info');
    } else if (myPlayer.role === 'medic') {
      // MÉDICO: PULSO DE CURACIÓN (Cura +35 HP a sí mismo y aliados a <25m, cooldown 45s, duración 5s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(5);
      setRoleSkillCooldown(45);

      setMyPlayer((prev) => (prev ? { ...prev, hp: Math.min(prev.maxHp, prev.hp + 35) } : null));
      setPlayers((prev) =>
        prev.map((p) => {
          if (!p.isAlive) return p;
          const myPos = { lat: myPlayer.lat ?? room?.centerLat ?? 0, lng: myPlayer.lng ?? room?.centerLng ?? 0 };
          const pPos = { lat: p.lat ?? 0, lng: p.lng ?? 0 };
          const dist = getDistanceMeters(myPos, pPos);
          if (dist <= 25) {
            return { ...p, hp: Math.min(p.maxHp, p.hp + 35) };
          }
          return p;
        })
      );

      soundEffects.playCrateLoot();
      addLog('¡Pulso Curativo activado! +35 HP aplicados a aliados cercanos.', 'loot');
    } else if (myPlayer.role === 'tank') {
      // TANQUE: PROVOCACIÓN / ESCUDO (Atrae agro del monstruo y reduce daño 50% durante 8s, cooldown 45s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(8);
      setRoleSkillCooldown(45);

      if (monsterAIRef.current) {
        monsterAIRef.current.setAggroTarget(myPlayer.id);
      }
      realtime.broadcastMonsterDamaged(1, monster.hp);
      soundEffects.vibrate([150, 50, 150]);
      addLog('¡Provocación y Escudo defensivo activados! El Monstruo fija su furia en ti.', 'combat');
    } else if (myPlayer.role === 'marksman') {
      // TIRADOR: DISPARO PRECISO / OJO DE HALCÓN (+50% Rango táctico durante 8s, cooldown 40s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(8);
      setRoleSkillCooldown(40);

      soundEffects.playGunshot();
      addLog('¡Ojo de Halcón activado! Rango de disparo +50% y puntería extendida.', 'combat');
    }

    // Temporizador de duración de habilidad
    const durTimer = window.setInterval(() => {
      setRoleSkillRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(durTimer);
          setIsRoleSkillActive(false);
          setIsRadarActive(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Temporizador de cooldown de habilidad
    const cdTimer = window.setInterval(() => {
      setRoleSkillCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(cdTimer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [roleSkillCooldown, myPlayer, realtime, addLog, room?.centerLat, room?.centerLng, monster.hp]);

  // ==========================================
  // GENERACIÓN DINÁMICA PROGRESIVA (HOST AIRDROP Y MASCOTAS CADA INTERVALO)
  // Control estricto de densidad: máx 3 armas/loot y máx 3 mascotas silvestres
  // ==========================================
  useEffect(() => {
    if (!room || room.status !== 'playing' || !isHost) return;

    const AIRDROP_INTERVAL_MS = 50000; // Cada 50 segundos
    const PET_INTERVAL_MS = 95000; // Cada 95 segundos

    const startedAtMs = room.startedAt
      ? new Date(room.startedAt).getTime()
      : room.createdAt
      ? new Date(room.createdAt).getTime()
      : Date.now();

    const elapsedMs = Math.max(0, Date.now() - startedAtMs);

    // Sincronizar el primer disparo con el tiempo transcurrido desde el inicio de la partida
    const initialAirdropDelay = Math.max(
      1000,
      AIRDROP_INTERVAL_MS - (elapsedMs % AIRDROP_INTERVAL_MS)
    );
    const initialPetDelay = Math.max(
      1000,
      PET_INTERVAL_MS - (elapsedMs % PET_INTERVAL_MS)
    );

    let airdropInterval: any = null;
    let petInterval: any = null;

    const dropAirdrop = () => {
      // Filtrar únicamente los objetos/cajas que están actualmente en el suelo del mapa sin recoger
      const activeUnopenedCrates = cratesRef.current.filter((c) => !c.opened).length;
      const activeDroppedItems = droppedItemsRef.current.length;
      const currentLootCount = activeUnopenedCrates + activeDroppedItems;

      if (currentLootCount >= MAX_UNCLAIMED_LOOT) {
        // Hay 3 o más armas/suministros sin recoger en el terreno: pausar lanzamiento de paracaídas
        return;
      }

      const newCrate = createAirdropCrate(
        { lat: room.centerLat, lng: room.centerLng },
        room.playAreaRadius
      );
      setCrates((prev) => {
        const updated = [...prev, newCrate];
        syncRoomEntitiesToSupabase(room.id, { crates: updated });
        return updated;
      });
      realtimeRef.current.broadcastSpawnEntity('crate', newCrate);
      realtimeRef.current.broadcastNewAirdrop(newCrate);
      soundEffects.playCrateLoot();
      addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
    };

    const spawnPet = () => {
      // Filtrar únicamente las mascotas libres en el mapa (no las adoptadas por jugadores)
      const currentWildPetsCount = wildPetsRef.current.length;

      if (currentWildPetsCount >= MAX_UNCLAIMED_WILD_PETS) {
        // Hay 3 o más mascotas libres: no generar nuevas
        return;
      }

      const newPet = generateSingleWildPet(
        { lat: room.centerLat, lng: room.centerLng },
        room.playAreaRadius
      );
      setWildPets((prev) => {
        const updated = [...prev, newPet];
        syncRoomEntitiesToSupabase(room.id, { wildPets: updated });
        return updated;
      });
      realtimeRef.current.broadcastSpawnEntity('pet', newPet);
      realtimeRef.current.broadcastNewWildPet(newPet);
      addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${newPet.pet.name}`, 'info');
    };

    const airdropTimeout = setTimeout(() => {
      dropAirdrop();
      airdropInterval = setInterval(dropAirdrop, AIRDROP_INTERVAL_MS);
    }, initialAirdropDelay);

    const petTimeout = setTimeout(() => {
      spawnPet();
      petInterval = setInterval(spawnPet, PET_INTERVAL_MS);
    }, initialPetDelay);

    return () => {
      clearTimeout(airdropTimeout);
      clearTimeout(petTimeout);
      if (airdropInterval) clearInterval(airdropInterval);
      if (petInterval) clearInterval(petInterval);
    };
  }, [
    room?.id,
    room?.status,
    room?.startedAt,
    room?.createdAt,
    room?.centerLat,
    room?.centerLng,
    room?.playAreaRadius,
    isHost,
    syncRoomEntitiesToSupabase,
    addLog,
  ]);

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

  // ==========================================
  // RESOLUCIÓN DE FIN DE PARTIDA
  // ==========================================
  const handleGameEnd = async (result: 'victory' | 'defeat') => {
    if (!room) return;

    if (room.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);
    setRoom((prev) => (prev ? { ...prev, status: result } : null));

    // Actualizar en base de datos (solo mediante RPC; supabase-js no lanza excepciones)
    const { error: statusErr } = await (supabase.rpc as any)('set_game_status', {
      p_game_id: room.id,
      p_status: result,
    });
    if (statusErr) {
      console.warn(`set_game_status(${result}) falló:`, statusErr);
    }

    // Estadísticas personales en match_stats (puntuación calculada en la BD)
    if (myPlayer) {
      await recordMyMatchStats(room.id, myPlayer);
    }
  };

  // ==========================================
  // CANCELAR Y ABANDONAR PARTIDA
  // ==========================================
  const handleCancelGame = async () => {
    if (!room || !myPlayer?.isHost) return;

    soundEffects.playAlarm();
    const { error: cancelErr } = await (supabase.rpc as any)('set_game_status', {
      p_game_id: room.id,
      p_status: 'cancelled',
    });
    if (cancelErr) {
      console.warn('set_game_status(cancelled) falló:', cancelErr);
    }

    realtime.broadcastGameCancelled('Misión abortada por el anfitrión');
    monsterAIRef.current = null;
    soundEffects.stopAll();

    if (room.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);
    setRoom(null);
    setMyPlayer(null);
    setPlayers([]);
    setCrates([]);
    setDroppedItems([]);
    setChestPhase(1);
    setChestStep(0);
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);
  };

  const handleLeaveGame = async () => {
    if (!room || !myPlayer) return;

    try {
      await (supabase.from('players') as any).delete().eq('id', myPlayer.id);
    } catch (err) {
      console.warn('Error al desvincular jugador de la tabla players:', err);
    }

    monsterAIRef.current = null;
    soundEffects.stopAll();

    if (room.id) {
      try {
        localStorage.removeItem(`utopia_chest_progress_${room.id}`);
        clearPlayerSessionSnapshot(room.id);
      } catch {
        // Ignorar
      }
    }
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);
    setRoom(null);
    setMyPlayer(null);
    setPlayers([]);
    setCrates([]);
    setDroppedItems([]);
    setChestPhase(1);
    setChestStep(0);
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);
  };

  // ==========================================
  // GESTIÓN DE MOCHILA / INVENTARIO Y OBJETOS DEL TERRENO
  // ==========================================
  const nearbyDroppedItems = useMemo(() => {
    if (!myPlayer?.lat || !myPlayer?.lng) return [];
    const myPos = { lat: myPlayer.lat, lng: myPlayer.lng };
    return droppedItems.filter((d) => {
      const dist = getDistanceMeters(myPos, { lat: d.lat, lng: d.lng });
      return dist <= 20;
    });
  }, [droppedItems, myPlayer?.lat, myPlayer?.lng]);

  const handleEquipItem = useCallback((item: InventoryItem) => {
    setMyPlayer((prev) => {
      if (!prev) return null;
      const weapon = inventoryItemToWeapon(item);
      addLog(`Arma equipada: ${item.name} (Tier ${item.tier}).`, 'info');
      soundEffects.vibrate(30);
      return {
        ...prev,
        equippedWeapon: weapon,
        equippedItemId: item.id,
      };
    });
  }, [addLog]);

  const handleDropItem = useCallback((itemToDrop: InventoryItem) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dropped: DroppedItem = {
      id: crypto.randomUUID(),
      item: itemToDrop,
      lat: myPos.lat,
      lng: myPos.lng,
      droppedAt: Date.now(),
      droppedBy: player.nickname,
    };

    setDroppedItems((prev) => [...prev, dropped]);
    realtimeRef.current.broadcastItemDropped(dropped);
    realtimeRef.current.broadcastSpawnEntity('dropped_item', dropped);

    setMyPlayer((prev) => {
      if (!prev) return null;
      const currentInv = prev.inventory || getDefaultInventoryForRole(prev.role);
      const updatedInv = currentInv.filter((it) => it.id !== itemToDrop.id);

      let nextWeapon = prev.equippedWeapon;
      let nextItemId = prev.equippedItemId;

      if (prev.equippedItemId === itemToDrop.id || updatedInv.length === 0) {
        const nextBest = getBestWeaponInInventory(updatedInv);
        nextWeapon = inventoryItemToWeapon(nextBest);
        nextItemId = nextBest.id;
      }

      addLog(`Has soltado ${itemToDrop.name} (Tier ${itemToDrop.tier}) en el terreno.`, 'info');
      if (updatedInv.length === 0) {
        addLog('Mochila vacía. ¡Combatiendo con Puños (Tier 0)!', 'warning');
      }
      soundEffects.playCrateLoot();

      return {
        ...prev,
        inventory: updatedInv,
        equippedWeapon: nextWeapon,
        equippedItemId: nextItemId,
      };
    });
  }, [addLog]);

  const handlePickDroppedItem = useCallback((dropped: DroppedItem) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dist = getDistanceMeters(myPos, { lat: dropped.lat, lng: dropped.lng });
    if (dist > 25) {
      handleMapClickRef.current?.({ lat: dropped.lat, lng: dropped.lng });
      addLog(`Desplazándose hacia ${dropped.item.name}...`, 'info');
      return;
    }

    setDroppedItems((prev) => {
      const updated = prev.filter((d) => d.id !== dropped.id);
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
      }
      return updated;
    });
    realtimeRef.current.broadcastItemPicked(dropped.id);
    realtimeRef.current.broadcastEntityCollected('dropped_item', dropped.id);

    setMyPlayer((prev) => {
      if (!prev) return null;
      const result = applyDroppedItemPickup(dropped, prev);
      addLog(result.logMessage, result.logType);
      soundEffects.playCrateLoot();
      if (prev.lat && prev.lng) {
        realtimeRef.current.broadcastPlayerMove(
          prev.lat,
          prev.lng,
          result.updatedPlayer.hp,
          true,
          result.updatedPlayer.status,
          result.updatedPlayer.isCriticallyWounded,
          result.updatedPlayer.insideBuildingId,
          result.updatedPlayer.insideBuildingType,
          result.updatedPlayer.pets
        );
      }
      return result.updatedPlayer;
    });
  }, [addLog]);

  // ==========================================
  // RECOGIDA AUTOMÁTICA POR PROXIMIDAD DE OBJETOS EN EL TERRENO (<= 12m)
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
      lat: myPlayer.lat ?? room?.centerLat ?? 0,
      lng: myPlayer.lng ?? room?.centerLng ?? 0,
    };
    if (myCoord.lat === 0 && myCoord.lng === 0) return;

    droppedItems.forEach((dropped) => {
      if (dropped.isCollected) return;
      const dist = getDistanceMeters(myCoord, { lat: dropped.lat, lng: dropped.lng });
      if (dist <= 12) {
        handlePickDroppedItem(dropped);
      }
    });
  }, [
    myPlayer?.lat,
    myPlayer?.lng,
    myPlayer?.isAlive,
    myPlayer?.isCriticallyWounded,
    myPlayer?.status,
    droppedItems,
    room?.status,
    room?.centerLat,
    room?.centerLng,
    handlePickDroppedItem,
  ]);

  const handleAdoptWildPet = useCallback((wp: WildPet) => {
    if (!myPlayerRef.current) return;
    const player = myPlayerRef.current;
    if (!player.isAlive || player.isCriticallyWounded || player.status === 'critically_wounded') return;

    const currentPets = player.pets || [];
    if (currentPets.length >= MAX_PETS_PER_PLAYER) {
      addLog('Escuadra completa (3/3 mascotas activas).', 'info');
      handleMapClickRef.current?.({ lat: wp.lat, lng: wp.lng });
      return;
    }

    const myPos = {
      lat: player.lat ?? roomRef.current?.centerLat ?? 0,
      lng: player.lng ?? roomRef.current?.centerLng ?? 0,
    };

    const dist = getDistanceMeters(myPos, { lat: wp.lat, lng: wp.lng });
    if (dist > PET_ADOPTION_RADIUS_METERS) {
      handleMapClickRef.current?.({ lat: wp.lat, lng: wp.lng });
      addLog(`Desplazándose hacia ${wp.pet.name}...`, 'info');
      return;
    }

    setWildPets((prev) => {
      const updated = prev.filter((p) => p.id !== wp.id);
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { wildPets: updated });
      }
      return updated;
    });

    setMyPlayer((prev) => {
      if (!prev) return null;
      const prevPets = prev.pets || [];
      if (prevPets.some((p) => p.id === wp.pet.id) || prevPets.length >= MAX_PETS_PER_PLAYER) return prev;

      const updatedPets = [...prevPets, wp.pet];
      addLog(`¡Has adoptado a ${wp.pet.name}! Te acompañará fielmente en la misión.`, 'loot');
      soundEffects.playCrateLoot();

      realtimeRef.current.broadcastPetAdopted(wp.id, prev.nickname, wp.pet);
      realtimeRef.current.broadcastEntityCollected('pet', wp.id);

      if (prev.lat && prev.lng) {
        realtimeRef.current.broadcastPlayerMove(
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
  }, [addLog]);

  // ==========================================
  // ACCIONES DE LOBBY: CREAR Y UNIRSE
  // ==========================================
  const handleCreateRoom = async (config: {
    roomName: string;
    isPublic: boolean;
    radiusMeters: number;
    movementMode: MovementMode;
    playerSpeed: PlayerSpeed;
    center: Coordinates;
    nickname: string;
    role: PlayerRole;
  }) => {
    soundEffects.initOnUserInteraction();
    const userId = currentUserId || (await ensureAnonymousAuth());

    // Generar código de sala de 6 letras
    let roomCode = '';
    const { data: codeData } = await (supabase.rpc as any)('generate_room_code');
    if (codeData) {
      roomCode = codeData;
    } else {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (let i = 0; i < 6; i++) {
        roomCode += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
    }

    // Radio seguro con límite mínimo absoluto garantizado en 200 metros (0.2 km)
    const safeRadiusMeters = Math.max(200, config.radiusMeters || 200);

    // Ubicación del cofre del tesoro dentro del radio
    const treasureLoc = getRandomPointInCircle(config.center, safeRadiusMeters * 0.4);

    // Spawn point seguro del anfitrión dentro del radio de juego (20% a 70% del radio)
    const hostSpawnPoint = getRandomSpawnPointInPlayArea(
      config.center,
      safeRadiusMeters,
      0.2,
      0.7
    );

    // Generar lote base mínimo inicial autoritativo (3 cajas de suministros y 1 mascota silvestre)
    const initialCrates = generateInitialCrates(
      config.center,
      safeRadiusMeters,
      3
    );

    const initialPets = generateWildPets(
      { lat: config.center.lat, lng: config.center.lng },
      safeRadiusMeters,
      1
    );

    // Insertar partida en Supabase con tolerancia a columnas opcionales
    const hostRoomSpeed: PlayerSpeed = config.playerSpeed || DEFAULT_PLAYER_SPEED;
    const basePayload = {
      code: roomCode,
      name: config.roomName,
      host_id: userId,
      status: 'lobby',
      movement_mode: config.movementMode,
      player_speed: hostRoomSpeed,
      active_crates: initialCrates,
      active_wild_pets: initialPets,
      active_dropped_items: [],
      active_loot: initialCrates,
      settings: {
        player_speed: hostRoomSpeed,
        active_crates: initialCrates,
        active_wild_pets: initialPets,
        active_dropped_items: [],
        current_chest_index: 1,
      },
      play_area_radius: safeRadiusMeters,
      center_lat: config.center.lat,
      center_lng: config.center.lng,
      treasure_lat: treasureLoc.lat,
      treasure_lng: treasureLoc.lng,
      chest_unlocked_steps: 0,
      chest_current_phase: 1,
      chest_progress_pct: 0,
    };

    let gameData: any = null;
    let gameError: any = null;

    // Inserción completa con is_public y player_speed
    const resFull = await (supabase.from('games') as any)
      .insert({ ...basePayload, is_public: config.isPublic })
      .select()
      .single();

    if (resFull.error) {
      // Fallback defensivo si player_speed no existe aún en la tabla remota
      const { player_speed, settings, ...legacyPayload } = basePayload;
      const resWithPublic = await (supabase.from('games') as any)
        .insert({ ...legacyPayload, is_public: config.isPublic })
        .select()
        .single();

      if (resWithPublic.error) {
        // Fallback mínimo sin is_public ni player_speed
        const resFallback = await (supabase.from('games') as any)
          .insert(legacyPayload)
          .select()
          .single();
        gameData = resFallback.data;
        gameError = resFallback.error;
      } else {
        gameData = resWithPublic.data;
      }
    } else {
      gameData = resFull.data;
    }

    if (gameError || !gameData) {
      console.error('Error al crear sala:', gameError);
      alert('Error al crear la sala. Verifica tu conexión a Supabase.');
      return;
    }

    const hostInventory = getDefaultInventoryForRole(config.role);
    const hostBestWeapon = getBestWeaponInInventory(hostInventory);

    // Insertar jugador Host en la posición de spawn generada
    const maxHp = getMaxHpForRole(config.role);
    const { data: playerData, error: playerError } = await (supabase
      .from('players') as any)
      .insert({
        game_id: gameData.id,
        user_id: userId,
        nickname: config.nickname,
        role: config.role,
        hp: maxHp,
        max_hp: maxHp,
        is_alive: true,
        status: 'active',
        lat: hostSpawnPoint.lat,
        lng: hostSpawnPoint.lng,
        inventory: hostInventory,
        pets: [],
      })
      .select()
      .single();

    if (playerError || !playerData) {
      console.error('Error al crear perfil de jugador:', playerError);
      return;
    }

    const resolvedHostSpeed: PlayerSpeed =
      (gameData?.settings?.player_speed as PlayerSpeed) ??
      (gameData?.player_speed as PlayerSpeed) ??
      hostRoomSpeed;

    const newRoom: GameRoom = {
      id: gameData.id,
      code: gameData.code,
      name: gameData.name ?? undefined,
      hostId: gameData.host_id,
      status: gameData.status,
      isPublic: gameData.is_public ?? config.isPublic ?? true,
      movementMode: gameData.movement_mode,
      playerSpeed: resolvedHostSpeed,
      playAreaRadius: gameData.play_area_radius,
      centerLat: gameData.center_lat,
      centerLng: gameData.center_lng,
      center_lat: gameData.center_lat,
      center_lng: gameData.center_lng,
      treasureLat: gameData.treasure_lat ?? gameData.settings?.treasure_lat,
      treasureLng: gameData.treasure_lng ?? gameData.settings?.treasure_lng,
      treasure_lat: gameData.treasure_lat ?? gameData.settings?.treasure_lat,
      treasure_lng: gameData.treasure_lng ?? gameData.settings?.treasure_lng,
      currentChestIndex: gameData?.settings?.current_chest_index ?? 1,
      chestPhase: gameData.chest_current_phase ?? 1,
      chestStep: (gameData.chest_unlocked_steps ?? 0) % 2,
      chestUnlockedSteps: gameData.chest_unlocked_steps ?? 0,
      chestCurrentPhase: gameData.chest_current_phase ?? 1,
      chestProgressPct: gameData.chest_progress_pct ?? 0,
      createdAt: gameData.created_at,
      startedAt: gameData.started_at,
    };

    const hostPlayer: Player = {
      id: playerData.id,
      userId,
      gameId: gameData.id,
      nickname: config.nickname,
      role: config.role,
      hp: maxHp,
      maxHp,
      isAlive: true,
      status: 'active',
      isCriticallyWounded: false,
      lat: hostSpawnPoint.lat,
      lng: hostSpawnPoint.lng,
      damageDealt: 0,
      revivesDone: 0,
      cratesOpened: 0,
      monsterKills: 0,
      isHost: true,
      inventory: hostInventory,
      pets: [],
      equippedWeapon: inventoryItemToWeapon(hostBestWeapon),
      equippedItemId: hostBestWeapon.id,
    };

    // Inicializar monstruo 1 en el cofre del tesoro
    const initMonster = createSequentialMonster(1, treasureLoc, safeRadiusMeters);
    setMonster(initMonster);
    setMonsters([initMonster]);

    // Resetear explícitamente el progreso del cofre a 0 cerrojos y Fase 1 al crear una sala nueva
    const initialChestIdx = gameData?.settings?.current_chest_index ?? 1;
    setCurrentChestIndex(initialChestIdx);
    currentChestIndexRef.current = initialChestIdx;
    setChestPhase(1);
    setChestStep(0);
    chestPhaseRef.current = 1;
    chestStepRef.current = 0;
    setIsChestLockModalOpen(false);
    setIsChestInteractedGlobally(false);

    try {
      localStorage.setItem(`utopia_chest_progress_${gameData.id}`, JSON.stringify({ phase: 1, step: 0 }));
    } catch {
      // Ignorar error de storage
    }

    setRoom(newRoom);
    setMyPlayer(hostPlayer);
    savePlayerSessionSnapshot(gameData.id, hostPlayer, resolvedHostSpeed);
    setPlayers([hostPlayer]);
    setCrates(initialCrates);
    setWildPets(initialPets);
    setDroppedItems([]);
    resetPosition(hostSpawnPoint);
    localStorage.setItem('utopia_active_room', gameData.code);
    setSavedActiveRoomCode(gameData.code);
    setShowCreateModal(false);
  };

  const handleJoinRoom = async (config: {
    code: string;
    nickname?: string;
    role?: PlayerRole;
  }) => {
    soundEffects.initOnUserInteraction();
    const userId = currentUserId || (await ensureAnonymousAuth());

    // Buscar sala por código. Quien aún no es jugador de la sala no puede leer `games`
    // (RLS), así que la búsqueda usa la RPC `find_game_by_code`, que devuelve solo los datos
    // necesarios para unirse (sin tesoro). Tras unirse se recarga la fila completa.
    const { data: gameLookup, error: gameError } = await (supabase.rpc as any)('find_game_by_code', {
      p_code: config.code.toUpperCase(),
    }).maybeSingle();
    let gameData: any = gameLookup;

    if (gameError || !gameData) {
      alert('Código de sala no encontrado. Revisa que sea correcto.');
      return;
    }

    // Comprobar estado de la partida
    if (gameData.status === 'victory' || gameData.status === 'defeat' || gameData.status === 'cancelled' || gameData.ended_at) {
      alert(`La partida ya ha concluido (Estado: ${gameData.status ? gameData.status.toUpperCase() : 'FINALIZADA'}).`);
      localStorage.removeItem('utopia_active_room');
      setSavedActiveRoomCode(null);
      if (gameData.id) {
        clearPlayerSessionSnapshot(gameData.id);
      }
      return;
    }

    // 1. Verificar si este usuario ya está registrado en la sala (Reconexión sin error de unique key)
    const { data: existingPlayer } = await (supabase
      .from('players') as any)
      .select('*')
      .eq('game_id', gameData.id)
      .eq('user_id', userId)
      .maybeSingle();

    let playerData = existingPlayer;
    let spawnCoords: Coordinates;
    let localSnapshot: any = null;
    try {
      const rawLocal =
        sessionStorage.getItem(`utopia_player_session_${gameData.id}`) ||
        localStorage.getItem(`utopia_player_session_${gameData.id}`);
      if (rawLocal) {
        localSnapshot = JSON.parse(rawLocal);
      }
    } catch (err) {
      console.warn('Error leyendo snapshot local de sesión:', err);
    }

    if (!existingPlayer) {
      // 2. Si es un jugador nuevo:
      // Si falta apodo o rol, abrir el modal de unión para que lo introduzca
      if (!config.nickname || !config.role) {
        setJoinModalInitialCode(config.code.toUpperCase());
        setShowJoinModal(true);
        return;
      }

      // 3. Comprobar colisión de apodo con otros jugadores en la sala
      const teammateNicknames: string[] = Array.isArray(gameData.nicknames) ? gameData.nicknames : [];

      let finalNickname = config.nickname.trim();
      if (teammateNicknames.length > 0) {
        const takenNicknames = new Set(
          teammateNicknames.map((n: string) => (n || '').trim().toLowerCase())
        );
        if (takenNicknames.has(finalNickname.toLowerCase())) {
          let suffix = 2;
          while (takenNicknames.has(`${finalNickname}_${suffix}`.toLowerCase())) {
            suffix++;
          }
          finalNickname = `${finalNickname}_${suffix}`;
          addLog(`Apodo en uso. Asignado apodo de escuadra: ${finalNickname}`, 'info');
        }
      }

      const maxHp = getMaxHpForRole(config.role);

      // Calcular spawn point dinámico dentro del radio de juego de la sala (entre 20% y 70%)
      const roomCenter: Coordinates = {
        lat: gameData.center_lat,
        lng: gameData.center_lng,
      };
      spawnCoords = getRandomSpawnPointInPlayArea(
        roomCenter,
        gameData.play_area_radius,
        0.2,
        0.7
      );

      // Insertar nuevo jugador
      const { data: insertedData, error: playerError } = await (supabase
        .from('players') as any)
        .insert({
          game_id: gameData.id,
          user_id: userId,
          nickname: finalNickname,
          role: config.role,
          hp: maxHp,
          max_hp: maxHp,
          is_alive: true,
          status: 'active',
          lat: spawnCoords.lat,
          lng: spawnCoords.lng,
          inventory: getDefaultInventoryForRole(config.role),
          pets: [],
        })
        .select()
        .single();

      if (playerError || !insertedData) {
        console.error('Error al unirse:', playerError);
        alert('No se pudo unir a la sala. Inténtalo de nuevo.');
        return;
      }
      playerData = insertedData;
      addLog(`¡Te has unido a la escuadra como ${playerData.nickname}!`, 'info');
    } else {
      // Reconexión transparente de jugador existente
      const hasValidSnapshotCoords =
        localSnapshot &&
        typeof localSnapshot.lat === 'number' &&
        !isNaN(localSnapshot.lat) &&
        localSnapshot.lat !== 0 &&
        typeof localSnapshot.lng === 'number' &&
        !isNaN(localSnapshot.lng) &&
        localSnapshot.lng !== 0;

      const hasValidPlayerCoords =
        playerData &&
        typeof playerData.lat === 'number' &&
        !isNaN(playerData.lat) &&
        playerData.lat !== 0 &&
        typeof playerData.lng === 'number' &&
        !isNaN(playerData.lng) &&
        playerData.lng !== 0;

      if (hasValidSnapshotCoords) {
        spawnCoords = { lat: localSnapshot.lat, lng: localSnapshot.lng };
      } else if (hasValidPlayerCoords) {
        spawnCoords = { lat: playerData.lat, lng: playerData.lng };
      } else {
        spawnCoords = {
          lat: gameData.center_lat,
          lng: gameData.center_lng,
        };
      }
      addLog(`¡Bienvenido de vuelta, ${playerData.nickname}! Reconectando a la misión...`, 'info');
    }

    // Ya como jugador de la sala, cargar la fila completa (tesoro, cofres, entidades, settings)
    const { data: fullGame, error: fullGameError } = await (supabase.from('games') as any)
      .select('*')
      .eq('id', gameData.id)
      .single();
    if (fullGameError || !fullGame) {
      console.error('No se pudo cargar la sala tras unirse:', fullGameError);
      alert('No se pudo cargar la sala. Inténtalo de nuevo.');
      return;
    }
    gameData = fullGame;

    // Determinar la velocidad autoritativa de la partida respetando los ajustes de la sala
    const roomPlayerSpeed: PlayerSpeed =
      (gameData?.settings?.player_speed as PlayerSpeed) ??
      (gameData?.player_speed as PlayerSpeed) ??
      (localSnapshot?.playerSpeed as PlayerSpeed) ??
      DEFAULT_PLAYER_SPEED;

    const currentRoom: GameRoom = {
      id: gameData.id,
      code: gameData.code,
      name: gameData.name ?? undefined,
      hostId: gameData.host_id,
      status: gameData.status,
      isPublic: gameData.is_public ?? true,
      movementMode: gameData.movement_mode,
      playerSpeed: roomPlayerSpeed,
      playAreaRadius: gameData.play_area_radius,
      centerLat: gameData.center_lat,
      centerLng: gameData.center_lng,
      center_lat: gameData.center_lat,
      center_lng: gameData.center_lng,
      treasureLat: gameData.treasure_lat ?? gameData.settings?.treasure_lat,
      treasureLng: gameData.treasure_lng ?? gameData.settings?.treasure_lng,
      treasure_lat: gameData.treasure_lat ?? gameData.settings?.treasure_lat,
      treasure_lng: gameData.treasure_lng ?? gameData.settings?.treasure_lng,
      currentChestIndex: gameData?.settings?.current_chest_index ?? 1,
      chestPhase: gameData.chest_current_phase ?? 1,
      chestStep: (gameData.chest_unlocked_steps ?? 0) % 2,
      chestUnlockedSteps: gameData.chest_unlocked_steps ?? 0,
      chestCurrentPhase: gameData.chest_current_phase ?? 1,
      chestProgressPct: gameData.chest_progress_pct ?? 0,
      createdAt: gameData.created_at,
      startedAt: gameData.started_at,
    };

    const finalRole = (playerData.role as PlayerRole) || config.role || 'medic';
    const roleBaseMaxHp = getMaxHpForRole(finalRole);
    const finalMaxHp = Math.max(playerData.max_hp ?? 0, roleBaseMaxHp);

    // Recuperar inventario: Snapshot local > Base de datos > Inventario por defecto
    let restoredInventory: InventoryItem[] = getDefaultInventoryForRole(finalRole);
    if (
      localSnapshot?.inventory &&
      Array.isArray(localSnapshot.inventory) &&
      localSnapshot.inventory.length > 0
    ) {
      restoredInventory = localSnapshot.inventory;
    } else if (
      playerData.inventory &&
      Array.isArray(playerData.inventory) &&
      playerData.inventory.length > 0
    ) {
      restoredInventory = playerData.inventory;
    }

    // Recuperar mascotas: Snapshot local > Base de datos > []
    let restoredPets: Pet[] = [];
    if (
      localSnapshot?.pets &&
      Array.isArray(localSnapshot.pets) &&
      localSnapshot.pets.length > 0
    ) {
      restoredPets = localSnapshot.pets;
    } else if (
      playerData.pets &&
      Array.isArray(playerData.pets) &&
      playerData.pets.length > 0
    ) {
      restoredPets = playerData.pets;
    }

    // Recuperar salud y estado crítico (con escalado a la nueva escala de 300 HP base)
    // Si un rival lo abatió mientras estaba desconectado, la copia local aún lo da por sano
    const isDownedInDb = (playerData.status as PlayerStatus) === 'critically_wounded';
    lastPvPDownedAtRef.current = playerData.pvp_downed_at ?? null;
    const rawHp = isDownedInDb ? playerData.hp : localSnapshot?.hp ?? playerData.hp;
    const isWoundedState =
      isDownedInDb ||
      (rawHp != null && rawHp <= 1) ||
      localSnapshot?.isCriticallyWounded;
    const wasFullHealth =
      rawHp != null &&
      rawHp >= (playerData.max_hp ?? 100) &&
      !isWoundedState;
    const restoredHp = isWoundedState
      ? Math.max(1, rawHp ?? 1)
      : wasFullHealth
      ? finalMaxHp
      : Math.min(finalMaxHp, rawHp ?? finalMaxHp);
    const restoredStatus: PlayerStatus =
      (isDownedInDb ? 'critically_wounded' : localSnapshot?.status) ||
      (playerData.status as PlayerStatus) ||
      (restoredHp <= 0 ? 'critically_wounded' : 'active');
    const restoredIsCriticallyWounded: boolean =
      (isDownedInDb || localSnapshot?.isCriticallyWounded) ??
      (restoredStatus === 'critically_wounded' || restoredHp <= 0);

    // Recuperar arma equipada
    let restoredEquippedItemId: string | undefined = localSnapshot?.equippedItemId;
    let restoredEquippedWeapon: Weapon | undefined = localSnapshot?.equippedWeapon;

    if (!restoredEquippedWeapon) {
      const best = getBestWeaponInInventory(restoredInventory);
      restoredEquippedWeapon = inventoryItemToWeapon(best);
      restoredEquippedItemId = best.id;
    }

    const player: Player = {
      id: playerData.id,
      userId,
      gameId: gameData.id,
      nickname: playerData.nickname,
      role: finalRole,
      hp: restoredHp,
      maxHp: finalMaxHp,
      isAlive: playerData.is_alive ?? true,
      status: restoredStatus,
      isCriticallyWounded: restoredIsCriticallyWounded,
      lat: spawnCoords.lat,
      lng: spawnCoords.lng,
      damageDealt: playerData.damage_dealt ?? 0,
      revivesDone: playerData.revives_done ?? 0,
      cratesOpened: playerData.crates_opened ?? 0,
      monsterKills: playerData.monster_kills ?? 0,
      isHost: gameData.host_id === userId,
      inventory: restoredInventory,
      pets: restoredPets,
      equippedWeapon: restoredEquippedWeapon,
      equippedItemId: restoredEquippedItemId,
    };

    // Guardar snapshot local actualizado de la sesión
    savePlayerSessionSnapshot(gameData.id, player, roomPlayerSpeed);

    // Guardar sala activa en localStorage para reconexiones futuras
    localStorage.setItem('utopia_active_room', gameData.code);
    setSavedActiveRoomCode(gameData.code);

    // Sincronizar monstruos según la fase de cofre actual (anclados al tesoro)
    const currentChestIdx = gameData.settings?.current_chest_index ?? 1;
    const initialTreasureCoord = {
      lat: gameData.treasure_lat || gameData.center_lat,
      lng: gameData.treasure_lng || gameData.center_lng,
    };
    const joinedMonsters: Monster[] = [];
    for (let cIdx = 1; cIdx <= currentChestIdx; cIdx++) {
      joinedMonsters.push(
        createSequentialMonster(
          cIdx,
          initialTreasureCoord,
          gameData.play_area_radius
        )
      );
    }
    setMonster(joinedMonsters[0]);
    setMonsters(joinedMonsters);

    // Cargar todos los compañeros de escuadra registrados en la sala
    const { data: teammatesData } = await (supabase
      .from('players') as any)
      .select('*')
      .eq('game_id', gameData.id);

    if (teammatesData && teammatesData.length > 0) {
      setPlayers(
        teammatesData.map((d: any) => {
          if (d.id === player.id) {
            return player;
          }
          const teammateRole = (d.role as PlayerRole) || 'medic';
          const teammateInv =
            d.inventory && Array.isArray(d.inventory) && d.inventory.length > 0
              ? d.inventory
              : getDefaultInventoryForRole(teammateRole);
          const teammateBest = getBestWeaponInInventory(teammateInv);
          const teammatePets = d.pets && Array.isArray(d.pets) ? d.pets : [];
          const teammateStatus =
            (d.status as PlayerStatus) || (d.hp <= 0 ? 'critically_wounded' : 'active');
          return {
            id: d.id,
            userId: d.user_id,
            gameId: d.game_id,
            nickname: d.nickname,
            role: teammateRole,
            hp: d.hp,
            maxHp: d.max_hp || (teammateRole === 'tank' ? 450 : 300),
            isAlive: d.is_alive,
            status: teammateStatus,
            isCriticallyWounded: teammateStatus === 'critically_wounded',
            lat: d.lat ?? gameData.center_lat,
            lng: d.lng ?? gameData.center_lng,
            damageDealt: d.damage_dealt,
            revivesDone: d.revives_done,
            cratesOpened: d.crates_opened,
            monsterKills: d.monster_kills,
            isHost: d.user_id === gameData.host_id,
            inventory: teammateInv,
            pets: teammatePets,
            equippedWeapon: inventoryItemToWeapon(teammateBest),
            equippedItemId: teammateBest.id,
          };
        })
      );
    } else {
      setPlayers([player]);
    }

    // Hidratar con las entidades autoritativas que realmente siguen vivas en la sala de Supabase
    // Guardia booleana estricta: prohibido regenerar lotes masivos si la partida ya existe o está en curso
    const dbCrates: SupplyCrate[] =
      (Array.isArray(gameData.active_crates) && gameData.active_crates.length > 0)
        ? gameData.active_crates
        : (Array.isArray(gameData.settings?.active_crates) && gameData.settings.active_crates.length > 0)
          ? gameData.settings.active_crates
          : (Array.isArray(gameData.active_loot) && gameData.active_loot.length > 0)
            ? gameData.active_loot
            : [];

    const dbWildPets: WildPet[] =
      (Array.isArray(gameData.active_wild_pets) && gameData.active_wild_pets.length > 0)
        ? gameData.active_wild_pets
        : (Array.isArray(gameData.settings?.active_wild_pets) && gameData.settings.active_wild_pets.length > 0)
          ? gameData.settings.active_wild_pets
          : [];

    const dbDroppedItems: DroppedItem[] =
      (Array.isArray(gameData.active_dropped_items) && gameData.active_dropped_items.length > 0)
        ? gameData.active_dropped_items
        : (Array.isArray(gameData.settings?.active_dropped_items) && gameData.settings.active_dropped_items.length > 0)
          ? gameData.settings.active_dropped_items
          : [];

    // Solo si la sala está en lobby y por alguna razón legacy estuviera vacía, sembrar lote inicial
    const finalCrates = (dbCrates.length > 0 || gameData.status === 'playing')
      ? dbCrates.filter((c) => !c.opened)
      : generateInitialCrates({ lat: gameData.center_lat, lng: gameData.center_lng }, gameData.play_area_radius, 3);

    const finalWildPets = (dbWildPets.length > 0 || gameData.status === 'playing')
      ? dbWildPets
      : generateWildPets({ lat: gameData.center_lat, lng: gameData.center_lng }, gameData.play_area_radius, 1);

    setCrates(finalCrates);
    setWildPets(finalWildPets);
    setDroppedItems(dbDroppedItems);

    const joinedChestIdx = currentRoom.currentChestIndex ?? 1;
    setCurrentChestIndex(joinedChestIdx);
    currentChestIndexRef.current = joinedChestIdx;

    // Limpieza de estados residuales de combate y zona segura al reconectar
    setIsPvPModalOpen(false);
    isPvPModalOpenRef.current = false;
    setPvpCombatId(null);
    pvpCombatIdRef.current = null;
    setPvpOpponentPlayerId(null);
    pvpOpponentPlayerIdRef.current = null;
    setFleeImmunityUntil(0);
    fleeImmunityUntilRef.current = 0;

    const inSafe = isPlayerInSafeZone(player, structures);
    (player as any).in_safe_zone = inSafe;

    // Forzar re-suscripción limpia y sin sockets huérfanos al canal Realtime
    setRealtimeEpoch(Date.now());

    setRoom(currentRoom);
    setMyPlayer(player);
    resetPosition(spawnCoords);
    setShowJoinModal(false);
  };
  handleJoinRoomRef.current = handleJoinRoom;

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
      const playerMaxHp = myPlayer?.maxHp || (myPlayer?.role === 'tank' ? 450 : 300);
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

  // ==========================================
  // RENDERIZADO DE LA INTERFAZ
  // ==========================================
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-hud-dark font-sans select-none">
      {/* 1. MAPA TÁCTICO WEBGL A PANTALLA COMPLETA */}
      {room && myPlayer ? (
        <GameMap
          center={mapCenter}
          playAreaRadius={room.playAreaRadius}
          treasureLocation={mapTreasureLocation}
          myPlayer={myPlayer}
          players={players}
          monster={monster}
          monsters={monsters}
          crates={crates}
          ghostPings={ghostPings}
          movementMode={room.movementMode}
          playerSpeed={room.playerSpeed}
          isRadarActive={isRadarActive}
          structures={structures}
          droppedItems={droppedItems}
          wildPets={wildPets}
          inCombat={isCombatArenaOpen}
          isChestOpened={room.status === 'victory'}
          isVictory={room.status === 'victory'}
          isChestLockModalOpen={isChestLockModalOpen}
          isChestTransitioning={isChestTransitioning}
          isChestGuarded={isChestGuarded}
          onMapClick={handleMapClick}
          onPickDroppedItem={handlePickDroppedItem}
          onAdoptWildPet={handleAdoptWildPet}
          onOpenChest={handleOpenChestModal}
          onPlayerMarkerClick={handlePlayerMarkerClick}
          onMonsterClick={handleMonsterMarkerClick}
        />
      ) : (
        /* PANTALLA DE INICIO / LOBBY PRINCIPAL */
        <div className="w-full h-full flex flex-col justify-between p-4 sm:p-8 relative overflow-y-auto bg-gradient-to-b from-[#080c10] via-[#0d1520] to-[#080c10]">
          {/* LÍNEAS TÁCTICAS HUD */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#00f0ff08_1px,transparent_1px),linear-gradient(to_bottom,#00f0ff08_1px,transparent_1px)] bg-[size:3rem_3rem] pointer-events-none" />

          {/* CABECERA */}
          <div className="relative z-10 flex items-center justify-between pb-3 border-b border-hud-border/40">
            <div className="flex items-center gap-2">
              <img src="/assets/icons/app/app-logo.png" alt="Utopia Logo" className="w-8 h-8 object-contain" />
              <span className="text-xs font-mono font-black text-hud-cyan tracking-widest uppercase">
                UTOPIA // PROTOCOLO DE CAZA
              </span>
            </div>

            <button
              onClick={() => {
                soundEffects.initOnUserInteraction();
                setShowLeaderboard(true);
              }}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-hud-panel border border-hud-border text-xs font-mono text-hud-muted hover:text-hud-cyan hover:border-hud-cyan transition-all"
            >
              <img src="/assets/icons/hud/hud-trophy.png" alt="Trofeo" className="w-4 h-4 object-contain" />
              <span>Salón de la Fama</span>
            </button>
          </div>

          {/* CONTENEDOR CENTRAL */}
          <div className="relative z-10 max-w-2xl mx-auto w-full flex flex-col items-center gap-6 my-auto py-6">
            {/* HERO PRINCIPAL */}
            <div className="flex flex-col items-center text-center gap-3">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-hud-cyan/10 border-2 border-hud-cyan/60 flex items-center justify-center p-2 shadow-2xl shadow-hud-cyan/20 animate-pulse">
                <img src="/assets/icons/app/app-hero.png" alt="Utopia Hero" className="w-16 h-16 sm:w-20 sm:h-20 object-contain drop-shadow" />
              </div>

              <h1 className="text-2xl sm:text-4xl font-mono font-black tracking-wider uppercase text-white drop-shadow">
                Las Meriendas <br />
                <span className="bg-gradient-to-r from-hud-cyan via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                  Monster Hunt
                </span>
              </h1>

              <p className="text-xs sm:text-sm font-mono text-slate-300 max-w-md">
                Juego cooperativo táctico en tiempo real. Explora el mapa con GPS o Tap-to-Move, saquea airdrops con tu escuadra y asegura el cofre antes de que el Monstruo os devore.
              </p>

              {/* BOTÓN DESTACADO: REANUDAR MISIÓN EN CURSO */}
              {savedActiveRoomCode && (
                <div className="w-full max-w-sm p-3.5 bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-amber-500/15 border-2 border-amber-500/80 rounded-2xl shadow-xl shadow-amber-500/10 flex flex-col gap-2 animate-pulse mt-1">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-amber-400 font-bold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                      MISIÓN EN CURSO
                    </span>
                    <span className="text-white font-mono font-bold tracking-widest bg-hud-dark px-2.5 py-0.5 rounded border border-amber-500/50">
                      {savedActiveRoomCode}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        soundEffects.initOnUserInteraction();
                        handleJoinRoom({ code: savedActiveRoomCode });
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-mono font-black text-xs uppercase tracking-wider shadow-md hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Reanudar Misión en Curso</span>
                    </button>
                    <button
                      onClick={() => {
                        localStorage.removeItem('utopia_active_room');
                        setSavedActiveRoomCode(null);
                      }}
                      className="px-3 py-2.5 rounded-xl bg-hud-dark border border-hud-border text-hud-muted hover:text-white font-mono text-xs hover:border-red-500/50"
                      title="Descartar sesión previa"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {/* ACCIONES RÁPIDAS DE LOBBY */}
              <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm mt-1">
                <button
                  onClick={() => {
                    soundEffects.initOnUserInteraction();
                    setShowCreateModal(true);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-hud-cyan to-teal-400 text-black font-mono font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-hud-cyan/30 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Crear Partida</span>
                </button>

                <button
                  onClick={() => {
                    soundEffects.initOnUserInteraction();
                    setTargetPrivateGame(null);
                    setJoinModalInitialCode('');
                    setShowJoinModal(true);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-hud-panel border-2 border-hud-cyan/60 hover:border-hud-cyan text-hud-cyan font-mono font-black text-xs sm:text-sm uppercase tracking-wider shadow-md hover:bg-hud-cyan/10 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  <span>Unirse con Código</span>
                </button>
              </div>
            </div>

            {/* SEPARADOR TÁCTICO */}
            <div className="w-full flex items-center gap-3">
              <div className="flex-1 h-px bg-hud-border/60" />
              <span className="text-[10px] font-mono text-hud-muted uppercase tracking-widest">
                RADAR DE OPERACIONES TÁCTICAS
              </span>
              <div className="flex-1 h-px bg-hud-border/60" />
            </div>

            {/* EXPLORADOR DE OPERACIONES TÁCTICAS (PÚBLICAS Y PRIVADAS) */}
            <GameExplorer
              onJoinGame={(code: string, isPrivate?: boolean, targetGame?: ActiveGameItem) => {
                soundEffects.initOnUserInteraction();
                if (isPrivate && targetGame) {
                  setTargetPrivateGame({ id: targetGame.id, code: targetGame.code, name: targetGame.name });
                  setJoinModalInitialCode('');
                } else {
                  setTargetPrivateGame(null);
                  setJoinModalInitialCode(code);
                }
                setShowJoinModal(true);
              }}
              onCreateGame={() => {
                soundEffects.initOnUserInteraction();
                setShowCreateModal(true);
              }}
            />
          </div>

          {/* PIE DE PÁGINA */}
          <div className="relative z-10 text-center text-[10px] font-mono text-hud-muted pt-4 border-t border-hud-border/40">
            Desarrollado para Utopia • Supabase Realtime • MapLibre OpenFreeMap • Web Audio API
          </div>
        </div>
      )}

      {/* 2. HUD DE JUEGO (SI ESTÁ EN CURSO) */}
      {room && myPlayer && room.status === 'playing' && (
        <>
          <TacticalHeader
            roomCode={room.code}
            myPlayer={myPlayer}
            players={players}
            monster={monster}
            isRadarActive={isRadarActive}
            radarTimeRemaining={radarRemaining}
            stealthMode={stealthMode}
            onToggleStealth={() => {
              const next = !stealthMode;
              soundEffects.setStealthMode(next);
              setStealthMode(next);
            }}
            distToMonster={distToMonster}
            onCancelGame={handleCancelGame}
            onLeaveGame={handleLeaveGame}
          />

          {/* BARRA DE ACCIONES INFERIOR ORGANIZADA (MOCHILA + ARMA + HABILIDAD/CURA) */}
          <div className="hud-bottom-bar fixed bottom-4 left-3 right-3 flex items-center gap-2 z-50 pointer-events-none pb-[env(safe-area-inset-bottom,0.5rem)]">
            <WeaponWheel
              weapon={myPlayer.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[myPlayer.role]}
              distToMonster={distToMonster}
              isInRange={
                distToMonster <=
                ((myPlayer.equippedWeapon?.rangeMeters ?? 25) *
                  (isRoleSkillActive && myPlayer.role === 'marksman' ? 1.5 : 1))
              }
              isFiring={isFiringWeapon || isMapShooting}
              isCriticallyWounded={myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded'}
              backpackItemCount={myPlayer.inventory?.length ?? 2}
              onOpenBackpack={() => setIsBackpackOpen(true)}
              onAttack={manualAttack}
            />

            <RoleSkillButton
              role={myPlayer.role}
              cooldownRemaining={roleSkillCooldown}
              isActive={isRoleSkillActive || isRadarActive}
              onActivate={handleActivateRoleSkill}
              isAlive={myPlayer.isAlive}
              isCriticallyWounded={myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded'}
            />
          </div>

          {/* MODAL DE MOCHILA E INVENTARIO */}
          <BackpackModal
            isOpen={isBackpackOpen}
            onClose={() => setIsBackpackOpen(false)}
            inventory={myPlayer.inventory || getDefaultInventoryForRole(myPlayer.role)}
            pets={myPlayer.pets || []}
            equippedItemId={myPlayer.equippedItemId || myPlayer.equippedWeapon?.id}
            onEquipItem={handleEquipItem}
            onDropItem={handleDropItem}
            nearbyDroppedItems={nearbyDroppedItems}
            onPickDroppedItem={handlePickDroppedItem}
          />

          {/* OVERLAY DE ESTADO HERIDO DE MUERTE (VIGNETTE ROJA Y BRÚJULA AL HOSPITAL) */}
          {(myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded') && (
            <CriticallyWoundedOverlay
              playerCoord={{
                lat: myPlayer.lat ?? room.centerLat,
                lng: myPlayer.lng ?? room.centerLng,
              }}
              hospital={nearestHospital || hospitalStructure}
            />
          )}

          {/* CONTENEDOR FLEXBOX VERTICAL PARA ALERTAS CENTRALES (Prioridad z-40, centro superior despejado) */}
          <div className="fixed top-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-40 pointer-events-none w-full max-w-sm px-4">
            {/* BANNER DE ESTADO EN INTERIOR DE ESTRUCTURA (HOSPITAL O REFUGIO) */}
            {currentBuilding &&
              !isHospitalModalOpen &&
              !isCombatArenaOpen &&
              (currentBuilding.type === 'shelter' ||
                !(myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded')) && (
                <IndoorStatusBanner
                  building={currentBuilding}
                  isFullyHealed={isSquadFullyHealed}
                  onEnterHospital={() => {
                    setIsHospitalModalOpen(true);
                    cancelMovementRef.current();
                  }}
                />
              )}

            {/* AVISO TÁCTICO: FUERA DEL ÁREA DE JUEGO */}
            {isOutOfPlayArea && (
              <div className="pointer-events-auto w-full bg-red-950/90 border-2 border-red-500 text-red-200 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 animate-pulse">
                <span className="text-xl shrink-0">⚠️</span>
                <div className="flex-1 text-xs font-mono min-w-0">
                  <span className="font-bold text-red-400 block uppercase tracking-wider truncate">
                    Fuera de Operaciones
                  </span>
                  <span className="text-[11px] leading-tight block text-red-200 truncate">
                    Estás a <strong className="text-white">{outOfAreaMeters}m</strong> del perímetro.
                    {room.movementMode === 'gps'
                      ? ' Acércate a la zona para combatir.'
                      : ' Toca dentro del círculo para volver.'}
                  </span>
                </div>
              </div>
            )}

            {/* AVISO TÁCTICO: HUIDA ACTIVA (5s) */}
            {fleeImmunityUntil > Date.now() && (
              <div className="pointer-events-auto w-full bg-amber-950/90 border-2 border-amber-400 text-amber-200 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center justify-between gap-2.5 animate-pulse">
                <div className="flex items-center gap-2">
                  <Footprints className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="text-xs font-mono font-black uppercase tracking-wider">
                    ¡HUIDA ACTIVA! Aléjate del monstruo (+30% Sprint)
                  </span>
                </div>
                <span className="font-mono font-black text-sm text-amber-300">
                  {Math.max(1, Math.ceil((fleeImmunityUntil - Date.now()) / 1000))}s
                </span>
              </div>
            )}
          </div>

          {!isHospitalModalOpen && <CombatLog messages={combatLogs} onDismiss={handleDismissLog} />}

          {/* OVERLAY DE MODO FANTASMA CUANDO EL JUGADOR ESTÁ MUERTO */}
          {!myPlayer.isAlive && (
            <GhostOverlay
              reviveProgressSeconds={reviveProgress}
              reviveRequiredSeconds={getReviveDurationSeconds(myPlayer.role)}
              isBeingRevived={revivingPlayerId === myPlayer.id}
              isMonsterNearby={distToMonster < 40}
              onSendPing={handleGhostPing}
            />
          )}
        </>
      )}

      {/* 3. SALA DE ESPERA (LOBBY PRE-PARTIDA) */}
      {room && myPlayer && room.status === 'lobby' && (
        <WaitingRoom
          room={room}
          players={players}
          myPlayerId={myPlayer.id}
          isHost={isHost}
          onStartGame={handleStartGame}
          onLeaveRoom={isHost ? handleCancelGame : handleLeaveGame}
        />
      )}

      {/* 4. MODAL DE VICTORIA */}
      {room && room.status === 'victory' && (
        <VictoryModal
          players={players}
          myPlayer={myPlayer}
          currentUserId={myPlayer?.id || myPlayer?.userId}
          startedAt={room.startedAt}
          winnerNickname={room.winner}
          onRestart={() => {
            if (room?.id) {
              try {
                localStorage.removeItem(`utopia_chest_progress_${room.id}`);
                clearPlayerSessionSnapshot(room.id);
              } catch {
                // Ignorar
              }
            }
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
            setRoom(null);
            setMyPlayer(null);
            setPlayers([]);
            setCrates([]);
            setDroppedItems([]);
            setWildPets([]);
            setChestPhase(1);
            setChestStep(0);
            setIsChestLockModalOpen(false);
            setIsChestInteractedGlobally(false);
          }}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {/* 5. MODAL DE DERROTA */}
      {room && room.status === 'defeat' && (
        <DefeatModal
          players={players}
          onRestart={() => {
            if (room?.id) {
              try {
                localStorage.removeItem(`utopia_chest_progress_${room.id}`);
                clearPlayerSessionSnapshot(room.id);
              } catch {
                // Ignorar
              }
            }
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
            setRoom(null);
            setMyPlayer(null);
            setPlayers([]);
          }}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {/* MODALES FLOTANTES */}
      {showCreateModal && (
        <CreateRoomModal
          onConfirm={handleCreateRoom}
          onCancel={() => setShowCreateModal(false)}
        />
      )}

      {showJoinModal && (
        <JoinRoomModal
          initialCode={joinModalInitialCode}
          targetPrivateGame={targetPrivateGame}
          onConfirm={handleJoinRoom}
          onCancel={() => {
            setShowJoinModal(false);
            setTargetPrivateGame(null);
          }}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal onClose={() => setShowLeaderboard(false)} />
      )}

      {/* 4. MODALES DE COMBATE EN TIEMPO REAL Y COFRE TÁCTICO */}
      {room && myPlayer && isCombatArenaOpen && currentDuelMonster && (
        <CombatArena
          isOpen={isCombatArenaOpen}
          myPlayer={myPlayer}
          monster={currentDuelMonster}
          isRoleSkillActive={isRoleSkillActive}
          onAttack={handleArenaAttack}
          onPlayerDamaged={handleArenaPlayerDamaged}
          onPetDamaged={(updatedPets) => {
            setMyPlayer((prev) => (prev ? { ...prev, pets: updatedPets } : null));
            if (myPlayerRef.current) {
              myPlayerRef.current = { ...myPlayerRef.current, pets: updatedPets };
            }
            setPlayers((prev) =>
              prev.map((p) => (p.id === myPlayer.id ? { ...p, pets: updatedPets } : p))
            );
            if (myPlayer.lat && myPlayer.lng) {
              realtimeRef.current.broadcastPlayerMove(
                myPlayer.lat,
                myPlayer.lng,
                myPlayer.hp,
                true,
                myPlayer.status,
                myPlayer.isCriticallyWounded,
                myPlayer.insideBuildingId,
                myPlayer.insideBuildingType,
                updatedPets
              );
            }
          }}
          onAddLog={addLog}
          onFlee={handleArenaFlee}
          onClose={handleArenaClose}
        />
      )}

      {/* 4.1. MODAL DE ARENA DE COMBATE PVP EN TIEMPO REAL */}
      {room && myPlayer && isPvPModalOpen && pvpCombatId && pvpOpponentPlayerId && (
        <PvPArena
          isOpen={isPvPModalOpen}
          combatId={pvpCombatId}
          myPlayer={myPlayer}
          opponentPlayer={
            players.find((p) => p.id === pvpOpponentPlayerId) || {
              id: pvpOpponentPlayerId,
              userId: pvpOpponentPlayerId,
              gameId: room.id,
              nickname: 'Oponente',
              role: 'tank',
              hp: 450,
              maxHp: 450,
              isAlive: true,
              lat: myPlayer.lat,
              lng: myPlayer.lng,
              damageDealt: 0,
              revivesDone: 0,
              cratesOpened: 0,
              monsterKills: 0,
            }
          }
          queuedMonster={queuedMonster}
          isRoleSkillActive={isRoleSkillActive}
          onPlayerDamaged={(newHp) => {
            if (newHp <= 0) {
              markMyselfDowned();
              return;
            }
            setMyPlayer((prev) => (prev ? { ...prev, hp: newHp } : null));
            setPlayers((prev) =>
              prev.map((p) => (p.id === myPlayer.id ? { ...p, hp: newHp } : p))
            );
            if (myPlayerRef.current) {
              myPlayerRef.current.hp = newHp;
              syncPlayerToSupabase(myPlayerRef.current);
            }
          }}
          onOpponentDamaged={(newHp) => {
            setPlayers((prev) =>
              prev.map((p) => (p.id === pvpOpponentPlayerId ? { ...p, hp: newHp } : p))
            );
          }}
          onPvPVictory={handlePvPVictory}
          onPvPDefeat={handlePvPDefeat}
          onFlee={handlePvPFlee}
          onClose={() => {
            setIsPvPModalOpen(false);
            isPvPModalOpenRef.current = false;
            // El rival ha huido: respetar su inmunidad en vez de reabrir el duelo al instante
            const truceEnd = Date.now() + 8000;
            setFleeImmunityUntil(truceEnd);
            fleeImmunityUntilRef.current = truceEnd;
          }}
        />
      )}

      {/* 5. MODAL TÁCTICO DEL HOSPITAL DE CAMPAÑA */}
      {room && myPlayer && (
        <HospitalModal
          isOpen={isHospitalModalOpen}
          player={myPlayer}
          myPlayer={myPlayer}
          onClose={() => {
            setIsHospitalModalOpen(false);
            isHospitalModalOpenRef.current = false;
          }}
          onHealTick={handleHospitalHealTick}
          onDischargeComplete={handleHospitalDischargeComplete}
          onUpdatePlayer={setMyPlayer}
          onAddLog={addLog}
        />
      )}

      {Boolean(myPlayer && isChestLockModalOpen && !isCombatArenaOpen && !isPvPModalOpen) && (
        <ChestLockModal
          isOpen={isChestLockModalOpen && !isCombatArenaOpen && !isPvPModalOpen}
          currentPhase={chestPhase}
          currentStep={chestStep}
          currentChestIndex={currentChestIndex}
          totalChests={3}
          distToMonster={distToMonster}
          isMonsterAlive={isMonsterAlive(monster)}
          isGuarded={isChestGuarded}
          onStepSuccess={handleChestStepSuccess}
          onChestDecrypted={handleChestDecrypted}
          onVictory={handleChestDecrypted}
          onClose={handleCloseChestModal}
        />
      )}

      {/* OVERLAY DE CANCELACIÓN DE PARTIDA */}
      {cancelledAlertMessage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-hud-dark border-2 border-red-500 rounded-2xl p-6 max-w-sm w-full text-center flex flex-col items-center gap-3 shadow-2xl shadow-red-500/30 animate-pulse">
            <span className="text-4xl">⚠️</span>
            <h2 className="text-base font-mono font-black text-red-400 uppercase tracking-wider">
              {cancelledAlertMessage}
            </h2>
            <p className="text-xs font-mono text-hud-muted">
              Redirigiendo al lobby táctico principal...
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
export default App;
