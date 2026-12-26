import React, { useLayoutEffect, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { ballAt, COURT, EASY_WIN, GROUND, isVolleyOver, NET_X, newVolley, passVolleyTime, POINTS } from '../services/volley';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

interface VolleyballProps {
  step: StepOf<'volley'>;
  rivals: CastMember[];
  me: React.ReactNode;
  onWin: (isGreat: boolean) => void;
}

/** Voleibol: hay que llegar debajo de la pelota, que se devuelve sola. */
export const Volleyball: React.FC<VolleyballProps> = ({ step, rivals, me, onWin }) => {
  const powers = { speed: usePower('bandit') ? 1.3 : 1, reach: usePower('jester') ? 1.35 : 1 };
  const [phase, setPhase] = useState<Phase>('ready');
  const [score, setScore] = useState([0, 0]);
  const [verdict, setVerdict] = useState('');
  const game = useRef(newVolley());
  const goal = useRef<number | null>(null);
  const myRef = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const foes = useRef(new Map<number, HTMLElement>());

  const draw = () => {
    const state = game.current;
    moveTo(myRef.current, [state.x, GROUND]);
    state.rivals.forEach((x, i) => moveTo(foes.current.get(i), [x, GROUND]));
    const [x, y] = ballAt(state);
    moveTo(ball.current, [x, y], `rotate(${x * 3}deg)`);
    if (mark.current) mark.current.hidden = !state.ball.isMine || state.rest > 0;
    moveTo(mark.current, [state.ball.to, GROUND]);
  };

  // Antes de empezar ya están en su sitio
  useLayoutEffect(draw, []);

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    const event = passVolleyTime(state, goal.current, seconds, powers);
    draw();
    if (!event) return;
    if (event === 'mine' || event === 'theirs') {
      const isMine = event === 'mine';
      setScore([state.mine, state.theirs]);
      setVerdict(isMine ? step.lostPoint[state.mine % step.lostPoint.length] : step.wonPoint[state.theirs % step.wonPoint.length]);
      sounds.whistle();
      if (!isMine) soundEffects.vibrate(80);
    } else {
      if (event === 'smash') setVerdict('¡Remate!');
      sounds.thunk();
    }
    if (!isVolleyOver(state)) return;
    if (state.mine >= POINTS) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    } else {
      setPhase('lost');
      soundEffects.playDefeat();
    }
  });

  const start = () => {
    game.current = newVolley();
    goal.current = null;
    setScore([0, 0]);
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase }}
      verdict={verdict || 'Arrastra el dedo para ponerte en el círculo amarillo'}
      onStart={start}
      onWin={() => onWin(score[1] <= EASY_WIN)}
    >
      <Arena height={COURT.height} className="story-court" onPoint={(point) => (goal.current = point && point[0])}>
        <svg viewBox={`0 0 ${COURT.width} ${COURT.height}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#d9c07a" d={`M-6 ${GROUND - 18}H366V306H-6Z`} />
          <path stroke="#fff" d={`M14 ${GROUND + 14}H346`} />
          <path stroke="#fff6e0" strokeWidth="2" d={`M${NET_X - 6} 186H${NET_X + 6}M${NET_X - 6} 200H${NET_X + 6}M${NET_X - 6} 214H${NET_X + 6}`} />
          <path fill="#fff6e0" d={`M${NET_X - 7} 174H${NET_X + 7}V186H${NET_X - 7}Z`} />
          <path strokeWidth="6" d={`M${NET_X} 186V${GROUND}`} />
        </svg>
        <b className="story-tally">
          {score[0]} <small>a</small> {score[1]}
        </b>
        <i ref={mark} className="story-landing" hidden />
        {rivals.map((member, i) => (
          <div
            key={i}
            ref={keep(foes, i)}
            className="story-runner"
          >
            <CastFigure member={member} />
          </div>
        ))}
        <div ref={myRef} className="story-runner is-me">
          {me}
        </div>
        <div ref={ball} className="story-ball">
          <svg viewBox="-20 -20 40 40" aria-hidden="true" stroke="#2b1b2f" strokeWidth="3">
            <circle r="17" fill="#fff" />
            <path fill="none" stroke="#3b7fc4" d="M-17 0Q0 -9 17 0M0 -17Q9 0 0 17M-12 12Q-2 0 -12 -12" />
          </svg>
        </div>
      </Arena>
    </Contest>
  );
};
