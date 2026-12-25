import React, { useEffect, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import type { CastMember, StepOf } from '../services/chapter';
import { CastFigure } from './Character';

/** Lo que tarda la marca en ir y volver, en segundos. */
const SWING = 1.7;
/** Zona buena de la barra, de 0 a 1. */
const ZONE = [0.36, 0.64];
/** Entre un tirón y el siguiente: aporrear la pantalla no sirve. */
const REST = 0.32;
const GAIN = 17;
const SLIP = 9;
/** Lo que gana el rival por segundo. */
const DRAG = 5;

interface TugOfWarProps {
  step: StepOf<'tug'>;
  rival: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Tirar de la cuerda: hay que tocar cuando la marca pasa por la zona verde. */
export const TugOfWar: React.FC<TugOfWarProps> = ({ step, rival, me, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const [taunt, setTaunt] = useState(0);
  const [verdict, setVerdict] = useState('');
  const ropeRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  /** `pull` va de −100 (pierdes) a 100 (ganas). */
  const game = useRef({ pull: 0, clock: 0, lastTug: -1 });

  const mark = () => {
    const turn = (game.current.clock / SWING) % 1;
    return turn < 0.5 ? turn * 2 : 2 - turn * 2;
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    game.current = { pull: 0, clock: 0, lastTug: -1 };
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const state = game.current;
      const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      state.clock += seconds;
      state.pull -= DRAG * seconds;
      if (ropeRef.current) ropeRef.current.style.transform = `translateX(${-state.pull * 0.13}%)`;
      if (markRef.current) markRef.current.style.left = `${mark() * 100}%`;
      if (Math.abs(state.pull) >= 100) {
        setPhase(state.pull > 0 ? 'won' : 'lost');
        if (state.pull > 0) soundEffects.playVictoryFanfare();
        else soundEffects.playDefeat();
        return;
      }
      frame = requestAnimationFrame(tick);
    });
    const tauntId = window.setInterval(() => setTaunt((prev) => prev + 1), 3500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(tauntId);
    };
  }, [phase]);

  const tug = () => {
    const state = game.current;
    if (state.clock - state.lastTug < REST) return;
    state.lastTug = state.clock;
    const position = mark();
    const isGood = position >= ZONE[0] && position <= ZONE[1];
    state.pull += isGood ? GAIN : -SLIP;
    setVerdict(isGood ? '¡Buen tirón!' : 'Se te escapa…');
    soundEffects.playTone(isGood ? 520 : 170, 0.12, 'triangle');
    soundEffects.vibrate(isGood ? 40 : 15);
  };

  const says = phase === 'lost' ? step.lost : phase === 'playing' ? step.taunts[taunt % step.taunts.length] : '';
  return (
    <main className="story-panel">
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      <div className="story-tug">
        {says && (
          <p className="story-taunt" role="status">
            {says}
          </p>
        )}
        <div ref={ropeRef} className="story-rope">
          <span className="story-rope-line" />
          <span className="story-rope-flag" />
          <div>{me}</div>
          <div>
            <CastFigure member={rival} />
          </div>
        </div>
        <span className="story-tug-centre" />
      </div>
      {phase === 'playing' && (
        <>
          <div className="story-meter" aria-hidden="true">
            <span className="story-meter-zone" style={{ left: `${ZONE[0] * 100}%`, width: `${(ZONE[1] - ZONE[0]) * 100}%` }} />
            <span ref={markRef} className="story-meter-mark" />
          </div>
          <p className="story-verdict">{verdict || 'Toca cuando la marca esté en lo verde'}</p>
          <button type="button" className="story-button main story-tug-button" onPointerDown={tug} onKeyDown={(event) => event.key === 'Enter' && !event.repeat && tug()}>
            ¡Tira!
          </button>
        </>
      )}
      {phase === 'won' && <h2>¡Has ganado!</h2>}
      {phase !== 'playing' && (
        <button type="button" className="story-button main" onClick={() => (phase === 'won' ? onWin() : setPhase('playing'))}>
          {{ ready: 'Empezar', won: 'Seguir', lost: 'Otra vez' }[phase]}
        </button>
      )}
    </main>
  );
};
