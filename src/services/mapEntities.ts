import type {
  Pet,
  PetType,
  WildPet,
  Coordinates,
  SupplyCrate,
  CrateType,
  Weapon,
  WeaponType,
  Monster,
  DroppedItem,
  InventoryItem,
  MapStructure,
  Player,
} from '../types/game';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getRandomPointInCircle, getDistanceMeters, getBearing, getDestinationPoint } from './geoUtils';
import { generateMapStructures } from './mapStructures';
import { getWeapon } from './combatEngine';
import { getModeContent, type MonsterVisualConfig } from './modeContent';

/**
 * Emite un evento broadcast inmediato al canal de la sala cuando se engendra una entidad (cajas, mascotas o botín)
 */
export const broadcastSpawnEntity = async (
  channel: RealtimeChannel | null | undefined,
  entityType: 'crate' | 'pet' | 'dropped_item',
  entityData: any
) => {
  if (!channel) return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'entity_spawned',
      payload: {
        type: entityType,
        entity: entityData,
        timestamp: Date.now(),
      },
    });
  } catch (err) {
    console.warn(`[mapEntities] Error al emitir broadcast entity_spawned (${entityType}):`, err);
  }
};

/**
 * Emite un evento broadcast inmediato al canal de la sala cuando se retira/recoge una entidad
 */
export const broadcastCollectEntity = async (
  channel: RealtimeChannel | null | undefined,
  entityType: 'crate' | 'pet' | 'dropped_item',
  entityId: string
) => {
  if (!channel) return;
  try {
    await channel.send({
      type: 'broadcast',
      event: 'entity_collected',
      payload: {
        type: entityType,
        entityId,
      },
    });
  } catch (err) {
    console.warn(`[mapEntities] Error al emitir broadcast entity_collected (${entityType}):`, err);
  }
};

/**
 * Radio de proximidad táctico para adopción/recolección de mascotas silvestres en el mapa (igualado al botín, 25m)
 */
export const PET_ADOPTION_RADIUS_METERS = 25;

/**
 * Capacidad máxima de mascotas en la comitiva activa por jugador
 */
export const MAX_PETS_PER_PLAYER = 3;

/**
 * Límite máximo de armas/loot sin recoger simultáneamente en el mapa (control de densidad)
 */
export const MAX_UNCLAIMED_LOOT = 3;

/**
 * Límite máximo de mascotas silvestres libres simultáneamente en el mapa (control de densidad)
 */
export const MAX_UNCLAIMED_WILD_PETS = 3;

/**
 * Determina si una mascota silvestre está activa en el terreno y disponible para adopción
 */
export function isWildPetActive(pet: WildPet | null | undefined): boolean {
  if (!pet) return false;
  return !pet.isTamed && !pet.isCollected;
}

/**
 * Determina si una caja de suministros o airdrop está activa en el mapa y no ha sido abierta o saqueada
 */
export function isSupplyCrateActive(crate: SupplyCrate | null | undefined): boolean {
  if (!crate) return false;
  return !crate.opened && !crate.isCollected && !crate.looted;
}

/**
 * Determina si un objeto/arma descartada en el suelo está activo y no ha sido recogido
 */
export function isDroppedItemActive(item: DroppedItem | null | undefined): boolean {
  if (!item) return false;
  return !item.isCollected;
}

/**
 * Crea una nueva instancia de mascota a partir de un tipo
 */
export function createPet(type: PetType): Pet {
  const cfg = getModeContent().pets[type];
  return {
    id: crypto.randomUUID(),
    type,
    name: cfg.name,
    icon: cfg.icon,
    hp: cfg.hp,
    maxHp: cfg.hp,
    damage: cfg.damage,
    attackIntervalMs: cfg.attackIntervalMs,
    isWounded: false,
  };
}

/**
 * Spawnea mascotas silvestres en el área operativa del juego
 */
export function generateWildPets(
  center: Coordinates,
  playAreaRadius: number,
  count: number = 1
): WildPet[] {
  const petTypes: PetType[] = ['dog', 'drone', 'electric_mouse', 'rabbit', 'cat', 'med_bot'];
  const wildPets: WildPet[] = [];

  // Barajar tipos para máxima variedad
  const shuffledTypes = [...petTypes].sort(() => 0.5 - Math.random());

  const spawnCount = Math.max(1, count);

  for (let i = 0; i < spawnCount; i++) {
    const type = shuffledTypes[i % shuffledTypes.length];
    // Evitar que aparezcan exactamente en el centro o en el borde exterior
    const point = getRandomPointInCircle(center, playAreaRadius * 0.75);
    const pet = createPet(type);

    wildPets.push({
      id: `pet_${crypto.randomUUID()}`,
      pet,
      lat: point.lat,
      lng: point.lng,
      spawnedAt: Date.now(),
      isTamed: false,
      isCollected: false,
      interactionRadius: 25,
    });
  }

  return wildPets;
}

