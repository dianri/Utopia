import React, { useState } from 'react';
import type { Balloon } from '../services/chapter';
import { BALLOON_COLORS, BALLOON_PATTERNS, BalloonShape } from './BalloonShape';

interface BalloonMakerProps {
  title: string;
  text: string;
  onDone: (balloon: Balloon) => void;
}

export const BalloonMaker: React.FC<BalloonMakerProps> = ({ title, text, onDone }) => {
  const [balloon, setBalloon] = useState<Balloon>({ color: BALLOON_COLORS[0].id, pattern: BALLOON_PATTERNS[5].id });
  return (
    <main className="story-panel">
      <h1>{title}</h1>
      <p>{text}</p>
      <svg className="story-balloon" viewBox="-20 -20 120 190" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
        <path fill="none" d="M40 130Q30 150 42 168" />
        <BalloonShape {...balloon} />
      </svg>
      <div className="story-swatches" role="group" aria-label="Color">
        {BALLOON_COLORS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-label={name}
            aria-pressed={balloon.color === id}
            style={{ background: id }}
            onClick={() => setBalloon({ ...balloon, color: id })}
          />
        ))}
      </div>
      <div className="story-patterns" role="group" aria-label="Dibujo">
        {BALLOON_PATTERNS.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={balloon.pattern === id} onClick={() => setBalloon({ ...balloon, pattern: id })}>
            {name}
          </button>
        ))}
      </div>
      <button type="button" className="story-button main" onClick={() => onDone(balloon)}>
        Este es mi globo
      </button>
    </main>
  );
};
