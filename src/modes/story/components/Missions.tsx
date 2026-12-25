import React from 'react';
import { missionNames } from '../services/chapter';
import type { OpenChapter } from '../services/chapter';

interface MissionsProps {
  chapter: OpenChapter;
  isOpening: boolean;
  error: string;
  /** Sin misión, el capítulo entero. */
  onPlay: (mission?: string) => void;
  onBack: () => void;
}

/** Con el capítulo terminado, se puede repetir una misión suelta. */
export const Missions: React.FC<MissionsProps> = ({ chapter, isOpening, error, onPlay, onBack }) => (
  <main>
    <h1>¿Qué misión quieres hacer?</h1>
    <ol className="story-missions">
      {missionNames(chapter.content.steps).map((name, i) => (
        <li key={name}>
          <button type="button" disabled={isOpening} onClick={() => onPlay(name)}>
            <span aria-hidden="true">{i + 1}</span>
            {name}
          </button>
        </li>
      ))}
    </ol>
    {error && (
      <p role="alert" className="story-error">
        {error}
      </p>
    )}
    <button type="button" className="story-button main" disabled={isOpening} onClick={() => onPlay()}>
      Jugar el capítulo entero
    </button>
    <button type="button" className="story-button" onClick={onBack}>
      Volver
    </button>
  </main>
);
