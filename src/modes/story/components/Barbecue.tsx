import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { MOST_BURNT, newGrill, passGrillTime, stageOf, TO_SERVE, touchPiece } from '../services/grill';
import type { Meat, Stage } from '../services/grill';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const SHAPES: Record<Meat, React.ReactNode> = {
  chorizo: (
    <>
      <path fill="none" d="M9 42L3 34M91 42L97 34" />
      <path className="story-meat" d="M10 40Q50 62 90 40Q100 50 92 64Q50 92 8 64Q0 50 10 40Z" />
    </>
  ),
  morcilla: (
    <>
      <path fill="none" d="M22 22L16 12M78 22L84 12" />
      <path className="story-meat" d="M14 26Q26 14 34 30Q36 62 50 62Q64 62 66 30Q74 14 86 26Q90 88 50 90Q10 88 14 26Z" />
    </>
  ),
  chop: (
    <>
      <path fill="#fff6e0" d="M56 40L82 12Q94 4 96 16Q98 24 88 26L68 52Z" />
      <path className="story-meat" d="M14 60Q10 32 42 30Q72 30 76 56Q78 88 46 90Q18 90 14 60Z" />
      <path fill="none" strokeOpacity=".5" d="M30 56Q42 46 56 56" />
    </>
  ),
};
const HINTS: Record<Stage, string> = { raw: '', done: '¡Ya!', smoking: '¡Corre!', burnt: 'Carbón' };

interface BarbecueProps {
  step: StepOf<'grill'>;
  guests: CastMember[];
  onWin: (isGreat: boolean) => void;
}

/** Barbacoa: se toca cada pieza en su punto, una vez para darle la vuelta y otra para servirla. */
export const Barbecue: React.FC<BarbecueProps> = ({ step, guests, onWin }) => {
  const slow = usePower('merchant') ? 1.25 : 1;
  const mostBurnt = MOST_BURNT + (usePower('captive') ? 1 : 0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [, repaint] = useState('');
  const grill = useRef(newGrill());
  const untilSizzle = useRef(0);
  const { slots, served, burnt } = grill.current;

  useFrames(phase === 'playing', (seconds) => {
    const state = grill.current;
    if (passGrillTime(state, seconds, slow) > 0) {
      setVerdict(step.burnt[state.burnt % step.burnt.length]);
      sounds.puff();
      soundEffects.vibrate(80);
    }
    if ((untilSizzle.current -= seconds) <= 0) {
      untilSizzle.current = 0.5;
      sounds.sizzle();
    }
    // Solo se repinta cuando algo cambia de aspecto
    repaint(state.slots.map((piece) => (piece ? `${piece.id}${stageOf(piece)}${piece.isTurned}` : '')).join());
    if (state.burnt >= mostBurnt) {
      setPhase('lost');
      soundEffects.playDefeat();
    }
  });

  const touch = (slot: number) => {
    if (phase !== 'playing') return;
    const state = grill.current;
    const result = touchPiece(state, slot);
    if (!result) return;
    if (result === 'raw') {
      setVerdict(step.raw);
      sounds.wrong();
    } else if (result === 'turned') {
      setVerdict('¡Vuelta! Ahora, el otro lado.');
      sounds.toss();
    } else {
      setVerdict(step.asks[state.served % step.asks.length]);
      sounds.right();
    }
    repaint(`${slot}${state.count}${state.served}${result}`);
    if (state.served >= TO_SERVE) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  };

  const start = () => {
    grill.current = newGrill();
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase }}
      verdict={verdict || 'Toca la carne cuando ponga «¡Ya!»'}
      score={`Servidas: ${served} de ${TO_SERVE} · Quemadas: ${burnt} de ${mostBurnt}`}
      onStart={start}
      onWin={() => onWin(burnt <= 1)}
    >
      <div className="story-board story-barbecue">
        <div className="story-guests">
          {guests.map((member, i) => (
            <CastFigure key={i} member={member} />
          ))}
        </div>
        <div className="story-grill">
          {slots.map((piece, i) => {
            const stage = piece && stageOf(piece);
            return (
              <button
                key={i}
                type="button"
                aria-label={piece ? `Carne ${i + 1}: ${HINTS[stage!] || 'cruda'}` : `Hueco ${i + 1}`}
                className={piece ? `is-${stage}` : ''}
                onPointerDown={() => touch(i)}
                onClick={(event) => event.detail === 0 && touch(i)}
              >
                {piece && (
                  <>
                    <svg key={`${piece.id}${piece.isTurned}`} viewBox="-4 0 108 100" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
                      {SHAPES[piece.meat]}
                      {piece.isTurned && <path className="story-sear" fill="none" d="M30 48L38 74M48 50L54 78M66 48L70 70" />}
                    </svg>
                    {HINTS[stage!] && <b>{HINTS[stage!]}</b>}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </Contest>
  );
};
