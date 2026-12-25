import React, { Suspense, useEffect, useState } from 'react';
import { ModeChooser } from './components/ModeChooser';
import { ModeKey } from './components/ModeKey';
import { GAME_MODES } from './modes/registry';
import type { GameMode } from './modes/types';
import { discardStaleBackLayers } from './services/backButton';
import { setModeContent } from './services/modeContent';
import { fetchOpenModes } from './services/openModes';

/** Un enlace de invitación o una partida a medias son del primer modo: no se pregunta. */
const goesStraightToGame = () =>
  new URLSearchParams(window.location.search).has('room') || localStorage.getItem('utopia_active_room') !== null;

const Splash = () => <div className="w-screen h-screen bg-hud-dark" />;

/** Activa un modo de juego y le cede la pantalla. Solo pregunta cuál si hay más de uno abierto. */
export const App: React.FC = () => {
  const [modes, setModes] = useState<GameMode[] | null>(null);
  const [mode, setMode] = useState<GameMode | null>(() => (goesStraightToGame() ? GAME_MODES[0] : null));

  useEffect(discardStaleBackLayers, []);

  useEffect(() => {
    let cancelled = false;
    void fetchOpenModes().then((open) => {
      if (cancelled) return;
      setModes(
        GAME_MODES.flatMap((candidate) => {
          if (!candidate.needsRelease) return [candidate];
          const release = open.find(({ id }) => id === candidate.id);
          return release ? [{ ...candidate, name: release.name, tagline: release.tagline, isLocked: release.isLocked }] : [];
        })
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const unlock = (unlocked: GameMode) => {
    const open = { ...unlocked, isLocked: false };
    setModes((prev) => prev && prev.map((candidate) => (candidate.id === open.id ? open : candidate)));
    setMode(open);
  };

  const canChoose = modes !== null && modes.length > 1;
  const active = mode ?? (modes && !canChoose ? modes[0] : null);
  if (active?.isLocked) return <ModeKey mode={active} onUnlock={() => unlock(active)} onBack={() => setMode(null)} />;
  if (active) {
    // Antes de pintar sus pantallas: el motor le pide el contenido al dibujar
    if (active.content) setModeContent(active.content);
    return (
      <Suspense fallback={<Splash />}>
        <active.Screen onExit={canChoose ? () => setMode(null) : undefined} />
      </Suspense>
    );
  }
  return modes ? <ModeChooser modes={modes} onChoose={setMode} /> : <Splash />;
};

export default App;
