import React from 'react';
import { Footprints } from 'lucide-react';
import { useBackButton } from '../../../../hooks/useBackButton';
import { TacticalHeader } from './TacticalHeader';
import { soundEffects } from '../../../../services/soundEffects';
import { WeaponWheel } from '../../../../components/HUD/WeaponWheel';
import {
  getDefaultInventoryForRole,
  getReviveDurationSeconds,
  getDefaultWeapon,
} from '../../../../services/combatEngine';
import { RoleSkillButton } from '../../../../components/HUD/RoleSkillButton';
import { BackpackModal } from '../../../../components/HUD/BackpackModal';
import { CriticallyWoundedAlert, CriticallyWoundedVignette } from '../../../../components/HUD/CriticallyWoundedOverlay';
import { EventBanner } from './EventBanner';
import { IndoorStatusBanner } from '../../../../components/HUD/IndoorStatusBanner';
import { CombatLog } from '../../../../components/HUD/CombatLog';
import { GhostBanner, GhostPingPanel, GhostVignette } from '../../../../components/HUD/GhostOverlay';
import type { Game } from '../../hooks/useGame';
import type { GameRoom, Player } from '../../../../types/game';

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
  useBackButton(isBackpackOpen, () => setIsBackpackOpen(false));
  const isWounded = Boolean(myPlayer.isCriticallyWounded || myPlayer.status === 'critically_wounded');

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
      >
        {!myPlayer.isAlive && (
          <GhostBanner
            reviveProgressSeconds={reviveProgress}
            reviveRequiredSeconds={getReviveDurationSeconds(myPlayer.role)}
            isBeingRevived={revivingPlayerId === myPlayer.id}
            isMonsterNearby={distToMonster < 40}
          />
        )}

        {isWounded && (
          <CriticallyWoundedAlert
            playerCoord={{
              lat: myPlayer.lat ?? room.centerLat,
              lng: myPlayer.lng ?? room.centerLng,
            }}
            hospital={nearestHospital || hospitalStructure}
          />
        )}

        <EventBanner game={game} myPlayer={myPlayer} />

        {/* BANNER DE ESTADO EN INTERIOR DE ESTRUCTURA (HOSPITAL O REFUGIO) */}
        {currentBuilding &&
          !isHospitalModalOpen &&
          !isCombatArenaOpen &&
          (currentBuilding.type === 'shelter' || !isWounded) && (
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
              <span className="text-[11px] leading-tight block text-red-200">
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
      </TacticalHeader>

      {/* PARTE INFERIOR EN COLUMNA: MENSAJES, PINGS Y ACCIONES. mr-14 deja libre la columna de
          botones del mapa (GameMap.tsx), que se apoya sobre la barra de acciones. */}
      <div className="hud-bottom-bar fixed bottom-4 left-3 right-3 flex flex-col gap-3 z-50 pointer-events-none pb-[env(safe-area-inset-bottom,0.5rem)]">
        {!isHospitalModalOpen && <CombatLog messages={combatLogs} onDismiss={handleDismissLog} />}
        {!myPlayer.isAlive && <GhostPingPanel onSendPing={handleGhostPing} />}

        {/* BARRA DE ACCIONES INFERIOR ORGANIZADA (MOCHILA + ARMA + HABILIDAD/CURA) */}
        <div className="flex items-center gap-2">
          <WeaponWheel
            weapon={myPlayer.equippedWeapon || getDefaultWeapon(myPlayer.role)}
            distToMonster={distToMonster}
            isInRange={
              distToMonster <=
              ((myPlayer.equippedWeapon?.rangeMeters ?? 25) *
                (isRoleSkillActive && myPlayer.role === 'marksman' ? 1.5 : 1))
            }
            isFiring={isFiringWeapon || isMapShooting}
            isCriticallyWounded={isWounded}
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
            isCriticallyWounded={isWounded}
          />
        </div>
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

      {isWounded && <CriticallyWoundedVignette />}
      {!myPlayer.isAlive && <GhostVignette />}
    </>
  );
};
