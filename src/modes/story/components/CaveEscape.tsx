import React, { useMemo, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { StepOf } from '../services/chapter';
import { CAVE, isCaught, isOut, LENGTH, MY_X, newCaveRun, passCaveTime } from '../services/cave';
import type { CaveRun } from '../services/cave';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const CEILING = 84;
/** Hasta dónde baja el techo bajo. */
const LOW = 176;
const FLOOR = 264;
/** Lo que corren menos por detrás de quien sabe de magia. */
const SPELL = 0.93;

export const Spider: React.FC<{ x: number; y: number; size?: number }> = ({ x, y, size = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path fill="none" strokeWidth="3" strokeLinecap="round" d="M-6 0L-16 -7L-20 2M-6 3L-15 4L-18 12M6 0L16 -7L20 2M6 3L15 4L18 12" />
    <circle r="9" fill="#2b1b2f" />
    <circle cx="-3" cy="-1" r="2.6" fill="#fff" stroke="none" />
    <circle cx="4" cy="-1" r="2.6" fill="#fff" stroke="none" />
  </g>
);

/** Las del techo: solo se dibujan las que caben en pantalla, y al salir por un lado vuelven por el otro. */
const DANGLERS = 8;
const DANGLER_GAP = 58;
const THREAD = 230;

/** La cueva entera, que se dibuja una vez y luego solo se desliza. */
const Rock: React.FC<{ run: CaveRun }> = React.memo(({ run }) => {
  const width = LENGTH + CAVE.width;
  const ceiling = run.lows.map(({ from, to }) => `L${from + MY_X} ${CEILING}L${from + MY_X + 10} ${LOW}L${to + MY_X - 10} ${LOW}L${to + MY_X} ${CEILING}`).join('');
  return (
    <svg viewBox={`0 0 ${width} ${CAVE.height}`} style={{ width: `${(width / CAVE.width) * 100}cqw` }} className="story-rock" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
      <path fill="#6d6580" d={`M-9 -9V${CEILING}${ceiling}L${width} ${CEILING}V-9Z`} />
      <path fill="#6d6580" d={`M-9 ${FLOOR}H${width}V${CAVE.height + 9}H-9Z`} />
      <path fill="#ffe9a8" stroke="none" d={`M${LENGTH + MY_X + 60} ${CEILING + 6}H${width}V${FLOOR - 2}H${LENGTH + MY_X + 40}Z`} />
    </svg>
  );
});

interface CaveEscapeProps {
  step: StepOf<'cave'>;
  me: React.ReactNode;
  onWin: () => void;
}

/** Correr por una cueva: se mantiene pulsado para agacharse donde baja el techo. */
export const CaveEscape: React.FC<CaveEscapeProps> = ({ step, me, onWin }) => {
  const pace = usePower('mage') ? SPELL : 1;
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [bumps, setBumps] = useState(0);
  const [isAwake, setIsAwake] = useState(false);
  const [run, setRun] = useState(() => newCaveRun(pace));
  const state = useRef(run);
  const isHolding = useRef(false);
  const rock = useRef<HTMLDivElement>(null);
  const swarm = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const danglers = useRef(new Map<number, HTMLElement>());
  const clock = useRef(0);
  const untilStep = useRef(0);

  /** Suben y bajan por su hilo, cada una a su aire, sin llegar a la cabeza de quien pasa. */
  const drawDanglers = () => {
    const { x, lows } = state.current;
    const first = Math.floor(x / DANGLER_GAP);
    for (let i = 0; i < DANGLERS; i++) {
      const spot = first + ((((i - first) % DANGLERS) + DANGLERS) % DANGLERS);
      const at = spot * DANGLER_GAP - MY_X;
      const isLow = lows.some(({ from, to }) => at > from - 6 && at < to + 6);
      const swing = (1 + Math.sin(clock.current * (1.5 + (spot % 4) * 0.4) + spot * 2.1)) / 2;
      moveTo(danglers.current.get(i), [spot * DANGLER_GAP - x, isLow ? LOW + 3 + swing * 10 : CEILING + 6 + swing * 48]);
    }
  };

  useFrames(phase !== 'won', (seconds) => {
    clock.current += seconds;
    drawDanglers();
  });
  useFrames(phase === 'playing', (seconds) => {
    const game = state.current;
    const event = passCaveTime(game, isHolding.current, seconds);
    moveTo(rock.current, [-game.x, 0]);
    if (game.swarm !== null) moveTo(swarm.current, [game.swarm - game.x + MY_X, 0]);
    body.current?.classList.toggle('is-crouched', game.isCrouched);
    body.current?.classList.toggle('is-stunned', game.stun > 0);
    if (meter.current) meter.current.style.width = `${(game.x / LENGTH) * 100}%`;
    if (game.stun === 0 && (untilStep.current -= seconds) <= 0) {
      untilStep.current = 0.24;
      sounds.step();
    }
    if (event === 'bump') {
      setBumps(game.bumps);
      setVerdict(step.bumps[(game.bumps - 1) % step.bumps.length]);
      sounds.thunk();
      soundEffects.vibrate(80);
    } else if (event === 'woken') {
      setIsAwake(true);
      setVerdict(step.woken);
      sounds.boo();
      soundEffects.vibrate(160);
    }
    if (isCaught(game)) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isOut(game)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    state.current = newCaveRun(pace);
    setRun(state.current);
    isHolding.current = false;
    setBumps(0);
    setIsAwake(false);
    setVerdict('');
    setPhase('playing');
  };

  const crowd = useMemo(
    () => (
      <svg viewBox={`0 0 260 ${CAVE.height}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="2">
        <path fill="#2b1b2f" fillOpacity=".55" stroke="none" d={`M0 ${CEILING}H190Q250 170 200 ${FLOOR}H0Z`} />
        {Array.from({ length: 34 }, (_, i) => (
          <Spider key={i} x={12 + ((i * 53) % 228)} y={CEILING + 10 + ((i * 37) % (FLOOR - CEILING - 14))} size={0.8 + (i % 3) * 0.3} />
        ))}
      </svg>
    ),
    []
  );

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Mantén el dedo en la pantalla para agacharte y suelta para correr'}
      score={`Coscorrones: ${bumps}`}
      onStart={start}
      controls={
        <div className="story-meter">
          <span ref={meter} className="story-meter-fill" />
          <small>Camino a la salida</small>
        </div>
      }
    >
      <Arena height={CAVE.height} className="story-cave" onPoint={(point) => (isHolding.current = point !== null)}>
        <div ref={rock} className="story-runner">
          <Rock run={run} />
        </div>
        {Array.from({ length: DANGLERS }, (_, i) => (
          <div key={i} ref={keep(danglers, i)} className="story-dangler">
            <svg viewBox={`-24 ${-THREAD} 48 ${THREAD + 18}`} aria-hidden="true" stroke="#2b1b2f">
              <path stroke="#f2f4ff" strokeWidth="2" d={`M0 ${-THREAD}V-6`} />
              <Spider x={0} y={0} size={1.1} />
            </svg>
          </div>
        ))}
        <div className="story-runner is-me" style={{ left: `${(MY_X / CAVE.width) * 100}%`, top: `${((FLOOR + 4) / CAVE.height) * 100}%` }}>
          <div ref={body} className={`story-caver ${phase === 'playing' ? 'is-running' : ''}`}>
            {me}
          </div>
        </div>
        <div ref={swarm} className={`story-swarm ${phase === 'playing' ? 'is-running' : ''}`} hidden={!isAwake}>
          {crowd}
        </div>
      </Arena>
    </Contest>
  );
};
