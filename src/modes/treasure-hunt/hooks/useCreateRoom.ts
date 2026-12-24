import { soundEffects } from '../../../services/soundEffects';
import { ensureAnonymousAuth, supabase } from '../../../lib/supabase';
import { getRandomPointInCircle, getRandomSpawnPointInPlayArea } from '../../../services/geoUtils';
import {
  generateInitialCrates,
  generateWildPets,
  createSequentialMonster,
} from '../../../services/mapEntities';
import { DEFAULT_PLAYER_SPEED } from '../../../types/game';
import {
  getDefaultInventoryForRole,
  getBestWeaponInInventory,
  getMaxHpForRole,
  inventoryItemToWeapon,
} from '../../../services/combatEngine';
import { keepRoomInUrl, rememberNickname, savePlayerSessionSnapshot } from '../services/playerSession';
import type {
  MovementMode,
  PlayerSpeed,
  Coordinates,
  PlayerRole,
  GameRoom,
  Player,
} from '../../../types/game';
import type { GameState } from './useGameState';
import type { MovementApi } from './useMovement';
import { MAX_PLAY_AREA_RADIUS_METERS, MIN_PLAY_AREA_RADIUS_METERS } from '../services/huntRules';

/** Crear una sala como anfitrión. */
export function useCreateRoom({
  currentUserId, setMonster, setMonsters, setCurrentChestIndex, currentChestIndexRef,
  setChestPhase, setChestStep, chestPhaseRef, chestStepRef, setIsChestLockModalOpen,
  setIsChestInteractedGlobally, setRoom, setMyPlayer, setPlayers, setCrates, setWildPets,
  setDroppedItems, resetPosition, setSavedActiveRoomCode, setShowCreateModal, forgetPreviousMatch,
}: GameState & MovementApi) {
  // ==========================================
  // ACCIONES DE LOBBY: CREAR Y UNIRSE
  // ==========================================
  /**
   * `confirmRoom` se llama con la sala ya creada y antes de entrar en ella. Si devuelve false, la
   * sala se cancela y no se entra. Devuelve si se ha entrado en la sala.
   */
  const handleCreateRoom = async (config: {
    roomName: string;
    isPublic: boolean;
    radiusMeters: number;
    movementMode: MovementMode;
    playerSpeed: PlayerSpeed;
    center: Coordinates;
    nickname: string;
    role: PlayerRole;
    eventsEnabled: boolean;
  }, confirmRoom?: (code: string) => Promise<boolean>): Promise<boolean> => {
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

    // Radio dentro de los límites del juego (0.5 a 2 km)
    const safeRadiusMeters = Math.min(
      MAX_PLAY_AREA_RADIUS_METERS,
      Math.max(MIN_PLAY_AREA_RADIUS_METERS, config.radiusMeters || MIN_PLAY_AREA_RADIUS_METERS)
    );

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
      events_enabled: config.eventsEnabled,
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
      const { player_speed, settings, events_enabled, ...legacyPayload } = basePayload;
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
      return false;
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
      return false;
    }

    if (confirmRoom && !(await confirmRoom(gameData.code))) {
      const { error: cancelErr } = await (supabase.rpc as any)('set_game_status', {
        p_game_id: gameData.id,
        p_status: 'cancelled',
      });
      if (cancelErr) console.warn('No se pudo cancelar la sala sobrante:', cancelErr);
      return false;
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
      eventsEnabled: gameData.events_enabled ?? false,
      goldenClaims: gameData.golden_claims ?? {},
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

    forgetPreviousMatch();
    rememberNickname(config.nickname);
    keepRoomInUrl(gameData.code);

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
    return true;
  };

  return {
    handleCreateRoom,
  };
}

export type CreateRoomApi = ReturnType<typeof useCreateRoom>;
