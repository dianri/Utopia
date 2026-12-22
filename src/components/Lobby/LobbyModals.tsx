import React from 'react';
import { CreateRoomModal } from './CreateRoomModal';
import { JoinRoomModal } from './JoinRoomModal';
import { LeaderboardModal } from '../PostGame/LeaderboardModal';
import type { Game } from '../../hooks/game/useGame';

interface LobbyModalsProps {
  game: Game;
}

/** Crear, unirse y clasificación. */
export const LobbyModals: React.FC<LobbyModalsProps> = ({ game }) => {
  const {
    showCreateModal, handleCreateRoom, setShowCreateModal, showJoinModal, joinModalInitialCode,
    targetPrivateGame, handleJoinRoom, setShowJoinModal, setTargetPrivateGame, showLeaderboard,
    setShowLeaderboard, isInviteLink, setIsInviteLink,
  } = game;

  return (
    <>
      {showCreateModal && (
        <CreateRoomModal
          onConfirm={handleCreateRoom}
          onCancel={() => setShowCreateModal(false)}
        />
      )}

      {showJoinModal && (
        <JoinRoomModal
          initialCode={joinModalInitialCode}
          isInvite={isInviteLink}
          targetPrivateGame={targetPrivateGame}
          onConfirm={handleJoinRoom}
          onCancel={() => {
            setShowJoinModal(false);
            setTargetPrivateGame(null);
            setIsInviteLink(false);
          }}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal onClose={() => setShowLeaderboard(false)} />
      )}
    </>
  );
};
