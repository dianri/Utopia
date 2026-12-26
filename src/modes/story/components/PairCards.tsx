import React, { useEffect, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { cover, FEW_MISSES, isAllPaired, isSwapDue, MOST_MISSES, newPairs, turnUp } from '../services/pairs';
import type { Pairs } from '../services/pairs';
import { sounds } from '../services/sounds';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';
import { Picture } from './Picture';

const COLUMNS = 4;
/** Milisegundos que se ven dos que no son pareja, y todas al empezar con el poder del detective. */
const LOOK = 900;
const PEEK = 1800;

interface PairCardsProps {
  step: StepOf<'pairs'>;
  foe: CastMember;
  onWin: (isGreat: boolean) => void;
}

/** Parejas de dibujos. Cada pareja devuelve un recuerdo, y el rival cambia cartas de sitio. */
export const PairCards: React.FC<PairCardsProps> = ({ step, foe, onWin }) => {
  const mostMisses = MOST_MISSES + (usePower('mage') ? 4 : 0);
  const canPeek = usePower('detective');
  const [phase, setPhase] = useState<Phase>('ready');
  const [pairs, setPairs] = useState<Pairs>(() => newPairs(step.pictures.length));
  const [verdict, setVerdict] = useState('');
  const [isPeeking, setIsPeeking] = useState(false);
  const isWaiting = pairs.open.length === 2;

  useEffect(() => {
    if (!isWaiting || phase !== 'playing') return;
    const timer = setTimeout(() => {
      if (isSwapDue(pairs)) {
        setVerdict(step.swaps[pairs.misses % step.swaps.length]);
        sounds.toss();
      }
      setPairs(cover(pairs));
    }, LOOK);
    return () => clearTimeout(timer);
  }, [isWaiting, pairs, phase, step.swaps]);
  useEffect(() => {
    if (!isPeeking) return;
    const timer = setTimeout(() => setIsPeeking(false), PEEK);
    return () => clearTimeout(timer);
  }, [isPeeking]);

  const touch = (id: number) => {
    if (phase !== 'playing' || isPeeking) return;
    const [next, result] = turnUp(pairs, id);
    if (!result) return;
    setPairs(next);
    if (result === 'first') return sounds.card();
    if (result === 'pair') {
      setVerdict(step.pictures[pairs.cards.find((card) => card.id === id)!.picture].text);
      sounds.sparkle();
      if (!isAllPaired(next)) return;
      setPhase('won');
      soundEffects.playVictoryFanfare();
      return;
    }
    sounds.wrong();
    if (next.misses < mostMisses) return;
    setPhase('lost');
    soundEffects.playDefeat();
  };

  const start = () => {
    setPairs(newPairs(step.pictures.length));
    setVerdict('');
    setIsPeeking(canPeek);
    setPhase('playing');
  };

  const rows = Math.ceil(pairs.cards.length / COLUMNS);
  // Siempre en el mismo orden, para que al cambiar de sitio se vean moverse
  const byId = pairs.cards.map((card, place) => ({ ...card, place })).sort((a, b) => a.id - b.id);
  return (
    <Contest
      {...{ step, phase }}
      verdict={verdict || 'Busca las parejas'}
      score={`Fallos: ${pairs.misses} de ${mostMisses}`}
      onStart={start}
      onWin={() => onWin(pairs.misses <= FEW_MISSES)}
    >
      <div className="story-board story-cards" style={{ '--rows': rows } as React.CSSProperties}>
        {byId.map(({ id, picture, isFound, place }) => {
          const isUp = isFound || isPeeking || pairs.open.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-label={isUp ? step.pictures[picture].text : `Carta ${place + 1}`}
              className={`${isUp ? 'is-up' : ''} ${isFound ? 'is-found' : ''}`}
              style={{ left: `${(place % COLUMNS) * (100 / COLUMNS)}%`, top: `${Math.floor(place / COLUMNS) * (100 / rows)}%` }}
              onClick={() => touch(id)}
            >
              <span>{isUp ? <Picture kind={step.pictures[picture].kind} /> : <CastFigure member={foe} bust />}</span>
            </button>
          );
        })}
      </div>
    </Contest>
  );
};
