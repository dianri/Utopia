import React, { useMemo, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, Purchase, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';
import { Confetti } from './Confetti';
import { Cargo, Shop } from './Shopping';

const DRIVE_SECONDS = 2.6;
const ANSWER_SECONDS = 10;
/** Tiempo que cuesta tocar un trozo que no toca. */
const MISTAKE_SECONDS = 1.2;
const CALM_SECONDS = 2.6;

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
  const [phase, setPhase] = useState<'ready' | 'driving' | 'asking' | 'shopping' | 'stopped' | 'won'>('ready');
  const [stage, setStage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [said, setSaid] = useState<number[]>([]);
  const [cargo, setCargo] = useState<Purchase[]>([]);
  const [isIgnored, setIsIgnored] = useState(false);
  const [speech, setSpeech] = useState('');
  const clock = useRef(0);
  const thrown = useRef(0);
  const untilEngine = useRef(0);
  const barRef = useRef<HTMLSpanElement>(null);
  const detour = step.detours[Math.min(stage, step.detours.length - 1)];
  // Otro reparto en cada intento
  const tiles = useMemo(() => shuffle(detour.pieces), [detour, attempt]);

  const drive = () => {
    clock.current = 0;
    setSaid([]);
    setPhase('driving');
  };

  const goShopping = () => {
    sounds.brakes();
    clock.current = 0;
    thrown.current = 0;
    setSpeech(detour.calm[0]);
    setPhase('shopping');
  };

  const goOn = () => {
    if (phase === 'won') return onWin();
    if (isIgnored) setStage(stage + 1);
    setIsIgnored(false);
    setAttempt(attempt + 1);
    drive();
  };

  useFrames(phase === 'driving' || phase === 'asking' || phase === 'shopping', (seconds) => {
    clock.current += seconds;
    untilEngine.current -= seconds;
    if (phase !== 'shopping' && untilEngine.current <= 0) {
      untilEngine.current = 0.13;
      sounds.engine();
    }
    if (phase === 'driving') {
      if (clock.current < DRIVE_SECONDS) return;
      if (isIgnored) return goShopping();
      clock.current = 0;
      setSpeech('');
      if (stage >= step.detours.length) {
        setPhase('won');
        soundEffects.playVictoryFanfare();
      } else setPhase('asking');
      return;
    }
    if (phase === 'shopping') {
      const total = detour.calm.length * CALM_SECONDS;
      setSpeech(detour.calm[Math.min(Math.floor(clock.current / CALM_SECONDS), detour.calm.length - 1)]);
      // Las compras salen repartidas y la última llega antes de arrancar
      if (thrown.current < detour.items.length && clock.current > ((thrown.current + 0.5) * total) / (detour.items.length + 1)) {
        const item = detour.items[thrown.current];
        thrown.current += 1;
        setCargo((loaded) => [...loaded, item]);
        sounds.thunk();
      }
      if (clock.current >= total) {
        setSpeech('');
        setPhase('stopped');
        sounds.till();
      }
      return;
    }
    const left = 1 - clock.current / ANSWER_SECONDS;
    if (barRef.current) barRef.current.style.width = `${Math.max(0, left) * 100}%`;
    if (left > 0) return;
    soundEffects.playDefeat();
    goShopping();
  });

  const say = ({ id, text }: { id: number; text: string }) => {
    if (text !== detour.pieces[said.length]) {
      clock.current += MISTAKE_SECONDS;
      sounds.wrong();
      return;
    }
    soundEffects.playTone(420 + said.length * 45, 0.1, 'triangle');
    const next = [...said, id];
    setSaid(next);
    if (next.length < detour.pieces.length) return;
    setSpeech(detour.shout);
    if (detour.stopsAnyway) setIsIgnored(true);
    else setStage(stage + 1);
    drive();
  };

  const isParked = phase === 'shopping' || phase === 'stopped';
  const progress = (stage + (phase === 'won' ? 1 : 0)) / (step.detours.length + 1);
  const isMoving = phase === 'driving' || phase === 'asking';
  return (
    <main className="story-panel">
      {phase === 'won' && <Confetti />}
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
        {isParked && <Shop name={step.shop} />}
        <div className="story-ride-car">
          <div className="story-ride-people">
            <div>{me}</div>
            {phase !== 'shopping' && <CastFigure member={driver} bust />}
          </div>
          <svg viewBox="0 0 240 120" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
            <Cargo items={cargo} />
            <path fill="none" d="M52 44L72 4H166L190 44M120 4V44" />
            <path fill="#c8432b" d="M8 44H214Q234 48 234 76V96H8Z" />
            <path fill="#ffe28a" d="M222 56H234V70H224Z" />
            <circle cx="58" cy="96" r="19" fill="#3a3140" />
            <circle cx="184" cy="96" r="19" fill="#3a3140" />
          </svg>
        </div>
        {phase === 'shopping' && (
          <div className="story-shopper">
            <CastFigure member={driver} />
          </div>
        )}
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
        <button type="button" className="story-button main" onClick={goOn}>
          {{ ready: 'Empezar', stopped: 'En marcha', won: 'Seguir' }[phase]}
        </button>
      )}
    </main>
  );
};
