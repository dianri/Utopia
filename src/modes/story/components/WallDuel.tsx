import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { grab, HEIGHT, holdsIn, MOST_RIPS, newClimb, passClimbTime } from '../services/wall';
import { Arena } from './Arena';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const BOARD = 400;
const INK = '#2b1b2f';
/** Separación entre filas, y dónde queda la fila a la que toca agarrarse. */
const ROW = 92;
const NEXT_Y = 158;
const HOLD = 78;
/** Lo que se tarda en asentarse tras subir y tras caer, en segundos. */
const PAUSE = 0.3;
const FALL_PAUSE = 1.1;
/** Lo que mide de verdad, en centímetros. */
const REAL_HEIGHT = 150;

const cqw = (value: number) => `${value / 3.6}cqw`;
/** Las piedras no quedan alineadas, pero cada fila sale siempre igual. */
const wobble = (row: number, hold: number) => ((row * 37 + hold * 61) % 23) - 11;
const holdX = (row: number, hold: number) => (360 / holdsIn(row)) * (hold + 0.5) + wobble(row, hold) * 0.6;
const holdY = (row: number, hold: number) => NEXT_Y - row * ROW + wobble(row + 3, hold);

const Hold: React.FC<{ isFirm: boolean }> = ({ isFirm }) => (
  <svg viewBox="0 0 78 56" aria-hidden="true" stroke={INK} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
    <path fill={isFirm ? '#ffe9b8' : '#8b7a78'} d="M8 34Q4 14 24 9T58 8Q76 16 72 34T50 50Q16 56 8 34Z" />
    {isFirm ? (
      <path fill="none" stroke="#fff" strokeWidth="5" d="M20 20Q32 13 46 15" />
    ) : (
      <path fill="none" strokeWidth="3" d="M30 9L38 22L30 30L40 50M38 22L54 26L62 40M30 30L14 32" />
    )}
  </svg>
);

/** Los vaqueros, con los rotos que llevan. */
const Jeans: React.FC<{ rips: number }> = ({ rips }) => (
  <svg viewBox="0 0 60 84" className="story-jeans" aria-hidden="true" stroke={INK} strokeWidth="4" strokeLinejoin="round">
    <path fill="#4a78b8" d="M8 4H52L56 80H36L30 34L24 80H4Z" />
    <path fill="none" strokeWidth="3" d="M9 14H51M30 14V30" />
    {[[9, 50], [38, 46], [11, 66], [40, 64]].slice(0, rips).map(([x, y]) => (
      <path key={y} fill="#e8b48c" strokeWidth="2.5" d={`M${x} ${y}l4 -4l3 4l4 -3l2 6l-4 4l-4 -3l-4 2Z`} />
    ))}
  </svg>
);

/** El muro como es en realidad. Al ganar se ve también lo que tenía al lado. */
const RealWall: React.FC<{ hasDoor: boolean }> = ({ hasDoor }) => (
  <svg viewBox={`0 0 360 ${BOARD}`} aria-hidden="true" stroke={INK} strokeWidth="4" strokeLinejoin="round">
    <circle cx="300" cy="92" r="24" fill="#fff6e0" stroke="none" />
    <path fill="#5a4a3a" stroke="none" d="M0 340H360V400H0Z" />
    <g transform={hasDoor ? 'translate(-172 0)' : undefined}>
      <path fill="#b9a184" d="M176 350V250L204 243L246 250L290 241L330 248L364 244V350Z" />
      <path fill="none" strokeWidth="3" d="M176 282H362M176 316H362M222 248V282M286 243V282M246 282V316M318 282V316M212 316V350M284 316V350" />
      <g fill={INK} stroke="none">
        <circle cx="244" cy="298" r="7" />
        <circle cx="296" cy="298" r="7" />
      </g>
      <path fill="none" strokeWidth="5" strokeLinecap="round" d={hasDoor ? 'M250 334Q271 322 292 334' : 'M250 330H292'} />
    </g>
    {hasDoor && (
      <>
        <path fill="#ffe28a" stroke="none" fillOpacity=".35" d="M258 350L236 386H344L322 350Z" />
        <path fill="#ffe9b8" d="M254 350V216Q290 192 326 216V350Z" />
        <path fill="#8a5a34" d="M326 216L350 230V366L326 350Z" />
        <circle cx="333" cy="292" r="4" fill="#f2b632" />
      </>
    )}
  </svg>
);

