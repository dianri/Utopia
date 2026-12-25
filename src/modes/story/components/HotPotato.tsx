import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { FLIGHT, isPotatoWon, LIVES, ME, newHotPotato, passBalloon, passPotatoTime } from '../services/hotPotato';
import { sounds } from '../services/sounds';
import { Arena, moveTo } from './Arena';
import { BalloonShape } from './BalloonShape';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const HEIGHT = 400;
const MY_PLACE: Point = [180, 336];
const BUSY = ['Comiendo', 'Con el móvil', 'Bostezando', 'Atándose', 'Bailando'];

/** En corro, de izquierda a derecha, con quien juega abajo. */
const placeOf = (i: number, total: number): Point => {
  const angle = Math.PI * (1.08 - (1.16 * i) / (total - 1));
  return [180 + Math.cos(angle) * 132, 226 - Math.sin(angle) * 128];
};

interface HotPotatoProps {
  step: StepOf<'potato'>;
  ring: CastMember[];
  me: React.ReactNode;
  onWin: () => void;
}

/** Patata caliente: se le da el globo a quien tenga las manos libres, antes de que reviente. */
export const HotPotato: React.FC<HotPotatoProps> = ({ step, ring, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const newGame = () => newHotPotato(step.ring.map((who) => step.cheats.includes(who)));
  const game = useRef(newGame());
  const [friends, setFriends] = useState(game.current.friends.map((friend) => ({ ...friend })));
  const [holder, setHolder] = useState<number | null>(null);
  const [verdict, setVerdict] = useState('');
  const balloon = useRef<HTMLDivElement>(null);
  const pops = useRef(0);
  const spot = (who: number) => (who === ME ? MY_PLACE : placeOf(who, ring.length));

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    const burst = passPotatoTime(state, seconds);
    const [from, to] = [spot(state.from), spot(state.holder)];
    const t = 1 - Math.max(0, state.flight) / FLIGHT;
    const swelling = 0.42 + state.air * 0.75;
    const shake = state.air > 0.65 ? (Math.random() - 0.5) * 10 * state.air : 0;
    moveTo(
      balloon.current,
      [from[0] + (to[0] - from[0]) * t + shake, from[1] + (to[1] - from[1]) * t - 34 - Math.sin(t * Math.PI) * 40],
      `scale(${swelling})`
    );
    const landed = state.flight > 0 ? null : state.holder;
    if (landed !== holder) setHolder(landed);
    if (state.friends.some(({ isReady, isOut }, i) => isReady !== friends[i].isReady || isOut !== friends[i].isOut)) {
      setFriends(state.friends.map((friend) => ({ ...friend })));
    }
    if (burst === null) return;
    sounds.pop();
    soundEffects.vibrate(120);
    const says = burst === ME ? step.soaked : step.popped;
    setVerdict(says[pops.current++ % says.length]);
    if (state.lives === 0) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isPotatoWon(state)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    game.current = newGame();
    setFriends(game.current.friends.map((friend) => ({ ...friend })));
    setHolder(null);
    setVerdict('');
    setPhase('playing');
  };

  const pass = (to: number) => {
    const result = phase === 'playing' ? passBalloon(game.current, to) : null;
    if (result === 'passed') {
      setVerdict('');
      sounds.toss();
    } else if (result === 'busy') {
      setVerdict('¡No puede cogerlo! Y el globo sigue creciendo');
      sounds.wrong();
    }
  };

  const isMine = holder === ME && phase === 'playing';
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={isMine ? verdict || '¡Lo tienes tú! Dáselo a quien diga «¡Aquí!»' : verdict || 'Atención, que vuelve…'}
      score={`Vidas: ${game.current.lives} de ${LIVES}`}
      onStart={start}
    >
      <Arena height={HEIGHT} className={`story-ring ${isMine ? 'is-mine' : ''}`}>
        {ring.map((member, i) => {
          const [x, y] = spot(i);
          const { isOut, isReady } = friends[i];
          return (
            <button
              key={i}
              type="button"
              aria-label={`Dárselo a ${member.name}`}
              className={`story-friend ${isOut ? 'is-out' : isReady ? 'is-ready' : ''}`}
              style={{ left: `${(x / 360) * 100}%`, top: `${(y / HEIGHT) * 100}%` }}
              disabled={isOut}
              onPointerDown={() => pass(i)}
              // Con el teclado no hay toque
              onClick={(event) => event.detail === 0 && pass(i)}
            >
              <CastFigure member={member} />
              <span>{isOut ? 'Fuera' : isReady ? '¡Aquí!' : BUSY[i % BUSY.length]}</span>
            </button>
          );
        })}
        <div className="story-friend is-me" style={{ left: '50%', top: `${(MY_PLACE[1] / HEIGHT) * 100}%` }}>
          {me}
        </div>
        <div ref={balloon} className="story-hot-balloon" hidden={phase !== 'playing'}>
          <svg viewBox="-16 -16 112 156" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round" aria-hidden="true">
            <BalloonShape color="#d9482b" pattern="plain" />
          </svg>
        </div>
      </Arena>
    </Contest>
  );
};
