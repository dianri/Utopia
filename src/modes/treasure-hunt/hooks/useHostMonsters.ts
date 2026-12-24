import { useCallback } from 'react';
import { generateMonsterLootDrop } from '../../../services/mapEntities';
import { soundEffects } from '../../../services/soundEffects';
import { useMonsterAI } from '../../../hooks/useMonsterAI';
import type { Monster, PlayerStatus } from '../../../types/game';
import type { GameState } from './useGameState';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { RealtimeSyncApi } from './useRealtimeSync';

/** IA de los monstruos y botín al abatirlos (los simula el anfitrión). */
export function useHostMonsters({
  isHostRef, droppedMonsterLootIdsRef, chestPhaseRef, setDroppedItems, roomRef,
  syncRoomEntitiesToSupabase, realtimeRef, addLogRef, handleHostMonsterLootDropRef, room, isHost,
  realtime, lastExternalMonsterTick, myPlayer, players, monsters, monster,
  isChestInteractedGlobally, isChestLockModalOpen, isCombatArenaOpen, isRoleSkillActive,
  activeCombatMonsterId, setMonsters, setMonster, setMyPlayer, myPlayerRef, setPlayers,
  monsterAIsRef, monsterTauntRef, monsterHuntRef,
}: GameState & PlayerPersistenceApi & RealtimeSyncApi) {
  // ==========================================
  // GENERACIÓN DE BOTÍN TÁCTICO AL ABATIR AL MONSTRUO (ARMA + BOTIQUÍN)
  // ==========================================
  const handleHostMonsterLootDrop = useCallback((monsterToDrop: Monster) => {
    if (!isHostRef.current) return;
    const monsterKey = monsterToDrop.id || monsterToDrop.name || 'monster_1';
    if (droppedMonsterLootIdsRef.current.has(monsterKey)) return;
    droppedMonsterLootIdsRef.current.add(monsterKey);

    const drops = generateMonsterLootDrop(monsterToDrop, chestPhaseRef.current);
    if (drops.length === 0) return;

    setDroppedItems((prev) => {
      const updated = [...prev, ...drops];
      if (roomRef.current?.id) {
        syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
      }
      return updated;
    });

    drops.forEach((drop) => {
      realtimeRef.current.broadcastSpawnEntity('dropped_item', drop);
      realtimeRef.current.broadcastItemDropped(drop);
    });

    addLogRef.current?.(
      `¡${monsterToDrop.name || 'El monstruo'} abatido! Ha soltado un arma táctica y un botiquín en el terreno.`,
      'loot'
    );
    soundEffects.playCrateLoot();
  }, []);
  handleHostMonsterLootDropRef.current = handleHostMonsterLootDrop;

  // ==========================================
  // BUCLE DE IA DEL MONSTRUO (CON PROTOCOLO DE FAILOVER Y MIGRACIÓN DETERMINISTA DE HOST)
  // ==========================================
  useMonsterAI({
    monsterAIsRef,
    monsterTauntRef,
    monsterHuntRef,
    room,
    isHost,
    presenceState: realtime.presenceState,
    lastExternalTick: lastExternalMonsterTick,
    onBroadcastHostHeartbeat: realtime.broadcastMonsterAIHeartbeat,
    onMonsterDefeatedLootDrop: handleHostMonsterLootDrop,
    myPlayer,
    players,
    monsters,
    monster,
    isChestInteractedGlobally,
    isChestLockModalOpen,
    isCombatArenaOpen,
    isRoleSkillActive,
    activeCombatMonsterId,
    onMonstersUpdated: (updatedMonsters) => {
      setMonsters(updatedMonsters);
    },
    onMonsterUpdated: (focusedMonster) => {
      setMonster(focusedMonster);
    },
    onPlayerDamagedLocally: (newHp, isWounded, damageApplied, monsterName) => {
      const newStatus: PlayerStatus = isWounded ? 'critically_wounded' : 'active';
      setMyPlayer((prev) =>
        prev
          ? {
              ...prev,
              hp: newHp,
              isAlive: true,
              isCriticallyWounded: isWounded || prev.isCriticallyWounded,
              status: newStatus,
            }
          : null
      );
      if (myPlayerRef.current) {
        myPlayerRef.current.hp = newHp;
        myPlayerRef.current.isCriticallyWounded = isWounded || myPlayerRef.current.isCriticallyWounded;
        myPlayerRef.current.status = newStatus;
      }
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === myPlayerRef.current?.id
            ? { ...p, hp: newHp, isCriticallyWounded: isWounded || p.isCriticallyWounded, status: newStatus }
            : p
        )
      );
      soundEffects.triggerDamageHaptics();
      soundEffects.playAlarm();
      if (isWounded) {
        addLogRef.current?.('¡ATAQUE CRÍTICO! Has quedado Herido de Muerte. ¡Corre al Hospital!', 'warning');
      } else {
        addLogRef.current?.(`¡Has recibido ${damageApplied} de daño de ${monsterName}!`, 'combat');
      }
    },
    onPetDamagedLocally: (victimId, updatedPets, targetPetName, damageApplied, monsterName, petIsWounded) => {
      if (victimId === myPlayerRef.current?.id) {
        setMyPlayer((prev) => (prev ? { ...prev, pets: updatedPets } : null));
        if (myPlayerRef.current) {
          myPlayerRef.current = { ...myPlayerRef.current, pets: updatedPets };
        }
        soundEffects.triggerDamageHaptics();
        soundEffects.playAlarm();
        addLogRef.current?.(`¡${monsterName} atacó a tu mascota ${targetPetName}! (-${damageApplied} HP)`, 'combat');
        if (petIsWounded) {
          addLogRef.current?.(`¡${targetPetName} ha caído herida! 💫 El escudo táctico pasa a la siguiente mascota.`, 'warning');
        }
      }
      setPlayers((prev) =>
        prev.map((p) => (p.id === victimId ? { ...p, pets: updatedPets } : p))
      );
    },
    onBroadcastMonstersUpdate: (updatedMonsters) => {
      realtimeRef.current.broadcastMonstersUpdate(updatedMonsters);
    },
    onBroadcastMonsterUpdate: (focusedMonster) => {
      realtimeRef.current.broadcastMonsterUpdate(focusedMonster);
    },
    onBroadcastPlayerHit: (victimId, damage, newHp) => {
      realtimeRef.current.broadcastPlayerHit(victimId, damage, newHp);
    },
    onLog: (msg, type) => {
      addLogRef.current?.(msg, type);
    },
  });
}
