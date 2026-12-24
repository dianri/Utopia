import { useCallback } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { getDistanceMeters } from '../../../services/geoUtils';
import type { GameState } from './useGameState';
import type { RealtimeSyncApi } from './useRealtimeSync';
import type { TacticalLogApi } from './useTacticalLog';

const TAUNT_DURATION_MS = 8000;

/** Habilidad activa de cada clase. */
export function useRoleSkill({
  roleSkillCooldown, myPlayer, setIsRadarActive, setIsRoleSkillActive, setRadarRemaining,
  setRoleSkillRemaining, setRoleSkillCooldown, realtime, addLog, setMyPlayer, setPlayers, room,
  monsterTauntRef,
}: GameState & RealtimeSyncApi & TacticalLogApi) {
  // ==========================================
  // HABILIDADES ACTIVAS DE ROL / ACCIONES ESPECIALES
  // ==========================================
  const handleActivateRoleSkill = useCallback(() => {
    if (
      roleSkillCooldown > 0 ||
      !myPlayer ||
      !myPlayer.isAlive ||
      myPlayer.isCriticallyWounded ||
      myPlayer.status === 'critically_wounded'
    )
      return;

    if (myPlayer.role === 'scout') {
      // EXPLORADOR: RADAR TÁCTICO (revela al monstruo 10s, cooldown 60s)
      setIsRadarActive(true);
      setIsRoleSkillActive(true);
      setRadarRemaining(10);
      setRoleSkillRemaining(10);
      setRoleSkillCooldown(60);

      realtime.broadcastRadarActivated(myPlayer.nickname, Date.now() + 10000);
      soundEffects.playRadarPing();
      addLog('¡Radar Táctico activado! Monstruo revelado a la escuadra.', 'info');
    } else if (myPlayer.role === 'medic') {
      // MÉDICO: PULSO DE CURACIÓN (Cura +35 HP a sí mismo y aliados a <25m, cooldown 45s, duración 5s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(5);
      setRoleSkillCooldown(45);

      setMyPlayer((prev) => (prev ? { ...prev, hp: Math.min(prev.maxHp, prev.hp + 35) } : null));
      setPlayers((prev) =>
        prev.map((p) => {
          if (!p.isAlive) return p;
          const myPos = { lat: myPlayer.lat ?? room?.centerLat ?? 0, lng: myPlayer.lng ?? room?.centerLng ?? 0 };
          const pPos = { lat: p.lat ?? 0, lng: p.lng ?? 0 };
          const dist = getDistanceMeters(myPos, pPos);
          if (dist <= 25) {
            return { ...p, hp: Math.min(p.maxHp, p.hp + 35) };
          }
          return p;
        })
      );

      soundEffects.playCrateLoot();
      addLog('¡Pulso Curativo activado! +35 HP aplicados a aliados cercanos.', 'loot');
    } else if (myPlayer.role === 'tank') {
      // TANQUE: PROVOCACIÓN / ESCUDO (Atrae agro del monstruo y reduce daño 50% durante 8s, cooldown 45s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(8);
      setRoleSkillCooldown(45);

      monsterTauntRef.current = { playerId: myPlayer.id, expiresAt: Date.now() + TAUNT_DURATION_MS };
      realtime.broadcastMonsterTaunted(myPlayer.nickname, TAUNT_DURATION_MS);
      soundEffects.vibrate([150, 50, 150]);
      addLog('¡Provocación y Escudo defensivo activados! El Monstruo fija su furia en ti.', 'combat');
    } else if (myPlayer.role === 'marksman') {
      // TIRADOR: DISPARO PRECISO / OJO DE HALCÓN (+50% Rango táctico durante 8s, cooldown 40s)
      setIsRoleSkillActive(true);
      setRoleSkillRemaining(8);
      setRoleSkillCooldown(40);

      soundEffects.playGunshot();
      addLog('¡Ojo de Halcón activado! Rango de disparo +50% y puntería extendida.', 'combat');
    }

    // Temporizador de duración de habilidad
    const durTimer = window.setInterval(() => {
      setRoleSkillRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(durTimer);
          setIsRoleSkillActive(false);
          setIsRadarActive(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Temporizador de cooldown de habilidad
    const cdTimer = window.setInterval(() => {
      setRoleSkillCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(cdTimer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [roleSkillCooldown, myPlayer, realtime, addLog, room?.centerLat, room?.centerLng]);

  return {
    handleActivateRoleSkill,
  };
}

export type RoleSkillApi = ReturnType<typeof useRoleSkill>;
