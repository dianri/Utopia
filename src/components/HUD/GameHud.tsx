import React from 'react';
import { Footprints } from 'lucide-react';
import { TacticalHeader } from './TacticalHeader';
import { soundEffects } from '../../services/soundEffects';
import { WeaponWheel } from './WeaponWheel';
import {
  DEFAULT_WEAPONS_BY_ROLE,
  getDefaultInventoryForRole,
  getReviveDurationSeconds,
} from '../../services/combatEngine';
import { RoleSkillButton } from './RoleSkillButton';
import { BackpackModal } from './BackpackModal';
import { CriticallyWoundedOverlay } from './CriticallyWoundedOverlay';
import { IndoorStatusBanner } from './IndoorStatusBanner';
import { CombatLog } from './CombatLog';
import { GhostOverlay } from './GhostOverlay';
import type { Game } from '../../hooks/game/useGame';
import type { GameRoom, Player } from '../../types/game';

interface GameHudProps {
  game: Game;
  room: GameRoom;
  myPlayer: Player;
}

/** Interfaz sobre el mapa mientras se juega. */
export const GameHud: React.FC<GameHudProps> = ({ game, room, myPlayer }) => {
  const {
    players, monster, isRadarActive, radarRemaining, stealthMode, setStealthMode, distToMonster,
    handleCancelGame, handleLeaveGame, isRoleSkillActive, isFiringWeapon, isMapShooting,
    setIsBackpackOpen, manualAttack, roleSkillCooldown, handleActivateRoleSkill, isBackpackOpen,
    handleEquipItem, handleDropItem, nearbyDroppedItems, handlePickDroppedItem, nearestHospital,
    hospitalStructure, currentBuilding, isHospitalModalOpen, isCombatArenaOpen, isSquadFullyHealed,
    setIsHospitalModalOpen, cancelMovementRef, isOutOfPlayArea, outOfAreaMeters, fleeImmunityUntil,
    combatLogs, handleDismissLog, reviveProgress, revivingPlayerId, handleGhostPing,
  } = game;

  return (
    <>
      <TacticalHeader
        roomCode={room.code}
        myPlayer={myPlayer}
        players={players}
        monster={monster}
        isRadarActive={isRadarActive}
        radarTimeRemaining={radarRemaining}
        stealthMode={stealthMode}
        onToggleStealth={() => {
          const next = !stealthMode;
          soundEffects.setStealthMode(next);
          setStealthMode(next);
        }}
        distToMonster={distToMonster}
        onCancelGame={handleCancelGame}
        onLeaveGame={handleLeaveGame}
      />

      {/* BARRA DE ACCIONES INFERIOR ORGANIZADA (MOCHILA + ARMA + HABILIDAD/CURA) */}
      <div className="hud-bottom-bar fixed bottom-4 left-3 right-3 flex items-center gap-2 z-50 pointer-events-none pb-[env(safe-area-inset-bottom,0.5rem)]">
        <WeaponWheel
          weapon={myPlayer.equippedWeapon || DEFAULT_WEAPONS_BY_ROLE[myPlayer.role]}
          distToMonster={distToMonster}
          isInRange={
            distToMonster <=
            ((myPlayer.equippedWeapon?.rangeMeters ?? 25) *
              (isRoleSkillActive && myPlayer.role === 'marksman' ? 1.5 : 1))
          }
          isFiring={isFiringWeapon || isMapShooting}
          isCriticallyWounded={myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded'}
          backpackItemCount={myPlayer.inventory?.length ?? 2}
          onOpenBackpack={() => setIsBackpackOpen(true)}
          onAttack={manualAttack}
        />

        <RoleSkillButton
          role={myPlayer.role}
          cooldownRemaining={roleSkillCooldown}
          isActive={isRoleSkillActive || isRadarActive}
          onActivate={handleActivateRoleSkill}
          isAlive={myPlayer.isAlive}
          isCriticallyWounded={myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded'}
        />
      </div>

      {/* MODAL DE MOCHILA E INVENTARIO */}
      <BackpackModal
        isOpen={isBackpackOpen}
        onClose={() => setIsBackpackOpen(false)}
        inventory={myPlayer.inventory || getDefaultInventoryForRole(myPlayer.role)}
        pets={myPlayer.pets || []}
        equippedItemId={myPlayer.equippedItemId || myPlayer.equippedWeapon?.id}
        onEquipItem={handleEquipItem}
        onDropItem={handleDropItem}
        nearbyDroppedItems={nearbyDroppedItems}
        onPickDroppedItem={handlePickDroppedItem}
      />

      {/* OVERLAY DE ESTADO HERIDO DE MUERTE (VIGNETTE ROJA Y BRÚJULA AL HOSPITAL) */}
      {(myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded') && (
        <CriticallyWoundedOverlay
          playerCoord={{
            lat: myPlayer.lat ?? room.centerLat,
            lng: myPlayer.lng ?? room.centerLng,
          }}
          hospital={nearestHospital || hospitalStructure}
        />
      )}

      {/* CONTENEDOR FLEXBOX VERTICAL PARA ALERTAS CENTRALES (Prioridad z-40, centro superior despejado) */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-40 pointer-events-none w-full max-w-sm px-4">
        {/* BANNER DE ESTADO EN INTERIOR DE ESTRUCTURA (HOSPITAL O REFUGIO) */}
        {currentBuilding &&
          !isHospitalModalOpen &&
          !isCombatArenaOpen &&
          (currentBuilding.type === 'shelter' ||
            !(myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded')) && (
            <IndoorStatusBanner
              building={currentBuilding}
              isFullyHealed={isSquadFullyHealed}
              onEnterHospital={() => {
                setIsHospitalModalOpen(true);
                cancelMovementRef.current();
              }}
            />
          )}

        {/* AVISO TÁCTICO: FUERA DEL ÁREA DE JUEGO */}
        {isOutOfPlayArea && (
          <div className="pointer-events-auto w-full bg-red-950/90 border-2 border-red-500 text-red-200 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 animate-pulse">
            <span className="text-xl shrink-0">⚠️</span>
            <div className="flex-1 text-xs font-mono min-w-0">
              <span className="font-bold text-red-400 block uppercase tracking-wider truncate">
                Fuera de Operaciones
              </span>
              <span className="text-[11px] leading-tight block text-red-200 truncate">
                Estás a <strong className="text-white">{outOfAreaMeters}m</strong> del perímetro.
                {room.movementMode === 'gps'
                  ? ' Acércate a la zona para combatir.'
                  : ' Toca dentro del círculo para volver.'}
              </span>
            </div>
          </div>
        )}

        {/* AVISO TÁCTICO: HUIDA ACTIVA (5s) */}
        {fleeImmunityUntil > Date.now() && (
          <div className="pointer-events-auto w-full bg-amber-950/90 border-2 border-amber-400 text-amber-200 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center justify-between gap-2.5 animate-pulse">
            <div className="flex items-center gap-2">
              <Footprints className="w-5 h-5 text-amber-400 shrink-0" />
              <span className="text-xs font-mono font-black uppercase tracking-wider">
                ¡HUIDA ACTIVA! Aléjate del monstruo (+30% Sprint)
              </span>
            </div>
            <span className="font-mono font-black text-sm text-amber-300">
              {Math.max(1, Math.ceil((fleeImmunityUntil - Date.now()) / 1000))}s
            </span>
          </div>
        )}
      </div>

      {!isHospitalModalOpen && <CombatLog messages={combatLogs} onDismiss={handleDismissLog} />}

      {/* OVERLAY DE MODO FANTASMA CUANDO EL JUGADOR ESTÁ MUERTO */}
      {!myPlayer.isAlive && (
        <GhostOverlay
          reviveProgressSeconds={reviveProgress}
          reviveRequiredSeconds={getReviveDurationSeconds(myPlayer.role)}
          isBeingRevived={revivingPlayerId === myPlayer.id}
          isMonsterNearby={distToMonster < 40}
          onSendPing={handleGhostPing}
        />
      )}
    </>
  );
};
