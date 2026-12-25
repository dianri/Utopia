import React, { useState } from 'react';
import { useProfile } from '../../hooks/useProfile';
import type { ModeScreenProps } from '../types';
import { AVATARS } from './services/avatars';
import { CharacterEditor } from './components/CharacterEditor';
import { EnterCode, MyCode } from './components/CodeScreens';
import { Scene } from './components/Scene';
import './story.css';

type View = 'home' | 'editor' | 'my-code' | 'enter-code';

/** Pantallas del modo: solo elige cuál se ve. */
const Story: React.FC<ModeScreenProps> = ({ onExit }) => {
  const { state, retry, save, claim, renewCode, startOver } = useProfile();
  const [view, setView] = useState<View>('home');
  const goHome = () => setView('home');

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
    return (
      <main>
        <Scene avatar={profile.avatar} portrait={profile.portrait} />
        <h1>¡Hola, {profile.nickname}!</h1>
        <p>Tu personaje está listo. El primer capítulo se abrirá pronto.</p>
        <div className="story-row">
          <button type="button" className="story-button" onClick={() => setView('editor')}>
            Cambiar mi personaje
          </button>
          <button type="button" className="story-button" onClick={() => setView('my-code')}>
            Ver mi código
          </button>
        </div>
        {exitButton}
      </main>
    );
  };

  return <div className="story">{renderView()}</div>;
};

export default Story;
