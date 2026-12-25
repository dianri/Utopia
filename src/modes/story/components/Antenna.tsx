import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { StepOf } from '../services/chapter';

/** Puntos de conexión por segundo con la señal perfecta; hacen falta 100 por zona. */
const RATE = 34;
/** Lo que se pierde si te ven. */
const PENALTY = 45;
/** Grados de error con los que ya no llega nada. */
const SPREAD = 28;
/** Señal mínima para que la conexión avance. */
const GOOD_SIGNAL = 0.6;
const WARNING_SECONDS = 1.3;
const LOOKING_SECONDS = 1.8;
/** Tiempo para levantar el dedo cuando empiezan a mirar. */
const GRACE_SECONDS = 0.35;

type Guard = 'away' | 'warning' | 'looking';

const BARS = [0.15, 0.35, GOOD_SIGNAL, 0.8, 0.92];
const newTarget = (previous: number) => {
  const next = 20 + Math.random() * 140;
  return Math.abs(next - previous) < 40 ? (next + 70) % 140 + 20 : next;
};

/** Antena clandestina: se gira con el dedo hasta tener señal, y se suelta cuando pasa la patrulla. */
export const Antenna: React.FC<{ step: StepOf<'antenna'>; onWin: () => void }> = ({ step, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won'>('ready');
  const [zone, setZone] = useState(0);
  const [guard, setGuard] = useState<Guard>('away');
  const [angle, setAngle] = useState(90);
  const [level, setLevel] = useState(0);
  const [notice, setNotice] = useState('');
  const barRef = useRef<HTMLSpanElement>(null);
  const game = useRef({ target: newTarget(90), progress: 0, clock: 0, guardClock: 0, nextVisit: 5, isHolding: false, timesCaught: 0 });

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    state.clock += seconds;
    state.guardClock += seconds;

    if (guard === 'away' && state.guardClock >= state.nextVisit) {
      state.guardClock = 0;
      setGuard('warning');
      soundEffects.playTone(300, 0.2, 'square');
    } else if (guard === 'warning' && state.guardClock >= WARNING_SECONDS) {
      state.guardClock = 0;
      setGuard('looking');
    } else if (guard === 'looking') {
      if (state.isHolding && state.guardClock > GRACE_SECONDS) {
        state.isHolding = false;
        state.progress = Math.max(0, state.progress - PENALTY);
        setNotice(step.caught[state.timesCaught++ % step.caught.length]);
        soundEffects.playAlarm();
      }
      if (state.guardClock >= LOOKING_SECONDS) {
        state.guardClock = 0;
        state.nextVisit = 3.5 + Math.random() * 3;
        setGuard('away');
      }
    }

    // El viento mueve un poco el punto bueno: no basta con dejarla quieta
    const target = state.target + Math.sin(state.clock * 0.9) * 9;
    const signal = state.isHolding ? Math.max(0, 1 - Math.abs(angle - target) / SPREAD) : 0;
    setLevel(BARS.filter((bar) => signal >= bar).length);
    if (signal >= GOOD_SIGNAL) state.progress += RATE * signal * seconds;
    if (barRef.current) barRef.current.style.width = `${Math.min(100, state.progress)}%`;
    if (state.progress < 100) return;

    state.progress = 0;
    state.target = newTarget(state.target);
    soundEffects.playCrateLoot();
    setNotice('');
    setZone(zone + 1);
    if (zone + 1 >= step.zones.length) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const hold = (isHolding: boolean) => {
    game.current.isHolding = isHolding;
    if (isHolding) setNotice('');
  };
  const status =
    guard === 'warning' ? step.warning
    : guard === 'looking' ? step.looking
    : notice || (level >= 3 ? '¡Hay señal! Aguanta ahí' : 'Mueve el dedo hasta tener señal');

  return (
    <main className="story-panel">
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      <svg viewBox="0 0 360 240" className="story-board" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
        <path fill="#28204f" stroke="none" d="M0 0H360V240H0Z" />
        <g fill="#fff3c4" stroke="none">
          {[[30, 30], [86, 58], [140, 22], [212, 40], [300, 26], [336, 70], [54, 92]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="2" />
          ))}
          {/* Las ventanas del pueblo se encienden con cada zona conectada */}
          {step.zones.map((name, i) => (
            <g key={name} fill={i < zone ? '#ffe28a' : '#4a4470'}>
              {[0, 1, 2, 3, 4].map((n) => (
                <rect key={n} x={14 + i * 118 + n * 19} y={206 - (n % 2) * 11} width="11" height="11" />
              ))}
            </g>
          ))}
        </g>
        <path fill="#5d4a63" d="M40 190Q120 120 180 116Q250 122 322 190Z" />
        <path fill="#8a7180" d="M112 134V96H124V104H134V92H146V122Z" />
        <g transform={`translate(196 118) rotate(${angle - 90})`}>
          <path fill="none" stroke="#e9e4f5" strokeWidth="6" d="M0 0V-62" />
          <path fill="none" stroke="#e9e4f5" d="M-26 -62H26M-20 -50H20M-14 -38H14" />
          {level > 0 && (
            <g fill="none" stroke="#8ff0b0">
              {[0, 1, 2].slice(0, Math.ceil(level / 2)).map((n) => (
                <path key={n} d={`M${-12 - n * 9} ${-76 - n * 11}Q0 ${-92 - n * 14} ${12 + n * 9} ${-76 - n * 11}`} />
              ))}
            </g>
          )}
        </g>
        {guard !== 'away' && (
          <path fill="#ffe28a" stroke="none" opacity={guard === 'looking' ? 0.6 : 0.2} d={guard === 'looking' ? 'M0 214L236 40L250 130Z' : 'M0 214L80 130L110 176Z'} />
        )}
      </svg>
      {phase === 'playing' && (
        <>
          <p>
            Conectando <strong>{step.zones[zone]}</strong> ({zone + 1} de {step.zones.length})
          </p>
          <div className="story-meter" aria-hidden="true">
            <span ref={barRef} className="story-meter-fill" />
          </div>
          <div className="story-signal" role="img" aria-label={`Señal ${level} de ${BARS.length}`}>
            {BARS.map((bar, i) => (
              <span key={bar} className={i < level ? 'is-on' : ''} style={{ height: 12 + i * 7 }} />
            ))}
          </div>
          <p role="status" className={`story-verdict ${guard === 'away' ? '' : 'is-alert'}`}>
            {status}
          </p>
          <input
            type="range"
            min="0"
            max="180"
            value={angle}
            aria-label="Girar la antena"
            className="story-dial"
            onChange={(event) => setAngle(Number(event.target.value))}
            onPointerDown={() => hold(true)}
            onPointerUp={() => hold(false)}
            onPointerCancel={() => hold(false)}
            onKeyDown={() => hold(true)}
            onKeyUp={() => hold(false)}
          />
        </>
      )}
      {phase !== 'playing' && (
        <button type="button" className="story-button main" onClick={() => (phase === 'won' ? onWin() : setPhase('playing'))}>
          {phase === 'won' ? 'Seguir' : 'Empezar'}
        </button>
      )}
    </main>
  );
};
