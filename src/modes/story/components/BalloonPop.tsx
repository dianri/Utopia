import React, { useEffect, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import type { Balloon } from '../services/chapter';
import { sounds } from '../services/sounds';
import { BalloonShape } from './BalloonShape';

const BREATHS = 6;
const SCRAPS = [[-52, -30, 20], [48, -44, 80], [-18, -62, 140], [60, 12, 200], [-62, 22, 260], [14, 44, 320]];

interface BalloonPopProps {
  balloon: Balloon;
  /** Vuelve a tener globo, con una tirita más. */
  onDone: (balloon: Balloon) => void;
}

/** El globo se ha pinchado con un cactus: se arregla con una tirita y soplando. */
export const BalloonPop: React.FC<BalloonPopProps> = ({ balloon, onDone }) => {
  const [breaths, setBreaths] = useState(0);
  const isFull = breaths >= BREATHS;
  const patched = { ...balloon, patches: (balloon.patches ?? 0) + 1 };

  useEffect(() => {
    sounds.pop();
    soundEffects.vibrate(150);
  }, []);

  const blow = () => {
    setBreaths(breaths + 1);
    if (breaths + 1 >= BREATHS) sounds.right();
    else sounds.toss();
  };

  return (
    <main className="story-panel">
      <h1>¡PUM!</h1>
      <p>{isFull ? 'Como nuevo. Bueno, con una tirita.' : 'Tu globo ha tocado un cactus. Ponle una tirita y sopla para inflarlo otra vez.'}</p>
      <svg viewBox="-90 -100 180 190" className="story-pop" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
        {breaths === 0 ? (
          <>
            <path fill="#ffe28a" d="M0 -84L16 -42L58 -62L42 -20L84 -6L42 12L58 54L14 36L0 78L-16 36L-58 54L-42 12L-84 -6L-42 -20L-58 -62L-16 -42Z" />
            {SCRAPS.map(([x, y, turn]) => (
              <path key={turn} fill={balloon.color} transform={`translate(${x} ${y}) rotate(${turn})`} d="M-14 -6Q0 -16 13 -5L8 9Q-4 2 -11 10Z" />
            ))}
          </>
        ) : (
          <g transform={`translate(0 78) scale(${0.4 + (0.85 * breaths) / BREATHS}) translate(-40 -130)`}>
            <BalloonShape {...patched} />
          </g>
        )}
      </svg>
      <button type="button" className="story-button main" onClick={isFull ? () => onDone(patched) : blow}>
        {isFull ? 'Seguir' : breaths === 0 ? 'Poner la tirita' : '¡Sopla!'}
      </button>
    </main>
  );
};
