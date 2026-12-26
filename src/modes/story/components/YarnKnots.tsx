import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { distance } from '../services/streets';
import { crossed, inYarn, isUntangled, newTangle, passTangleTime, ROUNDS, YARN } from '../services/tangle';
import { Arena } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

/** Segundos de más de quien sabe de nudos y de quien trae el amuleto. */
const SKILL = 15;
const CHARM = 15;
/** A qué distancia del dedo se coge un nudo. */
const GRAB = 60;
const TAUNT_EVERY = 9;

interface YarnKnotsProps {
  step: StepOf<'tangle'>;
  monster: CastMember;
  captive: CastMember;
  hasCharm: boolean;
  me: React.ReactNode;
  onWin: () => void;
}

/** Desenredar a un monstruo: se arrastran los nudos hasta que ningún hilo se cruza. */
export const YarnKnots: React.FC<YarnKnotsProps> = ({ step, monster, captive, hasCharm, me, onWin }) => {
  const extra = (usePower('captive') ? SKILL : 0) + (hasCharm ? CHARM : 0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const tangle = useRef<ReturnType<typeof newTangle>>(null as never);
  tangle.current ??= newTangle(0, extra);
  const [, redraw] = useState(0);
  const held = useRef<number | null>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const untilTaunt = useRef(TAUNT_EVERY);
  const said = useRef(0);
  const refresh = () => redraw((count) => count + 1);

  const { knots, threads, round } = tangle.current;
  const loose = crossed(tangle.current);

  useFrames(phase === 'playing', (seconds) => {
    const state = tangle.current;
    const hasMeddled = passTangleTime(state, held.current, seconds);
    if (clock.current) clock.current.style.width = `${(state.left / (ROUNDS[state.round].seconds + extra)) * 100}%`;
    if (hasMeddled || (untilTaunt.current -= seconds) <= 0) {
      untilTaunt.current = TAUNT_EVERY;
      setVerdict(hasMeddled ? '¡Ha cambiado dos nudos de sitio!' : step.taunts[said.current++ % step.taunts.length]);
      if (hasMeddled) {
        sounds.boo();
        refresh();
      }
    }
    if (state.left > 0) return;
    held.current = null;
    setPhase('lost');
    soundEffects.playDefeat();
  });

  const finish = () => {
    if (!isUntangled(tangle.current)) return;
    if (round + 1 === ROUNDS.length) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
      return;
    }
    sounds.cheer();
    setVerdict(step.untied[round % step.untied.length]);
    tangle.current = newTangle(round + 1, extra);
    untilTaunt.current = TAUNT_EVERY;
    refresh();
  };

  const handlePoint = (point: Point | null) => {
    if (phase !== 'playing') return;
    if (!point) {
      if (held.current === null) return;
      held.current = null;
      sounds.plug();
      refresh();
      finish();
      return;
    }
    if (held.current === null) return;
    tangle.current.knots[held.current] = inYarn(point);
    refresh();
  };
  const grab = (event: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'playing') return;
    // Se busca bajo el dedo, no donde se dibuja lo que se arrastra
    const box = event.currentTarget.getBoundingClientRect();
    const scale = YARN.width / (box.width || YARN.width);
    const finger: Point = [(event.clientX - box.left) * scale, (event.clientY - box.top) * scale];
    const [near] = knots.map((at, knot) => ({ knot, gap: distance(at, finger) })).sort((a, b) => a.gap - b.gap);
    if (near.gap > GRAB) return;
    held.current = near.knot;
    sounds.tap();
  };

  const start = () => {
    // Si se acaba el tiempo se repite esa ronda, no todo
    tangle.current = newTangle(phase === 'lost' ? round : 0, extra);
    held.current = null;
    untilTaunt.current = TAUNT_EVERY;
    setVerdict(hasCharm ? step.charm : '');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Arrastra los nudos hasta que no quede ningún hilo rojo'}
      score={`Enredo ${round + 1} de ${ROUNDS.length} · Hilos cruzados: ${loose.filter(Boolean).length}`}
      onStart={start}
      controls={
        <div className="story-meter">
          <span ref={clock} className="story-meter-fill is-time" />
          <small>Tiempo</small>
        </div>
      }
    >
      <div className="story-yarn-frame" onPointerDownCapture={(event) => grab(event as React.PointerEvent<HTMLDivElement>)}>
        <Arena height={YARN.height} className="story-yarn" onPoint={handlePoint}>
          <div className={`story-yarn-beast ${phase === 'won' ? 'is-tiny' : ''}`}>
            <CastFigure member={monster} />
          </div>
          {phase === 'won' ? (
            <div className="story-yarn-free">
              <CastFigure member={captive} />
              {me}
            </div>
          ) : (
            <svg viewBox={`0 0 ${YARN.width} ${YARN.height}`} aria-hidden="true" strokeLinecap="round">
              {threads.map(([a, b], i) => {
                const line = `M${knots[a].join(' ')}L${knots[b].join(' ')}`;
                return (
                  <g key={i} fill="none">
                    <path stroke="#2b1b2f" strokeWidth="12" d={line} />
                    <path stroke={loose[i] ? '#e8553a' : '#7ed06c'} strokeWidth="7" d={line} />
                  </g>
                );
              })}
              {knots.map(([x, y], i) => (
                <g key={i} transform={`translate(${x} ${y}) scale(${held.current === i ? 1.25 : 1})`} stroke="#2b1b2f" strokeWidth="4">
                  <circle r="19" fill="#ffe28a" />
                  <path fill="none" d="M-9 -4Q0 -12 9 -4M-10 4Q0 -4 10 4M-7 11Q0 5 7 11" />
                </g>
              ))}
            </svg>
          )}
        </Arena>
      </div>
    </Contest>
  );
};
