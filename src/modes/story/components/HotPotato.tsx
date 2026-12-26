import React, { useReducer, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { FLIGHT, isPotatoWon, LIVES, ME, MOST_DIGITS, newHotPotato, passPotatoTime, sayNumber } from '../services/hotPotato';
import type { Answer, HotPotato as Game } from '../services/hotPotato';
import { sounds } from '../services/sounds';
import { Arena, moveTo } from './Arena';
import { BalloonShape } from './BalloonShape';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';
import { NumberPad } from './NumberPad';

const SHOUTS: Record<Answer, string> = { more: '▲ ¡MÁS!', less: '▼ ¡MENOS!', right: '¡ESO ES!' };
const HEIGHT = 244;
const MY_PLACE: Point = [180, 197];

/** En corro, de izquierda a derecha, con quien juega abajo. */
const placeOf = (i: number, total: number): Point => {
  const angle = Math.PI * (1.04 - (1.08 * i) / (total - 1));
  return [180 + Math.cos(angle) * 140, 126 - Math.sin(angle) * 62];
};

/** Lo que ya se sabe del número, para no tener que recordarlo. */
function hint({ low, high }: Game): string {
  const known = [low !== null && `más de ${low}`, high !== null && `menos de ${high}`].filter(Boolean).join(' y ');
  return `Es ${known}`;
}

interface HotPotatoProps {
  step: StepOf<'potato'>;
  ring: CastMember[];
  me: React.ReactNode;
  onWin: () => void;
}

/** Patata caliente: el globo se suelta acertando un número, con «más» y «menos» como pistas, antes de que reviente. */
export const HotPotato: React.FC<HotPotatoProps> = ({ step, ring, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const allLives = LIVES + (usePower('jester') ? 1 : 0);
  const hasHints = usePower('mage');
  const newGame = () => newHotPotato(step.ring.map((who) => step.cheats.includes(who)), step.questions, { lives: allLives, hasHints });
  const game = useRef<Game>(null as never);
  game.current ??= newGame();
  // La partida cambia en cada fotograma; solo se vuelve a pintar cuando pasa algo
  const [, redraw] = useReducer((times: number) => times + 1, 0);
  const [entry, setEntry] = useState('');
  const [verdict, setVerdict] = useState('');
  /** Lo que grita el árbitro. */
  const [shout, setShout] = useState<Answer | null>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const pops = useRef(0);
  const spot = (who: number) => (who === ME ? MY_PLACE : placeOf(who, ring.length));

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    const { number } = state.question;
    const wasFlying = state.flight > 0;
    const event = passPotatoTime(state, seconds);
    const [from, to] = [spot(state.from), spot(state.holder)];
    const t = 1 - Math.min(1, Math.max(0, state.flight) / FLIGHT);
    const swelling = 0.32 + Math.min(1, state.air) * 0.43;
    const shake = state.air > 0.65 ? (Math.random() - 0.5) * 10 * state.air : 0;
    moveTo(
      balloon.current,
      [from[0] + (to[0] - from[0]) * t + shake, from[1] + (to[1] - from[1]) * t - 20 - Math.sin(t * Math.PI) * 24],
      `scale(${swelling})`
    );
    if (wasFlying && state.flight <= 0) {
      if (state.holder === ME) {
        setVerdict(hasHints ? `¡Te toca! ${hint(state)}` : '¡Te toca! Di un número');
        soundEffects.vibrate(40);
      } else setVerdict(`Responde: ${ring[state.holder].name}`);
      setShout(null);
      redraw();
    }
    if (!event) return;
    redraw();
    if (event.type === 'passed') return sounds.toss();
    if (event.type === 'guess') {
      setShout(state.answer);
      setVerdict(state.answer === 'right' ? `Es ${number}` : hint(state));
      return state.answer === 'right' ? sounds.right() : sounds.tap();
    }

    sounds.pop();
    soundEffects.vibrate(120);
    setEntry('');
    setShout(null);
    const says = event.who === ME ? step.soaked : step.popped;
    setVerdict(`${says[pops.current++ % says.length]} Era ${number}.`);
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
    setEntry('');
    setVerdict('');
    setShout(null);
    setPhase('playing');
  };

  const { friends, holder, flight, question, previous, guess, lives } = game.current;
  const isMine = phase === 'playing' && holder === ME && flight <= 0;

  const send = () => {
    const answer = sayNumber(game.current, Number(entry));
    if (!answer) return;
    setEntry('');
    setShout(answer);
    if (answer === 'right') {
      setVerdict(`Es ${question.number}. Globo fuera`);
      sounds.right();
      sounds.toss();
    } else {
      setVerdict(hint(game.current));
      sounds.wrong();
    }
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={(flight > 0 ? previous : question).text}
      onStart={start}
      controls={
        <>
          <p className="story-referee" role="status">
            {verdict || 'El globo ya se está inflando…'}
          </p>
          <NumberPad value={entry} digits={MOST_DIGITS} isDisabled={!isMine} onChange={setEntry} onSend={send} />
        </>
      }
    >
      <Arena height={HEIGHT} className="story-ring">
        {ring.map((member, i) => {
          const [x, y] = spot(i);
          const { isOut } = friends[i];
          const says = isOut ? 'Fuera' : holder === i && phase === 'playing' && flight <= 0 ? (guess === null ? 'Mmm…' : `¿${guess}?`) : '';
          return (
            <div key={i} className={`story-friend ${isOut ? 'is-out' : ''}`} style={{ left: `${(x / 360) * 100}%`, top: `${(y / HEIGHT) * 100}%` }}>
              <CastFigure member={member} />
              {says && <span>{says}</span>}
            </div>
          );
        })}
        <div className="story-friend is-me" style={{ left: '50%', top: `${(MY_PLACE[1] / HEIGHT) * 100}%` }}>
          {me}
        </div>
        {shout && phase === 'playing' && (
          // Con otro número vuelve a saltar aunque diga lo mismo
          <strong key={verdict} className={`story-call is-${shout}`}>
            {SHOUTS[shout]}
          </strong>
        )}
        <p className="story-lives">
          Vidas: {lives} de {allLives}
        </p>
        <div ref={balloon} className="story-hot-balloon" hidden={phase !== 'playing'}>
          <svg viewBox="-16 -16 112 156" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round" aria-hidden="true">
            <BalloonShape color="#d9482b" pattern="plain" />
          </svg>
        </div>
      </Arena>
    </Contest>
  );
};
