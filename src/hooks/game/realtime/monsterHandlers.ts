import { soundEffects } from '../../../services/soundEffects';
import type { RealtimeCallbacks } from '../../useGameRealtime';
import type { GameState } from '../useGameState';
import type { TacticalLogApi } from '../useTacticalLog';

type Context = GameState & TacticalLogApi;

/** Monstruos: posición, daño y estado. */
export function createMonsterHandlers({
  setLastExternalMonsterTick, setMonster, setMonsters, monstersRef, addLog,
  activeCombatMonsterIdRef, setIsCombatArenaOpen, setActiveCombatMonsterId, isHostRef, monsterRef,
  handleHostMonsterLootDropRef, droppedMonsterLootIdsRef, myPlayerRef, setMyPlayer, monsterAIsRef,
  monsterTauntRef, setPlayers,
}: Context) {
  return {
    onMonsterUpdate: (updatedMonster) => {
      setLastExternalMonsterTick(Date.now());
      setMonster(updatedMonster);
      setMonsters((prev) => {
        const idx = prev.findIndex((m) => (m.id || 'default') === (updatedMonster.id || 'default'));
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = updatedMonster;
          return next;
        }
        return [updatedMonster];
      });
    },
    onMonstersUpdate: (updatedMonsters) => {
      setLastExternalMonsterTick(Date.now());

      // Detección de reanimación para feedback sensorial y auditivo en clientes remotos
      const prevMonsters = monstersRef.current;
      const justRevivedMonster = updatedMonsters.find((m) => {
        const prev = prevMonsters.find((p) => p.id === m.id);
        const wasWounded = prev && (prev.hp <= 0 || prev.status === 'wounded' || prev.status === 'defeated');
        const isNowAlive = m.hp > 0 && m.status !== 'wounded' && m.status !== 'defeated';
        return wasWounded && isNowAlive;
      });

      if (justRevivedMonster) {
        soundEffects.playMonsterRoar();
        addLog(
          `¡ALERTA TÁCTICA! ${justRevivedMonster.name || 'El monstruo'} se ha reanimado completamente con salud al 100%. ¡Reanudando hostilidad!`,
          'warning'
        );
      }

      setMonsters(updatedMonsters);
      if (activeCombatMonsterIdRef.current) {
        const duelMonster = updatedMonsters.find((m) => m.id === activeCombatMonsterIdRef.current);
        if (duelMonster) setMonster(duelMonster);
      } else if (updatedMonsters.length > 0) {
        const livingMonster = updatedMonsters.find(
          (m) =>
            m.hp > 0 &&
            m.status !== 'wounded' &&
            m.status !== 'defeated' &&
            m.state !== 'dead' &&
            m.state !== 'defeated' &&
            m.state !== 'wounded'
        );
        if (livingMonster) {
          setMonster(livingMonster);
        } else {
          setMonster(updatedMonsters[updatedMonsters.length - 1]);
        }
      }
    },
    onMonsterStatusUpdated: ({ monsterId, status, hp, defeatedBy }) => {
      if (!monsterId) return;
      const isWounded = status === 'wounded' || status === 'defeated' || hp <= 0;
      setMonsters((prev) =>
        prev.map((m) => {
          if (m.id === monsterId) {
            return {
              ...m,
              status: status as any,
              state: (isWounded ? 'wounded' : 'patrol') as any,
              hp,
              defeatedAt: isWounded ? (m.defeatedAt || Date.now()) : undefined,
              defeatedBy: isWounded ? (defeatedBy || m.defeatedBy) : undefined,
              isGuardingChest: !isWounded,
            };
          }
          return m;
        })
      );
      setMonster((prev) => {
        if (prev.id === monsterId) {
          return {
            ...prev,
            status: status as any,
            state: (isWounded ? 'wounded' : 'patrol') as any,
            hp,
            defeatedAt: isWounded ? (prev.defeatedAt || Date.now()) : undefined,
            defeatedBy: isWounded ? (defeatedBy || prev.defeatedBy) : undefined,
            isGuardingChest: !isWounded,
          };
        }
        return prev;
      });
      if (isWounded) {
        addLog(`¡Monstruo neutralizado! Yace herido en el terreno.${defeatedBy ? ` Abatido por ${defeatedBy}.` : ''}`, 'loot');
        if (activeCombatMonsterIdRef.current === monsterId) {
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
        }
        // Disparador soberano de botín táctico en el Host
        if (isHostRef.current) {
          const currentList = monstersRef.current && monstersRef.current.length > 0 ? monstersRef.current : [monsterRef.current];
          const liveM = currentList.find((m) => m.id === monsterId) || monsterRef.current;
          handleHostMonsterLootDropRef.current?.(liveM);
        }
      } else {
        soundEffects.playMonsterRoar();
        addLog(`¡El monstruo se ha reanimado completamente con salud al 100%! Reanudando hostilidad.`, 'warning');
        droppedMonsterLootIdsRef.current.delete(monsterId);
      }
    },
    onMonsterDamaged: ({ damage, fromPlayerId, currentHp, monsterId }) => {
      if (!monsterId) return;
      const isDefeated = currentHp <= 0;
      setMonsters((prev) =>
        prev.map((m) => {
          if (m.id === monsterId) {
            return {
              ...m,
              hp: currentHp,
              ...(isDefeated
                ? {
                    status: 'wounded',
                    state: 'wounded',
                    defeatedAt: Date.now(),
                    isGuardingChest: false,
                  }
                : {}),
            };
          }
          return m;
        })
      );
      if (monsterId === activeCombatMonsterIdRef.current || monsterId === monsterRef.current.id) {
        setMonster((prev) => {
          if (prev.id !== monsterId) return prev;
          return {
            ...prev,
            hp: currentHp,
            ...(isDefeated
              ? {
                  status: 'wounded',
                  state: 'wounded',
                  defeatedAt: Date.now(),
                  isGuardingChest: false,
                }
              : {}),
          };
        });
      }
      if (currentHp <= 0) {
        addLog('¡Monstruo abatido en combate! La criatura yace herida en el terreno.', 'loot');
        if (fromPlayerId && fromPlayerId === myPlayerRef.current?.id) {
          setMyPlayer((prev) => (prev ? { ...prev, monsterKills: prev.monsterKills + 1 } : null));
        }
        if (activeCombatMonsterIdRef.current === monsterId) {
          setIsCombatArenaOpen(false);
          setActiveCombatMonsterId(null);
          activeCombatMonsterIdRef.current = null;
        }
      }
      if (fromPlayerId) {
        monsterAIsRef.current.get(monsterId)?.setAggroTarget(fromPlayerId);
      }
      setPlayers((prev) =>
        prev.map((p) =>
          p.id === fromPlayerId
            ? { ...p, damageDealt: p.damageDealt + damage }
            : p
        )
      );
    },
    onMonsterTaunted: ({ playerId, playerNickname, durationMs }) => {
      // Lo guardan todos, no solo el anfitrión, por si cambia quién mueve a los monstruos
      monsterTauntRef.current = { playerId, expiresAt: Date.now() + durationMs };
      addLog(`¡${playerNickname} provoca al monstruo y atrae su furia!`, 'combat');
    },
    onMonsterAIHeartbeat: () => {
      setLastExternalMonsterTick(Date.now());
    },
  } satisfies RealtimeCallbacks;
}
