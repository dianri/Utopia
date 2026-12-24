import { useMemo, useEffect, useCallback } from 'react';
import { getDistanceMeters } from '../../../services/geoUtils';
import { useCombatLoop } from '../../../hooks/useCombatLoop';
import {
  getDefaultInventoryForRole,
  getBestWeaponInInventory,
  inventoryItemToWeapon,
} from '../../../services/combatEngine';
import { soundEffects } from '../../../services/soundEffects';
import { isMonsterAlive } from '../../../types/game';
import type { Weapon, Coordinates, PlayerStatus } from '../../../types/game';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { TacticalLogApi } from './useTacticalLog';
import type { MovementApi } from './useMovement';

/** Combate contra monstruos: disparo en el mapa y arena. */
export function useMonsterCombat({
  monsters, monster, activeCombatMonsterId, myPlayer, room, isRoleSkillActive, realtimeRef,
  myPlayerRef, setMonster, setMonsters, addLogRef, setMyPlayer, activeCombatMonsterIdRef,
  setIsCombatArenaOpen, setActiveCombatMonsterId, monsterAIsRef, addLog, monstersRef,
  monsterRef, isCombatArenaOpen, fleeImmunityUntilRef, isPvPModalOpenRef, queuedMonsterRef,
  setQueuedMonster, cancelMovement, isChestLockModalOpenRef, setIsChestLockModalOpen,
  isRoleSkillActiveRef, setPlayers, roomRef, setFleeImmunityUntil,
}: GameState & RealtimeSyncApi & TacticalLogApi & MovementApi) {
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
        const ai = monsterAIsRef.current.get(targetId);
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
    let fallenSince: number | null = null;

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

        if (isCurrentAlive) fallenSince = null;
        else fallenSince ??= now;

        if (fallenSince !== null) {
          // La arena enseña la caída y se cierra sola a los 1,2 s (handleArenaClose); esto es el respaldo
          if (now - fallenSince < 1800) return;
          fallenSince = null;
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
  /** Daño propio a un monstruo, venga de un arma o de una mascota. No gasta munición. */
  const damageMonster = useCallback(
    (currentTargetId: string, damage: number, newHp: number) => {
      const now = Date.now();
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

      if (damage > 0) setMyPlayer((prev) => (prev ? { ...prev, damageDealt: prev.damageDealt + damage } : null));
    },
    []
  );

  /** `weapon` es null cuando golpea una mascota: no gasta balas del jugador. */
  const handleArenaAttack = useCallback(
    (damage: number, newHp: number, weapon: Weapon | null) => {
      const now = Date.now();
      const currentTargetId = activeCombatMonsterIdRef.current;
      if (!currentTargetId) return; // Aislamiento estricto de duelo
      damageMonster(currentTargetId, damage, newHp);
      if (!weapon) return;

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
          inventory: updatedInventory,
          equippedWeapon: updatedWeapon,
          equippedItemId: weapon.id,
        };
      });
    },
    [damageMonster]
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

  return {
    activeOrTargetMonster, currentDuelMonster, isFiringWeapon, manualAttack, damageMonster, handleArenaAttack,
    handleArenaPlayerDamaged, handleArenaClose, handleArenaFlee,
  };
}

export type MonsterCombatApi = ReturnType<typeof useMonsterCombat>;
