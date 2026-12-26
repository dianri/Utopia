import React, { useLayoutEffect, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePlayers } from '../hooks/usePlayers';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { FEW_HURTS, FOE_Y, foeX, isBeaten, MOST_HURTS, MY_Y, newShowdown, passShowdownTime, RING, spotOf } from '../services/showdown';
import { notCast } from '../services/roles';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { Bulbs } from './Bulbs';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';
import { Stone } from './Stone';

const TINTS = ['#f2b632', '#4f9a4a', '#3b7fc4', '#d9482b', '#8a5bb8', '#e87aa8'];
/** Segundos que vuela una piedra hasta el rival y que se lee quién la ha tirado. */
const FLIGHT = 0.35;
const CHEER = 1.6;

interface LastStandProps {
  step: StepOf<'showdown'>;
  foe: CastMember;
  helpers: CastMember[];
  /** Piedras ganadas en toda la historia. */
  stones: number;
  me: React.ReactNode;
  onWin: (isGreat: boolean) => void;
}

/** La última pelea. Cada ronda ganada enciende una luz, devuelve un recuerdo y suma a alguien. */
export const LastStand: React.FC<LastStandProps> = ({ step, foe, helpers, stones, me, onWin }) => {
  const mostHurts = MOST_HURTS + (usePower('monster') ? 1 : 0);
  const first = usePower('assassin') ? 2 : 1;
  const players = notCast(usePlayers(), helpers);
  const [phase, setPhase] = useState<Phase>('ready');
  const [round, setRound] = useState(0);
  /** Se está leyendo el recuerdo de la ronda ganada. */
  const [isResting, setIsResting] = useState(false);
  const [hurts, setHurts] = useState(0);
  const [verdict, setVerdict] = useState('');
  const [shown, setShown] = useState<number[]>([]);
  const [shot, setShot] = useState<{ id: number; from: number; to: number; tint: string } | null>(null);
  const [cheer, setCheer] = useState<{ id: number; name: string } | null>(null);
  /** Golpes recibidos en toda la pelea, también en los intentos perdidos. */
  const allHurts = useRef(0);
  const turns = useRef(0);
  const fight = useRef(newShowdown(step.rounds.length, stones));
  const goal = useRef<number | null>(null);
  const myRef = useRef<HTMLDivElement>(null);
  const foeRef = useRef<HTMLDivElement>(null);
  const life = useRef<HTMLSpanElement>(null);
  const drops = useRef(new Map<number, HTMLElement>());
  const untilShot = useRef(0);
  const untilCheer = useRef(0);

  // En cada ronda hay una persona más; quien juega de verdad ayuda desde el principio
  const friends = helpers.slice(0, round + 1);
  const names = [...friends.map(({ name, person }) => person?.nickname ?? name), ...players.map(({ nickname }) => nickname)];

  const draw = () => {
    const state = fight.current;
    moveTo(myRef.current, [state.x, MY_Y]);
    myRef.current?.classList.toggle('is-hurt', state.truce > 0);
    moveTo(foeRef.current, [foeX(state), FOE_Y]);
    for (const drop of state.drops) moveTo(drops.current.get(drop.id), spotOf(drop));
    if (life.current) {
      const left = (state.rounds - state.round - state.hits / state.hitsPerRound) / state.rounds;
      life.current.style.width = `${Math.max(0, left) * 100}%`;
    }
  };

  // Antes de empezar ya están en su sitio
  useLayoutEffect(draw, []);

  useFrames(phase === 'playing' && !isResting, (seconds) => {
    const state = fight.current;
    for (const event of passShowdownTime(state, goal.current, seconds, { helpers: names.length, first })) {
      if (event.type === 'hurt') {
        allHurts.current += 1;
        setHurts(state.hurts);
        setVerdict(step.hurts[state.hurts % step.hurts.length]);
        sounds.wrong();
        soundEffects.vibrate(100);
      } else if (event.type === 'round') {
        setRound(state.round);
        setShown([]);
        setIsResting(true);
        setCheer(null);
        setShot(null);
        goal.current = null;
        sounds.lampOn();
      } else {
        const isHit = event.type === 'hit';
        const from = isHit ? event.at : 40 + (turns.current % 5) * 70;
        setShot({ id: ++turns.current, from, to: foeX(state), tint: TINTS[isHit ? event.tint % TINTS.length : turns.current % TINTS.length] });
        untilShot.current = FLIGHT;
        if (isHit) {
          sounds.toss();
        } else {
          setCheer({ id: turns.current, name: names[turns.current % names.length] });
          untilCheer.current = CHEER;
          sounds.right();
        }
      }
    }
    const visible = state.drops.map(({ id }) => id);
    if (visible.join() !== shown.join()) setShown(visible);
    draw();
    if (untilShot.current > 0 && (untilShot.current -= seconds) <= 0) {
      setShot(null);
      sounds.thunk();
      foeRef.current?.firstElementChild?.animate?.([{ transform: 'scale(1.12, 0.86)' }, { transform: 'none' }], 220);
    }
    if (untilCheer.current > 0 && (untilCheer.current -= seconds) <= 0) setCheer(null);
    if (state.hurts >= mostHurts) {
      setPhase('lost');
      soundEffects.playDefeat();
    }
  });

  /** Si se pierde, se sigue desde la misma ronda. */
  const start = () => {
    fight.current = newShowdown(step.rounds.length, stones, round);
    goal.current = null;
    setHurts(0);
    setShown([]);
    setShot(null);
    setCheer(null);
    setVerdict(step.rounds[round].taunt);
    setPhase('playing');
  };
  const goOn = () => {
    setIsResting(false);
    if (isBeaten(fight.current)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
      return;
    }
    setVerdict(step.rounds[round].taunt);
  };

  const memory = isResting ? step.rounds[round - 1] : null;
  return (
    <Contest
      {...{ step, phase }}
      verdict={verdict}
      score={memory ? undefined : `Golpes de niebla: ${hurts} de ${mostHurts}`}
      onStart={start}
      onWin={() => onWin(allHurts.current <= FEW_HURTS)}
      controls={
        memory ? undefined : (
          <div className="story-meter">
            <span ref={life} className="story-meter-fill is-foe" />
            <small>{foe.name}</small>
          </div>
        )
      }
    >
      <Arena height={RING.height} className="story-laststand" onPoint={(point) => (goal.current = point && point[0])}>
        <svg viewBox={`0 0 ${RING.width} ${RING.height}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#3d4a35" d="M-6 352Q180 330 366 352V436H-6Z" />
          <Bulbs total={step.rounds.length} lit={round} />
          <path className="story-dark" fill="#0d0a20" stroke="none" fillOpacity={0.5 * (1 - round / step.rounds.length)} d={`M0 0H360V${RING.height}H0Z`} />
        </svg>
        {friends.map((member, i) => (
          <div key={i} className="story-runner story-ally" style={{ left: `${10 + i * 20}%`, top: '84%' }}>
            <CastFigure member={member} />
          </div>
        ))}
        {phase !== 'won' && (
          <div
            ref={foeRef}
            className="story-runner story-nemesis"
          >
            <CastFigure member={foe} />
          </div>
        )}
        {shown.map((id) => {
          const drop = fight.current.drops.find((candidate) => candidate.id === id);
          return (
            <div
              key={id}
              ref={(element) => {
                keep(drops, id)(element);
                if (element) draw();
              }}
              className={`story-drop ${drop?.isFog ? 'is-fog' : ''}`}
            >
              {drop?.isFog ? (
                <svg viewBox="-34 -30 68 60" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
                  <path fill="#8d8aa3" d="M-26 12Q-34 -4 -18 -10Q-12 -26 4 -20Q22 -24 24 -6Q34 4 22 14Q10 24 -4 18Q-20 24 -26 12Z" />
                  <path fill="none" stroke="#fff" strokeOpacity=".6" d="M-14 2Q-8 -6 0 0T14 -2" />
                </svg>
              ) : (
                <Stone color={TINTS[(drop?.tint ?? 0) % TINTS.length]} />
              )}
            </div>
          );
        })}
        <div ref={myRef} className="story-runner is-me">
          {me}
        </div>
        {shot && (
          <div
            key={`shot-${shot.id}`}
            className="story-drop story-shot"
            style={{ '--from': `${(shot.from / 360) * 100}cqw`, '--to': `${(shot.to / 360) * 100}cqw` } as React.CSSProperties}
          >
            <Stone color={shot.tint} />
          </div>
        )}
        {cheer && (
          <b key={`aid-${cheer.id}`} className="story-aid">
            ¡{cheer.name} te ayuda!
          </b>
        )}
        {memory && (
          <div className="story-flashback" role="dialog" aria-label={memory.title}>
            <h2>{memory.title}</h2>
            <p>{memory.memory}</p>
            <button type="button" className="story-button main" onClick={goOn}>
              {round < step.rounds.length ? 'Seguir peleando' : 'El último golpe'}
            </button>
          </div>
        )}
      </Arena>
    </Contest>
  );
};
