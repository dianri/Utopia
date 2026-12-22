import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Player, Weapon, Pet, Monster } from '../../types/game';
import { DEFAULT_WEAPONS_BY_ROLE, getModifiedWeaponStats, getWeaponIcon } from '../../services/combatEngine';
import { soundEffects } from '../../services/soundEffects';
import { usePvPCombat } from '../../hooks/usePvPCombat';
import { useEnemyEvasion } from '../../hooks/useEnemyEvasion';
import { reconcileOpponentHp, resolvePvPDuel, type PendingHit } from '../../services/pvpSync';
import { Swords, ShieldAlert, Crosshair, Zap, Shield, Skull, Heart, Footprints, AlertTriangle, Target } from 'lucide-react';

interface PvPArenaProps {
  isOpen: boolean;
  combatId: string;
  myPlayer: Player;
  opponentPlayer: Player;
  queuedMonster?: Monster | null;
  isRoleSkillActive?: boolean;
  onPlayerDamaged: (newHp: number, attackerNickname: string) => void;
  onOpponentDamaged?: (newHp: number) => void;
  onPvPVictory: (opponent: Player) => void;
  onPvPDefeat: (opponent: Player) => void;
  onFlee: () => void;
  onClose: () => void;
}

interface PvPDamageItem {
  id: number;
  text?: string;
  label?: string;
  icon?: string;
  isCrit: boolean;
  isPet?: boolean;
  isIncoming?: boolean;
}

