import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { CAR_Y, heightOf, inSight, isHome, MOST_JOLTS, newDrive, passDriveTime, ROAD, TRIP } from '../services/drive';
import type { HazardKind } from '../services/drive';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';
import { Shade } from './Shade';

/** Separación de las rayas de la carretera. */
const DASH = 84;
/** Segundos que tarda en volver a cerrar los ojos. */
const DOZE = 1.6;
/** Segundos que pasan entre que abre los ojos y lo inevitable. */
const WAKE = 0.9;
const SPLATS = [[24, 22], [46, 16], [70, 26], [18, 50], [40, 44], [62, 48], [84, 60], [28, 72], [54, 74], [76, 80]];

const Hazard: React.FC<{ kind: HazardKind }> = ({ kind }) =>
  kind === 'sheep' ? (
    <Shade kind="sheep" isKnown />
  ) : (
    <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
      {kind === 'hole' ? (
        <>
          <path fill="#8d8f98" d="M6 52Q10 22 40 24Q70 14 90 40Q100 70 70 80Q30 90 6 52Z" />
          <path fill="#2b2028" d="M20 52Q24 34 46 36Q68 30 80 46Q84 64 62 68Q34 74 20 52Z" />
        </>
      ) : (
        <>
          <path fill="#b9a184" d="M10 78Q8 44 36 28Q66 16 84 44Q98 70 88 80Z" />
          <path fill="none" strokeWidth="4" d="M36 46L48 40M58 58L72 52" />
        </>
      )}
    </svg>
  );

const Lids: React.FC = () => (
  <svg viewBox="0 0 100 30" className="story-lids" aria-hidden="true">
    <path fill="none" stroke="#2b1b2f" strokeWidth="6" strokeLinecap="round" d="M12 12Q24 24 36 12M64 12Q76 24 88 12" />
  </svg>
);

interface NightDriveProps {
  step: StepOf<'drive'>;
  sleeper: CastMember;
  /** Solo la cabeza: va al volante. */
  me: React.ReactNode;
  onWin: () => void;
}

