import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Player, Monster, Weapon, Pet } from '../../types/game';
import { isMonsterAlive } from '../../types/game';
import { DEFAULT_WEAPONS_BY_ROLE, getModifiedWeaponStats, getWeaponIcon } from '../../services/combatEngine';
import { getMonsterVisualConfig } from '../../services/mapEntities';
import { soundEffects } from '../../services/soundEffects';
import { useEnemyEvasion } from '../../hooks/useEnemyEvasion';
import { ArenaBackdrop } from './ArenaBackdrop';
import { ArenaFx, centerWithin, getStrikeSound, type ArenaFxHandle } from './ArenaFx';
import { ShieldAlert, Crosshair, Zap, Flame, Target, Footprints, Shield, Skull, Swords, AlertTriangle, Heart } from 'lucide-react';

interface CombatArenaProps {
  isOpen: boolean;
  myPlayer: Player;
  monster: Monster;
  isRoleSkillActive?: boolean;
  onAttack: (damage: number, newHp: number, weapon: Weapon) => void;
  onPlayerDamaged: (damage: number) => void;
  onPetDamaged?: (updatedPets: Pet[]) => void;
  onAddLog?: (message: string, type?: 'info' | 'combat' | 'warning' | 'loot') => void;
  onFlee: () => void;
  onClose: () => void;
}

interface CombatDamageItem {
  id: number;
  text?: string;
  label?: string;
  icon?: string;
  isCrit: boolean;
  isPet?: boolean;
  isIncoming?: boolean;
}