export const PvPArena: React.FC<PvPArenaProps> = ({
  isOpen,
  combatId,
  myPlayer,
  opponentPlayer,
  queuedMonster,
  isRoleSkillActive = false,
  onPlayerDamaged,
  onOpponentDamaged,
  onPvPVictory,
  onPvPDefeat,
  onFlee,
  onClose,
}) => {
  const [opponentHp, setOpponentHp] = useState<number>(opponentPlayer.hp ?? (opponentPlayer.maxHp || (opponentPlayer.role === 'tank' ? 450 : 300)));
  const [myHp, setMyHp] = useState<number>(myPlayer.hp ?? (myPlayer.maxHp || (myPlayer.role === 'tank' ? 450 : 300)));
  const [isAttacking, setIsAttacking] = useState<boolean>(false);
  const [screenShake, setScreenShake] = useState<boolean>(false);
  const [cardHitAnim, setCardHitAnim] = useState<boolean>(false);
  const [attackCooldown, setAttackCooldown] = useState<number>(0);
  const [duelOutcome, setDuelOutcome] = useState<'ongoing' | 'victory' | 'defeat' | 'fled'>('ongoing');
  const [damageNumbers, setDamageNumbers] = useState<PvPDamageItem[]>([]);
  const [missMarkers, setMissMarkers] = useState<{ id: number; x: number; y: number }[]>([]);

  const myPlayerRef = useRef<Player>(myPlayer);
  myPlayerRef.current = myPlayer;

  const opponentPlayerRef = useRef<Player>(opponentPlayer);
  opponentPlayerRef.current = opponentPlayer;

  const opponentHpRef = useRef<number>(opponentHp);
  opponentHpRef.current = opponentHp;

  const myHpRef = useRef<number>(myHp);
  myHpRef.current = myHp;

  const duelOutcomeRef = useRef<'ongoing' | 'victory' | 'defeat' | 'fled'>('ongoing');
  duelOutcomeRef.current = duelOutcome;

  const lastAttackTimeRef = useRef<number>(0);

  // Impactos enviados sin confirmar y último impacto recibido del rival
  const attackSeqRef = useRef<number>(0);
  const pendingHitsRef = useRef<PendingHit[]>([]);
  const lastReceivedSeqRef = useRef<number>(0);
  // true mientras la base de datos decide el desenlace del duelo
  const isResolvingRef = useRef<boolean>(false);

  // Motor de Evasión Procedimental del Adversario (PvP - Puntería Activa y Escala Dinámica)
  const isCombatFinished = !isOpen || duelOutcome !== 'ongoing' || opponentHp <= 0;
  const { targetOffset, targetScale, isHitReaction, evasionSpeedClass, triggerHitReaction } = useEnemyEvasion({
    enemyType: opponentPlayer.role,
    isCombatFinished,
  });

  const equippedWeapon: Weapon = myPlayer.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[myPlayer.role];
  const weaponStats = getModifiedWeaponStats(equippedWeapon, myPlayer.role);
  const isMarksmanBoosted = isRoleSkillActive && myPlayer.role === 'marksman';
  const effectiveDamage = isMarksmanBoosted ? Math.round(weaponStats.damage * 1.25) : weaponStats.damage;

  // Preparar el duelo al abrir la arena o cambiar de rival. No depende de la salud: cada impacto
  // la modifica y reiniciaría el duelo, borrando el desenlace.
  useEffect(() => {
    if (isOpen) {
      soundEffects.playAlarm();
      soundEffects.vibrate([100, 50, 100]);
      const initialOpponentHp = opponentPlayer.hp ?? (opponentPlayer.maxHp || (opponentPlayer.role === 'tank' ? 450 : 300));
      const initialMyHp = myPlayer.hp ?? (myPlayer.maxHp || (myPlayer.role === 'tank' ? 450 : 300));
      setOpponentHp(initialOpponentHp);
      setMyHp(initialMyHp);
      opponentHpRef.current = initialOpponentHp;
      myHpRef.current = initialMyHp;
      duelOutcomeRef.current = 'ongoing';
      setDuelOutcome('ongoing');
      attackSeqRef.current = 0;
      pendingHitsRef.current = [];
      lastReceivedSeqRef.current = 0;
      isResolvingRef.current = false;
    }
  }, [isOpen, combatId]);

  const showDamageNumber = (item: Omit<PvPDamageItem, 'id'>) => {
    const id = Date.now() + Math.random();
    setDamageNumbers((prev) => [...prev, { id, ...item }]);
    setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((n) => n.id !== id));
    }, 900);
  };

  const declareVictory = () => {
    if (duelOutcomeRef.current !== 'ongoing') return;
    const opponent = opponentPlayerRef.current;
    duelOutcomeRef.current = 'victory';
    setDuelOutcome('victory');
    setOpponentHp(0);
    opponentHpRef.current = 0;
    soundEffects.playVictoryFanfare();
    soundEffects.vibrate([150, 100, 200]);
    setTimeout(() => {
      onPvPVictory(opponent);
    }, 1800);
  };

  const declareDefeat = () => {
    if (duelOutcomeRef.current !== 'ongoing') return;
    const opponent = opponentPlayerRef.current;
    duelOutcomeRef.current = 'defeat';
    setDuelOutcome('defeat');
    setMyHp(0);
    myHpRef.current = 0;
    onPlayerDamaged(0, opponent.nickname);
    setTimeout(() => {
      onPvPDefeat(opponent);
    }, 1500);
  };

  // Ambos duelistas vivos y duelo sin decidir. Descarta los impactos póstumos (anti doble KO).
  const isDuelLive = () =>
    isOpen &&
    duelOutcomeRef.current === 'ongoing' &&
    !isResolvingRef.current &&
    opponentHpRef.current > 0 &&
    myHpRef.current > 0;

  const receiveHit = (damage: number, seq?: number) => {
    const nextHp = Math.max(0, myHpRef.current - damage);
    setMyHp(nextHp);
    myHpRef.current = nextHp;
    if (seq !== undefined) {
      lastReceivedSeqRef.current = Math.max(lastReceivedSeqRef.current, seq);
    }

    if (nextHp <= 0) {
      sendDefeat(opponentPlayerRef.current.id, myPlayerRef.current.id);
      declareDefeat();
      return;
    }
    onPlayerDamaged(nextHp, opponentPlayerRef.current.nickname);
    sendMyHp();
  };

  // Hook de combate PvP sincronizado
  const { sendAttack, sendPetAttack, sendHpSync, sendDefeat, sendFlee, isConnected } = usePvPCombat({
    combatId,
    myPlayerId: myPlayer.id,
    isOpen,
    onConnected: () => sendMyHp(true),
    onReceiveAttack: (payload) => {
      if (!isDuelLive()) return;

      // Animación, sonido y vibración de impacto recibido
      setScreenShake(true);
      setTimeout(() => setScreenShake(false), 300);
      soundEffects.playDefeat();
      soundEffects.vibrate([120, 80, 150]);
      const label = `-${payload.damage}`;
      showDamageNumber({ label, text: label, isCrit: payload.damage > 25, isIncoming: true });

      receiveHit(payload.damage, payload.seq);
    },
    onReceivePetAttack: (payload) => {
      if (!isDuelLive()) return;

      soundEffects.vibrate(80);
      const label = payload.petName ? `${payload.petName}: -${payload.damage} HP` : `-${payload.damage} HP`;
      showDamageNumber({
        icon: payload.petIcon ? payload.petIcon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png',
        label,
        text: `🐾 ${label}`,
        isCrit: false,
        isPet: true,
        isIncoming: true,
      });

      receiveHit(payload.damage, payload.seq);
    },
    onReceiveHpSync: (payload) => {
      if (payload.playerId !== opponentPlayerRef.current.id) return;
      if (duelOutcomeRef.current !== 'ongoing' || isResolvingRef.current) return;

      // Si el rival acaba de entrar en el canal, los impactos anteriores no le llegaron
      const ackSeq = payload.hello ? attackSeqRef.current : payload.ackSeq;
      const { hp, pending } = reconcileOpponentHp(payload.hp, ackSeq, pendingHitsRef.current);
      pendingHitsRef.current = pending;
      setOpponentHp(hp);
      opponentHpRef.current = hp;
      onOpponentDamaged?.(hp);

      if (payload.hello) sendMyHp();
      if (hp <= 0) finishOpponent();
    },
    onOpponentDefeated: (payload) => {
      if (payload.loserId === opponentPlayerRef.current.id) {
        declareVictory();
      } else if (payload.loserId === myPlayerRef.current.id) {
        declareDefeat();
      }
    },
    onOpponentFlee: () => {
      if (duelOutcomeRef.current === 'ongoing') {
        duelOutcomeRef.current = 'victory';
        setDuelOutcome('victory');
        soundEffects.playRadarPing();
        setTimeout(() => {
          onClose();
        }, 1500);
      }
    },
  });

  const sendMyHp = (hello = false) => {
    const me = myPlayerRef.current;
    const maxHp = me.maxHp || (me.role === 'tank' ? 450 : 300);
    sendHpSync(myHpRef.current, maxHp, lastReceivedSeqRef.current, hello);
  };

  // El rival ha llegado a 0 HP: la base de datos registra su derrota y decide el ganador
  // si los dos nos abatimos a la vez.
  const finishOpponent = async () => {
    if (isResolvingRef.current || duelOutcomeRef.current !== 'ongoing') return;
    isResolvingRef.current = true;
    const winnerId = myPlayerRef.current.id;
    const loserId = opponentPlayerRef.current.id;

    const result = await resolvePvPDuel(loserId);
    // El rival pudo confirmar su propia derrota, o huir, mientras se esperaba la respuesta
    if (duelOutcomeRef.current !== 'ongoing') return;

    if (result === 'lost') {
      declareDefeat();
    } else {
      // Con 'error' (sin red) se mantiene el resultado local y se avisa igualmente al rival
      sendDefeat(winnerId, loserId);
      declareVictory();
    }
  };

  // Aplica un impacto propio solo si ha podido enviarse; devuelve false si no hay canal.
  const strikeOpponent = (damage: number, send: (seq: number) => boolean): boolean => {
    const seq = attackSeqRef.current + 1;
    if (!send(seq)) return false;
    attackSeqRef.current = seq;
    pendingHitsRef.current.push({ seq, damage });

    const nextOpponentHp = Math.max(0, opponentHpRef.current - damage);
    setOpponentHp(nextOpponentHp);
    opponentHpRef.current = nextOpponentHp;
    onOpponentDamaged?.(nextOpponentHp);
    if (nextOpponentHp <= 0) finishOpponent();
    return true;
  };

  // Ataque de mascota siempre con el estado actual, sin reiniciar sus temporizadores en cada render
  const petStrike = (pet: Pet) => {
    if (!isDuelLive()) return;
    const icon = pet.icon ? pet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png';
    if (!strikeOpponent(pet.damage, (seq) => sendPetAttack(pet.damage, pet.id, pet.name, icon, seq))) return;
    const label = `${pet.name}: -${pet.damage} HP`;
    showDamageNumber({ icon, label, text: `🐾 ${label}`, isCrit: false, isPet: true, isIncoming: false });
  };
  const isMyPlayerDowned = myPlayer.status === 'critically_wounded';
  const isOpponentDowned = opponentPlayer.status === 'critically_wounded';

  // Me abatieron durante un corte de red: la app lo ha leído de la base de datos
  useEffect(() => {
    if (isOpen && isMyPlayerDowned) declareDefeat();
  }, [isOpen, isMyPlayerDowned]);

  // El rival ya estaba abatido al abrirse la arena: no hay duelo posible
  useEffect(() => {
    if (!isOpen || !isOpponentDowned) return;
    const timer = setTimeout(() => {
      if (duelOutcomeRef.current === 'ongoing' && !isResolvingRef.current) onClose();
    }, 1500);
    return () => clearTimeout(timer);
  }, [isOpen, isOpponentDowned]);

  const petStrikeRef = useRef(petStrike);
  petStrikeRef.current = petStrike;

  const getRoleAvatar = (role?: string) => {
    switch (role) {
      case 'tank':
        return '/assets/icons/roles/role-tank.png';
      case 'scout':
        return '/assets/icons/roles/role-scout.png';
      case 'marksman':
        return '/assets/icons/roles/role-marksman.png';
      case 'medic':
        return '/assets/icons/roles/role-medic.png';
      default:
        return '/assets/icons/roles/role-scout.png';
    }
  };

  const isOpponentHit = cardHitAnim;

  // ==========================================
  // IMPACTO ACERTADO: DISPARO DIRECTO SOBRE EL RIVAL
  // ==========================================
  const handleDirectTargetStrike = () => {
    if (!isDuelLive()) return;

    const now = Date.now();
    const fireInterval = equippedWeapon.cadenceMs || equippedWeapon.fireRateMs || 400;

    if (now - lastAttackTimeRef.current < fireInterval) {
      return;
    }

    if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
      soundEffects.vibrate(20);
      return;
    }

    const dmg = effectiveDamage;
    if (!strikeOpponent(dmg, (seq) => sendAttack(dmg, equippedWeapon.id, seq))) {
      soundEffects.vibrate(20);
      return;
    }

    lastAttackTimeRef.current = now;
    setIsAttacking(true);
    setCardHitAnim(true);
    setAttackCooldown(fireInterval);

    // Evasión y micro-reacción física refleja del rival
    triggerHitReaction();

    // Audio del arma
    const soundType = equippedWeapon.weaponType === 'knife' || equippedWeapon.weaponType === 'axe' || equippedWeapon.type === 'melee'
      ? 'melee'
      : (equippedWeapon.weaponType as any) || 'pistol';
    soundEffects.playGunshot(soundType);
    soundEffects.vibrate(50);

    // Daño flotante saliente
    showDamageNumber({ label: `-${dmg}`, text: `-${dmg}`, isCrit: dmg > 25, isIncoming: false });

    setTimeout(() => {
      setIsAttacking(false);
      setCardHitAnim(false);
    }, 200);
  };

  // ==========================================
  // DISPARO FALLIDO: TOQUE EN EL ÁREA VACÍA DE LA ARENA PVP
  // ==========================================
  const handleMissClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isOpen || duelOutcomeRef.current !== 'ongoing' || opponentHpRef.current <= 0 || myHpRef.current <= 0) return;

    const now = Date.now();
    const fireInterval = equippedWeapon.cadenceMs || equippedWeapon.fireRateMs || 400;

    if (now - lastAttackTimeRef.current < fireInterval) {
      return;
    }

    if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
      soundEffects.vibrate(20);
      return;
    }

    lastAttackTimeRef.current = now;
    setAttackCooldown(fireInterval);

    const soundType = equippedWeapon.weaponType === 'knife' || equippedWeapon.weaponType === 'axe' || equippedWeapon.type === 'melee'
      ? 'melee'
      : (equippedWeapon.weaponType as any) || 'pistol';
    soundEffects.playGunshot(soundType);
    soundEffects.vibrate(20);

    // Capturar coordenadas relativas del toque para la marca de fallo
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const missId = Date.now() + Math.random();
    setMissMarkers((prev) => [...prev, { id: missId, x: clickX, y: clickY }]);
    setTimeout(() => {
      setMissMarkers((prev) => prev.filter((m) => m.id !== missId));
    }, 650);

    // Número flotante de fallo
    const numId = Date.now() + Math.random();
    setDamageNumbers((prev) => [
      ...prev,
      { id: numId, label: '¡FALLO!', text: '¡FALLO!', isCrit: false, isIncoming: false },
    ]);
    setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((n) => n.id !== numId));
    }, 750);
  }, [isOpen, duelOutcome, equippedWeapon]);

  // Barra de cooldown de ataque
  useEffect(() => {
    if (attackCooldown <= 0) return;
    const interval = setInterval(() => {
      setAttackCooldown((prev) => Math.max(0, prev - 40));
    }, 40);
    return () => clearInterval(interval);
  }, [attackCooldown]);

  // Ataque automático de mascotas activas
  useEffect(() => {
    if (!isOpen) return;

    const activePets = (myPlayer.pets || []).filter((p) => !p.isWounded && p.hp > 0);
    const intervals = activePets.map((pet) =>
      setInterval(() => petStrikeRef.current(pet), pet.attackIntervalMs || 2200)
    );

    return () => {
      intervals.forEach((id) => clearInterval(id));
    };
  }, [isOpen, combatId, myPlayer.pets]);

  const handleFlee = () => {
    if (duelOutcomeRef.current !== 'ongoing' || isResolvingRef.current) return;
    duelOutcomeRef.current = 'fled';
    sendFlee();
    setDuelOutcome('fled');
    soundEffects.vibrate(100);
    setTimeout(() => {
      onFlee();
    }, 300);
  };

  if (!isOpen) return null;

  const opponentMaxHp = opponentPlayer.maxHp || (opponentPlayer.role === 'tank' ? 450 : 300);
  const opponentHpPct = Math.max(0, Math.min(100, Math.round((opponentHp / opponentMaxHp) * 100)));
  const myMaxHp = myPlayer.maxHp || (myPlayer.role === 'tank' ? 450 : 300);
  const myHpPct = Math.max(0, Math.min(100, Math.round((myHp / myMaxHp) * 100)));

  return (
    <div
      role="dialog"
      aria-label="Arena de Combate PvP"
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-md select-none ${
        screenShake ? 'animate-pulse' : ''
      }`}
    >
      <div className="relative w-full max-w-lg rounded-2xl border-2 border-red-500/60 bg-gradient-to-b from-gray-950 via-gray-900 to-black p-4 sm:p-6 shadow-[0_0_50px_rgba(239,68,68,0.3)] overflow-hidden flex flex-col gap-3">
        {/* Cabecera Táctica del Duelo */}
        <div className="flex items-center justify-between border-b border-red-500/30 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-red-500/20 text-red-400 animate-pulse border border-red-500/40">
              <Swords className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-widest text-red-400 uppercase">
                DUELO TÁCTICO PVP
              </h2>
              <p className="text-[10px] text-gray-400 font-mono tracking-tight">
                ENFRENTAMIENTO POR CONQUISTA DE COFRE • CANAL {combatId.slice(-6)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-950/80 border border-red-500/40 text-[10px] font-mono text-red-300">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping inline-block" />
            EN VIVO
          </div>
        </div>

        {/* Notificación de Cola de Monstruo si hay uno acechando fuera */}
        {queuedMonster && (
          <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-950/50 border border-amber-500/40 text-amber-300 text-xs font-mono animate-pulse">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Burbuja Táctica Activa:</strong> {queuedMonster.name || 'Monstruo'} acecha en espera exterior. Duelo protegido.
            </span>
          </div>
        )}

        {/* 1. SECCIÓN DEL RIVAL: BARRA DE SALUD SUPERIOR + AVATAR CENTRAL INTERACTIVO */}
        <div className="flex flex-col gap-2 relative">
          {/* Cabecera y Barra de Vida del Rival */}
          <div className="rounded-xl border border-red-500/40 bg-gray-950/80 p-3 sm:p-3.5 shadow-lg">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <img src={getRoleAvatar(opponentPlayer.role)} alt={opponentPlayer.nickname} className="w-5 h-5 object-contain" />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm sm:text-base font-black text-white tracking-wide">
                      {opponentPlayer.nickname}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-red-500/20 text-red-300 uppercase border border-red-500/30 font-bold">
                      {opponentPlayer.role}
                    </span>
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-gray-400 flex items-center gap-1">
                    <span>Cofres conquistados:</span>
                    <span className="font-bold text-amber-400">
                      👑 {opponentPlayer.chests_opened || opponentPlayer.chestsOpened || 0}/3
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">SALUD RIVAL</span>
                <div className="text-sm sm:text-base font-black font-mono text-red-400">
                  {opponentHp} / {opponentMaxHp}
                </div>
              </div>
            </div>

            {/* Barra de Vida del Rival */}
            <div className="w-full h-3 bg-gray-900 rounded-full overflow-hidden border border-gray-700/80">
              <div
                className={`h-full transition-all duration-300 ${
                  opponentHpPct > 50
                    ? 'bg-gradient-to-r from-red-600 via-orange-500 to-red-400'
                    : opponentHpPct > 25
                    ? 'bg-gradient-to-r from-red-600 to-amber-500'
                    : 'bg-red-600 animate-pulse'
                }`}
                style={{ width: `${opponentHpPct}%` }}
              />
            </div>
          </div>

          {/* Avatar Central Interactivo del Rival (Tap-to-Attack) */}
          <div className="flex flex-col items-center justify-center gap-2.5 my-1 sm:my-2 relative">
            {/* ZONA DE TIRO TÁCTICA: HITBOX DINÁMICA DEL RIVAL */}
            <div 
              className="relative w-full h-56 sm:h-64 flex items-center justify-center overflow-hidden rounded-xl bg-slate-950/60 border border-red-950/60 cursor-crosshair select-none my-1 sm:my-2"
              onClick={handleMissClick}
            >
              {/* Retícula de radar de fondo decorativa */}
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.08)_0,transparent_70%)] pointer-events-none" />

              {/* Avisos tácticos de ataque/apoyo de mascotas en el flanco superior (despejado del centro) */}
              <div className="absolute top-2.5 right-2.5 z-30 pointer-events-none flex flex-col items-end gap-1 max-w-[190px]">
                {damageNumbers
                  .filter((d) => d.isPet)
                  .map((d) => (
                    <div
                      key={d.id}
                      className="floating-pet-notice pointer-events-none flex items-center gap-1.5 animate-floatNotice px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-amber-500/40 shadow-xl backdrop-blur-md"
                    >
                      {d.icon && (
                        <img
                          src={d.icon.replace(/^\/+/, '/')}
                          alt=""
                          className="h-3.5 w-3.5 object-contain pointer-events-none select-none drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      )}
                      <span
                        className={`font-mono font-bold text-[10px] sm:text-[11px] pointer-events-none truncate max-w-[150px] ${
                          d.isIncoming
                            ? 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.8)]'
                            : 'text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                        }`}
                      >
                        {d.label || d.text}
                      </span>
                    </div>
                  ))}
              </div>

              {/* Números de daño directo de disparo en el centro */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-30">
                {damageNumbers
                  .filter((d) => !d.isPet)
                  .map((d) => (
                    <div
                      key={d.id}
                      className="floating-direct-hit pointer-events-none absolute flex items-center gap-1 animate-floatUp px-2.5 py-0.5 rounded-full bg-slate-950/85 border border-slate-700/60 shadow-2xl backdrop-blur-sm"
                    >
                      <span
                        className={`font-mono font-black text-sm sm:text-base tracking-wide whitespace-nowrap pointer-events-none ${
                          d.label === '¡FALLO!' || d.text === '¡FALLO!'
                            ? 'text-slate-400 drop-shadow-[0_0_8px_rgba(148,163,184,0.8)]'
                            : d.isIncoming
                            ? 'text-red-500 drop-shadow-[0_0_8px_rgba(239,68,68,0.9)]'
                            : d.isCrit
                            ? 'text-yellow-400 drop-shadow-[0_0_12px_rgba(250,204,21,0.9)]'
                            : 'text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.9)]'
                        }`}
                      >
                        {d.label || d.text}
                      </span>
                    </div>
                  ))}
              </div>

              {/* Marcas de disparos fallidos */}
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

              {/* CONTENEDOR DEL OPONENTE EN MOVIMIENTO EVASIVO Y ESCALA DINÁMICA */}
              <div
                className={`absolute will-change-transform transition-all ease-out cursor-pointer z-10 ${evasionSpeedClass} ${
                  isHitReaction ? 'brightness-150 animate-hitShake' : ''
                }`}
                style={{
                  transform: `translate3d(${targetOffset.x}px, ${targetOffset.y}px, 0) scale(${
                    isHitReaction ? Number((targetScale * 0.88).toFixed(2)) : targetScale
                  })`,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDirectTargetStrike();
                }}
              >
                {/* Halo de blanco / Retícula hostil compacta sobre la figura */}
                <div className="relative group p-2 flex items-center justify-center">
                  {/* Círculo indicador de impacto giratorio */}
                  <div className="absolute inset-0 rounded-full border-2 border-dashed border-red-500/40 animate-spinSlow group-hover:border-red-400 pointer-events-none" />

                  {/* Resplandor pulsante */}
                  <div className="absolute inset-0 rounded-full bg-red-500/10 animate-ping pointer-events-none" />

                  {/* Imagen 3D del Rival */}
                  <img
                    src={getRoleAvatar(opponentPlayer.role)}
                    alt={opponentPlayer.nickname}
                    className="w-16 h-16 sm:w-20 sm:h-20 object-contain drop-shadow-[0_0_16px_rgba(239,68,68,0.8)] pointer-events-auto select-none"
                    draggable={false}
                  />

                  {/* Destello de impacto */}
                  {isOpponentHit && (
                    <div className="absolute inset-0 rounded-full bg-white/40 animate-flash pointer-events-none" />
                  )}
                </div>
              </div>

              {/* Indicador táctico inferior */}
              <div className="absolute bottom-2 inset-x-2 text-center pointer-events-none z-10 flex justify-center">
                <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border border-red-500/30 bg-slate-950/85 shadow-md text-[10px] sm:text-[11px] font-mono font-bold tracking-wider text-red-300 uppercase max-w-full truncate animate-pulse">
                  <Target className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">
                    {!isConnected ? 'CONECTANDO CON EL RIVAL...' : attackCooldown > 0 ? 'RECARGANDO ARMA...' : 'TOCA AL RIVAL PARA DISPARAR'}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Separador de Duelo */}
        <div className="flex items-center justify-center my-0.5">
          <div className="h-px bg-red-500/30 flex-1" />
          <span className="px-3 text-xs font-mono font-black text-red-400 uppercase tracking-wider">VS</span>
          <div className="h-px bg-red-500/30 flex-1" />
        </div>

        {/* Tarjeta de Mi Jugador */}
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3 sm:p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center p-1 text-sm font-black text-cyan-300">
                <img src={getRoleAvatar(myPlayer.role)} alt={myPlayer.nickname} className="w-6 h-6 object-contain" />
              </div>
              <div>
                <span className="text-xs sm:text-sm font-bold text-cyan-200">{myPlayer.nickname} (Tú)</span>
                <div className="text-[10px] font-mono text-gray-400 uppercase">
                  Arma: <strong className="text-white">{equippedWeapon.name}</strong> • Daño: <strong className="text-cyan-300">{effectiveDamage}</strong>
                </div>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-mono text-gray-400">TU SALUD</span>
              <div className="text-xs sm:text-sm font-black font-mono text-cyan-300">
                {myHp} / {myMaxHp}
              </div>
            </div>
          </div>

          {/* Barra de Vida de Mi Jugador */}
          <div className="w-full h-2.5 bg-gray-800 rounded-full overflow-hidden border border-gray-700 mb-1">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${myHpPct}%` }}
            />
          </div>

          {/* Barra de Cooldown de Disparo */}
          <div className="w-full h-1 bg-gray-900 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{
                width: `${attackCooldown > 0 ? (attackCooldown / (equippedWeapon.cadenceMs || 400)) * 100 : 0}%`,
              }}
            />
          </div>
        </div>

        {/* Controles de Acción Inferiores: Botón Huir Centrado */}
        <div className="w-full pt-1">
          <button
            type="button"
            onClick={handleFlee}
            disabled={duelOutcome !== 'ongoing'}
            className="w-full py-3 px-4 rounded-xl bg-gray-900 border-2 border-amber-500/60 hover:border-amber-400 text-amber-300 hover:text-white font-black text-sm uppercase tracking-widest flex items-center justify-center gap-2 shadow-lg shadow-amber-950/40 transition-all active:scale-95 disabled:opacity-50"
            title="Retirarse del combate a una zona segura"
          >
            <Footprints className="w-4 h-4 text-amber-400" />
            <span>HUIR (5s SPRINT)</span>
          </button>
        </div>

        {/* Overlay de Desenlace del Duelo */}
        {duelOutcome !== 'ongoing' && (
          <div className="absolute inset-0 bg-black/95 z-20 flex flex-col items-center justify-center p-6 text-center animate-fadeIn">
            {duelOutcome === 'victory' && (
              <>
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center p-2 mb-3 shadow-[0_0_30px_rgba(16,185,129,0.5)]">
                  <img src="/assets/icons/hud/hud-trophy.png" alt="Victoria" className="w-10 h-10 object-contain drop-shadow" />
                </div>
                <h3 className="text-xl font-black text-emerald-400 uppercase tracking-widest mb-1">
                  ¡VICTORIA EN DUELO TÁCTICO!
                </h3>
                <p className="text-sm text-gray-300 font-mono mb-4">
                  Has neutralizado a <strong className="text-white">{opponentPlayer.nickname}</strong>.
                  <br />
                  {queuedMonster
                    ? 'Iniciando enfrentamiento con el monstruo en cola...'
                    : 'Control del sector asegurado.'}
                </p>
              </>
            )}

            {duelOutcome === 'defeat' && (
              <>
                <div className="w-16 h-16 rounded-full bg-red-500/20 border-2 border-red-500 flex items-center justify-center p-2 mb-3 shadow-[0_0_30px_rgba(239,68,68,0.5)] animate-pulse">
                  <img src="/assets/icons/roles/player-wounded.png" alt="Derrota" className="w-10 h-10 object-contain drop-shadow" />
                </div>
                <h3 className="text-xl font-black text-red-500 uppercase tracking-widest mb-1">
                  CAÍDO EN DUELO TÁCTICO
                </h3>
                <p className="text-sm text-gray-300 font-mono mb-4">
                  Has sido neutralizado por <strong className="text-white">{opponentPlayer.nickname}</strong>.
                  <br />
                  Signos vitales críticos. Regresando a la base médica...
                </p>
              </>
            )}

            {duelOutcome === 'fled' && (
              <>
                <div className="w-16 h-16 rounded-full bg-amber-500/20 border-2 border-amber-500 flex items-center justify-center text-3xl mb-3 shadow-[0_0_30px_rgba(245,158,11,0.5)]">
                  🏃
                </div>
                <h3 className="text-lg font-black text-amber-400 uppercase tracking-widest mb-1">
                  RETIRADA TÁCTICA
                </h3>
                <p className="text-xs text-gray-300 font-mono mb-3">
                  Has roto contacto hostil. Inmunidad temporal concedida.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
