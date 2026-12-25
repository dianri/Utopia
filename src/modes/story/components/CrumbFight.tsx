import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { FOES_Y, HITS_TO_WIN, MOST_SPLATS, MY_Y, newCrumbFight, passCrumbTime, TABLE } from '../services/crumbFight';
import type { Crumb } from '../services/crumbFight';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

/** Nunca hay más en el aire a la vez. */
const MOST_CRUMBS = 26;

interface CrumbFightProps {
  step: StepOf<'crumbs'>;
  team: CastMember[];
  me: React.ReactNode;
  onWin: () => void;
}

/** Guerra de migas: se tira sin parar mientras se esquivan las del otro lado de la mesa. */
export const CrumbFight: React.FC<CrumbFightProps> = ({ step, team, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [hits, setHits] = useState(0);
  const [splats, setSplats] = useState(0);
  const [verdict, setVerdict] = useState('');
  const fight = useRef(newCrumbFight(team.length));
  const goal = useRef<number | null>(null);
  const myRef = useRef<HTMLDivElement>(null);
  const treat = useRef<HTMLDivElement>(null);
  const foes = useRef(new Map<number, HTMLElement>());
  const crumbs = useRef(new Map<number, HTMLElement>());

  const draw = () => {
    const { x, foes: rivals, mine, theirs, treat: falling, boost } = fight.current;
    moveTo(myRef.current, [x, MY_Y + 26]);
    myRef.current?.classList.toggle('is-boosted', boost > 0);
    rivals.forEach((foe, i) => {
      moveTo(foes.current.get(i), [foe.x, FOES_Y + 26]);
      foes.current.get(i)?.classList.toggle('is-down', foe.isDown);
    });
    const flying: Crumb[] = [...mine, ...theirs];
    for (let i = 0; i < MOST_CRUMBS; i++) {
      const crumb = flying[i];
      const element = crumbs.current.get(i);
      if (element) element.hidden = !crumb;
      if (crumb) moveTo(element, [crumb.x, crumb.y], `rotate(${crumb.y * 2}deg)`);
    }
    if (treat.current) treat.current.hidden = !falling;
    if (falling) moveTo(treat.current, [falling.x, falling.y], `rotate(${falling.y}deg)`);
  };

  useFrames(phase === 'playing', (seconds) => {
    const state = fight.current;
    for (const event of passCrumbTime(state, goal.current, seconds)) {
      if (event.type === 'hit') {
        setHits(state.hits);
        setVerdict(step.hits[state.hits % step.hits.length]);
        sounds.thunk();
      } else if (event.type === 'splat') {
        setSplats(state.splats);
        setVerdict(step.splats[state.splats % step.splats.length]);
        sounds.wrong();
        soundEffects.vibrate(60);
      } else if (event.type === 'treat') {
        setVerdict(step.treat);
        sounds.right();
      }
    }
    draw();
    if (state.hits >= HITS_TO_WIN) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    } else if (state.splats >= MOST_SPLATS) {
      setPhase('lost');
      soundEffects.playDefeat();
    }
  });

  const start = () => {
    fight.current = newCrumbFight(team.length);
    goal.current = null;
    setHits(0);
    setSplats(0);
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Arrastra el dedo a los lados: las migas salen solas'}
      score={`Aciertos: ${Math.min(hits, HITS_TO_WIN)} de ${HITS_TO_WIN} · Te han dado: ${splats} de ${MOST_SPLATS}`}
      onStart={start}
    >
      <Arena height={TABLE.height} className="story-crumbs" onPoint={(point) => (goal.current = point && point[0])}>
        {team.map((member, i) => (
          <div
            key={i}
            ref={(element) => {
              keep(foes, i)(element);
              if (element && phase === 'ready') draw();
            }}
            className="story-runner story-foe"
          >
            <CastFigure member={member} />
          </div>
        ))}
        <svg viewBox={`0 0 360 ${TABLE.height}`} className="story-crumbs-table" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#fff6e0" d="M14 122H346L360 172H0Z" />
          <path fill="#c8432b" stroke="none" d="M50 124H82L70 170H34ZM130 124H162L158 170H122ZM210 124H242L246 170H210ZM290 124H318L334 170H298Z" />
          <ellipse cx="180" cy="142" rx="54" ry="14" fill="#3a3140" />
          <ellipse cx="180" cy="139" rx="44" ry="9" fill="#e8c36a" />
        </svg>
        <div ref={treat} className="story-treat" hidden>
          <svg viewBox="0 0 40 24" stroke="#2b1b2f" strokeWidth="3" aria-hidden="true">
            <rect x="3" y="4" width="34" height="16" rx="8" fill="#b0263b" />
            <path fill="none" stroke="#f2b6a0" d="M12 9L16 14M22 9L26 14" />
          </svg>
        </div>
        {Array.from({ length: MOST_CRUMBS }, (_, i) => (
          <i key={i} ref={keep(crumbs, i)} className="story-crumb" hidden />
        ))}
        <div ref={myRef} className="story-runner is-me">
          {me}
        </div>
      </Arena>
    </Contest>
  );
};