/**
 * Genera una única mascota silvestre aleatoria para los ciclos periódicos progresivos
 */
export function generateSingleWildPet(
  center: Coordinates,
  playAreaRadius: number,
  existingTypes: PetType[] = []
): WildPet {
  const petTypes: PetType[] = ['dog', 'drone', 'electric_mouse', 'rabbit', 'cat', 'med_bot'];
  const availableTypes = petTypes.filter((t) => !existingTypes.includes(t));
  const selectedType =
    availableTypes.length > 0
      ? availableTypes[Math.floor(Math.random() * availableTypes.length)]
      : petTypes[Math.floor(Math.random() * petTypes.length)];

  const point = getRandomPointInCircle(center, playAreaRadius * 0.75);
  return {
    id: `pet_${crypto.randomUUID()}`,
    pet: createPet(selectedType),
    lat: point.lat,
    lng: point.lng,
    spawnedAt: Date.now(),
    isTamed: false,
    isCollected: false,
    interactionRadius: 25,
  };
}

/**
 * Crea una nueva caja de suministros airdrop que desciende con paracaídas
 */
export function createAirdropCrate(
  center: Coordinates,
  playAreaRadius: number,
  forcedType?: CrateType
): SupplyCrate {
  const dropPoint = getRandomPointInCircle(center, playAreaRadius * 0.75);
  const templates = getModeContent().crateTemplates;
  const template = forcedType
    ? templates.find((t) => t.type === forcedType) || templates[0]
    : templates[Math.floor(Math.random() * templates.length)];

  return {
    id: `crate_${crypto.randomUUID()}`,
    lat: dropPoint.lat,
    lng: dropPoint.lng,
    opened: false,
    isCollected: false,
    looted: false,
    radius: 40,
    droppedAt: Date.now(),
    crateType: template.type,
    weaponReward: template.weapon && getWeapon(template.weapon),
    healReward: template.heal,
    ammoReward: template.ammo,
    isAirdrop: true,
  };
}

/**
 * Genera el lote base mínimo inicial de cajas de suministros (ya sobre el terreno)
 */
export function generateInitialCrates(
  center: Coordinates,
  playAreaRadius: number,
  count: number = 3
): SupplyCrate[] {
  const templates = getModeContent().crateTemplates;
  const crates: SupplyCrate[] = [];
  for (let i = 0; i < count; i++) {
    const template = templates[i % templates.length];
    const dropPoint = getRandomPointInCircle(center, playAreaRadius * 0.75);
    crates.push({
      id: `crate_${crypto.randomUUID()}`,
      lat: dropPoint.lat,
      lng: dropPoint.lng,
      opened: false,
      isCollected: false,
      looted: false,
      radius: 40,
      droppedAt: Date.now() - 15000, // Marcadas como ya aterrizadas para no animar el lote inicial
      crateType: template.type,
      weaponReward: template.weapon && getWeapon(template.weapon),
      healReward: template.heal,
      ammoReward: template.ammo,
      isAirdrop: false,
    });
  }
  return crates;
}

/** Aspecto de un monstruo en el modo activo, por su tipo o su id. */
export const getMonsterVisualConfig = (monster?: Monster | null): MonsterVisualConfig => {
  const { monsters } = getModeContent();
  const key = monster?.type || monster?.id || '';
  return (monsters.find((m) => m.id === key || m.visual.type === key) ?? monsters[monsters.length - 1]).visual;
};

/**
 * Genera coordenadas de custodia para monstruos ancladas alrededor del cofre del tesoro (15m a 35m)
 */
export const spawnNearTreasure = (
  treasureLat: number,
  treasureLng: number,
  offsetMeters: number = 15 + Math.random() * 20
): Coordinates => {
  const angle = Math.random() * 2 * Math.PI;
  const latOffset = (offsetMeters * Math.cos(angle)) / 111139;
  const lngOffset = (offsetMeters * Math.sin(angle)) / (111139 * Math.cos((treasureLat * Math.PI) / 180));
  return {
    lat: treasureLat + latOffset,
    lng: treasureLng + lngOffset,
  };
};

