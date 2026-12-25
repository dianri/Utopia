import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { AntennaPart, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { AntennaBuilder } from './AntennaBuilder';
import { Rig } from './AntennaParts';
import { Confetti } from './Confetti';

/** Puntos de conexión por segundo con la señal perfecta; hacen falta 100 por zona. */
const RATE = 34;
/** Grados de error con los que ya no llega nada. */
const SPREAD = 28;
/** Señal mínima para que la conexión avance. */
const GOOD_SIGNAL = 0.6;
const ALL_PARTS: AntennaPart[] = ['mast', 'dish', 'cable', 'router'];
const BARS = [0.15, 0.35, GOOD_SIGNAL, 0.8, 0.92];
const newTarget = (previous: number) => {
  const next = 20 + Math.random() * 140;
  return Math.abs(next - previous) < 40 ? (next + 70) % 140 + 20 : next;
};

/** Antena casera: primero se monta y luego se gira con el dedo hasta tener señal en cada zona. */
export const Antenna: React.FC<{ step: StepOf<'antenna'>; onWin: () => void }> = ({ step, onWin }) => {
  const [phase, setPhase] = useState<'building' | 'ready' | 'playing' | 'won'>('building');
  const [zone, setZone] = useState(0);
  const [angle, setAngle] = useState(90);
  const [level, setLevel] = useState(0);
  const barRef = useRef<HTMLSpanElement>(null);
  const game = useRef({ target: newTarget(90), progress: 0, clock: 0, untilNoise: 0, isHolding: false });

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    state.clock += seconds;

    // El viento mueve un poco el punto bueno: no basta con dejarla quieta
    const target = state.target + Math.sin(state.clock * 0.9) * 9;
    const signal = state.isHolding ? Math.max(0, 1 - Math.abs(angle - target) / SPREAD) : 0;
    const next = BARS.filter((bar) => signal >= bar).length;
    if (next > level) sounds.signal(next);
    setLevel(next);
    state.untilNoise -= seconds;
    if (state.isHolding && state.untilNoise <= 0) {
      state.untilNoise = 0.12;
      sounds.radio(signal);
    }
    if (signal >= GOOD_SIGNAL) state.progress += RATE * signal * seconds;
    if (barRef.current) barRef.current.style.width = `${Math.min(100, state.progress)}%`;
    if (state.progress < 100) return;

    state.progress = 0;
    state.target = newTarget(state.target);
    soundEffects.playCrateLoot();
    setZone(zone + 1);
    if (zone + 1 >= step.zones.length) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const hold = (isHolding: boolean) => {
    game.current.isHolding = isHolding;
  };

  if (phase === 'building') return <AntennaBuilder build={step.build} onDone={() => setPhase('ready')} />;
  return (
    <main className="story-panel">
      {phase === 'won' && <Confetti />}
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
        <g transform="translate(196 120) scale(0.55)">
          <Rig parts={ALL_PARTS} tilt={angle - 90} isOn={level >= 3 || phase === 'won'}>
            {level > 0 && (
              <g fill="none" stroke="#8ff0b0" strokeWidth="7">
                {[0, 1, 2].slice(0, Math.ceil(level / 2)).map((n) => (
                  <path key={n} d={`M${-20 - n * 14} ${-140 - n * 17}Q0 ${-164 - n * 22} ${20 + n * 14} ${-140 - n * 17}`} />
                ))}
              </g>
            )}
          </Rig>
        </g>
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
          <p role="status" className="story-verdict">
            {level >= 3 ? '¡Hay señal! Aguanta ahí' : 'Mueve el dedo hasta tener señal'}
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
