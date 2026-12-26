import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { forceOf, HEIGHT, leap, MOST_RIPS, newClimb, widthOf } from '../services/wall';
import { Arena } from './Arena';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const BOARD = 330;
/** Lo que se enseña cada salto antes del siguiente, en segundos. */
const PAUSE = 1.1;

interface WallDuelProps {
  step: StepOf<'wall'>;
  me: React.ReactNode;
  onWin: () => void;
}

/** Combate contra un murillo: se salta con la fuerza justa, y el murillo no hace nada. */
export const WallDuel: React.FC<WallDuelProps> = ({ step, me, onWin }) => {
  const isNimble = usePower('bandit');
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [climb, setClimb] = useState(() => newClimb(isNimble));
  const [leaps, setLeaps] = useState<{ count: number; isUp: boolean }>({ count: 0, isUp: true });
  const mark = useRef<HTMLDivElement>(null);
  const pause = useRef(0);
  const state = useRef(climb);

  useFrames(phase === 'playing', (seconds) => {
    if (pause.current > 0) {
      pause.current -= seconds;
      if (pause.current > 0) return;
      if (state.current.height >= HEIGHT) {
        setPhase('won');
        soundEffects.playVictoryFanfare();
      } else if (state.current.rips >= MOST_RIPS) {
        setPhase('lost');
        soundEffects.playDefeat();
      }
      return;
    }
    state.current.clock += seconds;
    if (mark.current) mark.current.style.left = `${forceOf(state.current) * 100}%`;
  });

  const start = () => {
    state.current = newClimb(isNimble);
    pause.current = 0;
    setClimb({ ...state.current });
    setVerdict('');
    setPhase('playing');
  };

  const jump = () => {
    if (phase !== 'playing' || pause.current > 0) return;
    const { height, rips } = state.current;
    const result = leap(state.current);
    pause.current = PAUSE;
    setClimb({ ...state.current });
    setLeaps({ count: leaps.count + 1, isUp: result === 'up' });
    if (result === 'up') {
      setVerdict(step.attacks[height % step.attacks.length]);
      sounds.thunk();
      return;
    }
    setVerdict(`${result === 'short' ? '¡Corto!' : '¡Te has pasado!'} ${step.falls[rips % step.falls.length]}`);
    sounds.rip();
    soundEffects.vibrate(90);
  };

  const { height, rips, zone } = climb;
  const isOnTop = height >= HEIGHT;
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Salta cuando la marca esté en lo verde'}
      score={`Rotos en el pantalón: ${rips} de ${MOST_RIPS}`}
      onStart={start}
      controls={
        <>
          <div className="story-meter">
            <div className="story-meter-zone" style={{ left: `${zone * 100}%`, width: `${widthOf(climb) * 100}%` }} />
            <div ref={mark} className="story-meter-mark" />
          </div>
          <button type="button" className="story-button main" onPointerDown={jump} onClick={(event) => event.detail === 0 && jump()}>
            ¡Saltar!
          </button>
        </>
      }
    >
      <Arena height={BOARD} className="story-duel">
        <svg viewBox={`0 0 360 ${BOARD}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <circle cx="306" cy="92" r="24" fill="#fff6e0" stroke="none" />
          <path fill="#5a4a3a" stroke="none" d="M0 282H360V330H0Z" />
          <path fill="#b9a184" d="M176 292V150L204 142L246 150L290 140L330 148L364 144V292Z" />
          <path fill="none" strokeWidth="3" d="M176 186H360M176 222H360M176 258H360M222 146V186M286 142V186M246 186V222M318 186V222M212 222V258M284 222V258M240 258V292M326 258V292" />
          <g fill="#2b1b2f" stroke="none">
            <circle cx="244" cy="204" r="7" />
            <circle cx="296" cy="204" r="7" />
          </g>
          <path fill="none" strokeWidth="5" strokeLinecap="round" d="M250 238H292" />
        </svg>
        <div className="story-foe-card">
          <b>{step.enemy}</b>
          <div className="story-meter">
            <span className="story-meter-fill" style={{ width: `${(1 - height / HEIGHT) * 100}%` }} />
          </div>
        </div>
        <div
          className="story-climber"
          style={{ transform: `translate(${isOnTop ? 45 : 32}cqw, ${isOnTop ? -40 : -height * 6}cqw)` }}
        >
          <div key={leaps.count} className={leaps.count === 0 ? '' : leaps.isUp ? 'is-up' : 'is-down'}>
            {me}
          </div>
        </div>
      </Arena>
    </Contest>
  );
};
