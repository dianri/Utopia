import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { isInMud, isPlaying, ME, MEADOW, MOST_SHOWN, MUD, newTailHunt, passTailTime, rivalsLeft } from '../services/foxTails';
import type { Runner, TailEvent, TailHunt } from '../services/foxTails';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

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

/** Colas de zorro: quien juega corre hacia el dedo, roba por la espalda y al soltar recupera el aliento. */
export const FoxTails: React.FC<FoxTailsProps> = ({ step, rivals, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const isBandit = usePower('bandit');
  const isScary = usePower('monster');
  const newGame = () => newTailHunt(step.rivals.length, { tails: isBandit ? 2 : 1, isScary });
  const hunt = useRef<TailHunt>(null as never);
  hunt.current ??= newGame();
  const [counts, setCounts] = useState(hunt.current.runners.map(({ tails }) => tails));
  const goal = useRef<Point | null>(null);
  const turns = useRef(0);
  const bodies = useRef(new Map<number, HTMLElement>());
  const tails = useRef(new Map<number, HTMLElement>());
  const breaths = useRef(new Map<number, HTMLElement>());
  const meter = useRef<HTMLDivElement>(null);

  const place = (id: number, runner: Runner) => {
    const body = bodies.current.get(id);
    if (!body) return;
    moveTo(body, runner.at);
    body.style.zIndex = String(Math.round(runner.at[1]));
    body.classList.toggle('is-alert', runner.victim === ME);
    body.classList.toggle('is-tired', runner.isTired);
    body.classList.toggle('is-muddy', isInMud(runner.at));
    body.classList.toggle('is-safe', phase === 'playing' && runner.truce > 0);
    const breath = breaths.current.get(id);
    if (breath) breath.style.transform = `scaleX(${runner.stamina})`;
    const tail = tails.current.get(id);
    if (!tail) return;
    // Por delante del cuerpo si va de espaldas, por detrás si viene de frente
    tail.style.zIndex = Math.sin(runner.heading) < 0 ? '1' : '-1';
    tail.style.transform = `rotate(${runner.heading + Math.PI}rad)`;
  };

  const tell = ({ thief, victim }: TailEvent) => {
    if (thief !== ME && victim !== ME) return sounds.tap();
    const says = victim === ME ? step.robbed : step.stole;
    setVerdict(says[turns.current++ % says.length]);
    soundEffects.vibrate(victim === ME ? 80 : 30);
    if (victim === ME) sounds.wrong();
    else sounds.right();
  };

  useFrames(phase === 'playing', (seconds) => {
    const game = hunt.current;
    const wasTired = game.runners[ME].isTired;
    const event = passTailTime(game, goal.current, seconds);
    game.runners.forEach((runner, i) => place(i, runner));
    const { isTired, stamina } = game.runners[ME];
    meter.current?.classList.toggle('is-tired', isTired);
    const fill = meter.current?.firstElementChild as HTMLElement | null | undefined;
    if (fill) fill.style.width = `${stamina * 100}%`;
    if (isTired && !wasTired) {
      setVerdict('¡Te has quedado sin aliento! Levanta el dedo');
      sounds.gulp();
    }
    if (!event) return;
    setCounts(game.runners.map((runner) => runner.tails));
    tell(event);
    if (!isPlaying(game.runners[ME])) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (rivalsLeft(game) === 0) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    hunt.current = newGame();
    goal.current = null;
    setCounts(hunt.current.runners.map((runner) => runner.tails));
    setVerdict('');
    setPhase('playing');
  };

  const left = counts.filter((count, i) => i !== ME && count > 0).length;
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Arrastra el dedo para correr y levántalo para descansar'}
      score={`Tus colas: ${counts[ME]} · Rivales: ${left}`}
      onStart={start}
      controls={
        <div ref={meter} className="story-meter">
          <span className="story-meter-fill" style={{ width: '100%' }} />
          <small>Tu aliento</small>
        </div>
      }
    >
      <Arena height={MEADOW.height} className="story-meadow" onPoint={(point) => (goal.current = point)}>
        <svg viewBox={`0 0 ${MEADOW.width} ${MEADOW.height}`} aria-hidden="true">
          {MUD.map(({ at: [x, y], size: [width, height] }) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <ellipse rx={width} ry={height} fill="#7a5434" stroke="#5a3b22" strokeWidth="3" />
              <ellipse cx={-width * 0.25} cy={-height * 0.2} rx={width * 0.5} ry={height * 0.4} fill="#94683f" />
              <circle cx={width * 0.45} cy={height * 0.3} r="5" fill="#94683f" />
            </g>
          ))}
        </svg>
        {[null, ...rivals].map((member, id) => (
          <div
            key={id}
            ref={(element) => {
              keep(bodies, id)(element);
              if (element && phase === 'ready') place(id, hunt.current.runners[id]);
            }}
            className={`story-runner ${member ? '' : 'is-me'}`}
            hidden={counts[id] === 0}
          >
            <span ref={keep(tails, id)}>
              {Array.from({ length: Math.min(MOST_SHOWN, counts[id]) }, (_, i) => (
                <Tail key={i} />
              ))}
            </span>
            {member ? <CastFigure member={member} /> : me}
            {member && (
              <div className="story-breath">
                <i ref={keep(breaths, id)} />
              </div>
            )}
          </div>
        ))}
      </Arena>
    </Contest>
  );
};
