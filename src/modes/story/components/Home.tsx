import React, { useEffect, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import type { Profile } from '../../../services/profile';
import { soundEffects } from '../../../services/soundEffects';
import { useCast } from '../hooks/useCast';
import { useStory } from '../hooks/useStory';
import { balloonFor, fetchTown, isOpen, missionStart, progressOf, wonStones } from '../services/chapter';
import type { OpenChapter, Progress, TownData } from '../services/chapter';
import { sounds } from '../services/sounds';
import { Chapter } from './Chapter';
import { Missions } from './Missions';
import { Players } from './Players';
import { Scene } from './Scene';
import { Stone } from './Stone';

interface HomeProps {
  profile: Profile;
  exitButton: React.ReactNode;
  onEdit: () => void;
  onShowCode: () => void;
}

interface Playing {
  chapter: OpenChapter;
  town: TownData;
  from: Progress;
  /** Repetir un capítulo terminado no cambia lo guardado. */
  isReplay: boolean;
  only?: string;
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

/** Inicio del modo: el personaje, los capítulos y los recuerdos ganados. */
export const Home: React.FC<HomeProps> = ({ profile, exitButton, onEdit, onShowCode }) => {
  const { story, hasFailed, load, refresh: refreshStory, advance } = useStory(profile.id);
  const { cast, refresh } = useCast(profile.id);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState('');
  const [isAlbumOpen, setIsAlbumOpen] = useState(false);
  const [isSilent, setIsSilent] = useState(soundEffects.isStealth());
  const [isListOpen, setIsListOpen] = useState(false);
  /** Capítulo terminado del que se está eligiendo misión. */
  const [choosing, setChoosing] = useState<OpenChapter | null>(null);
  useBackButton(isListOpen, () => setIsListOpen(false));
  useBackButton(isAlbumOpen, () => setIsAlbumOpen(false));
  useBackButton(choosing !== null, () => setChoosing(null));

  useEffect(() => {
    if (isListOpen || isAlbumOpen || choosing) document.querySelector('.story')!.scrollTop = 0;
  }, [isListOpen, isAlbumOpen, choosing]);

  if (playing) {
    const { chapter, town, from, isReplay, only } = playing;
    return (
      <Chapter
        past={{ stones: wonStones(story!).length, hasCharm: story!.progress.some(({ state }) => state.hasCharm) }}
        {...{ chapter, town, profile, only }}
        roles={cast.roles}
        saved={from}
        isReplay={isReplay}
        onProgress={isReplay ? () => {} : advance}
        onExit={() => {
          setPlaying(null);
          // Por si mientras tanto ha entrado más gente
          void refresh();
          if (!isReplay) void refreshStory();
        }}
      />
    );
  }

  if (isListOpen && story) return <Players story={story} cast={cast} onCastChange={refresh} onBack={() => setIsListOpen(false)} />;

  const stones = story ? wonStones(story) : [];
  if (isAlbumOpen) {
    return (
      <main>
        <h1>Tus recuerdos</h1>
        {stones.map((stone) => (
          <article key={stone.title} className="story-card">
            <Stone color={stone.color} />
            <div>
              <h2>{stone.title}</h2>
              <p>{stone.text}</p>
            </div>
          </article>
        ))}
        <button type="button" className="story-button main" onClick={() => setIsAlbumOpen(false)}>
          Volver
        </button>
      </main>
    );
  }

  const open = async (chapter: OpenChapter, only?: string) => {
    setIsOpening(true);
    setError('');
    try {
      const town = await fetchTown(chapter.content.map);
      if (!town) throw new Error('El mapa no existe');
      const saved = progressOf(story!, chapter.chapter);
      const isReplay = saved.step >= chapter.content.steps.length;
      const balloon = balloonFor(story!, chapter);
      let from: Progress = { ...saved, state: { ...saved.state, balloon } };
      if (only) {
        const { step, at } = missionStart(chapter.content, only);
        from = { ...saved, step, state: { balloon, at, merits: saved.state.merits } };
      } else if (isReplay) {
        // Si el globo se hace en este capítulo, al repetirlo se estrena otro
        const isMadeHere = chapter.content.steps.some(({ type }) => type === 'balloon');
        from = { ...saved, step: 0, state: isMadeHere ? {} : { balloon } };
      }
      setPlaying({ chapter, town, isReplay, only, from });
    } catch (err) {
      console.warn('No se ha podido abrir el capítulo:', err);
      setError('No se ha podido abrir. Comprueba la conexión y vuelve a intentarlo.');
    }
    setIsOpening(false);
  };

  if (choosing) {
    return (
      <Missions
        chapter={choosing}
        {...{ isOpening, error }}
        onPlay={(mission) => open(choosing, mission)}
        onBack={() => {
          setError('');
          setChoosing(null);
        }}
      />
    );
  }

  return (
    <main>
      <Scene avatar={profile.avatar} portrait={profile.portrait} />
      <h1>¡Hola, {profile.nickname}!</h1>
      {!story && !hasFailed && <p role="status">Cargando…</p>}
      {hasFailed && (
        <>
          <p>No he podido cargar los capítulos. Comprueba la conexión.</p>
          <button type="button" className="story-button main" onClick={load}>
            Volver a intentarlo
          </button>
        </>
      )}
      {story?.chapters.length === 0 && <p>El primer capítulo se abrirá pronto.</p>}
      {story?.chapters.map((info) => {
        if (!isOpen(info)) {
          return (
            <p key={info.chapter} className="story-card is-closed">
              {info.is_waiting
                ? `Capítulo ${info.chapter}: se abre al terminar el ${info.chapter - 1}`
                : `Capítulo ${info.chapter}: se abre el ${dateOf(info.opens_at)}`}
            </p>
          );
        }
        const { step } = progressOf(story, info.chapter);
        const isFinished = step >= info.content.steps.length;
        const label = isFinished ? 'Volver a jugar' : step === 0 ? 'Empezar' : 'Seguir';
        return (
          <section key={info.chapter} className="story-card is-chapter">
            <div>
              <small>Capítulo {info.chapter}</small>
              <h2>{info.title}</h2>
            </div>
            <button type="button" className="story-button main" disabled={isOpening} onClick={() => (isFinished ? setChoosing(info) : open(info))}>
              {label}
            </button>
          </section>
        );
      })}
      {error && (
        <p role="alert" className="story-error">
          {error}
        </p>
      )}
      {stones.length > 0 && (
        <button type="button" className="story-button" onClick={() => setIsAlbumOpen(true)}>
          Tus recuerdos ({stones.length})
        </button>
      )}
      {story && (
        <button type="button" className="story-button" onClick={() => setIsListOpen(true)}>
          Quién juega
        </button>
      )}
      <div className="story-row">
        <button type="button" className="story-button" onClick={onEdit}>
          Cambiar mi personaje
        </button>
        <button type="button" className="story-button" onClick={onShowCode}>
          Ver mi código
        </button>
      </div>
      <button
        type="button"
        className="story-button"
        aria-pressed={!isSilent}
        onClick={() => {
          soundEffects.setStealthMode(!isSilent);
          setIsSilent(!isSilent);
          sounds.right();
        }}
      >
        {isSilent ? 'Sonido: apagado' : 'Sonido: encendido'}
      </button>
      {exitButton}
    </main>
  );
};
