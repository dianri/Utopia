import { useCallback } from 'react';
import { soundEffects } from '../../services/soundEffects';
import { getDistanceMeters } from '../../services/geoUtils';
import { PVP_TRIGGER_RADIUS_METERS } from '../usePvPCombat';
import {
  DEFAULT_WEAPONS_BY_ROLE,
  WEAPON_REGISTRY,
  getModifiedWeaponStats,
} from '../../services/combatEngine';
import type { Player, Monster, Coordinates } from '../../types/game';
import type { GameState } from './useGameState';
import type { TacticalLogApi } from './useTacticalLog';
import type { SafeZonesApi } from './useSafeZones';

/** Inicio de duelos y toques sobre jugadores y monstruos en el mapa. */
export function useMapTargets({
  myPlayerRef, setPvpCombatId, pvpCombatIdRef, setPvpOpponentPlayerId, pvpOpponentPlayerIdRef,
  setIsPvPModalOpen, isPvPModalOpenRef, setIsChestLockModalOpen, isChestLockModalOpenRef,
  realtimeRef, cancelMovementRef, addLog, playersRef, structuresRef, isPlayerInSafeZone,
  handleMapClickRef, monstersRef, monsterRef, roomRef, isRoleSkillActiveRef, lastMapAttackTimeRef,
  setMyPlayer, setIsMapShooting, activeCombatMonsterIdRef, setIsCombatArenaOpen,
  setActiveCombatMonsterId, setMonster, setMonsters, monsterAIsRef, monsterAIRef,
}: GameState & TacticalLogApi & SafeZonesApi) {
  const initiatePvPCombatWith = useCallback((target: Player) => {
    const me = myPlayerRef.current;
    if (!me || target.id === me.id) return;

    const combatId = [me.id, target.id].sort().join('_');
    setPvpCombatId(combatId);
    pvpCombatIdRef.current = combatId;
    setPvpOpponentPlayerId(target.id);
    pvpOpponentPlayerIdRef.current = target.id;
    setIsPvPModalOpen(true);
    isPvPModalOpenRef.current = true;

    // Expulsar de cualquier modal de desencriptación
    setIsChestLockModalOpen(false);
    isChestLockModalOpenRef.current = false;
    realtimeRef.current.broadcastChestInteracting(false);

    if (typeof cancelMovementRef.current === 'function') {
      cancelMovementRef.current();
    }

    realtimeRef.current.broadcastPvPEncounter({
      combatId,
      player1Id: me.id,
      player2Id: target.id,
      attackerId: me.id,
      defenderId: target.id,
    });
    soundEffects.playAlarm();
    soundEffects.vibrate([100, 50, 150]);
    addLog(`¡Duelo PvP iniciado contra ${target.nickname}!`, 'combat');
  }, [addLog]);

  const handlePlayerMarkerClick = useCallback(
    (targetPlayerId: string) => {
      const me = myPlayerRef.current;
      if (!me || targetPlayerId === me.id) return;

      const target = playersRef.current.find((p) => p.id === targetPlayerId);
      if (!target) return;

      const allStructures = structuresRef.current;

      // 1. Validar que ninguno esté en zona segura ni caído
      const meInSafeZone = isPlayerInSafeZone(me, allStructures) || (me as any).in_safe_zone;
      const targetInSafeZone = isPlayerInSafeZone(target, allStructures) || (target as any).in_safe_zone;

      if (meInSafeZone || targetInSafeZone) {
        addLog('No se permite el combate en zona segura.', 'warning');
        soundEffects.playAlarm();
        return;
      }

      if (
        me.hp <= 0 ||
        me.status === 'critically_wounded' ||
        me.isCriticallyWounded ||
        target.hp <= 0 ||
        target.status === 'critically_wounded' ||
        target.isCriticallyWounded
      ) {
        addLog('El agente objetivo o tú estáis fuera de combate.', 'warning');
        return;
      }

      if (me.lat == null || me.lng == null || target.lat == null || target.lng == null) return;

      // 2. Comprobar distancia física (<= 28m para combate cuerpo a cuerpo / PvP)
      const dist = getDistanceMeters(
        { lat: me.lat, lng: me.lng },
        { lat: target.lat, lng: target.lng }
      );

      if (dist <= PVP_TRIGGER_RADIUS_METERS) {
        initiatePvPCombatWith(target);
      } else {
        // Si está lejos, trazar movimiento hacia el rival
        addLog(`Fijando objetivo táctico: ${target.nickname}. Desplazándose hacia su posición...`, 'info');
        if (handleMapClickRef.current) {
          handleMapClickRef.current({ lat: target.lat, lng: target.lng });
        }
      }
    },
    [isPlayerInSafeZone, addLog, initiatePvPCombatWith]
  );

  const handleMonsterMarkerClick = useCallback(
    (targetMonster: Monster) => {
      // 1. Obtener la entidad más reciente desde monstersRef para evitar stale closures
      const currentList =
        monstersRef.current && monstersRef.current.length > 0
          ? monstersRef.current
          : [monsterRef.current];
      const liveMonster = currentList.find((m) => m.id === targetMonster.id) || targetMonster;

      const isWounded =
        liveMonster.status === 'wounded' ||
        liveMonster.status === 'defeated' ||
        liveMonster.state === 'wounded' ||
        liveMonster.state === 'defeated' ||
        liveMonster.state === 'dead' ||
        liveMonster.hp <= 0;

      if (isWounded) {
        soundEffects.vibrate(20);
        addLog(`Monstruo ${liveMonster.name || 'objetivo'} neutralizado y herido de gravedad.`, 'info');
        return;
      }

      const player = myPlayerRef.current;
      if (
        !player ||
        !player.isAlive ||
        player.isCriticallyWounded ||
        player.status === 'critically_wounded' ||
        !!player.insideBuildingId
      ) {
        soundEffects.vibrate(20);
        addLog('No puedes atacar en tu estado actual.', 'warning');
        return;
      }

      // Validar si el jugador está en zona segura (Refugios u Hospital)
      const allStructures = structuresRef.current;
      if (isPlayerInSafeZone(player, allStructures) || (player as any).in_safe_zone) {
        soundEffects.vibrate(20);
        addLog('No puedes atacar mientras te encuentras dentro de una zona segura.', 'warning');
        return;
      }

      const center = roomRef.current
        ? { lat: roomRef.current.centerLat, lng: roomRef.current.centerLng }
        : { lat: 37.4018, lng: -2.1565 };
      const playerCoords: Coordinates = {
        lat: player.lat ?? center.lat,
        lng: player.lng ?? center.lng,
      };
      const monsterCoords: Coordinates = {
        lat: liveMonster.lat,
        lng: liveMonster.lng,
      };
      const dist = getDistanceMeters(playerCoords, monsterCoords);

      const equippedWeapon =
        player.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[player.role] || WEAPON_REGISTRY.combat_knife;
      const baseStats = getModifiedWeaponStats(equippedWeapon, player.role);
      const isMarksmanBoosted = isRoleSkillActiveRef.current && player.role === 'marksman';
      const rangeMeters = isMarksmanBoosted ? Math.round(baseStats.rangeMeters * 1.5) : baseStats.rangeMeters;
      const damage = isMarksmanBoosted ? Math.round(baseStats.damage * 1.25) : baseStats.damage;
      const isRangedWeapon = equippedWeapon.type !== 'melee';

      // 2. DISPARO CON ARMA A DISTANCIA DESDE EL MAPA EXTERIOR
      if (isRangedWeapon) {
        if (dist <= rangeMeters) {
          const now = Date.now();
          const fireRate = equippedWeapon.fireRateMs || 400;
          if (now - lastMapAttackTimeRef.current < fireRate) {
            return; // Respetar cadencia de fuego
          }
          lastMapAttackTimeRef.current = now;

          // Verificación de munición
          if (equippedWeapon.ammo !== -1 && equippedWeapon.ammo <= 0) {
            soundEffects.vibrate(25);
            addLog(`¡${equippedWeapon.name} sin munición! Cambiando a arma de emergencia.`, 'warning');
            const fallback = WEAPON_REGISTRY.baseball_bat;
            setMyPlayer((prev) => (prev ? { ...prev, equippedWeapon: fallback } : null));
            return;
          }

          // Consumo de munición
          if (equippedWeapon.ammo > 0) {
            const updatedWeapon = { ...equippedWeapon, ammo: Math.max(0, equippedWeapon.ammo - 1) };
            setMyPlayer((prev) => (prev ? { ...prev, equippedWeapon: updatedWeapon } : null));
          }

          // Efectos de sonido y vibración táctica
          soundEffects.playGunshot(equippedWeapon.type === 'melee' ? 'melee' : 'rifle');
          soundEffects.vibrate(35);
          setIsMapShooting(true);
          setTimeout(() => setIsMapShooting(false), 220);

          const newHp = Math.max(0, liveMonster.hp - damage);
          const isDefeated = newHp <= 0;
          const monsterId = liveMonster.id || 'monster_1';

          // Emitir evento de daño por Supabase Realtime con el ID dinámico de la entidad
          realtimeRef.current.broadcastMonsterDamaged(damage, newHp, monsterId);

          if (isDefeated) {
            realtimeRef.current.broadcastMonsterStatusUpdated(
              monsterId,
              'wounded',
              0,
              player.nickname || 'Cazador'
            );
            addLog(`¡${liveMonster.name || 'Monstruo'} abatido a distancia con ${equippedWeapon.name}!`, 'loot');
            setMyPlayer((prev) => (prev ? { ...prev, monsterKills: (prev.monsterKills || 0) + 1 } : null));
            if (activeCombatMonsterIdRef.current === monsterId) {
              setIsCombatArenaOpen(false);
            }
            setActiveCombatMonsterId(null);
            activeCombatMonsterIdRef.current = null;
          } else {
            addLog(
              `🎯 Impacto a distancia con ${equippedWeapon.name} (${Math.round(dist)}m): -${damage} HP (${liveMonster.name}: ${newHp}/${liveMonster.maxHp} HP)`,
              'combat'
            );
            // Actualizar objetivo activo solo si el monstruo sigue con vida
            setActiveCombatMonsterId(monsterId);
            activeCombatMonsterIdRef.current = monsterId;
          }

          const updatedMonsterData: Monster = {
            ...liveMonster,
            hp: newHp,
            ...(isDefeated
              ? {
                  status: 'wounded',
                  state: 'wounded',
                  defeatedAt: now,
                  defeatedBy: player.nickname || 'Cazador',
                  isGuardingChest: false,
                }
              : {}),
          };
          setMonster((prev) => {
            if (prev.id !== monsterId) return prev;
            return updatedMonsterData;
          });
          monsterRef.current = updatedMonsterData;

          setMonsters((prev) =>
            prev.map((m) =>
              (m.id || 'default') === monsterId
                ? {
                    ...m,
                    hp: newHp,
                    ...(isDefeated
                      ? {
                          status: 'wounded',
                          state: 'wounded',
                          defeatedAt: now,
                          defeatedBy: player.nickname || 'Cazador',
                          isGuardingChest: false,
                        }
                      : {}),
                  }
                : m
            )
          );

          // Aggro reactivo hacia el tirador
          const ai = monsterAIsRef.current.get(monsterId) || monsterAIRef.current;
          if (ai && !isDefeated) {
            ai.setAggroTarget(player.id);
          }
          return;
        } else {
          // Fuera de alcance
          soundEffects.vibrate(20);
          addLog(
            `Monstruo fuera de alcance (${Math.round(dist)}m / alcance del arma: ${rangeMeters}m). Acércate a tiro.`,
            'warning'
          );
          if (handleMapClickRef.current) {
            handleMapClickRef.current({ lat: liveMonster.lat, lng: liveMonster.lng });
          }
          return;
        }
      }

      // 3. APERTURA DE ARENA O COMBATE CUERPO A CUERPO COMO RESPALDO
      if (dist <= 5) {
        setActiveCombatMonsterId(liveMonster.id || null);
        activeCombatMonsterIdRef.current = liveMonster.id || null;
        setMonster(liveMonster);
        monsterRef.current = liveMonster;
        setIsCombatArenaOpen(true);
        if (typeof cancelMovementRef.current === 'function') {
          cancelMovementRef.current();
        }
        addLog(`Iniciando combate cuerpo a cuerpo con ${liveMonster.name || 'la criatura'}...`, 'combat');
        return;
      }

      addLog(
        `Avanzando hacia ${liveMonster.name || 'el objetivo'} para combate cuerpo a cuerpo (${Math.round(dist)}m)...`,
        'info'
      );
      if (handleMapClickRef.current) {
        handleMapClickRef.current({ lat: liveMonster.lat, lng: liveMonster.lng });
      }
    },
    [isPlayerInSafeZone, addLog]
  );

  return {
    initiatePvPCombatWith, handlePlayerMarkerClick, handleMonsterMarkerClick,
  };
}

export type MapTargetsApi = ReturnType<typeof useMapTargets>;
