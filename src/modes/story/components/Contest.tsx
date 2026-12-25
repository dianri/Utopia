import React from 'react';
import type { StepOf } from '../services/chapter';
import { Confetti } from './Confetti';

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

interface ContestProps {
  step: Pick<StepOf<'tails' | 'potato' | 'hill' | 'crumbs' | 'embers'>, 'title' | 'text' | 'won' | 'lost'>;
  phase: Phase;
  /** Lo que se dice mientras se juega, y cómo va. */
  verdict: string;
  score?: string;
  /** El dibujo del juego. */
  children: React.ReactNode;
  /** Botones propios del juego. */
  controls?: React.ReactNode;
  onStart: () => void;
  onWin: () => void;
}

/** Marco de los minijuegos de reto: cómo se juega, el dibujo, cómo va y qué toca después. */
export const Contest: React.FC<ContestProps> = ({ step, phase, verdict, score, children, controls, onStart, onWin }) => (
  <main className="story-panel">
    {phase === 'won' && <Confetti />}
    <h1>{step.title}</h1>
    {phase === 'ready' && <p>{step.text}</p>}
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
