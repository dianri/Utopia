import { soundEffects } from '../../../services/soundEffects';
import type { RealtimeCallbacks } from '../../useGameRealtime';
import type { GameState } from '../useGameState';
import type { PlayerPersistenceApi } from '../usePlayerPersistence';
import type { TacticalLogApi } from '../useTacticalLog';

type Context = GameState & PlayerPersistenceApi & TacticalLogApi;

/** Suministros, objetos y mascotas del terreno. */
export function createWorldHandlers({
  setCrates, roomRef, myPlayerRef, syncRoomEntitiesToSupabase, addLog, setDroppedItems, playersRef,
  setWildPets, setPlayers,
}: Context) {
  return {
    onCrateLooted: ({ crateId, playerNickname, weaponName }) => {
      setCrates((prev) => {
        const updated = prev.filter((c) => c.id !== crateId);
        if (roomRef.current?.id && myPlayerRef.current?.isHost) {
          syncRoomEntitiesToSupabase(roomRef.current.id, { crates: updated });
        }
        return updated;
      });
      addLog(`${playerNickname} saqueó un airdrop: ${weaponName}`, 'loot');
    },
    onItemDropped: (dropped) => {
      setDroppedItems((prev) => [...prev.filter((d) => d.id !== dropped.id), dropped]);
      soundEffects.playCrateLoot();
      addLog(`Objeto en el terreno: ${dropped.item.name} (T${dropped.item.tier}) soltado por ${dropped.droppedBy || 'un aliado'}.`, 'loot');
    },
    onItemPicked: ({ droppedItemId, playerId }) => {
      setDroppedItems((prev) => {
        const updated = prev.filter((d) => d.id !== droppedItemId);
        if (roomRef.current?.id && myPlayerRef.current?.isHost) {
          syncRoomEntitiesToSupabase(roomRef.current.id, { droppedItems: updated });
        }
        return updated;
      });
      const picker = playersRef.current.find((p) => p.id === playerId);
      if (picker && picker.id !== myPlayerRef.current?.id) {
        addLog(`${picker.nickname} recogió un objeto del terreno.`, 'info');
      }
    },
    onPetAdopted: ({ wildPetId, playerId, playerNickname, pet }) => {
      setWildPets((prev) => prev.filter((wp) => wp.id !== wildPetId));
      if (playerId !== myPlayerRef.current?.id) {
        addLog(`🐾 ${playerNickname} ha adoptado a ${pet.name}!`, 'info');
        setPlayers((prev) =>
          prev.map((p) => {
            if (p.id === playerId) {
              const existingPets = p.pets || [];
              return {
                ...p,
                pets: [...existingPets.filter((ep) => ep.id !== pet.id), pet],
              };
            }
            return p;
          })
        );
      }
    },
    onEntitySpawned: ({ type, entity }) => {
      console.log(`📦 [App] Nueva entidad recibida en tiempo real [${type}]:`, entity);
      if (!entity || !entity.id) return;
      if (type === 'crate') {
        setCrates((prev) => {
          if (prev.some((c) => c.id === entity.id)) return prev;
          return [...prev, entity];
        });
        soundEffects.playCrateLoot();
        addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
      } else if (type === 'pet') {
        setWildPets((prev) => {
          if (prev.some((p) => p.id === entity.id)) return prev;
          return [...prev, entity];
        });
        addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${entity.pet?.name || 'Mascota silvestre'}`, 'info');
      } else if (type === 'dropped_item') {
        setDroppedItems((prev) => {
          if (prev.some((i) => i.id === entity.id)) return prev;
          return [...prev, entity];
        });
      }
    },
    onEntityCollected: ({ type, entityId }) => {
      console.log(`🗑️ [App] Entidad retirada/recogida en tiempo real [${type}]:`, entityId);
      if (!entityId) return;
      if (type === 'crate') {
        setCrates((prev) => prev.filter((c) => c.id !== entityId));
      } else if (type === 'pet') {
        setWildPets((prev) => prev.filter((p) => p.id !== entityId));
      } else if (type === 'dropped_item') {
        setDroppedItems((prev) => prev.filter((i) => i.id !== entityId));
      }
    },
    onNewAirdrop: ({ crate }) => {
      if (!crate || !crate.id) return;
      setCrates((prev) => {
        if (prev.some((c) => c.id === crate.id)) return prev;
        return [...prev, crate];
      });
      soundEffects.playCrateLoot();
      addLog('🪂 ¡Airdrop táctico detectado! Cayendo en paracaídas', 'loot');
    },
    onNewWildPet: ({ wildPet }) => {
      if (!wildPet || !wildPet.id) return;
      setWildPets((prev) => {
        if (prev.some((p) => p.id === wildPet.id)) return prev;
        return [...prev, wildPet];
      });
      addLog(`🐾 Se ha avistado una nueva criatura en el mapa: ${wildPet.pet?.name || 'Mascota silvestre'}`, 'info');
    },
  } satisfies RealtimeCallbacks;
}
