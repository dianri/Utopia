import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { MEADOW, newTailHunt, passTailTime, TAILS_TO_WIN } from '../services/foxTails';
import type { Runner } from '../services/foxTails';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const ME = -1;

const Tail: React.FC = () => (
  <svg viewBox="0 0 60 26" aria-hidden="true" stroke="#2b1b2f" strokeWidth="3" strokeLinejoin="round">
    <path fill="#e0752d" d="M2 13Q16 -1 34 3Q50 6 58 13Q50 20 34 23Q16 27 2 13Z" />
    <path fill="#fff6e0" d="M42 5Q52 8 58 13Q52 18 42 21Q47 13 42 5Z" />
  </svg>
);

interface FoxTailsProps {
  step: StepOf<'tails'>;
  rivals: CastMember[];
  me: React.ReactNode;
  onWin: () => void;
}

/** Colas de zorro: quien juega sigue al dedo y las roba llegando por la espalda. */
export const FoxTails: React.FC<FoxTailsProps> = ({ step, rivals, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [won, setWon] = useState(0);
  const [verdict, setVerdict] = useState('');
  const hunt = useRef(newTailHunt(rivals.length));
  const goal = useRef<Point | null>(null);
  const turns = useRef(0);
  const bodies = useRef(new Map<number, HTMLElement>());
  const tails = useRef(new Map<number, HTMLElement>());

  const place = (id: number, runner: Runner) => {
    const body = bodies.current.get(id);
    moveTo(body, runner.at);
    if (body) body.style.zIndex = String(Math.round(runner.at[1]));
    body?.classList.toggle('is-alert', runner.isAlert);
    const tail = tails.current.get(id);
    if (!tail) return;
    tail.hidden = runner.untilTail > 0;
    // Por delante del cuerpo si va de espaldas, por detrás si viene de frente
    tail.style.zIndex = Math.sin(runner.heading) < 0 ? '1' : '-1';
    tail.style.transform = `rotate(${runner.heading + Math.PI}rad)`;
  };

  useFrames(phase === 'playing', (seconds) => {
    const game = hunt.current;
    const event = passTailTime(game, goal.current, seconds);
    place(ME, game.me);
    game.rivals.forEach((rival, i) => place(i, rival));
    bodies.current.get(ME)?.classList.toggle('is-safe', game.won === 0 || game.truce > 0);
    if (!event) return;
    turns.current += 1;
    setWon(game.won);
    if (event.type === 'lost') {
      setVerdict(step.robbed[turns.current % step.robbed.length]);
      sounds.wrong();
      soundEffects.vibrate(80);
      return;
    }
    setVerdict(step.stole[turns.current % step.stole.length]);
    sounds.right();
    if (game.won < TAILS_TO_WIN) return;
    setPhase('won');
    soundEffects.playVictoryFanfare();
  });

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Arrastra el dedo para correr'}
      score={`Colas: ${won} de ${TAILS_TO_WIN}`}
      onStart={() => setPhase('playing')}
    >
      <Arena height={MEADOW.height} className="story-meadow" onPoint={(point) => (goal.current = point)}>
        {[...rivals, null].map((member, i) => {
          const id = member ? i : ME;
          const start = member ? hunt.current.rivals[i] : hunt.current.me;
          return (
            <div
              key={id}
              ref={(element) => {
                keep(bodies, id)(element);
                if (element && phase === 'ready') place(id, start);
              }}
              className={`story-runner ${member ? '' : 'is-me'}`}
            >
              <span ref={keep(tails, id)}>
                <Tail />
              </span>
              {member ? <CastFigure member={member} /> : me}
            </div>
          );
        })}
      </Arena>
    </Contest>
  );
};
