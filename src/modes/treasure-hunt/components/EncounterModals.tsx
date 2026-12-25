import React from 'react';
import { CombatArena } from '../../../components/Combat/CombatArena';
import { PvPArena } from '../../../components/Combat/PvPArena';
import { HospitalModal } from '../../../components/Hospital/HospitalModal';
import { ChestLockModal } from '../../../components/Chest/ChestLockModal';
import { useBackButton } from '../../../hooks/useBackButton';
import { isMonsterAlive } from '../../../types/game';
import type { Game } from '../hooks/useGame';

interface EncounterModalsProps {
  game: Game;
}

/** Arenas de combate, hospital y cofre. */
export const EncounterModals: React.FC<EncounterModalsProps> = ({ game }) => {
  const {
    room, myPlayer, petCues, isCombatArenaOpen, currentDuelMonster, isRoleSkillActive, handleArenaAttack,
    handleArenaPlayerDamaged, setMyPlayer, myPlayerRef, setPlayers, realtimeRef, addLog,
    handleArenaFlee, handleArenaClose, isPvPModalOpen, pvpCombatId, pvpOpponentPlayerId, players,
    queuedMonster, markMyselfDowned, syncPlayerToSupabase, handlePvPVictory, handlePvPDefeat,
    handlePvPFlee, setIsPvPModalOpen, isPvPModalOpenRef, setFleeImmunityUntil,
    fleeImmunityUntilRef, isHospitalModalOpen, setIsHospitalModalOpen, isHospitalModalOpenRef,
    handleHospitalHealTick, handleHospitalDischargeComplete, isChestLockModalOpen, chestPhase,
    chestStep, currentChestIndex, distToMonster, monster, isChestGuarded, handleChestStepSuccess,
    handleChestDecrypted, handleCloseChestModal,
  } = game;
  const closeHospital = () => {
    setIsHospitalModalOpen(false);
    isHospitalModalOpenRef.current = false;
  };
  const isChestShown = Boolean(myPlayer && isChestLockModalOpen && !isCombatArenaOpen && !isPvPModalOpen);
  useBackButton(isHospitalModalOpen, closeHospital);
  useBackButton(isChestShown, handleCloseChestModal);

  return (
    <>
      {room && myPlayer && isCombatArenaOpen && currentDuelMonster && (
        <CombatArena
          isOpen={isCombatArenaOpen}
          myPlayer={myPlayer}
          monster={currentDuelMonster}
          isRoleSkillActive={isRoleSkillActive}
          petCues={petCues}
          onAttack={handleArenaAttack}
          onPlayerDamaged={handleArenaPlayerDamaged}
          onPetDamaged={(updatedPets) => {
            setMyPlayer((prev) => (prev ? { ...prev, pets: updatedPets } : null));
            if (myPlayerRef.current) {
              myPlayerRef.current = { ...myPlayerRef.current, pets: updatedPets };
            }
            setPlayers((prev) =>
              prev.map((p) => (p.id === myPlayer.id ? { ...p, pets: updatedPets } : p))
            );
            if (myPlayer.lat && myPlayer.lng) {
              realtimeRef.current.broadcastPlayerMove(
                myPlayer.lat,
                myPlayer.lng,
                myPlayer.hp,
                true,
                myPlayer.status,
                myPlayer.isCriticallyWounded,
                myPlayer.insideBuildingId,
                myPlayer.insideBuildingType,
                updatedPets
              );
            }
          }}
          onAddLog={addLog}
          onFlee={handleArenaFlee}
          onClose={handleArenaClose}
        />
      )}

      {room && myPlayer && isPvPModalOpen && pvpCombatId && pvpOpponentPlayerId && (
        <PvPArena
          isOpen={isPvPModalOpen}
          combatId={pvpCombatId}
          myPlayer={myPlayer}
          opponentPlayer={
            players.find((p) => p.id === pvpOpponentPlayerId) || {
              id: pvpOpponentPlayerId,
              userId: pvpOpponentPlayerId,
              gameId: room.id,
              nickname: 'Oponente',
              role: 'tank',
              hp: 450,
              maxHp: 450,
              isAlive: true,
              lat: myPlayer.lat,
              lng: myPlayer.lng,
              damageDealt: 0,
              revivesDone: 0,
              cratesOpened: 0,
              monsterKills: 0,
            }
          }
          queuedMonster={queuedMonster}
          isRoleSkillActive={isRoleSkillActive}
          onPlayerDamaged={(newHp) => {
            if (newHp <= 0) {
              markMyselfDowned();
              return;
            }
            setMyPlayer((prev) => (prev ? { ...prev, hp: newHp } : null));
            setPlayers((prev) =>
              prev.map((p) => (p.id === myPlayer.id ? { ...p, hp: newHp } : p))
            );
            if (myPlayerRef.current) {
              myPlayerRef.current.hp = newHp;
              syncPlayerToSupabase(myPlayerRef.current);
            }
          }}
          onOpponentDamaged={(newHp) => {
            setPlayers((prev) =>
              prev.map((p) => (p.id === pvpOpponentPlayerId ? { ...p, hp: newHp } : p))
            );
          }}
          onPvPVictory={handlePvPVictory}
          onPvPDefeat={handlePvPDefeat}
          onFlee={handlePvPFlee}
          onClose={() => {
            setIsPvPModalOpen(false);
            isPvPModalOpenRef.current = false;
            // El rival ha huido: respetar su inmunidad en vez de reabrir el duelo al instante
            const truceEnd = Date.now() + 8000;
            setFleeImmunityUntil(truceEnd);
            fleeImmunityUntilRef.current = truceEnd;
          }}
        />
      )}

      {room && myPlayer && (
        <HospitalModal
          isOpen={isHospitalModalOpen}
          player={myPlayer}
          myPlayer={myPlayer}
          onClose={closeHospital}
          onHealTick={handleHospitalHealTick}
          onDischargeComplete={handleHospitalDischargeComplete}
          onUpdatePlayer={setMyPlayer}
          onAddLog={addLog}
        />
      )}

      {isChestShown && (
        <ChestLockModal
          isOpen
          currentPhase={chestPhase}
          currentStep={chestStep}
          currentChestIndex={currentChestIndex}
          totalChests={3}
          distToMonster={distToMonster}
          isMonsterAlive={isMonsterAlive(monster)}
          isGuarded={isChestGuarded}
          onStepSuccess={handleChestStepSuccess}
          onChestDecrypted={handleChestDecrypted}
          onVictory={handleChestDecrypted}
          onClose={handleCloseChestModal}
        />
      )}
    </>
  );
};
