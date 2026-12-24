import {
  type Weapon,
  type PlayerRole,
  type SupplyCrate,
  type WeaponType,
  type InventoryItem,
} from '../types/game';
import { getModeContent, type CrateVisualInfo, type ModeContent } from './modeContent';

/**
 * Crea una nueva instancia única de un objeto para el inventario
 */
export function createInventoryItem(type: WeaponType, customAmmo?: number): InventoryItem {
  const config = getModeContent().weapons[type];
  const ammo = customAmmo !== undefined ? customAmmo : config.ammo;
  return {
    ...config,
    id: crypto.randomUUID(),
    ammo,
    durability: config.durability !== -1 ? ammo : -1,
  };
}

/**
 * Convierte un InventoryItem al formato Weapon consumido por el bucle de combate
 */
export function inventoryItemToWeapon(item: InventoryItem): Weapon {
  return {
    id: item.id,
    name: item.name,
    type: (item.rangeMeters ?? 15) > 16 ? 'firearm' : 'melee',
    damage: item.damage,
    rangeMeters: item.rangeMeters ?? 15,
    fireRateMs: item.cadenceMs,
    cadenceMs: item.cadenceMs,
    ammo: item.ammo,
    maxAmmo: item.maxAmmo,
    iconName: item.iconName ?? 'Crosshair',
    tier: item.tier,
    weaponType: item.type as WeaponType,
    isInfinite: item.isInfinite,
    durability: item.durability,
  };
}

/**
 * Retorna el inventario inicial según el rol del jugador
 */
export function getDefaultInventoryForRole(role: PlayerRole): InventoryItem[] {
  const { roles } = getModeContent();
  return (roles[role] ?? roles.scout).weapons.map((type) => createInventoryItem(type));
}

/**
 * Obtiene el arma de mayor tier disponible con munición o infinita en el inventario.
 * Si no quedan armas utilizables en la mochila, recurre a Puños (Tier 0).
 */
export function getBestWeaponInInventory(inventory: InventoryItem[]): InventoryItem {
  const usable = inventory
    .filter((it) => it.category === 'weapon')
    .filter((it) => it.isInfinite || it.ammo > 0);

  if (usable.length === 0) {
    return { ...getModeContent().weapons.fists, id: 'fists_base' };
  }

  // Ordenar de mayor a menor tier
  usable.sort((a, b) => b.tier - a.tier);
  return usable[0];
}

/** Se calculan una vez por modo: hay efectos de React que dependen de recibir siempre el mismo objeto. */
let weaponCache: { content: ModeContent; byType: Record<WeaponType, Weapon>; byRole: Record<PlayerRole, Weapon> } | null = null;

function getWeaponCache() {
  const content = getModeContent();
  if (weaponCache?.content !== content) {
    const build = (type: WeaponType, id: string) => inventoryItemToWeapon({ ...content.weapons[type], id });
    const types = Object.keys(content.weapons) as WeaponType[];
    const roles = Object.keys(content.roles) as PlayerRole[];
    weaponCache = {
      content,
      byType: Object.fromEntries(types.map((type) => [type, build(type, type)])) as Record<WeaponType, Weapon>,
      byRole: Object.fromEntries(
        roles.map((role) => {
          const type = content.roles[role].weapons[0];
          return [role, build(type, `default_${role}_${type}`)];
        })
      ) as Record<PlayerRole, Weapon>,
    };
  }
  return weaponCache;
}

/** Arma de un tipo, con los números del modo activo. */
export const getWeapon = (type: WeaponType): Weapon => getWeaponCache().byType[type];

/** Arma que se saca al quedarse sin munición. */
export const getEmergencyWeapon = (): Weapon => ({ ...getWeapon('axe'), id: 'baseball_bat' });

/** Arma con la que empieza cada rol. */
export const getDefaultWeapon = (role: PlayerRole): Weapon => getWeaponCache().byRole[role];

/**
 * Aplica modificadores de rol al alcance y daño del arma
 */
export function getModifiedWeaponStats(weapon: Weapon, role: PlayerRole): { damage: number; rangeMeters: number } {
  let damage = weapon.damage;
  let rangeMeters = weapon.rangeMeters;

  if (role === 'marksman') {
    // Tirador: +35% de daño a distancia y mayor alcance
    damage = Math.round(damage * 1.35);
    rangeMeters = Math.round(rangeMeters * 1.35);
  }

  return { damage, rangeMeters };
}

/** Vida máxima de un rol en el modo activo. */
export function getMaxHpForRole(role?: PlayerRole | null): number {
  const { roles } = getModeContent();
  return (role ? roles[role] ?? roles.scout : roles.scout).maxHp;
}

/**
 * Retorna el radio de visión de niebla de guerra en metros
 */
export function getVisionRadius(role: PlayerRole, isRadarActive: boolean, hasTacticalDrone: boolean = false): number {
  if (isRadarActive) return 9999; // Revelado global
  const droneBonus = hasTacticalDrone ? 15 : 0;
  if (role === 'scout') return 105 + droneBonus; // Explorador visión extendida
  return 60 + droneBonus; // Estándar
}

/**
 * Retorna el tiempo requerido para revivir en segundos
 */
export function getReviveDurationSeconds(role: PlayerRole): number {
  if (role === 'medic') return 10; // Médico revivido en 10s
  return 20; // Estándar 20s
}

/**
 * Retorna la distancia máxima para poder revivir
 */
export function getReviveDistanceMeters(role: PlayerRole): number {
  if (role === 'medic') return 35; // Médico doble radio efectivo
  return 20; // Estándar 20m
}

export function getWeaponIcon(weaponType?: WeaponType | string): string {
  const icons = getModeContent().icons.weapons;
  if (weaponType === 'rpg') return icons.rocket_launcher;
  return icons[weaponType as WeaponType] ?? icons.fists;
}

/** Tipo de arma que corresponde a cada nivel, para los objetos que solo traen el nivel. */
const WEAPON_TYPE_BY_TIER: WeaponType[] = [
  'fists', 'knife', 'axe', 'pistol', 'shotgun', 'rifle', 'grenade', 'rocket_launcher',
];

/** Icono de un objeto de la mochila o del suelo. */
export function getItemIcon(item: { type?: string; tier?: number; category?: string }): string {
  const { crates, icons } = getModeContent();
  if (item.category === 'health' || item.type === 'medkit') return crates.medkit.icon;
  if (item.category === 'ammo' || item.type === 'ammo') return crates.ammo.icon;
  if (item.type === 'rpg' || (item.type && item.type in icons.weapons)) return getWeaponIcon(item.type);
  return getWeaponIcon(WEAPON_TYPE_BY_TIER[item.tier ?? 0]);
}

/**
 * Retorna la información visual (icono, colores, etiqueta) según el tipo o recompensa de la caja de suministros
 */
export function getCrateVisualInfo(crate: SupplyCrate): CrateVisualInfo {
  const { crates } = getModeContent();
  if (crate.crateType && crates[crate.crateType]) return crates[crate.crateType];

  // Si no se asignó crateType explícito, inferir a partir del arma y recompensas
  const weapon = crate.weaponReward;
  if (weapon?.id === 'assault_rifle') return crates.rifle;
  if (weapon?.id === 'combat_shotgun') return crates.shotgun;
  if (weapon?.id === 'baseball_bat' || weapon?.id === 'tactical_knife' || weapon?.type === 'melee') return crates.melee;
  if (crate.healReward < 50 && crate.ammoReward >= 30) return crates.ammo;
  return crates.medkit;
}
