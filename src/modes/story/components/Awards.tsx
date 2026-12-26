import React, { useState } from 'react';
import { usePlayers } from '../hooks/usePlayers';
import type { StepOf, Title } from '../services/chapter';
import { sounds } from '../services/sounds';
import { Confetti } from './Confetti';

interface AwardsProps {
  step: StepOf<'awards'>;
  earned: Title[];
  me: React.ReactNode;
  onDone: (title: string) => void;
}

/** Los premios que ha ganado quien juega, con su figurita, y los que han elegido las demás personas. */
export const Awards: React.FC<AwardsProps> = ({ step, earned, me, onDone }) => {
  const [chosen, setChosen] = useState(earned[0]);
  const others = usePlayers().flatMap(({ nickname, title }) => {
    const known = step.titles.find(({ id }) => id === title);
    return known ? [{ nickname, name: known.name }] : [];
  });
  return (
    <main className="story-panel">
      <Confetti />
      <h1>{step.title}</h1>
      <p>{step.text}</p>
      <div className="story-figurine">
        {me}
        <strong>{chosen.name}</strong>
      </div>
      <p role="status">{chosen.text}</p>
      {earned.length > 1 && (
        <div className="story-titles" role="group" aria-label="Tus títulos">
          {earned.map((title) => (
            <button
              key={title.id}
              type="button"
              aria-pressed={title.id === chosen.id}
              onClick={() => {
                setChosen(title);
                sounds.sparkle();
              }}
            >
              {title.name}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="story-button main" onClick={() => onDone(chosen.id)}>
        Quedarme con esta figurita
      </button>
      {others.length > 0 && (
        <section className="story-honours">
          <h2>{step.list}</h2>
          {others.map(({ nickname, name }, i) => (
            <p key={i}>
              <b>{nickname}</b> {name}
            </p>
          ))}
        </section>
      )}
    </main>
  );
};
