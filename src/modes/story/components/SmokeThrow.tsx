import React, { useMemo, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { FLIGHT, hitWindow, landing, newWindows, openingOf, passWindows, peekOf } from '../services/throwing';
import { CastFigure } from './Character';
import { Confetti } from './Confetti';

const HITS_TO_WIN = 5;
/** Esquina de cada ventana en el dibujo, de 360 de ancho. */
const PLACES = [[20, 78], [135, 78], [250, 78], [20, 178], [250, 178]];
const [WIDTH, HEIGHT] = [90, 74];
const BOARD_HEIGHT = 370;
const HAND = { x: 206, y: 296 };

interface SmokeThrowProps {
  step: StepOf<'throw'>;
  team: CastMember[];
  bystander: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

interface Throw {
  target: number;
  clock: number;
}

/** Bolas de humo de broma: se toca una ventana justo cuando alguien se asoma. */
export const SmokeThrow: React.FC<SmokeThrowProps> = ({ step, team, bystander, me, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won'>('ready');
  const [windows, setWindows] = useState(() => newWindows(team.length));
  const [ball, setBall] = useState<Throw | null>(null);
  const [hits, setHits] = useState(0);
  const [verdict, setVerdict] = useState('');
  const [puffs, setPuffs] = useState<{ id: number; target: number }[]>([]);
  const thrown = useRef(0);
  // Se dibujan una vez: en cada fotograma solo se mueven
  const figures = useMemo(
    () => ({ team: team.map((member, i) => <CastFigure key={i} member={member} bust />), bystander: <CastFigure member={bystander} bust /> }),
    [team, bystander]
  );

  const land = (target: number) => {
    const result = landing(windows[target]);
    if (result === 'closed') {
      setVerdict('¡Clonc! Estaba cerrada');
      sounds.clank();
      return;
    }
    setPuffs([...puffs.slice(-3), { id: thrown.current, target }]);
    sounds.puff();
    if (result === 'empty') {
      setVerdict('Ahí no había nadie');
      return;
    }
    setWindows(windows.map((window, i) => (i === target ? hitWindow(window) : window)));
    soundEffects.vibrate(60);
    if (result === 'bystander') {
      setHits(Math.max(0, hits - 1));
      setVerdict(step.oops);
      sounds.wrong();
      return;
    }
    sounds.right();
    sounds.cough(Number(windows[target].guest));
    setHits(hits + 1);
    setVerdict(step.taunts[hits % step.taunts.length]);
    if (hits + 1 < HITS_TO_WIN) return;
    setPhase('won');
    soundEffects.playVictoryFanfare();
  };

  useFrames(phase === 'playing', (seconds) => {
    setWindows((current) => passWindows(current, team.length, seconds));
    if (!ball) return;
    if (ball.clock + seconds < FLIGHT) {
      setBall({ ...ball, clock: ball.clock + seconds });
      return;
    }
    setBall(null);
    land(ball.target);
  });

  const throwAt = (target: number) => {
    if (phase !== 'playing' || ball) return;
    thrown.current += 1;
    setVerdict('');
    setBall({ target, clock: 0 });
    sounds.toss();
  };

  const flight = ball ? ball.clock / FLIGHT : 0;
  const [toX, toY] = ball ? [PLACES[ball.target][0] + WIDTH / 2, PLACES[ball.target][1] + HEIGHT / 2] : [HAND.x, HAND.y];
  const ballX = HAND.x + (toX - HAND.x) * flight;
  const ballY = HAND.y + (toY - HAND.y) * flight - Math.sin(flight * Math.PI) * 46;
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;

  return (
    <main className="story-panel">
      {phase === 'won' && <Confetti />}
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      <div className="story-board story-throw">
        <svg viewBox={`0 0 360 ${BOARD_HEIGHT}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#d9a273" stroke="none" d="M0 0H360V316H0Z" />
          <path fill="#c98d5e" stroke="none" d="M0 262H360V316H0Z" />
          <path fill="#6d6580" stroke="none" d={`M0 314H360V${BOARD_HEIGHT}H0Z`} />
          <path d="M0 314H360" />
          <path fill="#c8704b" d="M-4 -4H364V14H-4Z" />
          <rect x="95" y="24" width="170" height="38" rx="7" fill="#2b1b2f" />
          <text x="180" y="51" textAnchor="middle" fill="#ffe28a" stroke="none" fontSize="24" fontWeight="800">
            {step.sign}
          </text>
          <path fill="#6b4630" d="M138 184H222V314H138Z" />
          <path fill="#8a5a34" strokeWidth="3" d="M149 196H176V244H149ZM184 196H211V244H184Z" />
        </svg>
        {windows.map((window, i) => {
          const [x, y] = PLACES[i];
          return (
            <button
              key={i}
              type="button"
              aria-label={`Ventana ${i + 1}`}
              className="story-window"
              style={{ left: percent(x, 360), top: percent(y, BOARD_HEIGHT), width: percent(WIDTH, 360), height: percent(HEIGHT, BOARD_HEIGHT) }}
              onPointerDown={() => throwAt(i)}
              // Con el teclado no hay toque
              onClick={(event) => event.detail === 0 && throwAt(i)}
            >
              {window.guest !== null && phase !== 'won' && (
                <span className={window.isHit ? 'is-coughing' : ''} style={{ transform: `translateY(${(1 - peekOf(window)) * 105}%)` }}>
                  {window.guest === 'bystander' ? figures.bystander : figures.team[window.guest]}
                </span>
              )}
              <i style={{ transform: `translateY(${-openingOf(window) * 100}%)` }} />
            </button>
          );
        })}
        <svg viewBox={`0 0 360 ${BOARD_HEIGHT}`} className="story-throw-front" aria-hidden="true">
          {puffs.map(({ id, target }) => (
            <g key={id} className="story-puffs" transform={`translate(${PLACES[target][0] + WIDTH / 2} ${PLACES[target][1] + HEIGHT / 2})`}>
              {[[-26, 8, 20], [22, 12, 22], [0, -10, 26], [-12, 20, 18], [30, -12, 16]].map(([cx, cy, r], i) => (
                <circle key={i} {...{ cx, cy, r }} style={{ animationDelay: `${i * 0.05}s` }} />
              ))}
            </g>
          ))}
        </svg>
        <div className="story-throw-me">{me}</div>
        <svg viewBox={`0 0 360 ${BOARD_HEIGHT}`} className="story-throw-front" aria-hidden="true">
          <circle cx={ballX} cy={ballY} r={12 - flight * 4} fill="#b9b4c9" stroke="#2b1b2f" strokeWidth="3" />
        </svg>
      </div>
      {phase === 'playing' && (
        <>
          <p className="story-verdict" role="status">
            {verdict || 'Toca una ventana cuando se asomen'}
          </p>
          <p>
            Aciertos: {hits} de {HITS_TO_WIN}
          </p>
        </>
      )}
      {phase === 'won' && <p>{step.won}</p>}
      {phase !== 'playing' && (
        <button type="button" className="story-button main" onClick={() => (phase === 'won' ? onWin() : setPhase('playing'))}>
          {phase === 'won' ? 'Seguir' : 'Empezar'}
        </button>
      )}
    </main>
  );
};
