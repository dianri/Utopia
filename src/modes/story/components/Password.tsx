import React, { useState } from 'react';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';

const plain = (text: string) => text.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase();

interface PasswordProps {
  step: StepOf<'password'>;
  asker: CastMember;
  onDone: (isRight: boolean) => void;
}

/** Alguien pide una palabra. Se puede fallar sin límite y también seguir sin decirla. */
export const Password: React.FC<PasswordProps> = ({ step, asker, onDone }) => {
  const [guess, setGuess] = useState('');
  const [fails, setFails] = useState(0);
  const [isRight, setIsRight] = useState(false);

  const say = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plain(guess)) return;
    if (plain(guess) === plain(step.word)) {
      setIsRight(true);
      sounds.sparkle();
      return;
    }
    setFails(fails + 1);
    setGuess('');
    sounds.wrong();
  };

  return (
    <main className="story-panel">
      <div className="story-asker">
        <CastFigure member={asker} bust />
      </div>
      <h1>{step.title}</h1>
      <p role="status">{isRight ? step.right : fails > 0 ? step.wrong[(fails - 1) % step.wrong.length] : step.text}</p>
      {isRight ? (
        <button type="button" className="story-button main" onClick={() => onDone(true)}>
          Seguir
        </button>
      ) : (
        <form className="story-guess" onSubmit={say}>
          <input
            className="story-input"
            aria-label="La palabra"
            placeholder="Escribe la palabra"
            autoComplete="off"
            autoCapitalize="none"
            maxLength={30}
            value={guess}
            onChange={(event) => setGuess(event.target.value)}
          />
          <button type="submit" className="story-button main">
            Decir la palabra
          </button>
          <button type="button" className="story-button" onClick={() => onDone(false)}>
            {step.skip}
          </button>
        </form>
      )}
    </main>
  );
};
