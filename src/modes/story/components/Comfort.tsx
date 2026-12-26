import React, { useState } from 'react';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';

interface ComfortProps {
  step: StepOf<'embers'>;
  cast: Record<string, CastMember>;
  me: React.ReactNode;
  onDone: () => void;
}

/** La mantita se ha quemado: entre todo el mundo se anima a quien llora antes de volver a intentarlo. */
export const Comfort: React.FC<ComfortProps> = ({ step, cast, me, onDone }) => {
  const [cheers, setCheers] = useState(0);
  const isCalm = cheers >= step.cheers.length;
  const last = step.cheers[cheers - 1];

  const cheer = () => {
    setCheers(cheers + 1);
    if (cheers + 1 >= step.cheers.length) sounds.cheer();
    else sounds.voice(step.cheers[cheers].who ?? '', step.cheers[cheers].text);
  };

  return (
    <main className="story-panel">
      <h1>{isCalm ? '¡Ya sonríe!' : '¡Adiós, mantita!'}</h1>
      <p>{isCalm ? step.calm : step.lost}</p>
      <div className="story-crowd story-comfort">
        {step.cheers.map(({ who }, i) => (
          <div key={i} className={i < cheers ? 'is-cheering' : ''}>
            {who && who !== 'me' ? <CastFigure member={cast[who]} /> : me}
          </div>
        ))}
        <div className="story-kid">
          <CastFigure member={cast[step.child]} isCrying={!isCalm} />
        </div>
      </div>
      <p className="story-cheer" role="status">
        {last && <span key={cheers}>{last.text}</span>}
      </p>
      <button type="button" className="story-button main" onClick={isCalm ? onDone : cheer}>
        {isCalm ? 'Otra vez' : '¡Animar!'}
      </button>
    </main>
  );
};
