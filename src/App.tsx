import React, { useState } from 'react';
import { GAME_MODES } from './modes/registry';
import { setModeContent } from './services/modeContent';

/** Activa un modo de juego y le cede la pantalla. Con un solo modo no hay nada que elegir. */
export const App: React.FC = () => {
  const [mode] = useState(() => {
    setModeContent(GAME_MODES[0].content);
    return GAME_MODES[0];
  });
  return <mode.Screen />;
};

export default App;