/** El muro tal como lo ve quien trepa: altísimo, con nubes y nieve. Se mueve con la altura. */
const HugeWall: React.FC = () => {
  const top = NEXT_Y - (HEIGHT - 0.55) * ROW;
  const bottom = BOARD + 10;
  const courses = Math.ceil((bottom - top) / 46);
  return (
    <svg viewBox={`0 ${top - 260} 360 ${bottom - top + 260}`} style={{ top: cqw(top - 260), height: cqw(bottom - top + 260) }} aria-hidden="true" stroke={INK} strokeWidth="4" strokeLinejoin="round">
      <path fill="#b9a184" d={`M-10 ${bottom}V${top}H370V${bottom}Z`} />
      <g stroke="#8d7760" strokeWidth="3" fill="none">
        {[...Array(courses).keys()].map((course) => {
          const y = top + course * 46;
          const shift = course % 2 ? 60 : 10;
          return <path key={course} d={`M-10 ${y}H370M${shift} ${y}v46M${shift + 118} ${y}v46M${shift + 232} ${y}v46`} />;
        })}
      </g>
      <path fill="#fff" d={`M-10 ${top + 40}V${top - 16}Q90 ${top - 34} 180 ${top - 18}T370 ${top - 16}V${top + 30}Q340 ${top + 60} 310 ${top + 30}T240 ${top + 36}T170 ${top + 32}T100 ${top + 40}T30 ${top + 34}Z`} />
      <g fill="#fff" fillOpacity=".85" stroke="none">
        {[0.45, 0.72].map((part, i) => {
          const y = bottom + (top - bottom) * part;
          return <path key={part} d={i ? `M210 ${y}q10 -26 40 -20q18 -26 50 -8q40 -8 70 28Z` : `M-10 ${y}q20 -30 60 -22q30 -24 60 0q34 -4 40 22Z`} />;
        })}
      </g>
      <path fill="none" strokeWidth="5" strokeLinecap="round" d={`M60 ${top + 470}q14 -16 24 0q12 -16 24 0`} />
    </svg>
  );
};

interface WallDuelProps {
  step: StepOf<'wall'>;
  me: React.ReactNode;
  onWin: () => void;
}

