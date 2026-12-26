import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { CAR, isClean, MOST_GAGS, newScrub, passScrubTime, rub } from '../services/scrub';
import type { Stain } from '../services/scrub';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

interface CarWashProps {
  step: StepOf<'scrub'>;
  sleeper: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Limpiar un coche sin respirar: con el dedo se frota y al levantarlo se saca la cabeza por la ventanilla. */
export const CarWash: React.FC<CarWashProps> = ({ step, sleeper, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [stains, setStains] = useState<Stain[]>([]);
  const [gags, setGags] = useState(0);
  const state = useRef(newScrub());
  const finger = useRef<Point | null>(null);
  const cloth = useRef<HTMLDivElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const spots = useRef(new Map<number, HTMLElement>());
  const untilSound = useRef(0);

  const draw = () => {
    const { breath, gagging, stains } = state.current;
    const isInside = finger.current !== null && gagging === 0;
    const fill = meter.current?.firstElementChild as HTMLElement | null | undefined;
    if (fill) fill.style.width = `${breath * 100}%`;
    meter.current?.classList.toggle('is-tired', breath < 0.3);
    if (cloth.current) cloth.current.hidden = !isInside;
    if (finger.current) moveTo(cloth.current, finger.current);
    head.current?.classList.toggle('is-out', !isInside);
    head.current?.classList.toggle('is-gagging', gagging > 0);
    stains.forEach(({ id, dirt }) => spots.current.get(id)?.style.setProperty('--dirt', String(dirt)));
  };

  useFrames(phase === 'playing', (seconds) => {
    for (const event of passScrubTime(state.current, finger.current !== null, seconds)) {
      setStains([...state.current.stains]);
      if (event === 'gag') {
        const total = state.current.gags;
        setGags(total);
        setVerdict(step.gagged[(total - 1) % step.gagged.length]);
        sounds.gag();
        soundEffects.vibrate(120);
      } else {
        setVerdict(step.again[(state.current.relapses - 1) % step.again.length]);
        sounds.splash();
      }
    }
    untilSound.current -= seconds;
    draw();
    if (state.current.gags >= MOST_GAGS) {
      setPhase('lost');
      soundEffects.playDefeat();
    }
  });

  const handlePoint = (point: Point | null) => {
    if (phase !== 'playing') return;
    const from = finger.current;
    finger.current = point;
    if (!from || !point) return;
    if (untilSound.current <= 0) {
      untilSound.current = 0.16;
      sounds.scrub();
    }
    if (rub(state.current, from, point) === 0) return;
    setStains([...state.current.stains]);
    sounds.sparkle();
    if (!isClean(state.current)) return;
    setPhase('won');
    soundEffects.playVictoryFanfare();
  };

  const start = () => {
    state.current = newScrub();
    finger.current = null;
    setStains(state.current.stains);
    setGags(0);
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Frota las manchas con el dedo. Levántalo para respirar'}
      score={`Manchas: ${stains.length} · Arcadas: ${gags} de ${MOST_GAGS}`}
      onStart={start}
      controls={
        <div ref={meter} className="story-meter">
          <span className="story-meter-fill" style={{ width: '100%' }} />
          <small>Aire</small>
        </div>
      }
    >
      <Arena height={CAR.height} className="story-car" onPoint={handlePoint}>
        <svg viewBox={`0 0 360 ${CAR.height}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#2b2540" d="M22 26H338V130H22Z" />
          <path fill="none" stroke="#fff6e0" strokeOpacity=".5" d="M40 100L78 40M60 106L98 46" />
          <path fill="#8a5a34" d="M22 200Q20 148 60 148H300Q340 148 338 200V320H22Z" />
          <path fill="#a8703f" d="M36 210Q34 162 66 162H168V300H36ZM192 162H294Q326 162 324 210V300H192Z" />
          <path fill="#6b4630" d="M14 296H346V346Q180 366 14 346Z" />
          <path fill="none" stroke="#2b1b2f" strokeOpacity=".4" d="M60 176V288M102 176V290M144 176V288M216 176V288M258 176V290M300 176V288" />
        </svg>
        <div className="story-passenger">
          <CastFigure member={sleeper} bust />
          <svg viewBox="0 0 100 30" className="story-lids" aria-hidden="true">
            <path fill="none" stroke="#2b1b2f" strokeWidth="6" strokeLinecap="round" d="M12 12Q24 24 36 12M64 12Q76 24 88 12" />
          </svg>
        </div>
        {stains.map(({ id, at: [x, y] }) => (
          <div
            key={id}
            ref={keep(spots, id)}
            className="story-stain"
            style={{ left: `${(x / CAR.width) * 100}%`, top: `${(y / CAR.height) * 100}%` }}
          >
            <svg viewBox="-40 -40 80 80" stroke="#5f7a2c" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
              <path fill="#a9c24a" d="M-30 -4Q-34 -24 -14 -24Q-4 -36 10 -26Q32 -28 30 -6Q38 10 22 18Q14 34 -4 24Q-28 28 -30 -4Z" />
              <g fill="#d9482b" stroke="none">
                <circle cx="-10" cy="-6" r="4" />
                <circle cx="12" cy="6" r="4" />
              </g>
              <circle cx="8" cy="-12" r="4" fill="#f2b632" stroke="none" />
            </svg>
          </div>
        ))}
        <div ref={cloth} className="story-cloth" hidden>
          <svg viewBox="0 0 60 60" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
            <path fill="#7fd1e0" d="M6 14Q18 4 30 12Q44 4 54 16Q50 30 56 44Q44 58 30 50Q16 58 6 46Q12 30 6 14Z" />
            <path fill="none" stroke="#fff" d="M16 22Q28 16 42 24M16 36Q30 30 44 38" />
          </svg>
        </div>
        <div ref={head} className="story-driver is-out">
          <span>¡Aire!</span>
          {me}
        </div>
      </Arena>
    </Contest>
  );
};