export const CombatArena: React.FC<CombatArenaProps> = ({
  isOpen,
  myPlayer,
  monster,
  isRoleSkillActive = false,
  onAttack,
  onPlayerDamaged,
  onPetDamaged,
  onAddLog,
  onFlee,
  onClose,
}) => {
  const [isAttacking, setIsAttacking] = useState<boolean>(false);
  const [isMonsterAttacking, setIsMonsterAttacking] = useState<boolean>(false);
  const [screenShake, setScreenShake] = useState<boolean>(false);
  const [cardHitAnim, setCardHitAnim] = useState<boolean>(false);
  const [attackCooldown, setAttackCooldown] = useState<number>(0);
  const [damagedPetId, setDamagedPetId] = useState<string | null>(null);
  const [damageNumbers, setDamageNumbers] = useState<CombatDamageItem[]>([]);
  const [missMarkers, setMissMarkers] = useState<{ id: number; x: number; y: number }[]>([]);

  const monsterRef = useRef<Monster>(monster);
  monsterRef.current = monster;

  const myPlayerRef = useRef<Player>(myPlayer);
  myPlayerRef.current = myPlayer;

  const isRoleSkillActiveRef = useRef<boolean>(isRoleSkillActive);
  isRoleSkillActiveRef.current = isRoleSkillActive;

  const onPlayerDamagedRef = useRef(onPlayerDamaged);
  onPlayerDamagedRef.current = onPlayerDamaged;

  const onPetDamagedRef = useRef(onPetDamaged);
  onPetDamagedRef.current = onPetDamaged;

  const onAddLogRef = useRef(onAddLog);
  onAddLogRef.current = onAddLog;

  const onAttackRef = useRef(onAttack);
  onAttackRef.current = onAttack;

  const petsRef = useRef<Pet[]>(myPlayer.pets || []);
  petsRef.current = myPlayer.pets || [];

  const monsterHpRef = useRef<number>(monster.hp);
  monsterHpRef.current = monster.hp;

  const equippedWeapon = myPlayer.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[myPlayer.role];
  const equippedWeaponRef = useRef<Weapon>(equippedWeapon);
  equippedWeaponRef.current = equippedWeapon;

  const weaponStats = getModifiedWeaponStats(equippedWeapon, myPlayer.role);
  const isMarksmanBoosted = isRoleSkillActive && myPlayer.role === 'marksman';
  const effectiveDamage = isMarksmanBoosted ? Math.round(weaponStats.damage * 1.25) : weaponStats.damage;

  const monsterHpPercent = Math.max(0, Math.min(100, Math.round((monster.hp / monster.maxHp) * 100)));
  const myMaxHp = myPlayer.maxHp || (myPlayer.role === 'tank' ? 450 : 300);
  const playerHpPercent = Math.max(0, Math.min(100, Math.round((myPlayer.hp / myMaxHp) * 100)));

  const visual = getMonsterVisualConfig(monster);

  const isMonsterActive = isMonsterAlive(monster);
  const isMonsterNeutralized = !isMonsterActive;
  const isPlayerCriticallyWounded =
    myPlayer.status === 'critically_wounded' ||
    myPlayer.isCriticallyWounded ||
    myPlayer.hp <= 1;

  const lastAttackTimeRef = useRef<number>(0);
  const fxRef = useRef<ArenaFxHandle>(null);
  const targetAreaRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);

  // Motor de Evasión Procedimental del Monstruo (Puntería Activa y Escala Dinámica)
  const isCombatFinished = !isOpen || !isMonsterActive || isPlayerCriticallyWounded;
  const { targetOffset, targetScale, isHitReaction, evasionSpeedClass, triggerHitReaction } = useEnemyEvasion({
    enemyType: monster.type || monster.id,
    isCombatFinished,
  });

  // ==========================================
  // IMPACTO ACERTADO: DISPARO DIRECTO SOBRE EL BLANCO
  // ==========================================
  const handleDirectTargetStrike = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isOpen || isMonsterNeutralized) return;

    const now = Date.now();
    const fireInterval = equippedWeapon.cadenceMs || equippedWeapon.fireRateMs || 400;

    if (now - lastAttackTimeRef.current < fireInterval) {
      return; // En cooldown de arma (respeta cadenceMs)
    }

    // Comprobar munición
    if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
      soundEffects.vibrate(20);
      return;
    }

    lastAttackTimeRef.current = now;

    // Animación visual de disparo e impacto
    setIsAttacking(true);
    setCardHitAnim(true);
    setAttackCooldown(fireInterval);

    // Audio y hápticos
    soundEffects.playGunshot(getStrikeSound(equippedWeapon));
    soundEffects.vibrate(40);

    const isCrit = isMarksmanBoosted || Math.random() < 0.2;
    const finalDamage = isCrit ? Math.round(effectiveDamage * 1.3) : effectiveDamage;
    const newMonsterHp = Math.max(0, monster.hp - finalDamage);

    const area = targetAreaRef.current!.getBoundingClientRect();
    fxRef.current?.strike(equippedWeapon, { x: e.clientX - area.left, y: e.clientY - area.top }, true);
    // Evasión y micro-reacción física refleja; el golpe final lo deja caer en el sitio
    if (newMonsterHp > 0) triggerHitReaction();

    // Número de daño flotante
    const numId = Date.now() + Math.random();
    setDamageNumbers((prev) => [
      ...prev,
      { id: numId, label: `-${finalDamage}`, text: `-${finalDamage}`, isCrit },
    ]);
    setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
    }, 900);

    onAttack(finalDamage, newMonsterHp, equippedWeapon);

    setTimeout(() => {
      setIsAttacking(false);
      setCardHitAnim(false);
    }, 200);
  }, [isOpen, monster.hp, monster.state, equippedWeapon, isMarksmanBoosted, effectiveDamage, onAttack, triggerHitReaction]);

  // ==========================================
  // DISPARO FALLIDO: TOQUE EN EL ÁREA VACÍA DE LA ARENA
  // ==========================================
  const handleMissClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isOpen || isMonsterNeutralized) return;

    const now = Date.now();
    const fireInterval = equippedWeapon.cadenceMs || equippedWeapon.fireRateMs || 400;

    if (now - lastAttackTimeRef.current < fireInterval) {
      return; // En cooldown
    }

    // Comprobar munición
    if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
      soundEffects.vibrate(20);
      return;
    }

    lastAttackTimeRef.current = now;
    setAttackCooldown(fireInterval);

    // Audio y vibración de disparo errado
    soundEffects.playGunshot(getStrikeSound(equippedWeapon));
    soundEffects.vibrate(20);

    // Descontar 1 bala por disparo errado al aire (0 daño infligido)
    onAttack(0, monster.hp, equippedWeapon);

    // Capturar coordenadas relativas del toque para la marca de fallo
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    fxRef.current?.strike(equippedWeapon, { x: clickX, y: clickY }, false);

    const missId = Date.now() + Math.random();
    setMissMarkers((prev) => [...prev, { id: missId, x: clickX, y: clickY }]);
    setTimeout(() => {
      setMissMarkers((prev) => prev.filter((m) => m.id !== missId));
    }, 650);

    // Texto flotante de disparo fallido
    const numId = Date.now() + Math.random();
    setDamageNumbers((prev) => [
      ...prev,
      { id: numId, label: '¡FALLO!', text: '¡FALLO!', isCrit: false },
    ]);
    setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
    }, 750);
  }, [isOpen, monster.hp, monster.state, equippedWeapon, onAttack]);

  // Barra de progreso de recarga / cooldown de ataque
  useEffect(() => {
    if (attackCooldown <= 0) return;
    const interval = setInterval(() => {
      setAttackCooldown((prev) => Math.max(0, prev - 50));
    }, 50);
    return () => clearInterval(interval);
  }, [attackCooldown]);

  // ==========================================
  // ATAQUE AUTOMÁTICO DE MASCOTAS ACTIVAS (CADA attackIntervalMs)
  // ==========================================
  useEffect(() => {
    if (!isOpen || !isMonsterActive) return;

    const currentPets = (myPlayerRef.current.pets || []).filter((p) => !p.isWounded && p.hp > 0);
    if (currentPets.length === 0) return;

    const intervals = currentPets.map((pet) => {
      return setInterval(() => {
        const curMonster = monsterRef.current;
        if (!isOpen || !isMonsterAlive(curMonster)) return;

        // Si la mascota cayó herida durante el combate, cesar su ataque
        const curPet = (myPlayerRef.current.pets || []).find((p) => p.id === pet.id);
        if (!curPet || curPet.isWounded || curPet.hp <= 0) return;

        const dmg = pet.damage;
        const newHp = Math.max(0, curMonster.hp - dmg);

        // Efecto visual y daño flotante de mascota
        const cleanIcon = pet.icon ? pet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png';
        const numId = Date.now() + Math.random();
        setDamageNumbers((prev) => [
          ...prev,
          {
            id: numId,
            icon: cleanIcon,
            label: `${pet.name}: -${dmg} HP`,
            text: `🐾 ${pet.name}: -${dmg} HP`,
            isCrit: false,
            isPet: true,
          },
        ]);
        setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
        }, 800);

        // Pequeño sonido de impacto asistido
        soundEffects.playGunshot('melee');
        onAttackRef.current(dmg, newHp, equippedWeaponRef.current);
      }, pet.attackIntervalMs || 2000);
    });

    return () => {
      intervals.forEach(clearInterval);
    };
  }, [isOpen, isMonsterActive]);

  // ==========================================
  // BUCLE PERIÓDICO CONTINUO DE ATAQUE DEL MONSTRUO (2.5S NORMAL / 1.8S EN FURIA)
  // ==========================================
  useEffect(() => {
    if (!isOpen || !isMonsterActive || isPlayerCriticallyWounded) {
      return;
    }

    // Cadencia normal: 2.5s. Si está en furia: ataque más rápido (1.8s)
    const attackCadenceMs = monster.isEnraged ? 1800 : 2500;
    // Daño normal (24) o potenciado en furia (34)
    const baseDamage = 24;
    const currentDamage = monster.isEnraged ? Math.round(baseDamage * 1.4) : baseDamage;

    const attackInterval = setInterval(() => {
      const curMonster = monsterRef.current;
      const curPlayer = myPlayerRef.current;

      if (!isOpen || !isMonsterAlive(curMonster)) {
        return;
      }

      if (
        curPlayer.status === 'critically_wounded' ||
        curPlayer.isCriticallyWounded ||
        curPlayer.hp <= 1
      ) {
        return;
      }

      // Habilidad pasiva del Gato Callejero: +10% evasión
      const hasActiveCat = (curPlayer.pets || []).some((p) => p.type === 'cat' && !p.isWounded && p.hp > 0);
      if (hasActiveCat && Math.random() < 0.1) {
        const catPet = (curPlayer.pets || []).find((p) => p.type === 'cat');
        const cleanIcon = catPet?.icon ? catPet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-cat.png';
        const numId = Date.now() + Math.random();
        setDamageNumbers((prev) => [
          ...prev,
          {
            id: numId,
            icon: cleanIcon,
            label: '¡ESQUIVADO!',
            text: '🐈 ¡ESQUIVADO!',
            isCrit: true,
            isPet: true,
          },
        ]);
        setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
        }, 1000);
        return;
      }

      // Mitigación del rol Tanque
      const isShielded = isRoleSkillActiveRef.current && curPlayer.role === 'tank';
      const effectiveMonsterDamage = isShielded ? Math.max(1, Math.round(currentDamage * 0.5)) : currentDamage;

      // Obtener la comitiva actual desde la referencia estable
      const currentPets = myPlayerRef.current.pets || [];

      // Localizar la primera mascota con vida disponible
      const targetPetIndex = currentPets.findIndex(
        (p) => !p.isWounded && p.hp > 0
      );

      if (targetPetIndex !== -1 && onPetDamagedRef.current) {
        // --- 1. IMPACTO ABSORBIDO POR EL ESCUDO TÁCTICO DE MASCOTAS ---
        const targetPet = currentPets[targetPetIndex];
        const remainingHp = Math.max(0, targetPet.hp - effectiveMonsterDamage);
        const isWounded = remainingHp <= 0;

        const updatedPets = currentPets.map((p, idx) =>
          idx === targetPetIndex ? { ...p, hp: remainingHp, isWounded } : p
        );

        // Actualizar la referencia mutable inmediatamente para el próximo tick
        myPlayerRef.current = {
          ...myPlayerRef.current,
          pets: updatedPets,
        };
        petsRef.current = updatedPets;

        // Actualizar estado de esa mascota en concreto en el componente padre / Supabase
        onPetDamagedRef.current(updatedPets);

        // Feedback audiovisual de impacto en la mascota
        setIsMonsterAttacking(true);
        setScreenShake(true);
        setDamagedPetId(targetPet.id);
        setTimeout(() => setDamagedPetId(null), 600);

        if (curMonster.isEnraged) {
          soundEffects.playMonsterRoar();
        } else {
          soundEffects.playAlarm();
        }
        soundEffects.triggerDamageHaptics();

        // Indicador de daño flotante sobre el escudo
        const cleanIcon = targetPet.icon ? targetPet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png';
        const numId = Date.now() + Math.random();
        setDamageNumbers((prev) => [
          ...prev,
          {
            id: numId,
            icon: cleanIcon,
            label: `${targetPet.name}: -${effectiveMonsterDamage} HP`,
            text: `🛡️ ${targetPet.name}: -${effectiveMonsterDamage} HP`,
            isCrit: isWounded,
            isPet: true,
            isIncoming: true,
          },
        ]);
        setTimeout(() => {
          setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
        }, 1200);

        // Registro táctico en el log de combate
        onAddLogRef.current?.(
          `¡${curMonster.name || 'El monstruo'} atacó a ${targetPet.name}! (-${effectiveMonsterDamage} HP)`,
          'combat'
        );
        if (isWounded) {
          onAddLogRef.current?.(
            `¡${targetPet.name} ha caído herida!`,
            'warning'
          );
        }

        setTimeout(() => {
          setIsMonsterAttacking(false);
          setScreenShake(false);
        }, 400);
      } else {
        // --- 2. IMPACTO DIRECTO AL JUGADOR (SIN MASCOTAS VIVAS) ---
        setIsMonsterAttacking(true);
        setScreenShake(true);
        if (curMonster.isEnraged) {
          soundEffects.playMonsterRoar();
        } else {
          soundEffects.playAlarm();
        }
        soundEffects.triggerDamageHaptics();

        // Evaluar anticipadamente si el impacto es letal para forzar salida inmediata sin retrasos
        const estimatedRemainingHp = myPlayer.hp - currentDamage;
        const isLethal = estimatedRemainingHp <= 1 || myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded';

        // Infligir daño continuo al jugador local (la mitigación de rol se aplica en el manejador central)
        onPlayerDamagedRef.current(currentDamage);
        onAddLogRef.current?.(`¡${curMonster.name || 'El monstruo'} te ha golpeado directamente! (-${currentDamage} HP)`, 'combat');

        if (isLethal) {
          setIsMonsterAttacking(false);
          setScreenShake(false);
          onClose();
          return;
        }

        setTimeout(() => {
          setIsMonsterAttacking(false);
          setScreenShake(false);
        }, 400);
      }
    }, attackCadenceMs);

    return () => {
      clearInterval(attackInterval);
    };
  }, [isOpen, isMonsterActive, monster.isEnraged, isPlayerCriticallyWounded]);

  // Si los HP del jugador caen a 0 o entra en estado crítico, cerrar inmediatamente la arena
  useEffect(() => {
    if (isOpen && (myPlayer.hp <= 1 || myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded')) {
      onClose();
    }
  }, [isOpen, myPlayer.hp, myPlayer.isCriticallyWounded, myPlayer.status, onClose]);

  // Estallido en el sitio donde cae, lo haya abatido quien lo haya abatido
  useEffect(() => {
    if (!isOpen || !isMonsterNeutralized) return;
    fxRef.current?.burst(centerWithin(targetRef.current, targetAreaRef.current), visual.fxRgb);
  }, [isOpen, isMonsterNeutralized]);

  // Si el monstruo muere durante el combate, cerrar tras breve celebración
  useEffect(() => {
    if (isOpen && isMonsterNeutralized) {
      const timer = setTimeout(() => {
        onClose();
      }, 1200);
      return () => clearTimeout(timer);
    }
  }, [isOpen, isMonsterNeutralized, onClose]);

  if (!isOpen) return null;

  const renderWeaponIcon = (_iconName: string) => {
    const iconPath = getWeaponIcon(equippedWeapon.weaponType);
    return <img src={iconPath} alt={equippedWeapon.name} className="w-5 h-5 object-contain" />;
  };

  return (
    <div
      className={`arena-layout fixed inset-0 z-50 bg-slate-950 select-none ${screenShake ? 'arena-shake' : ''}`}
    >
      {/* VIGNETTE DE IMPACTO ROJO AL RECIBIR DAÑO */}
      <div
        className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-200 ${
          isMonsterAttacking
            ? 'opacity-100 bg-red-600/35 ring-[16px] ring-inset ring-red-500'
            : 'opacity-0'
        }`}
      />
      {isMonsterAttacking && (
        <svg
          aria-hidden="true"
          className="arena-claws pointer-events-none fixed inset-0 z-40 w-full h-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          fill="none"
          stroke="#fecaca"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <path pathLength={1} d="M30 12Q44 40 34 74" />
          <path pathLength={1} d="M50 8Q64 40 52 80" />
          <path pathLength={1} d="M70 12Q82 40 70 74" />
        </svg>
      )}

      {/* 1. CARTA CENTRAL DEL MONSTRUO (ESTILO POKÉMON / TÁCTICO) */}
      <div className="arena-target z-20 relative">
        <div
          className={`w-full h-full flex flex-col rounded-2xl bg-gradient-to-b ${visual.cardBgGradient} border-2 transition-transform duration-100 shadow-2xl relative overflow-hidden ${
            cardHitAnim
              ? `${visual.cardHitBorder} ${visual.cardHitGlow}`
              : monster.isEnraged
              ? 'border-orange-500/80 shadow-[0_0_30px_rgba(249,115,22,0.4)]'
              : `${visual.cardBorder} ${visual.cardGlow}`
          }`}
        >
          {/* Cabecera de la carta: Nombre y Tipo */}
          <div className={`shrink-0 px-3 py-2.5 ${visual.cardHeaderBg} border-b ${visual.cardHeaderBorder} flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2 min-w-0">
              <img src={visual.icon} alt="" className="w-6 h-6 object-contain shrink-0" />
              <span className="font-mono font-black text-sm leading-tight text-white uppercase">
                {monster.name || visual.defaultName}
              </span>
            </div>
            {monster.isEnraged ? (
              <span className="shrink-0 px-2 py-1 rounded-md bg-orange-950/80 border border-orange-500 text-orange-300 flex items-center gap-1 text-[10px] font-mono font-bold animate-pulse">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                FURIA ACTIVA
              </span>
            ) : (
              <span className={`shrink-0 px-2 py-1 rounded-md border text-[10px] font-mono font-bold ${visual.threatBadgeBg}`}>
                {visual.threatLabel}
              </span>
            )}
          </div>

          {/* Ilustración / Arena Táctica de Puntería y Evasión del Monstruo */}
          <div
            ref={targetAreaRef}
            className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden cursor-crosshair select-none"
            onClick={handleMissClick}
          >
            <ArenaBackdrop rgb={visual.fxRgb} />
            <ArenaFx ref={fxRef} />

            {/* Avisos tácticos de ataque/apoyo de mascotas en el flanco superior (despejado del centro) */}
            <div className="absolute top-2.5 right-2.5 z-30 pointer-events-none flex flex-col items-end gap-1 max-w-[190px]">
              {damageNumbers
                .filter((n) => n.isPet)
                .map((num) => (
                  <div
                    key={num.id}
                    className="floating-pet-notice pointer-events-none flex items-center gap-1.5 animate-floatNotice px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-amber-500/40 shadow-xl"
                  >
                    {num.icon && (
                      <img
                        src={num.icon.replace(/^\/+/, '/')}
                        alt=""
                        className="h-3.5 w-3.5 object-contain pointer-events-none select-none drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )}
                    <span
                      className={`font-mono font-bold text-[10px] sm:text-[11px] pointer-events-none truncate max-w-[150px] ${
                        num.isIncoming
                          ? 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]'
                          : 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                      }`}
                    >
                      {num.label || num.text}
                    </span>
                  </div>
                ))}
            </div>

            {/* Números de daño directo de disparo del jugador en el centro */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-30">
              {damageNumbers
                .filter((n) => !n.isPet)
                .map((num) => (
                  <div
                    key={num.id}
                    className="floating-direct-hit pointer-events-none absolute flex items-center gap-1 animate-floatUp px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-slate-700/60 shadow-2xl"
                  >
                    <span
                      className={`font-mono font-black text-sm sm:text-base tracking-wide whitespace-nowrap pointer-events-none ${
                        num.label === '¡FALLO!' || num.text === '¡FALLO!'
                          ? 'text-slate-400 drop-shadow-[0_0_8px_rgba(148,163,184,0.8)]'
                          : num.isIncoming
                          ? 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]'
                          : num.isCrit
                          ? 'text-yellow-400 drop-shadow-[0_0_12px_rgba(250,204,21,0.9)]'
                          : 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]'
                      }`}
                    >
                      {num.label || num.text}
                    </span>
                  </div>
                ))}
            </div>

            {/* Marcas momentáneas de disparos fallidos */}
            {missMarkers.map((m) => (
              <div
                key={m.id}
                className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 animate-ping z-20"
                style={{ left: m.x, top: m.y }}
              >
                <div className="relative flex items-center justify-center">
                  <span className="text-red-500 font-bold text-xs">❌</span>
                  <span className="absolute -top-4 text-[10px] font-mono font-bold text-slate-400 bg-black/85 px-1.5 py-0.5 rounded border border-slate-700 whitespace-nowrap shadow-md">
                    ¡FALLO!
                  </span>
                </div>
              </div>
            ))}

            {/* CONTENEDOR DEL MONSTRUO EN MOVIMIENTO EVASIVO Y ESCALA DINÁMICA.
                Aquí va solo la posición: una animación con `transform` la anularía. */}
            <div
              ref={targetRef}
              className={`absolute will-change-transform transition-all ease-out cursor-pointer z-10 ${evasionSpeedClass}`}
              style={{
                transform: `translate3d(${targetOffset.x}px, ${targetOffset.y}px, 0) scale(${
                  isHitReaction ? Number((targetScale * 0.88).toFixed(2)) : targetScale
                })`,
              }}
              onClick={(e) => {
                e.stopPropagation();
                handleDirectTargetStrike(e);
              }}
            >
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                {/* Retícula giratoria: marca la zona que cuenta como acierto */}
                {!isMonsterNeutralized && (
                  <div className="absolute inset-0 rounded-full border-2 border-dashed border-red-500/40 animate-spinSlow pointer-events-none" />
                )}

                {/* La figura no recibe toques, para que la embestida no agrande el blanco */}
                <div
                  className={`pointer-events-none ${
                    isMonsterNeutralized
                      ? 'arena-fall'
                      : isMonsterAttacking
                      ? 'arena-lunge'
                      : isHitReaction
                      ? 'animate-hitShake'
                      : 'arena-idle'
                  }`}
                >
                  <img
                    src={visual.icon}
                    alt={monster.name || visual.label}
                    className="w-[76px] h-[76px] sm:w-[92px] sm:h-[92px] object-contain select-none"
                    style={{ filter: `drop-shadow(0 0 ${monster.isEnraged ? 14 : 8}px rgba(${monster.isEnraged ? '249,115,22' : visual.fxRgb},0.85))` }}
                    draggable={false}
                  />
                </div>
              </div>
            </div>

            {isMonsterNeutralized && (
              <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
                <span className="arena-defeated-stamp px-4 py-1.5 rounded-lg border-2 border-emerald-400 bg-slate-950/90 font-mono font-black text-2xl tracking-widest text-emerald-300">
                  ¡ABATIDO!
                </span>
              </div>
            )}

            {/* Indicador táctico interactivo en la base de la carta */}
            {!isMonsterNeutralized && (
              <div className="absolute bottom-2 inset-x-2 text-center pointer-events-none z-10 flex justify-center">
                <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border border-red-500/40 bg-black/85 shadow-lg text-[10px] sm:text-[11px] font-mono font-bold text-red-300 tracking-wider uppercase max-w-full truncate animate-pulse">
                  <Target className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">
                    {attackCooldown > 0 ? 'RECARGANDO ARMA...' : 'TOCA AL BLANCO PARA DISPARAR'}
                  </span>
                </span>
              </div>
            )}
          </div>

          {/* Barra de Vida Global del Monstruo */}
          <div className={`shrink-0 px-3 py-2.5 bg-slate-950/90 border-t ${visual.cardHeaderBorder} flex flex-col gap-1.5`}>
            <div className="flex items-center justify-between text-xs font-mono">
              <span className={`${visual.accentTextColor} font-bold flex items-center gap-1`}>
                <AlertTriangle className="w-3.5 h-3.5" />
                VITALIDAD COMPARTIDA
              </span>
              <span className="text-white font-black">
                {monster.hp} / {monster.maxHp} HP
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden border border-slate-700/60 p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  monsterHpPercent <= 25
                    ? `bg-gradient-to-r ${visual.hpBarCriticalGradient} animate-pulse`
                    : `bg-gradient-to-r ${visual.hpBarGradient}`
                }`}
                style={{ width: `${monsterHpPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 2. PANEL INFERIOR: ESTADO DEL JUGADOR, MASCOTAS Y ARMA */}
      <div className="arena-status bg-slate-900/90 border-2 border-slate-700/80 rounded-2xl p-3 shadow-2xl z-20 flex flex-col gap-2.5">
        {/* Barra de Vida del Jugador */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-300 font-bold flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              TU ESTADO ({myPlayer.nickname})
            </span>
            <span className={`font-black ${myPlayer.hp <= 30 ? 'text-red-400 animate-pulse' : 'text-emerald-400'}`}>
              {myPlayer.hp} / {myMaxHp} HP
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                playerHpPercent <= 30 ? 'bg-red-500 animate-pulse' : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
              }`}
              style={{ width: `${playerHpPercent}%` }}
            />
          </div>
        </div>

        {/* Tarjetas secundarias de Mascotas de Apoyo en Combate */}
        {myPlayer.pets && myPlayer.pets.length > 0 && (() => {
          const displayPets = myPlayerRef.current?.pets || myPlayer.pets || [];
          const alivePetsCount = displayPets.filter((p) => !p.isWounded && p.hp > 0).length;
          const firstAliveIndex = displayPets.findIndex((p) => !p.isWounded && p.hp > 0);

          return (
            <div className="flex flex-col gap-1.5 bg-slate-950/70 p-2 rounded-xl border border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span className="flex items-center gap-1 font-bold text-emerald-300">
                  <Heart className="w-3 h-3 text-emerald-400" />
                  MASCOTAS DE COMBATE ({alivePetsCount}/{displayPets.length})
                </span>
                <span className="text-[10px] text-slate-500">Ataque Automático</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-thin">
                {displayPets.map((pet, idx) => {
                  const petHpPercent = Math.max(0, Math.min(100, Math.round((pet.hp / pet.maxHp) * 100)));
                  const isFrontlineShield = idx === firstAliveIndex;
                  const isDamaged = damagedPetId === pet.id;

                  return (
                    <div
                      key={pet.id}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs font-mono shrink-0 transition-all ${
                        isDamaged
                          ? 'bg-red-950/80 border-red-500 ring-2 ring-red-400 scale-105 shadow-[0_0_12px_rgba(239,68,68,0.7)]'
                          : isFrontlineShield
                          ? 'bg-emerald-950/70 border-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.3)]'
                          : pet.isWounded
                          ? 'bg-slate-900/60 border-slate-800 opacity-50'
                          : 'bg-emerald-950/40 border-emerald-500/40 shadow-sm'
                      }`}
                    >
                      <img src={pet.icon ? pet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png'} alt={pet.name} className="w-5 h-5 object-contain" />
                      <div className="flex flex-col min-w-[55px]">
                        <div className="flex items-center justify-between text-[10px] gap-1">
                          <span className={`font-bold truncate max-w-[65px] ${pet.isWounded ? 'text-slate-400' : 'text-emerald-200'}`}>
                            {pet.name}
                          </span>
                          {isFrontlineShield && (
                            <span className="text-[8px] bg-amber-500/30 text-amber-300 border border-amber-400/60 px-1 rounded font-bold whitespace-nowrap">
                              🛡️ ESCUDO
                            </span>
                          )}
                          {pet.isWounded && <span className="text-[9px]">💫</span>}
                        </div>
                        <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                          <div
                            className={`h-full ${
                              pet.isWounded ? 'bg-gray-600' : petHpPercent < 30 ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'
                            }`}
                            style={{ width: `${petHpPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Arma equipada y munición */}
        <div className="flex items-center justify-between bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400 shrink-0">
              {renderWeaponIcon(equippedWeapon.iconName)}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-mono font-black text-white uppercase">
                {equippedWeapon.name}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Daño: <b className="text-red-400">{effectiveDamage}</b> | Alcance: {equippedWeapon.rangeMeters}m
              </span>
            </div>
          </div>

          <div className="text-right">
            <span className="text-xs font-mono font-bold text-amber-400 block">
              {equippedWeapon.ammo === -1 ? '∞ Munición' : `${equippedWeapon.ammo}/${equippedWeapon.maxAmmo} Balas`}
            </span>
            {equippedWeapon.ammo === 0 && (
              <span className="text-[10px] font-mono text-red-400 uppercase font-black animate-pulse">
                ¡AGOTADA!
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3. HUIR: siempre a la vista, aunque el resto no quepa */}
      <div className="arena-flee z-30">
        <button
          type="button"
          onClick={onFlee}
          className="w-full py-3 px-4 rounded-xl font-mono font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border-2 border-amber-500/60 shadow-lg shadow-amber-950/40 transition-all active:scale-95"
        >
          <Footprints className="w-4 h-4 text-amber-400" />
          <span>HUIR (5s SPRINT)</span>
        </button>
      </div>
    </div>
  );
};