/**
 * Crea una criatura adaptada a la fase secuencial del cofre, anclada en su custodia
 */
export function createSequentialMonster(
  chestIndex: number,
  center: Coordinates,
  playAreaRadius: number
): Monster {
  const { monsters } = getModeContent();
  const config = monsters[Math.min(Math.max(chestIndex - 1, 0), monsters.length - 1)];
  // Anclado obligatoriamente en el tesoro o en un radio de custodia de 15 a 35 metros alrededor de sus coordenadas
  const offsetMeters = 15 + Math.random() * 20;
  const spawnPoint = spawnNearTreasure(center.lat, center.lng, offsetMeters);

  return {
    id: config.id,
    name: config.name,
    type: config.visual.type,
    lat: spawnPoint.lat,
    lng: spawnPoint.lng,
    hp: config.maxHp,
    maxHp: config.maxHp,
    status: 'patrolling',
    state: 'patrol',
    targetPlayerId: null,
    speedMps: config.speedMps,
    isEnraged: false,
    isGuardingChest: true,
    lootDropped: false,
  };
}

/**
 * Genera el botín táctico (un arma de fuego escalada y una caja de vida/botiquín de 100 HP)
 * al ser derrotado un monstruo, aplicando un desfase geodésico de 2 a 3 metros (2.5m)
 * a lados opuestos (NE / SO) para impedir superposiciones con la criatura o entre objetos.
 */
export function generateMonsterLootDrop(
  monster: Monster,
  chestPhase: number = 1
): DroppedItem[] {
  if (
    typeof monster.lat !== 'number' ||
    typeof monster.lng !== 'number' ||
    isNaN(monster.lat) ||
    isNaN(monster.lng)
  ) {
    return [];
  }

  // Desfase geodésico de 2.5 metros:
  // - Arma al Este/Noreste (rumbo 45°)
  // - Caja de Vida al Oeste/Suroeste (rumbo 225°)
  const weaponCoords = getDestinationPoint({ lat: monster.lat, lng: monster.lng }, 2.5, 45);
  const medkitCoords = getDestinationPoint({ lat: monster.lat, lng: monster.lng }, 2.5, 225);

  // 1. Arma táctica escalada según la fase de combate activa
  const weaponPoolByPhase: Record<number, WeaponType[]> = {
    1: ['shotgun', 'rifle', 'pistol'],
    2: ['rifle', 'grenade', 'shotgun'],
    3: ['rocket_launcher', 'grenade', 'rifle'],
  };
  const phasePool = weaponPoolByPhase[chestPhase] || ['rifle', 'shotgun', 'grenade'];
  const chosenWeaponType = phasePool[Math.floor(Math.random() * phasePool.length)];
  const weaponTemplate = getModeContent().weapons[chosenWeaponType];

  const weaponItem: InventoryItem = {
    ...weaponTemplate,
    id: `loot_weapon_${crypto.randomUUID()}`,
  };

  const weaponDrop: DroppedItem = {
    id: `drop_wpn_${crypto.randomUUID()}`,
    item: weaponItem,
    lat: weaponCoords.lat,
    lng: weaponCoords.lng,
    droppedAt: Date.now(),
    droppedBy: monster.name || 'Monstruo',
    isCollected: false,
  };

  // 2. Caja de Vida (Botiquín de campo significativo, restaurando 100 HP)
  const medkitItem: InventoryItem = {
    id: `loot_medkit_${crypto.randomUUID()}`,
    name: 'Botiquín Táctico de Campaña',
    type: 'medkit',
    category: 'health',
    tier: 1,
    damage: 0,
    cadenceMs: 0,
    ammo: 0,
    maxAmmo: 0,
    durability: -1,
    isInfinite: false,
    rangeMeters: 0,
    healValue: 100, // Curación profunda adaptada a la escala de 300 HP
    iconName: 'Heart',
  };

  const medkitDrop: DroppedItem = {
    id: `drop_med_${crypto.randomUUID()}`,
    item: medkitItem,
    lat: medkitCoords.lat,
    lng: medkitCoords.lng,
    droppedAt: Date.now(),
    droppedBy: monster.name || 'Monstruo',
    isCollected: false,
  };

  return [weaponDrop, medkitDrop];
}

