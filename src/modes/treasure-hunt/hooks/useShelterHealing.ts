import { useRef, useEffect } from 'react';
import { getDistanceMeters } from '../../../services/geoUtils';
import { SHELTER_HEAL_PER_SECOND, WOUNDED_SURVIVAL_THRESHOLD } from '../../../services/mapEntities';
import { soundEffects } from '../../../services/soundEffects';
import type { Coordinates, PlayerStatus } from '../../../types/game';
import type { GameState } from './useGameState';
import type { SafeZonesApi } from './useSafeZones';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { PlayerPersistenceApi } from './usePlayerPersistence';
import type { HospitalApi } from './useHospital';
import { getMaxHpForRole } from '../../../services/combatEngine';

/** Detección continua de hospital y curación gradual en refugios. */
export function useShelterHealing({
  room, myPlayer, myPlayerRef, structuresRef, isHospitalModalOpenRef, cancelMovementRef,
  setIsHospitalModalOpen, addLogRef, lastShelterHealTickRef, realtimeRef, syncPlayerToSupabase,
  handleHospitalHealTick,
}: GameState & SafeZonesApi & RealtimeSyncApi & PlayerPersistenceApi & HospitalApi) {
  // ==========================================
  // ESTADO DE PARTIDA CONTINUO (SIN DERROTA GLOBAL)
  // ==========================================
  // No existe condición de fin de partida por derrota del equipo ('defeat').
  // Si todos los jugadores caen heridos de muerte simultáneamente, todos pueden
  // desplazarse al Hospital de Campaña para recuperar salud al 100% y reanimarse.
  // La partida continúa en bucle indefinido en estado 'playing' hasta que la escuadra
  // consiga descifrar y abrir el cofre del tesoro para alcanzar 'victory'.

  // ==========================================
  // HOSPITAL DE CAMPAÑA: DETECCIÓN CONTINUA Y APERTURA DE BAHÍA MÉDICA (< 40M)
  // Toda la curación hospitalaria ocurre exclusivamente a través de HospitalModal
  // ==========================================
  const hasShownFullHealthNoticeRef = useRef(false);

  useEffect(() => {
    if (room?.status !== 'playing' || !myPlayer?.isAlive) return;

    const interval = setInterval(() => {
      const player = myPlayerRef.current;
      if (!player) return;

      const pCoord: Coordinates = {
        lat: player.lat ?? room.centerLat,
        lng: player.lng ?? room.centerLng,
      };

      const hospital = structuresRef.current.find((s) => s.type === 'hospital');
      if (!hospital) return;

      // Buscar si el jugador se encuentra dentro del radio del Hospital de Campaña único (20m)
      const dist = getDistanceMeters(pCoord, { lat: hospital.lat, lng: hospital.lng });
      const radius = hospital.radius || 20;
      const activeHospital = dist <= radius ? hospital : null;

      const playerMaxHp = player.maxHp || getMaxHpForRole(player.role);
      const playerNeedsHealing =
        player.hp < playerMaxHp ||
        player.status === 'critically_wounded' ||
        player.isCriticallyWounded;

      const petsNeedHealing = (player.pets || []).some(
        (p) => p.hp < (p.maxHp || 100) || p.isWounded
      );

      const needsHealing = playerNeedsHealing || petsNeedHealing;

      if (activeHospital) {
        if (needsHealing && !isHospitalModalOpenRef.current) {
          hasShownFullHealthNoticeRef.current = false;
          // Detener movimiento y abrir de inmediato la interfaz táctica del hospital
          cancelMovementRef.current();
          setIsHospitalModalOpen(true);
          isHospitalModalOpenRef.current = true;
          addLogRef.current?.(`Has entrado a ${activeHospital.name || 'un Hospital de Campaña'}. Iniciando regeneración táctica.`, 'info');
        } else if (!needsHealing) {
          // Si toda la escuadra está sana (100% HP y sin mascotas heridas),
          // NO emitir toasts repetitivos ni mensajes parpadeantes; el banner fijo permanente se encarga.
          hasShownFullHealthNoticeRef.current = true;
        }
      } else {
        // Al alejarse más allá del radio de cualquier instalación médica
        hasShownFullHealthNoticeRef.current = false;
        if (isHospitalModalOpenRef.current) {
          setIsHospitalModalOpen(false);
          isHospitalModalOpenRef.current = false;
        }
      }

      // ==========================================
      // REFUGIOS TÁCTICOS: REGENERACIÓN PAULATINA (+15 HP/s, +5 HP/s MASCOTAS)
      // ==========================================
      const shelter = structuresRef.current.find((s) => {
        if (s.type !== 'shelter') return false;
        if (player.insideBuildingId === s.id) return true;
        const d = getDistanceMeters(pCoord, { lat: s.lat, lng: s.lng });
        return d <= (s.radius || 14);
      });

      if (shelter && !isHospitalModalOpenRef.current) {
        const maxHp = player.maxHp || getMaxHpForRole(player.role);
        const prevHp = player.hp ?? 0;
        const prevWounded = Boolean(
          player.isCriticallyWounded || player.status === 'critically_wounded'
        );
        const playerNeedsHealing = prevHp < maxHp || prevWounded;

        const prevPets = player.pets || [];
        const petsNeedHealing = prevPets.some(
          (p) => p.hp < (p.maxHp || 100) || p.isWounded
        );

        if (playerNeedsHealing || petsNeedHealing) {
          const now = Date.now();
          if (now - lastShelterHealTickRef.current >= 1000) {
            lastShelterHealTickRef.current = now;

            // 1. Curación paulatina del jugador (+15 HP/s)
            let nextHp = Math.min(maxHp, prevHp + SHELTER_HEAL_PER_SECOND);
            // Si estaba herido, asegurar que supere el umbral vital de supervivencia (20 HP) para restaurar operatividad
            if (prevWounded && nextHp < WOUNDED_SURVIVAL_THRESHOLD) {
              nextHp = WOUNDED_SURVIVAL_THRESHOLD;
            }
            const nowCured = prevWounded && nextHp >= WOUNDED_SURVIVAL_THRESHOLD;
            const nextWounded = nowCured ? false : prevWounded;
            const nextStatus: PlayerStatus = nowCured ? 'active' : (player.status as PlayerStatus);

            // 2. Curación paulatina de mascotas (+5 HP/s)
            let anyPetHealed = false;
            const nextPets = prevPets.map((pet) => {
              const petMaxHp = pet.maxHp || 100;
              const needsPetHeal = pet.hp < petMaxHp || pet.isWounded;
              if (needsPetHeal) {
                anyPetHealed = true;
                const updatedHp = Math.min(petMaxHp, pet.hp + 5);
                const isFullyRevived = updatedHp >= petMaxHp;
                return {
                  ...pet,
                  hp: updatedHp,
                  isWounded: isFullyRevived ? false : pet.isWounded,
                };
              }
              return pet;
            });

            // Feedback sensorial sutil
            soundEffects.playMedicalTick?.();
            soundEffects.vibrate?.(15);

            if (nowCured) {
              addLogRef.current?.(
                '¡HAS SIDO ESTABILIZADO! Has superado el umbral crítico en el refugio y recuperado la movilidad.',
                'info'
              );
              realtimeRef.current.broadcastPlayerHealed(
                player.id,
                nextHp,
                'active',
                false,
                anyPetHealed ? nextPets : prevPets
              );
              syncPlayerToSupabase(
                {
                  ...player,
                  hp: nextHp,
                  status: 'active',
                  isCriticallyWounded: false,
                  pets: anyPetHealed ? nextPets : prevPets,
                },
                true
              );
            }

            // Aplicar curación progresiva al estado del jugador y sincronizar
            handleHospitalHealTick(
              nextHp,
              nextStatus,
              nextWounded,
              anyPetHealed ? nextPets : prevPets
            );
          }
        }
      }
    }, 250);

    return () => clearInterval(interval);
  }, [room?.status, room?.centerLat, room?.centerLng, handleHospitalHealTick]);
}
