import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { isDawn, MOST_SCARES, newHideout, NIGHT, passHideoutTime, stroke } from '../services/hideout';
import { sounds } from '../services/sounds';
import { Arena } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const HEIGHT = 350;
/** Desde estos nervios se avisa de que va a ladrar. */
const EDGY = 0.65;

interface HideoutProps {
  step: StepOf<'hideout'>;
  monster: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

const Dog: React.FC = () => (
  <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4.5" strokeLinejoin="round" strokeLinecap="round">
    <path className="story-dog-tail" fill="none" stroke="#2b1b2f" strokeWidth="13" d="M18 76Q4 66 8 50" />
    <path className="story-dog-tail" fill="none" stroke="#d9a273" strokeWidth="6" d="M18 76Q4 66 8 50" />
    <path fill="#d9a273" d="M18 96Q10 62 40 58H62Q80 66 78 96Z" />
    <path fill="#fff1d6" d="M46 96Q42 74 58 70Q72 76 68 96Z" />
    <path fill="#d9a273" d="M30 40Q30 14 56 14Q84 14 84 42Q82 66 56 66Q32 64 30 40Z" />
    <path fill="#8a5a34" d="M34 22Q16 18 18 42Q22 54 34 44ZM78 22Q96 18 94 42Q90 54 80 44Z" />
    <path fill="#fff1d6" strokeWidth="3" d="M40 50Q42 38 57 40Q72 38 74 50Q72 65 57 65Q42 65 40 50Z" />
    <circle cx="46" cy="34" r="4" fill="#2b1b2f" stroke="none" />
    <circle cx="68" cy="34" r="4" fill="#2b1b2f" stroke="none" />
    <path fill="#2b1b2f" stroke="none" d="M50 43H64L57 51Z" />
    <path fill="none" strokeWidth="2.5" d="M57 51V56M50 57Q57 62 64 57" />
  </svg>
);

/** En un agujero con un perro: se levanta la bengala si viene el monstruo y se acaricia al perro para que no ladre. */
export const Hideout: React.FC<HideoutProps> = ({ step, monster, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [scares, setScares] = useState(0);
  const [strokes, setStrokes] = useState(0);
  const [isLit, setIsLit] = useState(false);
  const [isEdgy, setIsEdgy] = useState(false);
  const state = useRef(newHideout());
  const beast = useRef<HTMLDivElement>(null);
  const flare = useRef<HTMLSpanElement>(null);
  const nerves = useRef<HTMLSpanElement>(null);
  const night = useRef<HTMLSpanElement>(null);
  const untilSpark = useRef(0);

  const isBurning = isLit && phase === 'playing' && state.current.fuel > 0;

  useFrames(phase === 'playing', (seconds) => {
    const hide = state.current;
    const event = passHideoutTime(hide, isLit, seconds);
    // De lejos, pequeño y al fondo; de cerca, enorme y asomado al agujero
    const near = 1 - hide.gap;
    if (beast.current) beast.current.style.transform = `translate(${Math.sin(hide.clock * 1.3) * hide.gap * 26}cqw, ${near * 9}cqw) scale(${0.35 + near * 0.95})`;
    if (flare.current) flare.current.style.width = `${hide.fuel * 100}%`;
    if (nerves.current) nerves.current.style.width = `${Math.min(1, hide.nerves) * 100}%`;
    if (night.current) night.current.style.width = `${(hide.clock / NIGHT) * 100}%`;
    if (hide.nerves > EDGY !== isEdgy) setIsEdgy(!isEdgy);
    if (isBurning && (untilSpark.current -= seconds) <= 0) {
      untilSpark.current = 0.22;
      sounds.fizz();
    }
    if (event === 'scare') {
      setScares(hide.scares);
      setVerdict(step.scared[(hide.scares - 1) % step.scared.length]);
      sounds.boo();
      soundEffects.vibrate(140);
    } else if (event === 'bark') {
      setVerdict(step.bark);
      sounds.bark();
      soundEffects.vibrate(60);
    } else if (event === 'burnt') {
      setVerdict(step.burnt);
      sounds.wrong();
    }
    if (hide.scares >= MOST_SCARES) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isDawn(hide)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    state.current = newHideout();
    setIsLit(false);
    setIsEdgy(false);
    setScares(0);
    setVerdict('');
    setPhase('playing');
  };
  const pet = () => {
    if (phase !== 'playing') return;
    stroke(state.current);
    setStrokes(strokes + 1);
    sounds.tap();
  };
  const lower = () => setIsLit(false);

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Levanta la bengala cuando se acerque y calma al perro'}
      score={`Sustos: ${scares} de ${MOST_SCARES}`}
      onStart={start}
      controls={
        <>
          <div className="story-meter">
            <span ref={night} className="story-meter-fill" />
            <small>Aguanta hasta que se vaya</small>
          </div>
          <div className="story-row story-pads">
            <button
              type="button"
              className="story-button main"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setIsLit(true);
              }}
              onPointerUp={lower}
              onPointerCancel={lower}
              onContextMenu={(event) => event.preventDefault()}
            >
              Bengala
              <span className="story-gauge">
                <i ref={flare} />
              </span>
            </button>
            <button type="button" className={`story-button ${isEdgy ? 'is-edgy' : ''}`} onPointerDown={pet} onClick={(event) => event.detail === 0 && pet()}>
              Acariciar
              <span className="story-gauge is-bad">
                <i ref={nerves} />
              </span>
            </button>
          </div>
        </>
      }
    >
      <Arena height={HEIGHT} className={`story-hole ${isBurning ? 'is-lit' : ''}`}>
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true">
          <g fill="#fff6e0">
            {[[34, 30], [92, 58], [150, 20], [232, 44], [296, 24], [336, 70]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="2" />
            ))}
          </g>
          <path fill="#3d4a33" d="M0 150Q180 118 360 150V350H0Z" />
        </svg>
        <div ref={beast} className="story-prowler">
          <CastFigure member={monster} />
        </div>
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#5a4a3a" d="M-6 196Q40 170 92 192Q180 214 268 192Q320 170 366 196V356H-6Z" />
          <path fill="#2b2028" d="M34 226Q180 196 326 226Q336 300 300 356H60Q24 300 34 226Z" />
          <path fill="#6f8f45" d="M-6 250Q-4 176 26 172Q20 206 44 190Q38 222 68 208Q56 236 84 236Q52 250 40 300H-6ZM366 250Q364 176 334 172Q340 206 316 190Q322 222 292 208Q304 236 276 236Q308 250 320 300H366Z" />
          {isBurning && (
            <g className="story-sparks">
              <circle cx="122" cy="196" r="58" fill="#ffe28a" fillOpacity=".35" stroke="none" />
              <path fill="#ffe28a" strokeWidth="3" d="M122 160L130 184L154 178L138 196L156 212L132 208L124 232L114 210L90 216L106 198L88 180L112 184Z" />
            </g>
          )}
          <path stroke="#8d8f98" strokeWidth="6" strokeLinecap="round" d={isBurning ? 'M122 200L136 250' : 'M128 268L142 298'} />
        </svg>
        <div className="story-hidden">{me}</div>
        <button type="button" aria-label="Acariciar al perro" className={`story-dog ${isEdgy ? 'is-edgy' : ''}`} onPointerDown={pet}>
          <Dog />
          {strokes > 0 && phase === 'playing' && <b key={strokes}>♥</b>}
        </button>
      </Arena>
    </Contest>
  );
};