/** Llevar a alguien dormido a su casa: se esquivan los baches para que no se despierte. */
export const NightDrive: React.FC<NightDriveProps> = ({ step, sleeper, me, onWin }) => {
  const mostJolts = MOST_JOLTS + (usePower('assassin') ? 1 : 0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [jolts, setJolts] = useState(0);
  const [isStirring, setIsStirring] = useState(false);
  /** Ha llegado a la casa y falta decírselo. */
  const [isHere, setIsHere] = useState(false);
  const [shown, setShown] = useState<number[]>([]);
  const drive = useRef(newDrive());
  const goal = useRef<number | null>(null);
  const car = useRef<HTMLDivElement>(null);
  const line = useRef<SVGGElement>(null);
  const way = useRef<HTMLSpanElement>(null);
  const pins = useRef(new Map<number, HTMLElement>());
  const untilDoze = useRef(0);
  const untilHum = useRef(0);

  const draw = () => {
    const state = drive.current;
    moveTo(car.current, [state.x, CAR_Y]);
    line.current?.setAttribute('transform', `translate(0 ${state.gone % DASH})`);
    if (way.current) way.current.style.width = `${(state.gone / TRIP) * 100}%`;
    for (const hazard of inSight(state)) moveTo(pins.current.get(hazard.id), [hazard.x, heightOf(state, hazard)]);
  };

  useFrames(phase === 'playing' && !isHere, (seconds) => {
    const state = drive.current;
    const hit = passDriveTime(state, goal.current, seconds);
    const visible = inSight(state).map(({ id }) => id);
    if (visible.join() !== shown.join()) setShown(visible);
    draw();
    if (untilDoze.current > 0 && (untilDoze.current -= seconds) <= 0) setIsStirring(false);
    if ((untilHum.current -= seconds) <= 0) {
      untilHum.current = 0.16;
      sounds.engine();
    }
    if (hit) {
      setJolts(state.jolts);
      setIsStirring(true);
      untilDoze.current = DOZE;
      setVerdict(step.jolts[(state.jolts - 1) % step.jolts.length]);
      sounds.thunk();
      soundEffects.vibrate(90);
    }
    if (state.jolts >= mostJolts) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isHome(state)) {
      setIsHere(true);
      setIsStirring(false);
      setVerdict(step.arrived);
      sounds.sparkle();
    }
  });

  const wakeUp = () => {
    // Primero abre los ojos
    setIsStirring(true);
    setVerdict('…');
    setTimeout(() => {
      setPhase('won');
      sounds.gag();
      soundEffects.vibrate(200);
    }, WAKE * 1000);
  };

  const start = () => {
    drive.current = newDrive();
    goal.current = null;
    untilDoze.current = 0;
    setJolts(0);
    setIsStirring(false);
    setIsHere(false);
    setShown([]);
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      hasParty={false}
      verdict={verdict || 'Arrastra el dedo a los lados para esquivar los baches'}
      score={isHere ? undefined : `Botes: ${jolts} de ${mostJolts}`}
      onStart={start}
      controls={
        isHere ? (
          <button type="button" className="story-button main" style={{ visibility: isStirring ? 'hidden' : undefined }} onClick={wakeUp}>
            {step.wake}
          </button>
        ) : (
          <div className="story-meter">
            <span ref={way} className="story-meter-fill" />
            <small>Camino a su casa</small>
          </div>
        )
      }
    >
      {isHere ? (
        <div className="story-board story-arrival">
          <svg viewBox="0 0 360 260" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
            <path fill="#2b2540" d="M22 14H338V96H22Z" />
            <path fill="#fff6e0" d="M150 96V60L186 34L222 60V96Z" />
            <path fill="#c8432b" d="M140 62L186 26L232 62ZM178 96V74H194V96Z" />
            <path fill="#8a5a34" d="M22 160Q20 110 60 110H300Q340 110 338 160V264H22Z" />
            <path fill="#a8703f" d="M36 168Q34 122 66 122H168V264H36ZM192 122H294Q326 122 324 168V264H192Z" />
          </svg>
          <div className="story-arrival-me">{me}</div>
          <div className="story-arrival-friend">
            <CastFigure member={sleeper} bust />
            {!isStirring && <Lids />}
          </div>
          {phase === 'won' && SPLATS.map(([x, y], i) => (
            <svg key={i} viewBox="-40 -40 80 80" className="story-splat" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.07}s` }} stroke="#5f7a2c" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
              <path fill="#a9c24a" d="M-30 -4Q-34 -24 -14 -24Q-4 -36 10 -26Q32 -28 30 -6Q38 10 22 18Q14 34 -4 24Q-28 28 -30 -4Z" />
              <g fill="#d9482b" stroke="none">
                <circle cx="-10" cy="-6" r="4" />
                <circle cx="12" cy="6" r="4" />
              </g>
              <circle cx="8" cy="-12" r="4" fill="#f2b632" stroke="none" />
            </svg>
          ))}
          {phase === 'won' ? (
            <b>{step.splash}</b>
          ) : (
            <b>{isStirring ? '¿Mmm?' : 'Zzz…'}</b>
          )}
        </div>
      ) : (
        <Arena height={ROAD.height} className="story-road" onPoint={(point) => (goal.current = point && point[0])}>
          <svg viewBox={`0 0 ${ROAD.width} ${ROAD.height}`} aria-hidden="true">
            <path fill="#4a4658" d={`M44 0H316V${ROAD.height}H44Z`} />
            <path stroke="#fff6e0" strokeWidth="5" d={`M50 0V${ROAD.height}M310 0V${ROAD.height}`} />
            <g ref={line} stroke="#f2b632" strokeWidth="6" strokeLinecap="round">
              {Array.from({ length: 7 }, (_, i) => (
                <path key={i} d={`M138 ${(i - 1) * DASH}v36M222 ${(i - 1) * DASH}v36`} />
              ))}
            </g>
          </svg>
          {shown.map((id) => (
            <div
              key={id}
              ref={(element) => {
                keep(pins, id)(element);
                if (element) draw();
              }}
              className="story-hazard"
            >
              <Hazard kind={drive.current.hazards[id].kind} />
            </div>
          ))}
          <div
            ref={car}
            style={{ transform: `translate(50cqw, ${(CAR_Y / 360) * 100}cqw)` }}
            className="story-hazard story-night-car"
          >
            <svg viewBox="0 0 100 160" className={isStirring ? 'is-jolting' : ''} aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
              <path fill="#ffe28a" fillOpacity=".35" stroke="none" d="M24 14L-6 -96H48L40 14ZM76 14L106 -96H52L60 14Z" />
              <path fill="#2b1b2f" d="M6 34h12v28H6ZM82 34h12v28H82ZM6 106h12v28H6ZM82 106h12v28H82Z" />
              <path fill="#3b7fc4" d="M16 28Q18 6 50 6Q82 6 84 28V134Q82 154 50 154Q18 154 16 134Z" />
              <path fill="#cfe9f2" d="M24 52Q50 40 76 52L70 68H30Z" />
              <path fill="#2f6aa6" d="M30 72H70V116H30Z" />
              <path fill="#cfe9f2" d="M30 120H70L74 134Q50 142 26 134Z" />
              <path fill="#ffe28a" d="M22 16h14v8H22ZM64 16h14v8H64Z" />
            </svg>
          </div>
          <div className={`story-sleeper ${isStirring ? 'is-stirring' : ''}`}>
            <CastFigure member={sleeper} bust />
            {!isStirring && phase !== 'lost' && <Lids />}
            <b>{phase === 'lost' ? '¡¿Eh?!' : isStirring ? '¿Mmm?' : 'Zzz…'}</b>
          </div>
        </Arena>
      )}
    </Contest>
  );
};
