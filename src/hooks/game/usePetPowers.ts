import { useCallback, useEffect, useRef, useState } from 'react';
import { getDistanceMeters } from '../../services/geoUtils';
import { applyPetCratePickup } from '../../services/lootService';
import {
  CRATE_PICKUP_RADIUS_METERS,
  DOG_ALERT_COOLDOWN_MS,
  DOG_ALERT_RADIUS_METERS,
  DRONE_COOLDOWN_MS,
  DRONE_MAP_DAMAGE,
  DRONE_RANGE_METERS,
  MEDBOT_HEAL,
  MEDBOT_INTERVAL_MS,
  RABBIT_FETCH_RADIUS_METERS,
  findActivePet,
  getRabbitTripMs,
  isPetActive,
  type PetCue,
} from '../../services/petPowers';
import { soundEffects } from '../../services/soundEffects';
import { isMonsterAlive } from '../../types/game';
import type { Pet, Player, SupplyCrate } from '../../types/game';
import type { GameState } from './useGameState';
import type { MonsterCombatApi } from './useMonsterCombat';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { TacticalLogApi } from './useTacticalLog';

const TICK_MS = 500;
/** Cada cuánto se mira si una amenaza está más cerca que antes. */
const APPROACH_SAMPLE_MS = 2000;
const CUE_LIFE_MS = 6000;

type NewCue = PetCue extends infer C ? (C extends PetCue ? Omit<C, 'id'> : never) : never;

const isDowned = (player: Player) =>
  !player.isAlive || Boolean(player.isCriticallyWounded) || player.status === 'critically_wounded';

