import React, { useState } from 'react';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';
import { LeavePrompt } from './LeavePrompt';

/** Letras que nunca se enseñan, por muchas pistas que se pidan. */
const SECRET = 3;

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
  /** Letras a la vista. Se empieza con la primera y la última. */
  const [shown, setShown] = useState([0, step.word.length - 1]);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isRight, setIsRight] = useState(false);

  const hidden = [...step.word].map((_, i) => i).filter((i) => !shown.includes(i));
  const reveal = () => {
    setShown([...shown, hidden[Math.floor(Math.random() * hidden.length)]]);
    sounds.sparkle();
  };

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
      {!isRight && <p className="story-power">Pista: {step.clue}</p>}
      <div className="story-slots" role="img" aria-label={`${step.word.length} letras`}>
        {[...step.word].map((letter, i) => (
          <b key={i}>{isRight || shown.includes(i) ? letter : '\u00a0'}</b>
        ))}
      </div>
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
          {hidden.length > SECRET && (
            <button type="button" className="story-button" onClick={reveal}>
              Dame otra letra
            </button>
          )}
          <button type="button" className="story-button" onClick={() => setIsLeaving(true)}>
            {step.skip}
          </button>
        </form>
      )}
      {isLeaving && (
        <LeavePrompt
          title="¿Seguir sin la palabra?"
          text="Aquí no podrás volver a intentarlo. Todavía puedes probar otra o pedir más letras."
          stay="Seguir intentándolo"
          leave="Seguir sin decirla"
          onStay={() => setIsLeaving(false)}
          onLeave={() => onDone(false)}
        />
      )}
    </main>
  );
};
