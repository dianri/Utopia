import React, { useMemo, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { CastFigure } from './Character';

const DRIVE_SECONDS = 2.6;
const ANSWER_SECONDS = 10;
/** Tiempo que cuesta tocar un trozo que no toca. */
const MISTAKE_SECONDS = 1.2;

interface RideProps {
  step: StepOf<'ride'>;
  driver: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

const shuffle = (pieces: string[]) =>
  pieces
    .map((text, id) => ({ id, text, order: Math.random() }))
    .sort((a, b) => a.order - b.order);

/** Vuelta a casa con alguien que se desvía a comprar: hay que decir la frase entera antes de que pare. */
export const Ride: React.FC<RideProps> = ({ step, driver, me, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'driving' | 'asking' | 'stopped' | 'won'>('ready');
  const [stage, setStage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [said, setSaid] = useState<number[]>([]);
  const [bags, setBags] = useState(0);
  const [speech, setSpeech] = useState('');
  const clock = useRef(0);
  const barRef = useRef<HTMLSpanElement>(null);
  const detour = step.detours[Math.min(stage, step.detours.length - 1)];
  // Otro reparto en cada intento
  const tiles = useMemo(() => shuffle(detour.pieces), [detour, attempt]);

  const drive = () => {
    clock.current = 0;
    setSaid([]);
    setPhase('driving');
  };

  useFrames(phase === 'driving' || phase === 'asking', (seconds) => {
    clock.current += seconds;
    if (phase === 'driving') {
      if (clock.current < DRIVE_SECONDS) return;
      clock.current = 0;
      setSpeech('');
      if (stage >= step.detours.length) {
        setPhase('won');
        soundEffects.playVictoryFanfare();
      } else setPhase('asking');
      return;
    }
    const left = 1 - clock.current / ANSWER_SECONDS;
    if (barRef.current) barRef.current.style.width = `${Math.max(0, left) * 100}%`;
    if (left > 0) return;
    soundEffects.playDefeat();
    setBags(bags + 1);
    setPhase('stopped');
  });

  const say = ({ id, text }: { id: number; text: string }) => {
    if (text !== detour.pieces[said.length]) {
      clock.current += MISTAKE_SECONDS;
      soundEffects.playTone(150, 0.12, 'square');
      return;
    }
    soundEffects.playTone(420 + said.length * 45, 0.1, 'triangle');
    const next = [...said, id];
    setSaid(next);
    if (next.length < detour.pieces.length) return;
    setSpeech(detour.shout);
    setStage(stage + 1);
    drive();
  };

  const progress = (stage + (phase === 'won' ? 1 : 0)) / (step.detours.length + 1);
  const isMoving = phase === 'driving' || phase === 'asking';
  return (
    <main className="story-panel">
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      <div className="story-route">
        <span>{step.from}</span>
        <div>
          <span style={{ left: `${progress * 100}%` }} />
        </div>
        <span>{step.to}</span>
      </div>
      <div className={`story-board story-ride ${isMoving ? 'is-moving' : ''}`}>
        <div className="story-ride-hills" />
        <div className="story-ride-road" />
        <div className="story-ride-car">
          <div className="story-ride-people">
            <div>{me}</div>
            <CastFigure member={driver} bust />
          </div>
          <svg viewBox="0 0 240 120" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
            <path fill="none" d="M52 44L72 4H166L190 44M120 4V44" />
            <path fill="#c8432b" d="M8 44H214Q234 48 234 76V96H8Z" />
            <path fill="#ffe28a" d="M222 56H234V70H224Z" />
            <circle cx="58" cy="96" r="19" fill="#3a3140" />
            <circle cx="184" cy="96" r="19" fill="#3a3140" />
            {/* Lo que va comprando se acumula en el techo */}
            {Array.from({ length: Math.min(bags, 5) }, (_, i) => (
              <rect key={i} x={76 + i * 18} y={-14} width="16" height="17" rx="2" fill="#e6cf9f" strokeWidth="3" />
            ))}
          </svg>
        </div>
        {(speech || phase === 'asking') && <p className="story-taunt">{speech || detour.line}</p>}
      </div>
      {phase === 'asking' && (
        <>
          <div className="story-meter" aria-hidden="true">
            <span ref={barRef} className="story-meter-fill is-time" />
          </div>
          <p className="story-phrase">
            {detour.pieces.map((text, i) => (
              <span key={i} className={i < said.length ? 'is-said' : i === said.length ? 'is-next' : ''}>
                {text}
              </span>
            ))}
          </p>
          <div className="story-tiles">
            {tiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                className={tile.text === detour.pieces[said.length] ? 'is-next' : ''}
                disabled={said.includes(tile.id)} 
                onClick={() => say(tile)}
              >
                {tile.text}
              </button>
            ))}
          </div>
        </>
      )}
      {phase === 'stopped' && <p>{detour.bought}</p>}
      {phase === 'won' && <p>{step.won}</p>}
      {(phase === 'ready' || phase === 'stopped' || phase === 'won') && (
        <button
          type="button"
          className="story-button main"
          onClick={() => {
            if (phase === 'won') return onWin();
            setAttempt(attempt + 1);
            drive();
          }}
        >
          {{ ready: 'Empezar', stopped: 'Volver al coche', won: 'Seguir' }[phase]}
        </button>
      )}
    </main>
  );
};
