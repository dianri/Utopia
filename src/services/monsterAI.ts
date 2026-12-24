import type { Monster, Coordinates, Player } from '../types/game';
import { getDistanceMeters, getDestinationPoint, stepTowards, getBearing, getRandomPointInCircle } from './geoUtils';
import { soundEffects } from './soundEffects';
import { spawnNearTreasure } from './mapEntities';
import { getModeContent } from './modeContent';

export interface MonsterAIUpdateResult {
  updatedMonster: Monster;
  attackedPlayerId: string | null;
  attackDamage: number;
  slowedPlayerIds: string[];
  justEnraged: boolean;
  justDied: boolean;
  justRespawned: boolean;
  shouldDropLoot?: boolean;
}

/** Provocación activa de un tanque: mientras dura, los monstruos van a por él. */
export interface MonsterTaunt {
  playerId: string;
  expiresAt: number;
}

/** A partir de esta distancia, el monstruo suelto corre hacia su presa. */
const HUNT_SPRINT_DISTANCE_METERS = 60;

export class MonsterAIController {
  private treasureLocation: Coordinates;
  private centerLocation?: Coordinates;
  private playAreaRadius?: number;
  private patrolRadiusMeters: number = 55;
  private lastAttackTimestamp: number = 0;
  private hadEnraged: boolean = false;
  private speedScale: number = 1;
  private forcedTargetPlayerId: string | null = null;

  constructor(treasureLocation: Coordinates, centerLocation?: Coordinates, playAreaRadius?: number) {
    this.treasureLocation = treasureLocation;
    this.centerLocation = centerLocation;
    this.playAreaRadius = playAreaRadius;
  }

  public setTreasureLocation(coord: Coordinates) {
    this.treasureLocation = coord;
  }

  public setPlayArea(center: Coordinates, radius: number) {
    this.centerLocation = center;
    this.playAreaRadius = radius;
  }

  /** Ajusta persecución y defensa del cofre a la velocidad de la sala (ver getMonsterSpeedScale). */
  public setSpeedScale(scale: number) {
    this.speedScale = scale;
  }

  public setAggroTarget(playerId: string) {
    this.forcedTargetPlayerId = playerId;
  }

