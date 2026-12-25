import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { HAND, WINDOW, fly, landing, launch, opening } from '../services/throwing';
import type { Ball } from '../services/throwing';
import { CastFigure } from './Character';

const HITS_TO_WIN = 3;
const MISSES = { wall: '¡Clonc! Ha dado en la persiana', floor: 'Se ha quedado corta', out: 'Demasiado fuerte' };

interface SmokeThrowProps {
  step: StepOf<'throw'>;
  rival: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Bolas de humo de broma: se arrastra hacia atrás, se suelta y tienen que entrar por la ventana. */
export const SmokeThrow: React.FC<SmokeThrowProps> = ({ step, rival, me, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won'>('ready');
  const [hits, setHits] = useState(0);
  const [verdict, setVerdict] = useState('');
  const [open, setOpen] = useState(1);
  const [ball, setBall] = useState<Ball | null>(null);
  const [aim, setAim] = useState<{ dx: number; dy: number } | null>(null);
  const clock = useRef(0);
  const grab = useRef<{ x: number; y: number; scale: number } | null>(null);

  useFrames(phase === 'playing', (seconds) => {
    clock.current += seconds;
    const nowOpen = opening(clock.current);
    setOpen(nowOpen);
    if (!ball) return;
    const next = fly(ball, seconds);
    const result = landing(ball, next, nowOpen);
    setBall(result ? null : next);
    if (!result) return;
    if (result !== 'in') {
      setVerdict(result === 'wall' && next.x > 340 ? MISSES.out : MISSES[result]);
      soundEffects.playTone(160, 0.15, 'square');
      return;
    }
    soundEffects.playCrateLoot();
    soundEffects.vibrate(60);
    setHits(hits + 1);
    setVerdict(step.taunts[hits % step.taunts.length]);
    if (hits + 1 >= HITS_TO_WIN) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const handleDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'playing' || ball) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    grab.current = { x: event.clientX, y: event.clientY, scale: 360 / (event.currentTarget.clientWidth || 360) };
    setAim({ dx: 0, dy: 0 });
  };
  const pullOf = (event: React.PointerEvent) => {
    const { x, y, scale } = grab.current!;
    return { dx: (event.clientX - x) * scale, dy: (event.clientY - y) * scale };
  };
  const handleMove = (event: React.PointerEvent) => grab.current && setAim(pullOf(event));
  const handleUp = (event: React.PointerEvent) => {
    if (!grab.current) return;
    const { dx, dy } = pullOf(event);
    grab.current = null;
    setAim(null);
    // Un toque sin arrastrar no es un lanzamiento
    if (Math.hypot(dx, dy) < 12) return;
    setVerdict('');
    setBall(launch(dx, dy));
    soundEffects.playTone(420, 0.1, 'triangle');
  };
  const cancel = () => {
    grab.current = null;
    setAim(null);
  };

  const path = aim && Array.from({ length: 9 }, (_, i) => fly(launch(aim.dx, aim.dy), (i + 1) * 0.075));
  const { x, y, width, height } = WINDOW;
  return (
    <main className="story-panel">
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      <div
        className="story-board story-throw"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={cancel}
      >
        <div className="story-throw-rival">{phase !== 'won' && <CastFigure member={rival} bust />}</div>
        <svg viewBox="0 0 360 300" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#28204f" stroke="none" d="M0 0H172V262H0Z" />
          <path fill="#6d6580" stroke="none" d="M0 258H360V300H0Z" />
          {/* Fachada con el hueco de la ventana */}
          <path fill="#d9a273" fillRule="evenodd" d={`M170 30H362V262H170ZM${x} ${y}V${y + height}H${x + width}V${y}Z`} />
          <path fill="#c8704b" d="M160 18H364V38H160Z" />
          <rect x="196" y="48" width="140" height="32" rx="6" fill="#2b1b2f" />
          <text x="266" y="71" textAnchor="middle" fill="#ffe28a" stroke="none" fontSize="21" fontWeight="800">
            {step.sign}
          </text>
          <path fill="#6b4630" d="M184 180H212V262H184Z" />
          <path fill="#8d8f98" d={`M${x} ${y}H${x + width}V${y + height * (1 - open)}H${x}Z`} />
          <path fill="none" strokeWidth="6" d={`M${x} ${y}H${x + width}V${y + height}H${x}Z`} />
          <g className="story-smoke" stroke="none">
            {Array.from({ length: hits * 5 }, (_, i) => (
              <circle key={i} cx={x + ((i * 37) % 84)} cy={y + 34 - ((i * 23) % 70)} r={13 + ((i * 7) % 12)} style={{ animationDelay: `${(i % 5) * 0.3}s` }} />
            ))}
          </g>
          {path?.map((point, i) => <circle key={i} cx={point.x} cy={point.y} r={4.5 - i * 0.35} fill="#fff6e0" stroke="none" />)}
          <circle cx={ball?.x ?? HAND.x} cy={ball?.y ?? HAND.y} r="9" fill="#b9b4c9" strokeWidth="3" />
        </svg>
        <div className="story-throw-me">{me}</div>
      </div>
      {phase === 'playing' && (
        <>
          <p className="story-verdict" role="status">
            {verdict || 'Arrastra hacia atrás y suelta'}
          </p>
          <p>
            Dentro: {hits} de {HITS_TO_WIN}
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