/**
 * Genera una nueva ubicación válida dentro del área jugable para el siguiente cofre
 * garantizando una distancia mínima sustancial (mínimo 70m) con respecto a la ubicación del cofre anterior
 * y respecto a la posición actual del jugador, evitando reapariciones inmediatas sobre los cazadores.
 */
export function generateNextChestLocation(
  arg1: Coordinates,
  arg2: Coordinates | number,
  arg3?: Coordinates | number,
  playerLocation?: Coordinates
): Coordinates {
  let previousChest: Coordinates;
  let center: Coordinates;
  let radiusMeters: number;
  let playerLoc: Coordinates | undefined = playerLocation;

  if (typeof arg2 === 'number') {
    // Firma: (center, playAreaRadius, previousLocation, playerLocation)
    center = arg1;
    radiusMeters = arg2;
    previousChest = typeof arg3 === 'object' && arg3 !== null ? arg3 : arg1;
  } else {
    // Firma: (previousLocation, center, radiusMeters, playerLocation)
    previousChest = arg1;
    center = typeof arg2 === 'object' && arg2 !== null ? arg2 : arg1;
    radiusMeters = typeof arg3 === 'number' ? arg3 : 100;
  }

  // Sanitización estricta de radio y coordenadas
  if (!radiusMeters || radiusMeters <= 0 || isNaN(radiusMeters)) {
    radiusMeters = 100;
  }
  if (!center || typeof center.lat !== 'number' || typeof center.lng !== 'number' || isNaN(center.lat) || isNaN(center.lng) || (center.lat === 0 && center.lng === 0)) {
    if (previousChest && typeof previousChest.lat === 'number' && typeof previousChest.lng === 'number' && (previousChest.lat !== 0 || previousChest.lng !== 0)) {
      center = previousChest;
    } else {
      center = { lat: 37.4018, lng: -2.1565 };
    }
  }
  if (!previousChest || typeof previousChest.lat !== 'number' || typeof previousChest.lng !== 'number' || isNaN(previousChest.lat) || isNaN(previousChest.lng)) {
    previousChest = center;
  }

  // Separación mínima obligatoria: adaptada proporcionalmente al radio de la partida (mínimo 20m en 100m)
  const MIN_DISTANCE_FROM_PREVIOUS = Math.min(70, Math.max(Math.round(radiusMeters * 0.4), 20));
  let bestPoint = getRandomPointInCircle(center, radiusMeters * 0.85);
  let maxMinDist = -1;
  let attempts = 0;

  do {
    const candidate = getRandomPointInCircle(center, radiusMeters * 0.85);
    const distPrev = getDistanceMeters(candidate, previousChest);
    const distPlayer = playerLoc && typeof playerLoc.lat === 'number' && !isNaN(playerLoc.lat)
      ? getDistanceMeters(candidate, playerLoc)
      : Infinity;

    const minDist = Math.min(distPrev, distPlayer);
    if (minDist >= MIN_DISTANCE_FROM_PREVIOUS) {
      return candidate;
    }

    if (minDist > maxMinDist) {
      maxMinDist = minDist;
      bestPoint = candidate;
    }
    attempts++;
  } while (attempts < 50);

  // Si tras 50 intentos ningún punto superó MIN_DISTANCE_FROM_PREVIOUS, forzar determinísticamente un punto opuesto
  const fallbackMinDist = Math.min(40, radiusMeters * 0.4);
  if (maxMinDist < fallbackMinDist && previousChest.lat !== 0) {
    const bearing = getBearing(previousChest, center) || 180;
    return getDestinationPoint(previousChest, MIN_DISTANCE_FROM_PREVIOUS, bearing);
  }

  return bestPoint;
}

/**
 * Coordenadas de contingencia táctica predeterminadas para el Hospital de Campaña en Las Meriendas
 */
export const DEFAULT_HOSPITAL_COORDINATES: Coordinates = {
  lat: 37.401,
  lng: -2.1558,
};

/**
 * Radio de acción, protección y curación táctica predeterminado para el Hospital de Campaña (20 metros).
 * Proporciona un margen ajustado y ceñido a la edificación física.
 */
export const DEFAULT_HOSPITAL_RADIUS = 20;

/**
 * Tasa de regeneración acelerada e intensiva del Hospital de Campaña (+60 HP/s).
 */
export const HOSPITAL_HEAL_PER_SECOND = 60;