  /**
   * Ejecuta un tick de la IA del Monstruo (cada 1000ms en el Host)
   */
  public update(
    monster: Monster,
    players: Player[],
    isChestUnderContest: boolean = false,
    tauntingPlayerId: string | null = null,
    huntedPlayerId: string | null = null
  ): MonsterAIUpdateResult {
    const result: MonsterAIUpdateResult = {
      updatedMonster: { ...monster },
      attackedPlayerId: null,
      attackDamage: 0,
      slowedPlayerIds: [],
      justEnraged: false,
      justDied: false,
      justRespawned: false,
    };

    const now = Date.now();

    // 1. GESTIÓN DE MONSTRUO HERIDO Y TEMPORIZADOR DE REANIMACIÓN TÁCTICA (35s)
    if (
      monster.hp <= 0 ||
      monster.state === 'dead' ||
      monster.state === 'defeated' ||
      monster.state === 'wounded' ||
      monster.status === 'wounded' ||
      monster.status === 'defeated'
    ) {
      const REVIVAL_COOLDOWN_MS = 35000; // 35 segundos de convalecencia táctica
      const defeatedTimestamp = monster.defeatedAt || now;
      const elapsedSinceDefeat = now - defeatedTimestamp;

      // Disparador de botín táctico: una única vez por abatimiento
      if (!monster.lootDropped) {
        result.shouldDropLoot = true;
      }

      // Si ha transcurrido el tiempo de convalecencia: ¡REANIMACIÓN COMPLETA!
      if (elapsedSinceDefeat >= REVIVAL_COOLDOWN_MS) {
        result.justRespawned = true;
        this.hadEnraged = false;
        this.forcedTargetPlayerId = null;

        result.updatedMonster = {
          ...monster,
          hp: monster.maxHp,
          status: 'patrolling',
          state: 'patrol',
          defeatedAt: undefined,
          defeatedBy: undefined,
          respawnTimeRemaining: 0,
          targetPlayerId: null,
          isGuardingChest: true,
          isEnraged: false,
          isRespawning: false,
          lootDropped: false, // Resetear bandera al reanimarse para permitir nuevo botín en el siguiente ciclo
        };
        return result;
      }

      // Convalecencia activa: Inmovilizado, sin agresividad y con cuenta regresiva
      const remainingSec = Math.max(1, Math.ceil((REVIVAL_COOLDOWN_MS - elapsedSinceDefeat) / 1000));
      result.updatedMonster = {
        ...monster,
        hp: 0,
        status: 'wounded',
        state: 'wounded',
        defeatedAt: defeatedTimestamp,
        respawnTimeRemaining: remainingSec,
        targetPlayerId: null,
        isGuardingChest: false,
        isEnraged: false,
        isRespawning: false,
        lootDropped: true, // Registrar que el botín de esta baja ya fue procesado
      };
      return result;
    }

    // 2. DETECCIÓN DE FASE 2: ENFURECIMIENTO (HP <= 30%)
    const hpRatio = monster.hp / monster.maxHp;
    let isEnraged = monster.isEnraged;
    let speedMps = getModeContent().combat.monsterChaseSpeedMps * this.speedScale;

    if (hpRatio <= 0.3 && !this.hadEnraged) {
      this.hadEnraged = true;
      isEnraged = true;
      result.justEnraged = true;
      soundEffects.playMonsterRoar();

      // Ralentizar jugadores a menos de 30m durante 5s (solo si están al aire libre y activos)
      players.forEach((p) => {
        if (p.isAlive && p.lat && p.lng && !p.insideBuildingId && !p.isCriticallyWounded && p.status !== 'critically_wounded') {
          const dist = getDistanceMeters(monster, { lat: p.lat, lng: p.lng });
          if (dist <= 35) {
            result.slowedPlayerIds.push(p.id);
          }
        }
      });
    }

    if (isEnraged) {
      speedMps = Math.round(speedMps * 1.4 * 10) / 10; // +40% de velocidad (~4.5 m/s de base)
    }

    // 3. SELECCIÓN DE OBJETIVO (PRIORIZANDO TANQUE O JUGADOR MÁS CERCANO)
    // Los jugadores dentro de refugios/hospital o heridos de muerte son ignorados por el monstruo
    const livingPlayers = players.filter(
      (p) =>
        p.isAlive &&
        p.lat != null &&
        p.lng != null &&
        !p.insideBuildingId &&
        !p.isCriticallyWounded &&
        p.status !== 'critically_wounded'
    );
    let targetPlayer: Player | null = null;

    const aggroRadius = isEnraged ? 120 : 85;

    // La provocación de un tanque manda sobre todo lo demás, incluida la defensa del cofre
    const taunter = tauntingPlayerId ? livingPlayers.find((p) => p.id === tauntingPlayerId) : undefined;
    if (taunter && getDistanceMeters(monster, { lat: taunter.lat!, lng: taunter.lng! }) <= aggroRadius * 1.5) {
      targetPlayer = taunter;
    }

    // Monstruo suelto: busca a su presa a cualquier distancia. De lejos corre para llegar en unos
    // segundos; de cerca persigue a su velocidad normal, para que se pueda escapar.
    const hunted = huntedPlayerId ? livingPlayers.find((p) => p.id === huntedPlayerId) : undefined;
    if (!targetPlayer && hunted) {
      targetPlayer = hunted;
      const distance = getDistanceMeters(monster, { lat: hunted.lat!, lng: hunted.lng! });
      if (distance > HUNT_SPRINT_DISTANCE_METERS) speedMps = Math.max(speedMps, distance / 10);
    }

    // A. Si el cofre está siendo pirateado o manipulado, el monstruo entra en SPRINT DE FURIA DEFENSIVA
    if (!targetPlayer && isChestUnderContest) {
      const defendSpeed = (isEnraged ? 4.2 : 3.8) * this.speedScale; // Sprint drástico de furia defensiva (3.5 - 4.0 m/s)
      const distToChest = getDistanceMeters(monster, this.treasureLocation);

      // Priorizar a jugadores dentro del radio del tesoro (20-30m)
      const defenders = livingPlayers.filter((p) => {
        return getDistanceMeters(this.treasureLocation, { lat: p.lat!, lng: p.lng! }) <= 25;
      });

      if (defenders.length > 0 && distToChest <= 30) {
        // Al llegar al cofre, atacar inmediatamente a los defensores
        const tankDefender = defenders.find((p) => p.role === 'tank');
        targetPlayer = tankDefender || defenders[0];
      } else {
        // Moverse directo a máxima velocidad hacia el cofre del tesoro
        const { position } = stepTowards(monster, this.treasureLocation, defendSpeed, 1000);
        result.updatedMonster = {
          ...monster,
          lat: position.lat,
          lng: position.lng,
          state: 'defend_chest',
          speedMps: defendSpeed,
          isEnraged,
          targetPlayerId: null,
        };
        return result;
      }
    }

    // B. Si un jugador atacó recientemente al monstruo, perseguirlo con máxima prioridad
    if (!targetPlayer && this.forcedTargetPlayerId) {
      const attacker = livingPlayers.find((p) => p.id === this.forcedTargetPlayerId);
      if (attacker && attacker.lat != null && attacker.lng != null) {
        const dist = getDistanceMeters(monster, { lat: attacker.lat, lng: attacker.lng });
        if (dist <= aggroRadius * 1.5) {
          targetPlayer = attacker;
        } else {
          // Se alejó demasiado, olvidar objetivo forzado
          this.forcedTargetPlayerId = null;
        }
      } else {
        this.forcedTargetPlayerId = null;
      }
    }

    // C. Buscar objetivo vivo en rango de agresión (prioridad: Tanque > más cercano)
    if (!targetPlayer) {
      let nearestTank: { player: Player; dist: number } | null = null;
      let nearestOther: { player: Player; dist: number } | null = null;

      livingPlayers.forEach((p) => {
        const dist = getDistanceMeters(monster, { lat: p.lat!, lng: p.lng! });
        if (dist <= aggroRadius) {
          if (p.role === 'tank') {
            if (!nearestTank || dist < nearestTank.dist) {
              nearestTank = { player: p, dist };
            }
          } else {
            if (!nearestOther || dist < nearestOther.dist) {
              nearestOther = { player: p, dist };
            }
          }
        }
      });

      // El tanque atrae la atención si está en rango de agresión
      if (nearestTank) {
        targetPlayer = (nearestTank as { player: Player; dist: number }).player;
      } else if (nearestOther) {
        targetPlayer = (nearestOther as { player: Player; dist: number }).player;
      }
    }

    // 4. EJECUCIÓN DEL MOVIMIENTO
    if (targetPlayer && targetPlayer.lat != null && targetPlayer.lng != null) {
      // ESTADO: PERSECUCIÓN
      const targetCoord: Coordinates = { lat: targetPlayer.lat, lng: targetPlayer.lng };
      const distToTarget = getDistanceMeters(monster, targetCoord);

      // Si está a distancia física válida (<= 28m) y en rango cuerpo a cuerpo (<= 15m)
      if (distToTarget <= 15) {
        if (now - this.lastAttackTimestamp >= 1200) {
          this.lastAttackTimestamp = now;
          result.attackedPlayerId = targetPlayer.id;
          result.attackDamage = isEnraged ? 35 : 24;
          soundEffects.playAlarm();
        }
      }

      // Avanzar hacia el objetivo
      const { position } = stepTowards(monster, targetCoord, speedMps, 1000);
      result.updatedMonster = {
        ...monster,
        lat: position.lat,
        lng: position.lng,
        state: isEnraged ? 'enraged' : 'chase',
        speedMps,
        targetPlayerId: targetPlayer.id,
        isEnraged,
      };
    } else {
      // ESTADO: PATRULLA CIRCULAR LENTA ALREDEDOR DEL COFRE (PASEO: 1.1 M/S)
      const anchorPoint: Coordinates =
        this.treasureLocation && this.treasureLocation.lat && this.treasureLocation.lng
          ? this.treasureLocation
          : { lat: monster.lat, lng: monster.lng };

      // Calculamos el rumbo actual del monstruo respecto al cofre
      const currentBearing = getBearing(anchorPoint, monster);
      // Avanzamos suavemente en la circunferencia (+2 grados por tick de 1s para un paseo continuo a ~1.1 m/s)
      const nextAngle = (currentBearing + 2) % 360;
      const patrolTarget = getDestinationPoint(
        anchorPoint,
        this.patrolRadiusMeters,
        nextAngle
      );

      const patrolSpeed = 1.1; // Paseo lento de patrulla: los jugadores (1.4 m/s) son notablemente más rápidos
      const { position } = stepTowards(monster, patrolTarget, patrolSpeed, 1000);
      result.updatedMonster = {
        ...monster,
        lat: position.lat,
        lng: position.lng,
        state: 'patrol',
        speedMps: patrolSpeed,
        targetPlayerId: null,
        isEnraged,
      };
    }

    return result;
  }
}

