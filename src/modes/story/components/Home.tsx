import React, { useEffect, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import type { Profile } from '../../../services/profile';
import { useStory } from '../hooks/useStory';
import { fetchTown, isOpen, progressOf, wonStones } from '../services/chapter';
import type { OpenChapter, Progress, TownData } from '../services/chapter';
import { Chapter } from './Chapter';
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
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });

/** Inicio del modo: el personaje, los capítulos y los recuerdos ganados. */
export const Home: React.FC<HomeProps> = ({ profile, exitButton, onEdit, onShowCode }) => {
  const { story, hasFailed, load, advance } = useStory(profile.id);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [error, setError] = useState('');
  const [isAlbumOpen, setIsAlbumOpen] = useState(false);
  useBackButton(playing !== null, () => setPlaying(null));
  const [isListOpen, setIsListOpen] = useState(false);
  useBackButton(isListOpen, () => setIsListOpen(false));
  useBackButton(isAlbumOpen, () => setIsAlbumOpen(false));

  useEffect(() => {
    if (isListOpen || isAlbumOpen) document.querySelector('.story')!.scrollTop = 0;
  }, [isListOpen, isAlbumOpen]);

  if (playing) {
    const { chapter, town, from, isReplay } = playing;
    return (
      <Chapter
        {...{ chapter, town, profile }}
        saved={from}
        onProgress={isReplay ? () => {} : advance}
        onExit={() => setPlaying(null)}
      />
    );
  }

  if (isListOpen && story) return <Players story={story} onBack={() => setIsListOpen(false)} />;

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

  const open = async (chapter: OpenChapter) => {
    setIsOpening(true);
    setError('');
    try {
      const town = await fetchTown(chapter.content.map);
      if (!town) throw new Error('El mapa no existe');
      const saved = progressOf(story!, chapter.chapter);
      const isReplay = saved.step >= chapter.content.steps.length;
      setPlaying({ chapter, town, isReplay, from: isReplay ? { ...saved, step: 0, state: {} } : saved });
    } catch (err) {
      console.warn('No se ha podido abrir el capítulo:', err);
      setError('No se ha podido abrir. Comprueba la conexión y vuelve a intentarlo.');
    }
    setIsOpening(false);
  };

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
              Capítulo {info.chapter}: se abre el {dateOf(info.opens_at)}
            </p>
          );
        }
        const { step } = progressOf(story, info.chapter);
        const label = step === 0 ? 'Empezar' : step < info.content.steps.length ? 'Seguir' : 'Volver a jugar';
        return (
          <section key={info.chapter} className="story-card is-chapter">
            <div>
              <small>Capítulo {info.chapter}</small>
              <h2>{info.title}</h2>
            </div>
            <button type="button" className="story-button main" disabled={isOpening} onClick={() => open(info)}>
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
      {exitButton}
    </main>
  );
};
