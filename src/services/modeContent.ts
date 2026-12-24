import type { CrateType, InventoryItem, PetType, PlayerRole, WeaponType } from '../types/game';

/**
 * Contrato entre el motor y los modos de juego. El motor (src/components, src/hooks, src/services) no
 * conoce ningún modo: pide aquí los dibujos, textos y números del que está activo.
 */

export interface MonsterVisualConfig {
  /** Color de sus efectos, como «r,g,b». */
  fxRgb: string;
  type: 'stalker' | 'alpha' | 'colossus';
  defaultName: string;
  label: string;
  icon: string;
  borderColor: string;
  glowColor: string;
  badgeBg: string;
  pingBg: string;
  coreBg: string;
  hpBarColor: string;
  hpBorderColor: string;
  scaleClass: string;
  threatLabel: string;
  threatBadgeBg: string;
  arenaHeaderBadgeBg: string;
  cardBorder: string;
  cardHitBorder: string;
  cardGlow: string;
  cardHitGlow: string;
  cardBgGradient: string;
  cardHeaderBg: string;
  cardHeaderBorder: string;
  cardBadgeBg: string;
  avatarBg: string;
  avatarBorder: string;
  avatarRadialGlow: string;
  eyeColor: string;
  hpBarGradient: string;
  hpBarCriticalGradient: string;
  accentTextColor: string;
}

export interface MonsterContent {
  id: string;
  name: string;
  maxHp: number;
  speedMps: number;
  visual: MonsterVisualConfig;
}

export interface CrateVisualInfo {
  type: CrateType;
  label: string;
  icon: string;
  badgeBg: string;
  borderColor: string;
  textColor: string;
  glowColor: string;
}

export interface CrateTemplate {
  type: CrateType;
  weapon?: WeaponType;
  heal: number;
  ammo: number;
}

export interface PetContent {
  name: string;
  icon: string;
  hp: number;
  damage: number;
  attackIntervalMs: number;
  /** `tip` se lee al adoptarla, en un aviso de dos líneas; `desc`, en la mochila. */
  power: { title: string; tip: string; desc: string };
}

export interface PetRules {
  /** El dueño abre por sí mismo las cajas que tiene a esta distancia; el conejo va a por las demás. */
  cratePickupRadiusMeters: number;
  rabbitFetchRadiusMeters: number;
  rabbitSpeedMps: number;
  dogAlertRadiusMeters: number;
  /** Tiempo sin volver a ladrar a la misma amenaza. */
  dogAlertCooldownMs: number;
  droneRangeMeters: number;
  droneMapDamage: number;
  droneCooldownMs: number;
  mouseStunMs: number;
  mouseStunCooldownMs: number;
  catDodgeChance: number;
  medbotHeal: number;
  medbotIntervalMs: number;
}

export interface CombatRules {
  /** Solo se puede huir de un combate con menos de esta parte de la vida máxima. */
  fleeHpRatio: number;
  /** Velocidad base de los monstruos al perseguir, en m/s. */
  monsterChaseSpeedMps: number;
  /** Multiplicador de esa velocidad cuando la partida va en «Ágil». */
  agileMonsterSpeedScale: number;
}

export interface ModeIcons {
  weapons: Record<WeaponType, string>;
  roles: Record<PlayerRole, string>;
  playerWounded: string;
  playerGhost: string;
  chestActive: string;
  chestGuarded: string;
  chestLooted: string;
  chestKeyChip: string;
  chestDial: string;
  hospital: string;
  hospitalPod: string;
  shelter: string;
}

export interface ModeContent {
  icons: ModeIcons;
  weapons: Record<WeaponType, Omit<InventoryItem, 'id'>>;
  /** La primera arma es la que se lleva equipada. */
  roles: Record<PlayerRole, { maxHp: number; weapons: [WeaponType, ...WeaponType[]] }>;
  /** En orden de aparición. Si un monstruo no se reconoce, se pinta como el último. */
  monsters: [MonsterContent, ...MonsterContent[]];
  pets: Record<PetType, PetContent>;
  petRules: PetRules;
  crates: Record<CrateType, CrateVisualInfo>;
  crateTemplates: [CrateTemplate, ...CrateTemplate[]];
  combat: CombatRules;
}

let activeContent: ModeContent | null = null;

/** Lo llama la app al entrar en un modo, antes de pintar nada suyo. */
export function setModeContent(content: ModeContent) {
  activeContent = content;
}

/** Contenido del modo activo. Se pide al usarlo, nunca al cargar el módulo: aún no habría modo. */
export function getModeContent(): ModeContent {
  if (!activeContent) throw new Error('No hay ningún modo de juego activo (setModeContent)');
  return activeContent;
}