/** Combate contra un murillo, que no hace nada: se trepa agarrándose a la piedra firme antes de que cambie. */
export const WallDuel: React.FC<WallDuelProps> = ({ step, me, onWin }) => {
  const isNimble = usePower('bandit');
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [climb, setClimb] = useState(() => newClimb(isNimble));
  /** Dónde está agarrado, y si el último movimiento fue hacia arriba. */
  const [move, setMove] = useState({ count: 0, isUp: true, x: 180 });
  const [isFalling, setIsFalling] = useState(false);
  const state = useRef(climb);
  const pause = useRef(0);
  const strength = useRef<HTMLSpanElement>(null);

  const paint = () => {
    if (strength.current) strength.current.style.width = `${Math.max(0, state.current.grip) * 100}%`;
  };

  const tumble = (reason: string) => {
    const { rips } = state.current;
    pause.current = FALL_PAUSE;
    setIsFalling(true);
    setMove(({ count, x }) => ({ count: count + 1, isUp: false, x }));
    setVerdict(`${reason} ${step.falls[(rips - 1) % step.falls.length]}`);
    sounds.rip();
    soundEffects.vibrate(90);
  };

  useFrames(phase === 'playing', (seconds) => {
    if (pause.current > 0) {
      pause.current -= seconds;
      if (pause.current > 0) return;
      setIsFalling(false);
      if (state.current.height >= HEIGHT) {
        setPhase('won');
        soundEffects.playVictoryFanfare();
      } else if (state.current.rips >= MOST_RIPS) {
        setPhase('lost');
        soundEffects.playDefeat();
      }
      return;
    }
    const event = passClimbTime(state.current, seconds);
    if (event) setClimb({ ...state.current });
    if (event === 'slip') tumble('¡Te has cansado!');
    paint();
  });

  const start = () => {
    state.current = newClimb(isNimble);
    pause.current = 0;
    setClimb({ ...state.current });
    setMove({ count: 0, isUp: true, x: 180 });
    setIsFalling(false);
    setVerdict('');
    setPhase('playing');
  };

  const reach = (hold: number) => {
    if (phase !== 'playing' || pause.current > 0) return;
    const x = holdX(state.current.height, hold);
    const result = grab(state.current, hold);
    setClimb({ ...state.current });
    paint();
    if (result === 'loose') return tumble('¡Esa estaba suelta!');
    const { height } = state.current;
    pause.current = height >= HEIGHT ? FALL_PAUSE : PAUSE;
    setMove(({ count }) => ({ count: count + 1, isUp: true, x }));
    // El muro se defiende cada dos filas
    if (height % 2 === 0) setVerdict(step.attacks[(height / 2 - 1) % step.attacks.length]);
    sounds.thunk();
  };

  const { height, rips, firm } = climb;
  const isClimbing = phase === 'playing' || phase === 'lost';
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Toca la piedra clara, la que está firme'}
      onStart={start}
      controls={
        <div className="story-grip">
          <Jeans rips={rips} />
          <div>
            <p>
              Has subido {Math.round((height / HEIGHT) * REAL_HEIGHT)} cm. Rotos: {rips} de {MOST_RIPS}
            </p>
            <div className="story-meter">
              <span ref={strength} className="story-meter-fill is-time" />
              <small>Fuerza</small>
            </div>
          </div>
        </div>
      }
    >
      <Arena height={BOARD} className={`story-duel ${isClimbing ? 'is-climbing' : ''}`}>
        {isClimbing ? (
          <>
            <div className="story-crag" style={{ transform: `translateY(${cqw(height * ROW)})` }}>
              <HugeWall />
              {[...Array(HEIGHT).keys()].flatMap((row) =>
                [...Array(holdsIn(row)).keys()].map((hold) => {
                  const isNext = row === height && !isFalling && phase === 'playing';
                  const isFirm = isNext && hold === firm;
                  return (
                    <button
                      key={`${row}-${hold}`}
                      type="button"
                      className={`story-hold ${isNext ? 'is-next' : ''} ${isNext && !isFirm ? 'is-loose' : ''}`}
                      style={{ left: cqw(holdX(row, hold) - HOLD / 2), top: cqw(holdY(row, hold) - 28) }}
                      aria-label={isFirm ? 'Piedra firme' : 'Piedra suelta'}
                      disabled={!isNext}
                      onPointerDown={() => reach(hold)}
                      onClick={(event) => event.detail === 0 && reach(hold)}
                    >
                      <Hold isFirm={isFirm} />
                    </button>
                  );
                })
              )}
            </div>
            <div className="story-foe-card">
              <b>{step.enemy}</b>
              <div className="story-meter">
                <span className="story-meter-fill" style={{ width: `${(1 - height / HEIGHT) * 100}%` }} />
              </div>
            </div>
          </>
        ) : (
          <RealWall hasDoor={phase === 'won'} />
        )}
        <div
          className="story-climber"
          style={
            isClimbing
              ? { left: cqw(move.x - 40), top: cqw(height === 0 ? 268 : NEXT_Y + ROW - 32) }
              : phase === 'won' ? { left: cqw(66), top: cqw(136) } : { left: cqw(62), top: cqw(240) }
          }
        >
          <div key={move.count} className={move.count === 0 || !isClimbing ? '' : move.isUp ? 'is-up' : 'is-down'}>
            {me}
          </div>
        </div>
      </Arena>
    </Contest>
  );
};
