import { soundEffects } from '../../../services/soundEffects';
import { ensureAnonymousAuth, supabase } from '../../../lib/supabase';
import {
  getMaxHpForRole,
  getDefaultInventoryForRole,
  getBestWeaponInInventory,
  inventoryItemToWeapon,
} from '../../../services/combatEngine';
import { getRandomSpawnPointInPlayArea } from '../../../services/geoUtils';
import { DEFAULT_PLAYER_SPEED } from '../../../types/game';
import {
  createSequentialMonster,
  generateInitialCrates,
  generateWildPets,
} from '../../../services/mapEntities';
import {
  clearPlayerSessionSnapshot,
  keepRoomInUrl,
  rememberNickname,
  savePlayerSessionSnapshot,
} from '../services/playerSession';
import type {
  PlayerRole,
  Coordinates,
  PlayerSpeed,
  GameRoom,
  InventoryItem,
  Pet,
  PlayerStatus,
  Weapon,
  Player,
  Monster,
  SupplyCrate,
  WildPet,
  DroppedItem,
} from '../../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { SafeZonesApi } from './useSafeZones';
import type { MovementApi } from './useMovement';

/** Unirse a una sala o reconectar. */
export function useJoinRoom({
  currentUserId, setSavedActiveRoomCode, setJoinModalInitialCode, setShowJoinModal, addLog,
  lastPvPDownedAtRef, setMonster, setMonsters, setPlayers, setCrates, setWildPets, setDroppedItems,
  setCurrentChestIndex, currentChestIndexRef, setIsPvPModalOpen, isPvPModalOpenRef, setPvpCombatId,
  pvpCombatIdRef, setPvpOpponentPlayerId, pvpOpponentPlayerIdRef, setFleeImmunityUntil,
  fleeImmunityUntilRef, isPlayerInSafeZone, structures, setRealtimeEpoch, setRoom, setMyPlayer,
  resetPosition, handleJoinRoomRef, forgetPreviousMatch, setIsInviteLink,
  countedGoldenChestsRef,
}: GameState & TacticalLogApi & PlayerPersistenceApi & SafeZonesApi & MovementApi) {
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
      eventsEnabled: gameData.events_enabled ?? false,
      goldenClaims: gameData.golden_claims ?? {},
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
      chestsOpened: playerData.chests_opened ?? 0,
      chests_opened: playerData.chests_opened ?? 0,
      isHost: gameData.host_id === userId,
      inventory: restoredInventory,
      pets: restoredPets,
      equippedWeapon: restoredEquippedWeapon,
      equippedItemId: restoredEquippedItemId,
    };

    rememberNickname(player.nickname);
    keepRoomInUrl(gameData.code);

    // Cargar todos los compañeros de escuadra registrados en la sala
    const { data: teammatesData } = await (supabase
      .from('players') as any)
      .select('*')
      .eq('game_id', gameData.id);

    // A partir de aquí no hay esperas: la partida anterior se cambia por la nueva de una vez
    forgetPreviousMatch();
    // Los cofres dorados ya abiertos vienen sumados en `players.chests_opened`
    countedGoldenChestsRef.current = new Set(Object.keys(currentRoom.goldenClaims ?? {}));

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
            maxHp: d.max_hp || getMaxHpForRole(teammateRole),
            isAlive: d.is_alive,
            status: teammateStatus,
            isCriticallyWounded: teammateStatus === 'critically_wounded',
            lat: d.lat ?? gameData.center_lat,
            lng: d.lng ?? gameData.center_lng,
            damageDealt: d.damage_dealt,
            revivesDone: d.revives_done,
            cratesOpened: d.crates_opened,
            monsterKills: d.monster_kills,
            chestsOpened: d.chests_opened ?? 0,
            chests_opened: d.chests_opened ?? 0,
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
    setIsInviteLink(false);
  };
  handleJoinRoomRef.current = handleJoinRoom;

  return {
    handleJoinRoom,
  };
}

export type JoinRoomApi = ReturnType<typeof useJoinRoom>;
