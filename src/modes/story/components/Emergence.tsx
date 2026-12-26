import React, { useEffect, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';

/** Lo que tarda en estallar la bomba y en acabar de salir, en milisegundos. */
const BOOM = 900;
const OUT = 3600;

interface EmergenceProps {
  step: StepOf<'entrance'>;
  member: CastMember;
  onDone: () => void;
}

/** Una bomba de humo en la boca de una cueva, y alguien que sale entre la nube. */
export const Emergence: React.FC<EmergenceProps> = ({ step, member, onDone }) => {
  const [isOut, setIsOut] = useState(false);
  useEffect(() => {
    sounds.fizz();
    const timers = [
      setTimeout(() => {
        sounds.boom();
        soundEffects.vibrate(250);
      }, BOOM),
      setTimeout(() => sounds.boo(), BOOM + 1300),
      setTimeout(() => setIsOut(true), OUT),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <main className="story-panel story-emergence">
      <div className="story-mouth">
        <svg viewBox="0 0 360 380" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
          <path fill="#6d6580" d="M-6 386V150Q30 70 96 52Q180 6 262 48Q336 74 366 160V386Z" />
          <path fill="#120e28" d="M62 386Q50 250 96 176Q180 96 264 176Q310 250 298 386Z" />
        </svg>
        <div className="story-emerging">
          <CastFigure member={member} />
        </div>
        <svg viewBox="0 0 360 380" aria-hidden="true" className="story-smoke">
          {[[180, 300, 92], [96, 320, 74], [268, 322, 78], [140, 232, 64], [226, 226, 68], [40, 356, 70], [322, 356, 72], [180, 170, 54]].map(([cx, cy, r], i) => (
            <circle key={i} {...{ cx, cy, r }} fill={i % 2 ? '#d5cfe4' : '#ece8f5'} style={{ animationDelay: `${BOOM / 1000 + i * 0.09}s` }} />
          ))}
        </svg>
      </div>
      <h1 className={isOut ? '' : 'is-waiting'}>{step.title}</h1>
      <p className={isOut ? '' : 'is-waiting'}>{step.text}</p>
      <button type="button" className={`story-button main ${isOut ? '' : 'is-waiting'}`} disabled={!isOut} onClick={onDone}>
        ¡Corre!
      </button>
    </main>
  );
};
