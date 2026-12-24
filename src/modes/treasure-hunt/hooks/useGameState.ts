import { useState, useRef, useEffect } from 'react';
import type { MonsterAIController, MonsterTaunt } from '../../../services/monsterAI';
import { soundEffects } from '../../../services/soundEffects';
import { useGameRealtime } from './useGameRealtime';
import type {
  GameRoom,
  Player,
  Monster,
  SupplyCrate,
  WildPet,
  DroppedItem,
  GhostPing,
  TacticalLogMessage,
  Coordinates,
  PlayerRole,
} from '../../../types/game';

/** Estado de la partida y referencias que lo reflejan para temporizadores y callbacks. */
export function useGameState() {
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
  // Controladores de IA por monstruo: los crea useMonsterAI y aquí se les indica a quién perseguir
  const monsterAIsRef = useRef<Map<string, MonsterAIController>>(new Map());
  const monsterTauntRef = useRef<MonsterTaunt | null>(null);
  // EVENTOS: jugador al que persigue el monstruo suelto y cofres dorados ya sumados o anunciados
  const monsterHuntRef = useRef<string | null>(null);
  const countedGoldenChestsRef = useRef<Set<string>>(new Set());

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

  // REVANCHA E INVITACIÓN POR ENLACE
  const [rematchInvite, setRematchInvite] = useState<{ code: string; nickname: string } | null>(null);
  const [isRematchLoading, setIsRematchLoading] = useState<boolean>(false);
  const [isInviteLink, setIsInviteLink] = useState<boolean>(false);
  const [showHowToPlay, setShowHowToPlay] = useState<boolean>(false);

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
      monsterAIsRef.current.clear();
      monsterTauntRef.current = null;
      countedGoldenChestsRef.current = new Set();
      droppedMonsterLootIdsRef.current.clear();
      setRematchInvite(null);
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
  // Se asignan más adelante, en useRealtimeSync y useMovement
  const realtimeRef = useRef<ReturnType<typeof useGameRealtime>>(null!);
  const cancelMovementRef = useRef<() => void>(() => {});
  const handleHostMonsterLootDropRef = useRef<((monster: Monster) => void) | null>(null);

  /**
   * Olvida la partida anterior al pasar directamente a otra sala (revancha). Se llama en el mismo
   * bloque síncrono que asigna la nueva sala. Desde el inicio no hay partida previa y no hace nada.
   */
  const forgetPreviousMatch = () => {
    if (!roomRef.current) return;
    roomRef.current = null;
    myPlayerRef.current = null;
    if (chestTransitionCooldownTimerRef.current) clearTimeout(chestTransitionCooldownTimerRef.current);
    chestTransitionCooldownTimerRef.current = null;
    hasTriggeredChestOpenRef.current = false;
    isChestTransitioningRef.current = false;
    setIsChestTransitioning(false);
    lastDecryptedChestLocationRef.current = null;
    monsterAIsRef.current.clear();
    monsterTauntRef.current = null;
    countedGoldenChestsRef.current = new Set();
    droppedMonsterLootIdsRef.current.clear();
    queuedMonsterRef.current = null;
    setQueuedMonster(null);
    setActiveCombatMonsterId(null);
    setIsCombatArenaOpen(false);
    setIsPvPModalOpen(false);
    setPvpCombatId(null);
    setPvpOpponentPlayerId(null);
    setIsHospitalModalOpen(false);
    setIsBackpackOpen(false);
    setFleeImmunityUntil(0);
    setIsRadarActive(false);
    setRadarRemaining(0);
    setIsRoleSkillActive(false);
    setRoleSkillRemaining(0);
    setRoleSkillCooldown(0);
    setRevivingPlayerId(null);
    setReviveProgress(0);
    setGhostPings([]);
    setCombatLogs([]);
    setRematchInvite(null);
  };

  return {
    rematchInvite, setRematchInvite, isRematchLoading, setIsRematchLoading, isInviteLink,
    setIsInviteLink, showHowToPlay, setShowHowToPlay, forgetPreviousMatch,
    cancelledAlertMessage,
    currentUserId, setCurrentUserId, room, setRoom, players, setPlayers, myPlayer, setMyPlayer,
    monster, setMonster, monsters, setMonsters, monstersRef, activeCombatMonsterId,
    setActiveCombatMonsterId, activeCombatMonsterIdRef, monsterAIsRef, monsterTauntRef,
    monsterHuntRef, countedGoldenChestsRef, crates, setCrates, wildPets,
    setWildPets, wildPetsRef, droppedItems, setDroppedItems, droppedItemsRef, isBackpackOpen,
    setIsBackpackOpen, ghostPings, setGhostPings, combatLogs, setCombatLogs, isRadarActive,
    setIsRadarActive, radarRemaining, setRadarRemaining, isRoleSkillActive, setIsRoleSkillActive,
    roleSkillCooldown, setRoleSkillCooldown, setRoleSkillRemaining, isRoleSkillActiveRef,
    lastMapAttackTimeRef, isMapShooting, setIsMapShooting, setChestCountdown, setChestHoldersCount,
    isCombatArenaOpen, setIsCombatArenaOpen, isCombatArenaOpenRef, fleeImmunityUntil,
    setFleeImmunityUntil, fleeImmunityUntilRef, isPvPModalOpen, setIsPvPModalOpen,
    isPvPModalOpenRef, pvpOpponentPlayerId, setPvpOpponentPlayerId, pvpOpponentPlayerIdRef,
    realtimeEpoch, setRealtimeEpoch, lastExternalMonsterTick, setLastExternalMonsterTick,
    pvpCombatId, setPvpCombatId, pvpCombatIdRef, queuedMonsterRef, queuedMonster, setQueuedMonster,
    isHospitalModalOpen, setIsHospitalModalOpen, isHospitalModalOpenRef, lastShelterHealTickRef,
    currentChestIndex, setCurrentChestIndex, currentChestIndexRef, chestPhase, setChestPhase,
    chestStep, setChestStep, isChestLockModalOpen, setIsChestLockModalOpen,
    isChestInteractedGlobally, setIsChestInteractedGlobally, chestPhaseRef, chestStepRef,
    isChestLockModalOpenRef, hasTriggeredChestOpenRef, isChestTransitioning,
    setIsChestTransitioning, isChestTransitioningRef, chestTransitionCooldownTimerRef,
    lastDecryptedChestLocationRef, revivingPlayerId, setRevivingPlayerId, reviveProgress,
    setReviveProgress, showCreateModal, setShowCreateModal, showJoinModal, setShowJoinModal,
    joinModalInitialCode, setJoinModalInitialCode, targetPrivateGame, setTargetPrivateGame,
    showLeaderboard, setShowLeaderboard, stealthMode, setStealthMode, setCancelledAlertMessage,
    savedActiveRoomCode, setSavedActiveRoomCode, handleJoinRoomRef, handleMapClickRef,
    monsterRef, playersRef, myPlayerRef, roomRef, cratesRef, chestCountdownRef,
    chestHoldersCountRef, lastPetCapacityWarningRef, isHostRef, droppedMonsterLootIdsRef,
    realtimeRef, cancelMovementRef, handleHostMonsterLootDropRef,
  };
}

export type GameState = ReturnType<typeof useGameState>;
