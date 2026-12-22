import React from 'react';
import { WaitingRoom } from '../Lobby/WaitingRoom';
import { VictoryModal } from './VictoryModal';
import { DefeatModal } from './DefeatModal';
import { clearPlayerSessionSnapshot } from '../../services/playerSession';
import type { Game } from '../../hooks/game/useGame';

interface MatchStatusScreensProps {
  game: Game;
}

/** Sala de espera, victoria y derrota. */
export const MatchStatusScreens: React.FC<MatchStatusScreensProps> = ({ game }) => {
  const {
    room, myPlayer, players, isHost, handleStartGame, handleCancelGame, handleLeaveGame,
    setSavedActiveRoomCode, setRoom, setMyPlayer, setPlayers, setCrates, setDroppedItems,
    setWildPets, setChestPhase, setChestStep, setIsChestLockModalOpen,
    setIsChestInteractedGlobally, setShowLeaderboard,
    setShowHowToPlay, handleRematch, rematchInvite, isRematchLoading,
  } = game;

  return (
    <>
      {room && myPlayer && room.status === 'lobby' && (
        <WaitingRoom
          room={room}
          players={players}
          myPlayerId={myPlayer.id}
          isHost={isHost}
          onStartGame={handleStartGame}
          onLeaveRoom={isHost ? handleCancelGame : handleLeaveGame}
          onShowRules={() => setShowHowToPlay(true)}
        />
      )}

      {room && room.status === 'victory' && (
        <VictoryModal
          players={players}
          myPlayer={myPlayer}
          currentUserId={myPlayer?.id || myPlayer?.userId}
          startedAt={room.startedAt}
          winnerNickname={room.winner}
          onRematch={handleRematch}
          rematchFrom={rematchInvite?.nickname}
          isRematchLoading={isRematchLoading}
          onRestart={() => {
            if (room?.id) {
              try {
                localStorage.removeItem(`utopia_chest_progress_${room.id}`);
                clearPlayerSessionSnapshot(room.id);
              } catch {
                // Ignorar
              }
            }
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
            setRoom(null);
            setMyPlayer(null);
            setPlayers([]);
            setCrates([]);
            setDroppedItems([]);
            setWildPets([]);
            setChestPhase(1);
            setChestStep(0);
            setIsChestLockModalOpen(false);
            setIsChestInteractedGlobally(false);
          }}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {room && room.status === 'defeat' && (
        <DefeatModal
          players={players}
          onRestart={() => {
            if (room?.id) {
              try {
                localStorage.removeItem(`utopia_chest_progress_${room.id}`);
                clearPlayerSessionSnapshot(room.id);
              } catch {
                // Ignorar
              }
            }
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
            setRoom(null);
            setMyPlayer(null);
            setPlayers([]);
          }}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
        />
      )}
    </>
  );
};
