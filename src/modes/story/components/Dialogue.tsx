import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CastMember, Choice, Line } from '../services/chapter';
import { sounds } from '../services/sounds';
import { Clue } from './Clue';
import { CastFigure } from './Character';

interface DialogueProps {
  lines: Line[];
  choices?: Choice[];
  cast: Record<string, CastMember>;
  me: { name: string; bust: React.ReactNode };
  /** Tras fallar vuelve a preguntar. Si no, se cierra con `ok` a falso. */
  canRetry?: boolean;
  onDone: (ok: boolean) => void;
}

/** Conversación al pie de la pantalla, frase a frase, con respuestas al final si las hay. */
export const Dialogue: React.FC<DialogueProps> = ({ lines, choices, cast, me, canRetry, onDone }) => {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Choice | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const nextRef = useRef<HTMLButtonElement>(null);

  const isAsking = choices !== undefined && picked === null && index >= lines.length - 1;
  const other = lines.findLast(({ who }) => who && who !== 'me')?.who;
  const line = useMemo<Line>(() => (picked ? { who: other, text: picked.reply } : lines[index]), [picked, other, lines, index]);

  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
    if (line.who) sounds.voice(line.who, line.text);
    else sounds.page();
  }, [line]);

  const next = () => {
    if (picked) {
      if (picked.ok || !canRetry) onDone(picked.ok === true);
      else {
        setFailed((prev) => [...prev, picked.text]);
        setPicked(null);
      }
    } else if (index < lines.length - 1) setIndex(index + 1);
    else onDone(true);
  };

  const speaker = line.who && line.who !== 'me' ? cast[line.who] : null;
  return (
    <div className="story-dialogue" role="dialog" aria-label="Conversación">
      <div className="story-bubble">
        {line.who && (
          <div key={line.text} className="story-speaker">
            {line.who === 'me' ? me.bust : <CastFigure member={cast[line.who]} bust />}
          </div>
        )}
        {line.icons && (
          <div key={`${line.text}-icons`} className="story-speaker story-clues">
            {line.icons.map((icon) => (
              <Clue key={icon} icon={icon} />
            ))}
          </div>
        )}
        <div className="story-words" aria-live="polite">
          {line.who && <strong>
              {speaker?.name ?? me.name}
              {speaker?.person && <small> · {speaker.person.nickname}</small>}
            </strong>}
          <p>{line.text}</p>
        </div>
      </div>
      {isAsking ? (
        <div className="story-choices">
          {choices.map((choice) => (
            <button
              key={choice.text}
              type="button"
              className="story-button"
              disabled={failed.includes(choice.text)}
              onClick={() => setPicked(choice)}
            >
              {choice.text}
            </button>
          ))}
        </div>
      ) : (
        <button ref={nextRef} type="button" className="story-button main" onClick={next}>
          Seguir
        </button>
      )}
    </div>
  );
};