/**
 * Tasa de regeneración progresiva paulatina en Refugios Tácticos (+15 HP/s).
 * Proporciona un ritmo gradual equivalente al 25% de la velocidad hospitalaria.
 */
export const SHELTER_HEAL_PER_SECOND = 15;

/**
 * Umbral mínimo de salud para salir de estado crítico/herido y restablecer operatividad (20 HP).
 */
export const WOUNDED_SURVIVAL_THRESHOLD = 20;

/**
 * Evalúa de forma unificada e inclusiva si un jugador se encuentra en estado herido, crítico o incapacitado.
 * Salvaguarda contra discrepancias de nomenclatura, diferencias mayúsculas/minúsculas y umbrales de salud.
 */
export function isPlayerWoundedOrCritical(player?: Partial<Player> | null): boolean {
  if (!player) return false;

  // 1. Flag booleano explícito
  if (player.isCriticallyWounded === true) return true;

  // 2. Normalización de enumerados y cadenas de estado (insensible a mayúsculas/minúsculas)
  const statusStr = String(player.status || '').toLowerCase().trim();
  const criticalStatuses = [
    'critically_wounded',
    'wounded',
    'downed',
    'incapacitated',
    'dead',
    'herido',
    'herido de muerte',
    'crítico',
    'critico',
    'inmovilizado',
  ];
  if (criticalStatuses.includes(statusStr) || criticalStatuses.some((st) => statusStr.includes(st))) {
    return true;
  }

  // 3. Vitalidad por debajo del umbral crítico o cero (en Utopia, 0 o 1 HP activa estado herido)
  if (typeof player.hp === 'number' && !isNaN(player.hp)) {
    if (player.hp <= 1) {
      return true;
    }
    if (typeof player.maxHp === 'number' && player.maxHp > 0) {
      if (player.hp / player.maxHp <= 0.05) {
        return true;
      }
    }
  }

  // 4. Flags de compatibilidad adicionales
  if ((player as any).isWounded === true || (player as any).downed === true || (player as any).incapacitated === true) {
    return true;
  }

  return false;
}

/**
 * Encuentra el Hospital de Campaña único dentro de una colección de estructuras.
 */
export function resolveNearestHospital(
  structures: MapStructure[] | undefined | null,
  _playerPos?: Coordinates | undefined | null
): MapStructure | null {
  if (!structures || structures.length === 0) return null;
  return structures.find((s) => {
    const typeStr = String(s.type || '').toLowerCase().trim();
    const idStr = String(s.id || '').toLowerCase().trim();
    const nameStr = String(s.name || '').toLowerCase().trim();
    return (
      (typeStr === 'hospital' || idStr.includes('hospital') || nameStr.includes('hospital')) &&
      typeof s.lat === 'number' &&
      typeof s.lng === 'number' &&
      !isNaN(s.lat) &&
      !isNaN(s.lng) &&
      (s.lat !== 0 || s.lng !== 0)
    );
  }) || null;
}

/**
 * Localiza de forma defensiva y resiliente las coordenadas del Hospital de Campaña único.
 * Garantiza inmutabilidad geográfica: nunca varía ante transiciones de fase de cofres del tesoro.
 * 1. Búsqueda directa en estructuras activas del único Hospital de Campaña.
 * 2. Si no están cargadas, el hospital que `generateMapStructures` coloca para ese centro y radio.
 * 3. Sin un centro válido, coordenadas maestras de Las Meriendas.
 */
export function resolveHospitalCoordinates(
  structures?: MapStructure[] | null,
  center?: Coordinates | null,
  playAreaRadius?: number | null,
  treasureLocation?: Coordinates | null,
  playerPos?: Coordinates | null
): Coordinates {
  // 1. Búsqueda defensiva en estructuras activas del único hospital de campaña
  if (Array.isArray(structures) && structures.length > 0) {
    const hospital = resolveNearestHospital(structures, playerPos);
    if (hospital) {
      return { lat: hospital.lat, lng: hospital.lng };
    }
  }

  // 2. Sin estructuras cargadas: el mismo hospital que se genera para la zona
  if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng) && (center.lat !== 0 || center.lng !== 0)) {
    const hospital = resolveNearestHospital(generateMapStructures(center, playAreaRadius || 100));
    if (hospital) return { lat: hospital.lat, lng: hospital.lng };
  }

  // 3. Contingencia fija de alta fiabilidad en Las Meriendas (garantiza destino válido)
  return { ...DEFAULT_HOSPITAL_COORDINATES };
}