/** Poderes de las mascotas en el mapa: perro, dron, conejo y robot médico. Los del ratón y el gato van en la arena. */
export function usePetPowers({
  room, myPlayer, myPlayerRef, setMyPlayer, setPlayers, playersRef, monstersRef, cratesRef, setCrates,
  isCombatArenaOpenRef, isPvPModalOpenRef, isPvPModalOpen, isHospitalModalOpenRef, realtimeRef,
  syncRoomEntitiesToSupabase, syncPlayerToSupabase, damageMonster, addLog,
}: GameState & PlayerPersistenceApi & TacticalLogApi & MonsterCombatApi) {
  const [petCues, setPetCues] = useState<PetCue[]>([]);
  const isPlaying = room?.status === 'playing';
  const gameId = room?.id;

  const showCue = useCallback((cue: NewCue) => {
    const id = crypto.randomUUID();
    setPetCues((prev) => [...prev.slice(-9), { ...cue, id } as PetCue]);
    setTimeout(() => setPetCues((prev) => prev.filter((c) => c.id !== id)), CUE_LIFE_MS);
  }, []);

  useEffect(() => {
    if (!isPlaying || !gameId) return;

    const sightings = new Map<string, { distance: number; at: number }>();
    const lastBarkAt = new Map<string, number>();
    const lastShotAt = new Map<string, number>();
    /** Caja a por la que ha salido cada conejo. */
    const trips = new Map<string, string>();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, run: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
    };

    // ---------- Perro ----------
    const watchThreats = (me: Player, dog: Pet, now: number) => {
      const threats = [
        ...monstersRef.current
          .filter((m) => isMonsterAlive(m))
          .map((m) => ({ id: m.id ?? 'monster_1', name: m.name || 'un monstruo', lat: m.lat, lng: m.lng })),
        ...playersRef.current
          .filter((p) => p.id !== me.id && !isDowned(p) && !p.insideBuildingId && p.lat != null && p.lng != null)
          .map((p) => ({ id: p.id, name: p.nickname, lat: p.lat!, lng: p.lng! })),
      ];

      const approaching = threats
        .map((threat) => ({ ...threat, distance: getDistanceMeters({ lat: me.lat!, lng: me.lng! }, threat) }))
        .filter((threat) => {
          if (threat.distance > DOG_ALERT_RADIUS_METERS) {
            sightings.delete(threat.id);
            return false;
          }
          const seen = sightings.get(threat.id);
          if (seen && now - seen.at < APPROACH_SAMPLE_MS) return false;
          sightings.set(threat.id, { distance: threat.distance, at: now });
          return Boolean(
            seen &&
              seen.distance - threat.distance > 1 &&
              now - (lastBarkAt.get(threat.id) ?? -Infinity) >= DOG_ALERT_COOLDOWN_MS
          );
        })
        .sort((a, b) => a.distance - b.distance);

      if (approaching.length === 0) return;
      const [nearest] = approaching;
      lastBarkAt.set(nearest.id, now);
      showCue({ kind: 'bark', petId: dog.id, lat: nearest.lat, lng: nearest.lng });
      addLog(`🐾 ¡GUAU! Se acerca ${nearest.name}, a ${Math.round(nearest.distance)} m`, 'warning');
      soundEffects.playBark();
      soundEffects.vibrate([50, 60, 50]);
    };

    // ---------- Dron ----------
    const fireDrone = (me: Player, drone: Pet, now: number) => {
      if (now - (lastShotAt.get(drone.id) ?? -Infinity) < DRONE_COOLDOWN_MS) return;
      const target = monstersRef.current
        .filter((m) => m.id && isMonsterAlive(m))
        .map((monster) => ({ monster, distance: getDistanceMeters({ lat: me.lat!, lng: me.lng! }, monster) }))
        .filter(({ distance }) => distance <= DRONE_RANGE_METERS)
        .sort((a, b) => a.distance - b.distance)[0]?.monster;
      if (!target) return;
      lastShotAt.set(drone.id, now);
      showCue({ kind: 'shot', petId: drone.id, lat: target.lat, lng: target.lng });
      soundEffects.playGunshot('pistol');
      damageMonster(target.id!, DRONE_MAP_DAMAGE, Math.max(0, target.hp - DRONE_MAP_DAMAGE));
    };

    // ---------- Conejo ----------
    const deliver = (rabbit: Pet, crate: SupplyCrate) => {
      const me = myPlayerRef.current;
      if (!me) return;
      // A un herido de muerte se lo guarda hasta que se recupere
      if (isDowned(me)) {
        later(1000, () => deliver(rabbit, crate));
        return;
      }
      const { logMessage, logType } = applyPetCratePickup(crate, me, rabbit);
      setMyPlayer((prev) => (prev ? applyPetCratePickup(crate, prev, rabbit).updatedPlayer : null));
      addLog(logMessage, logType);
      soundEffects.playCrateLoot();
      trips.delete(rabbit.id);
    };

    const grab = (rabbit: Pet, target: SupplyCrate, tripMs: number) => {
      const me = myPlayerRef.current;
      const crate = cratesRef.current.find((c) => c.id === target.id && !c.opened);
      showCue({
        kind: 'fetch', petId: rabbit.id, lat: target.lat, lng: target.lng,
        durationMs: tripMs, phase: 'returning', hasCrate: Boolean(crate),
      });
      if (!me || !crate) {
        // Alguien la abrió antes
        later(tripMs, () => trips.delete(rabbit.id));
        return;
      }
      const remaining = cratesRef.current.filter((c) => c.id !== crate.id);
      cratesRef.current = remaining;
      setCrates((prev) => prev.filter((c) => c.id !== crate.id));
      syncRoomEntitiesToSupabase(gameId, { crates: remaining });
      realtimeRef.current.broadcastCrateLooted(
        crate.id,
        me.nickname,
        applyPetCratePickup(crate, me, rabbit).lootedItemName
      );
      realtimeRef.current.broadcastEntityCollected('crate', crate.id);
      later(tripMs, () => deliver(rabbit, crate));
    };

    const sendRabbit = (me: Player, rabbit: Pet) => {
      if (trips.has(rabbit.id)) return;
      const claimed = new Set(trips.values());
      const target = cratesRef.current
        .filter((c) => !c.opened && !claimed.has(c.id))
        .map((crate) => ({ crate, distance: getDistanceMeters({ lat: me.lat!, lng: me.lng! }, crate) }))
        .filter(({ distance }) => distance > CRATE_PICKUP_RADIUS_METERS && distance <= RABBIT_FETCH_RADIUS_METERS)
        .sort((a, b) => a.distance - b.distance)[0];
      if (!target) return;
      const { crate, distance } = target;
      const tripMs = getRabbitTripMs(distance);
      trips.set(rabbit.id, crate.id);
      showCue({
        kind: 'fetch', petId: rabbit.id, lat: crate.lat, lng: crate.lng,
        durationMs: tripMs, phase: 'going', hasCrate: false,
      });
      addLog(`🐾 ${rabbit.name} va a por una caja a ${Math.round(distance)} m`, 'info');
      later(tripMs, () => grab(rabbit, crate, tripMs));
    };

    const ticker = setInterval(() => {
      const me = myPlayerRef.current;
      if (!me || isDowned(me) || me.lat == null || me.lng == null || me.insideBuildingId) return;
      if (isCombatArenaOpenRef.current || isPvPModalOpenRef.current) return;
      const now = Date.now();
      const pets = (me.pets || []).filter(isPetActive);
      const dog = pets.find((p) => p.type === 'dog');
      if (dog) watchThreats(me, dog, now);
      for (const pet of pets) {
        if (pet.type === 'drone') fireDrone(me, pet, now);
        else if (pet.type === 'rabbit') sendRabbit(me, pet);
      }
    }, TICK_MS);

    return () => {
      clearInterval(ticker);
      timers.forEach(clearTimeout);
    };
  }, [isPlaying, gameId, addLog, damageMonster, showCue]);

  // ---------- Robot médico ----------
  // En los duelos cura PvPArena, que es quien lleva la cuenta de la salud y se la confirma al rival
  const hasMedBot = Boolean(findActivePet(myPlayer?.pets, 'med_bot'));
  useEffect(() => {
    if (!isPlaying || !hasMedBot || isPvPModalOpen) return;
    const interval = setInterval(() => {
      const me = myPlayerRef.current;
      const robot = findActivePet(me?.pets, 'med_bot');
      if (!me || !robot || isDowned(me) || me.hp >= me.maxHp || isHospitalModalOpenRef.current) return;
      const hp = Math.min(me.maxHp, me.hp + MEDBOT_HEAL);
      showCue({ kind: 'heal', petId: robot.id, amount: hp - me.hp });
      myPlayerRef.current = { ...me, hp };
      setMyPlayer((prev) => (prev && !isDowned(prev) ? { ...prev, hp: Math.min(prev.maxHp, prev.hp + MEDBOT_HEAL) } : prev));
      setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, hp } : p)));
      // El anfitrión resta los golpes a la vida que conoce de cada jugador
      if (me.lat != null && me.lng != null) {
        realtimeRef.current.broadcastPlayerMove(
          me.lat, me.lng, hp, me.isAlive, me.status, me.isCriticallyWounded,
          me.insideBuildingId, me.insideBuildingType, me.pets
        );
      }
      syncPlayerToSupabase(myPlayerRef.current);
    }, MEDBOT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isPlaying, hasMedBot, isPvPModalOpen, showCue]);

  return { petCues };
}
