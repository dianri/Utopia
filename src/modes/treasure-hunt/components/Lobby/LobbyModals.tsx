import React from 'react';
import { useBackButton } from '../../../../hooks/useBackButton';
import { CreateRoomModal } from './CreateRoomModal';
import { JoinRoomModal } from './JoinRoomModal';
import { LeaderboardModal } from '../PostGame/LeaderboardModal';
import type { Game } from '../../hooks/useGame';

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
  const closeJoin = () => {
    setShowJoinModal(false);
    setTargetPrivateGame(null);
    setIsInviteLink(false);
  };
  useBackButton(showCreateModal, () => setShowCreateModal(false));
  useBackButton(showJoinModal, closeJoin);
  useBackButton(showLeaderboard, () => setShowLeaderboard(false));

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
          onCancel={closeJoin}
        />
      )}

      {showLeaderboard && (
        <LeaderboardModal onClose={() => setShowLeaderboard(false)} />
      )}
    </>
  );
};
