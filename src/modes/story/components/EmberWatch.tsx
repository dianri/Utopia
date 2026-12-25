import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, Point, StepOf } from '../services/chapter';
import {
  BLANKET, CAMP, catchCracker, charOf, CRACKERS, crackerAt, emberAt, FIRE, isSafe, MOST_HOLES, newEmberWatch, passEmberTime, putOut,
} from '../services/embers';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

interface EmberWatchProps {
  step: StepOf<'embers'>;
  thrower: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Petardos en la hoguera: se tocan las ascuas antes de que quemen la mantita. */
export const EmberWatch: React.FC<EmberWatchProps> = ({ step, thrower, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const watch = useRef(newEmberWatch());
  const [embers, setEmbers] = useState<number[]>([]);
  const [holes, setHoles] = useState<Point[]>([]);
  const [thrown, setThrown] = useState(0);
  const [verdict, setVerdict] = useState('');
  const [booms, setBooms] = useState(0);
  const cracker = useRef<HTMLButtonElement>(null);
  const pins = useRef(new Map<number, HTMLElement>());

  const draw = () => {
    const state = watch.current;
    if (cracker.current) cracker.current.hidden = !state.cracker;
    if (state.cracker) moveTo(cracker.current, crackerAt(state.cracker));
    for (const ember of state.embers) {
      const pin = pins.current.get(ember.id);
      moveTo(pin, emberAt(ember));
      pin?.style.setProperty('--char', String(charOf(ember)));
    }
  };
  const refresh = () => setEmbers(watch.current.embers.map(({ id }) => id));

  useFrames(phase === 'playing', (seconds) => {
    const state = watch.current;
    for (const event of passEmberTime(state, seconds)) {
      if (event === 'cracker') {
        setThrown(state.thrown);
        setVerdict(step.crackers[(state.thrown - 1) % step.crackers.length]);
        sounds.fizz();
      } else if (event === 'boom') {
        setBooms((count) => count + 1);
        setVerdict('¡Apaga las ascuas! Tócalas');
        sounds.boom();
        soundEffects.vibrate(120);
      } else {
        setHoles([...state.holes]);
        setVerdict(step.holes[(state.holes.length - 1) % step.holes.length]);
        sounds.wrong();
      }
      refresh();
    }
    draw();
    if (state.holes.length >= MOST_HOLES) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isSafe(state)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    watch.current = newEmberWatch();
    refresh();
    setHoles([]);
    setThrown(0);
    setBooms(0);
    setVerdict('');
    setPhase('playing');
  };

  const [[left, top], [right, bottom]] = BLANKET;
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Atención a la hoguera…'}
      score={`Petardos: ${thrown} de ${CRACKERS} · Agujeros: ${holes.length} de ${MOST_HOLES}`}
      onStart={start}
    >
      <Arena height={CAMP.height} className="story-camp">
        <svg viewBox={`0 0 360 ${CAMP.height}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <g fill="#fff6e0" stroke="none">
            {[[40, 30], [96, 62], [150, 22], [222, 48], [290, 26], [330, 70]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r="2" />
            ))}
          </g>
          <path fill="#5a4a3a" stroke="none" d="M0 176Q180 140 360 176V430H0Z" />
          <circle cx={FIRE[0]} cy={FIRE[1] + 6} r="74" fill="#f2b632" fillOpacity=".2" stroke="none" />
          <path fill="#6b4630" d="M132 172L222 196L226 184L138 160ZM228 172L138 196L134 184L222 160Z" />
          <g key={booms} className={`story-flames ${booms > 0 ? 'is-bursting' : ''}`}>
            <path fill="#d9482b" d="M144 178Q128 138 156 116Q158 132 168 134Q164 98 190 78Q188 108 206 122Q216 130 218 116Q238 146 216 178Q180 194 144 178Z" />
            <path fill="#f2b632" d="M160 178Q152 152 172 140Q180 124 186 118Q188 140 200 150Q208 164 200 178Q180 188 160 178Z" />
          </g>
          <path fill="#fff" d={`M${left} ${top}L${right} ${top - 6}L${right + 8} ${bottom}L${left - 8} ${bottom + 6}Z`} />
          <path fill="none" stroke="#6a4bb0" strokeWidth="7" d={`M${left + 14} ${top + 15}L${right - 12} ${top + 9}L${right - 6} ${bottom - 14}L${left + 6} ${bottom - 9}Z`} />
          {holes.map(([x, y], i) => (
            <path key={i} fill="#2b1b2f" stroke="#8a5a34" transform={`translate(${x} ${y})`} d="M-15 2Q-14 -13 -2 -12Q12 -17 15 -2Q17 12 3 12Q-12 16 -15 2Z" />
          ))}
        </svg>
        <div className="story-runner" style={{ left: '13%', top: '46%' }}>
          <CastFigure member={thrower} />
        </div>
        <div className="story-runner is-me" style={{ left: '87%', top: '50%' }}>
          {me}
        </div>
        <button
          ref={cracker}
          type="button"
          aria-label="Petardo"
          className="story-cracker"
          hidden
          onPointerDown={() => {
            if (phase !== 'playing' || !catchCracker(watch.current)) return;
            setVerdict(step.caught);
            sounds.puff();
          }}
        >
          <svg viewBox="0 0 44 44" stroke="#2b1b2f" strokeWidth="3" aria-hidden="true">
            <path fill="none" stroke="#fff6e0" d="M30 14Q36 4 42 8" />
            <rect x="8" y="12" width="26" height="13" rx="3" fill="#d9482b" transform="rotate(-25 21 19)" />
            <circle cx="41" cy="8" r="4" fill="#ffe28a" stroke="none" />
          </svg>
        </button>
        {embers.map((id) => (
          <button
            key={id}
            ref={(element) => {
              keep(pins, id)(element);
              if (element) draw();
            }}
            type="button"
            aria-label="Ascua"
            className="story-ember"
            onPointerDown={() => {
              if (phase !== 'playing') return;
              putOut(watch.current, id);
              refresh();
              sounds.puff();
            }}
          >
            <i />
          </button>
        ))}
      </Arena>
    </Contest>
  );
};
