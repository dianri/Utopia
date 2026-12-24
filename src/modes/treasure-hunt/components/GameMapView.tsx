import React from 'react';
import { GameMap } from '../../../components/LazyMap';
import type { Game } from '../hooks/useGame';
import type { GameRoom, Player } from '../../../types/game';

interface GameMapViewProps {
  game: Game;
  room: GameRoom;
  myPlayer: Player;
}

/** El mapa con todo lo que ocurre en la partida. */
export const GameMapView: React.FC<GameMapViewProps> = ({ game, room, myPlayer }) => {
  const {
    mapCenter, mapTreasureLocation, players, monster, monsters, crates, ghostPings, isRadarActive,
    structures, droppedItems, wildPets, petCues, isCombatArenaOpen, isChestLockModalOpen,
    isChestTransitioning, isChestGuarded, handleMapClick, handlePickDroppedItem,
    handleAdoptWildPet, handleOpenChestModal, handlePlayerMarkerClick, handleMonsterMarkerClick, goldenChest, isFoggy,
  } = game;

  return (
    <GameMap
      center={mapCenter}
      playAreaRadius={room.playAreaRadius}
      treasureLocation={mapTreasureLocation}
      myPlayer={myPlayer}
      players={players}
      monster={monster}
      monsters={monsters}
      crates={crates}
      ghostPings={ghostPings}
      movementMode={room.movementMode}
      playerSpeed={room.playerSpeed}
      isRadarActive={isRadarActive}
      structures={structures}
      droppedItems={droppedItems}
      wildPets={wildPets}
      petCues={petCues}
      inCombat={isCombatArenaOpen}
      isChestOpened={room.status === 'victory'}
      isVictory={room.status === 'victory'}
      isChestLockModalOpen={isChestLockModalOpen}
      isChestTransitioning={isChestTransitioning}
      isChestGuarded={isChestGuarded}
      goldenChest={goldenChest}
      isFoggy={isFoggy}
      onMapClick={handleMapClick}
      onPickDroppedItem={handlePickDroppedItem}
      onAdoptWildPet={handleAdoptWildPet}
      onOpenChest={handleOpenChestModal}
      onPlayerMarkerClick={handlePlayerMarkerClick}
      onMonsterClick={handleMonsterMarkerClick}
    />
  );
};
