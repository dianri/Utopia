import React, { useContext } from 'react';
import { AvatarContext } from '../hooks/usePower';
import type { StepOf } from '../services/chapter';
import { POWERS } from '../services/powers';
import { Confetti } from './Confetti';

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

interface ContestProps {
  step: Pick<StepOf<'tails' | 'potato' | 'hill' | 'crumbs' | 'embers' | 'torch' | 'song' | 'wall' | 'drive' | 'cave' | 'hideout' | 'tangle' | 'volley' | 'grill' | 'pairs' | 'showdown'>, 'type' | 'title' | 'text' | 'won' | 'lost'>;
  phase: Phase;
  /** Lo que se dice mientras se juega, y cómo va. */
  verdict: string;
  score?: string;
  /** El dibujo del juego. */
  children: React.ReactNode;
  /** Botones propios del juego. */
  controls?: React.ReactNode;
  /** Si se gana de una forma que no es para tirar confeti. */
  hasParty?: boolean;
  onStart: () => void;
  onWin: () => void;
}

/** Marco de los minijuegos de reto: cómo se juega, el dibujo, cómo va y qué toca después. */
export const Contest: React.FC<ContestProps> = ({ step, phase, verdict, score, children, controls, hasParty = true, onStart, onWin }) => {
  const avatar = useContext(AvatarContext);
  const power = avatar && POWERS[avatar].find((entry) => entry.in === step.type)?.text;
  return (
    <main className="story-panel">
      {phase === 'won' && hasParty && <Confetti />}
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      {phase === 'ready' && power && <p className="story-power">Tu poder: {power}</p>}
      {children}
      {phase === 'playing' && (
        <>
          <p className="story-verdict is-tall" role="status">
            {verdict}
          </p>
          {score && <p>{score}</p>}
          {controls}
        </>
      )}
      {phase === 'won' && <p>{step.won}</p>}
      {phase === 'lost' && <p>{step.lost}</p>}
      {phase !== 'playing' && (
        <button type="button" className="story-button main" onClick={phase === 'won' ? onWin : onStart}>
          {{ ready: 'Empezar', won: 'Seguir', lost: 'Otra vez' }[phase]}
        </button>
      )}
    </main>
  );
};
