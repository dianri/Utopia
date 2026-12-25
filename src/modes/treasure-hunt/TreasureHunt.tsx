import React from 'react';
import { BACK_LEVEL, useBackButton } from '../../hooks/useBackButton';
import { EncounterModals } from './components/EncounterModals';
import { GameMapView } from './components/GameMapView';
import { GameHud } from './components/HUD/GameHud';
import { HomeScreen } from './components/Lobby/HomeScreen';
import { HowToPlay } from './components/Lobby/HowToPlay';
import { LobbyModals } from './components/Lobby/LobbyModals';
import { MatchStatusScreens } from './components/PostGame/MatchStatusScreens';
import { useGame } from './hooks/useGame';
import type { ModeScreenProps } from '../types';

/** Pantallas de «Caza del tesoro»: solo elige cuáles se ven. */
export const TreasureHunt: React.FC<ModeScreenProps> = ({ onExit }) => {
  const game = useGame();
  const { room, myPlayer, cancelledAlertMessage } = game;
  // Con una sala abierta hay que salir antes de ella
  useBackButton(onExit !== undefined && !room, () => onExit?.(), BACK_LEVEL.exitMode);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-hud-dark font-sans select-none">
      {room && myPlayer ? (
        <GameMapView key={room.id} game={game} room={room} myPlayer={myPlayer} />
      ) : (
        <HomeScreen game={game} onExit={onExit} />
      )}

      {room && myPlayer && room.status === 'playing' && (
        <GameHud game={game} room={room} myPlayer={myPlayer} />
      )}

      <MatchStatusScreens game={game} />
      <LobbyModals game={game} />
      <EncounterModals game={game} />
      <HowToPlay game={game} />

      {/* OVERLAY DE CANCELACIÓN DE PARTIDA */}
      {cancelledAlertMessage && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-hud-dark border-2 border-red-500 rounded-2xl p-6 max-w-sm w-full text-center flex flex-col items-center gap-3 shadow-2xl shadow-red-500/30 animate-pulse">
            <span className="text-4xl">⚠️</span>
            <h2 className="text-base font-mono font-black text-red-400 uppercase tracking-wider">
              {cancelledAlertMessage}
            </h2>
            <p className="text-xs font-mono text-hud-muted">
              Redirigiendo al lobby táctico principal...
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
