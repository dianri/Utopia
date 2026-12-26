import React, { useRef, useState } from 'react';
import { BACK_LEVEL, useBackButton } from '../../hooks/useBackButton';
import { useProfile } from '../../hooks/useProfile';
import type { ModeScreenProps } from '../types';
import { AVATARS } from './services/avatars';
import { CharacterEditor } from './components/CharacterEditor';
import { EnterCode, MyCode } from './components/CodeScreens';
import { FaceStep } from './components/FaceStep';
import { Home } from './components/Home';
import { Scene } from './components/Scene';
import { ShareButton } from './components/ShareButton';
import { sounds } from './services/sounds';
import { FrozenContext } from './hooks/useFrames';
import './story.css';

type View = 'home' | 'editor' | 'my-code' | 'enter-code';

/** Pantallas del modo: solo elige cuál se ve. */
const Story: React.FC<ModeScreenProps> = ({ onExit }) => {
  const { state, retry, save, claim, renewCode, startOver } = useProfile();
  const [view, setView] = useState<View>('home');
  const screenRef = useRef<HTMLDivElement>(null);
  /** Hasta la próxima vez que entre. */
  const [hasSkippedFace, setHasSkippedFace] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const goHome = () => setView('home');
  useBackButton(onExit !== undefined, () => onExit?.(), BACK_LEVEL.exitMode);
  // El editor pregunta antes si hay algo sin guardar
  useBackButton(view === 'my-code' || view === 'enter-code', goHome);

  const exitButton = onExit && (
    <button type="button" className="story-link" onClick={onExit}>
      Cambiar de modo
    </button>
  );

  const renderView = () => {
    if (state.status === 'loading') {
      return (
        <main>
          <p role="status">Cargando…</p>
        </main>
      );
    }
    if (state.status === 'error') {
      return (
        <main>
          <h1>Sin conexión</h1>
          <p>No he podido cargar tu personaje. Comprueba la conexión.</p>
          <button type="button" className="story-button main" onClick={retry}>
            Volver a intentarlo
          </button>
          {exitButton}
        </main>
      );
    }
    if (view === 'enter-code') {
      return (
        <EnterCode
          onBack={goHome}
          onClaim={async (code) => {
            const status = await claim(code);
            if (status === 'ok') goHome();
            return status;
          }}
        />
      );
    }
    if (state.status === 'moved') {
      return (
        <main>
          <h1>Has entrado desde otro móvil</h1>
          <p>Tu personaje está abierto allí. Solo puede estar en un móvil a la vez.</p>
          <button type="button" className="story-button main" onClick={() => setView('enter-code')}>
            Traerlo aquí con mi código
          </button>
          <button
            type="button"
            className="story-button"
            onClick={() => {
              startOver();
              goHome();
            }}
          >
            Empezar con otro personaje
          </button>
          {exitButton}
        </main>
      );
    }

    const profile = state.status === 'ready' ? state.profile : null;
    if (view === 'editor') {
      return (
        <CharacterEditor
          profile={profile}
          onCancel={goHome}
          onSave={async (draft) => {
            // Quien acaba de pasar por la cara y la ha dejado para luego no la vuelve a ver ahora
            if (!draft.portrait) setHasSkippedFace(true);
            if (await save(draft)) setView(profile ? 'home' : 'my-code');
          }}
        />
      );
    }
    if (!profile) {
      return (
        <main>
          <Scene avatar={AVATARS[6].id} portrait={null} />
          <h1>¿Quién vas a ser?</h1>
          <button type="button" className="story-button main" onClick={() => setView('editor')}>
            Crear mi personaje
          </button>
          <button type="button" className="story-button" onClick={() => setView('enter-code')}>
            Ya tengo un código
          </button>
          {exitButton}
        </main>
      );
    }
    if (view === 'my-code') return <MyCode profile={profile} onRenew={renewCode} onBack={goHome} />;
    // A quien le falta la cara, o la hizo antes de que la vieran las demás personas, se le pide al entrar
    if (!hasSkippedFace && (!profile.portrait || profile.shares_portrait === false)) {
      return (
        <FaceStep
          avatar={profile.avatar}
          portrait={profile.portrait}
          onDone={(portrait) => save({ nickname: profile.nickname, avatar: profile.avatar, portrait })}
          onSkip={() => setHasSkippedFace(true)}
        />
      );
    }
    return (
      <FrozenContext.Provider value={isSharing}>
        <Home
          profile={profile}
          exitButton={exitButton}
          onEdit={() => setView('editor')}
          onShowCode={() => setView('my-code')}
        />
        {/* Solo aquí: en la pantalla del código saldría el código */}
        <ShareButton screenRef={screenRef} isOpen={isSharing} onToggle={setIsSharing} />
      </FrozenContext.Provider>
    );
  };

  return (
    <div
      ref={screenRef}
      className="story"
      onClick={({ target }) => {
        // En las conversaciones ya suena quien habla
        const button = (target as Element).closest('.story-button, .story-close, .story-missions button');
        if (button && !button.closest('.story-dialogue')) sounds.tap();
      }}
    >
      {renderView()}
    </div>
  );
};

export default Story;
