import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { isAcross, isAirborne, liftOf, MOST_NOISES, newSneak, passSneakTime, PUDDLE, ROOM, startJump } from '../services/sneak';
import type { Sleep } from '../services/sneak';
import { sounds } from '../services/sounds';
import { Arena, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const HEIGHT = 340;
const FLOOR = 306;
const [LEFT, RIGHT] = [24, 336];
const toX = (x: number) => LEFT + (x / ROOM) * (RIGHT - LEFT);
const SAYS: Record<Sleep, string> = { asleep: 'Zzz…', stirring: '¿Mmm?', looking: '¿Quién anda ahí?' };

interface TiptoeHouseProps {
  step: StepOf<'sneak'>;
  owner: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** De puntillas por una casa: se anda mientras ronca y se saltan los charcos. */
export const TiptoeHouse: React.FC<TiptoeHouseProps> = ({ step, owner, me, onWin }) => {
  const mostNoises = MOST_NOISES + (usePower('assassin') ? 1 : 0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [noises, setNoises] = useState(0);
  const [sleep, setSleep] = useState<Sleep>('asleep');
  const [house, setHouse] = useState(newSneak);
  const state = useRef(house);
  const isWalking = useRef(false);
  const walker = useRef<HTMLDivElement | null>(null);
  const untilStep = useRef(0);

  const draw = () => {
    const { x } = state.current;
    moveTo(walker.current, [toX(x), FLOOR - liftOf(state.current) * 30]);
    walker.current?.classList.toggle('is-walking', isWalking.current && !isAirborne(state.current));
  };

  useFrames(phase === 'playing', (seconds) => {
    for (const event of passSneakTime(state.current, isWalking.current, seconds)) {
      if (event === 'noise' || event === 'splash') {
        const total = state.current.noises;
        setNoises(total);
        setVerdict(event === 'splash' ? step.splash : step.noises[total % step.noises.length]);
        if (event === 'splash') sounds.splash();
        else sounds.wrong();
        soundEffects.vibrate(90);
      } else {
        setSleep(event);
        if (event === 'asleep') sounds.snore();
        if (event === 'stirring') sounds.gulp();
        setVerdict({ asleep: '¡Ahora! Sigue andando', stirring: '¡Alto! Levanta el dedo', looking: 'Ni respires…' }[event]);
      }
    }
    if (isWalking.current && (untilStep.current -= seconds) <= 0) {
      untilStep.current = 0.4;
      sounds.step();
    }
    draw();
    if (state.current.noises >= mostNoises) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isAcross(state.current)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const start = () => {
    state.current = newSneak();
    setHouse(state.current);
    isWalking.current = false;
    setSleep('asleep');
    setNoises(0);
    setVerdict('');
    setPhase('playing');
  };

  const hold = (isHeld: boolean) => () => {
    isWalking.current = isHeld;
  };
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Mantén pulsado «Andar» mientras ronca'}
      score={`Ruidos: ${noises} de ${mostNoises}`}
      onStart={start}
      controls={
        <div className="story-row story-pads">
          <button
            type="button"
            className="story-button main"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              isWalking.current = true;
            }}
            onPointerUp={hold(false)}
            onPointerCancel={hold(false)}
            onContextMenu={(event) => event.preventDefault()}
          >
            Andar
          </button>
          <button
            type="button"
            className="story-button"
            onPointerDown={() => {
              if (!isAirborne(state.current)) sounds.toss();
              startJump(state.current);
            }}
          >
            Saltar
          </button>
        </div>
      }
    >
      <Arena height={HEIGHT} className="story-house">
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#a98656" stroke="none" d="M0 270H360V340H0Z" />
          <path d="M0 270H360" />
          <path fill="#1d1a3c" d="M22 52H92V122H22Z" />
          <circle cx="70" cy="74" r="10" fill="#fff6e0" stroke="none" />
          <path fill="none" d="M57 52V122M22 87H92" />
          <path fill="#6b4630" d="M112 206V172H124V206H330V160H344V270H330V244H124V270H112Z" />
          <path fill="#fff" d="M122 206Q124 186 160 188V206Z" />
          <path fill="#3b7fc4" d="M160 212Q180 176 250 184Q320 186 330 212V244H124V212Z" />
          <path fill="none" stroke="#fff6e0" strokeOpacity=".6" d="M170 222H320M190 202H310" />
          <path fill="#c8432b" d="M322 270V130H360V270Z" />
          <circle cx="334" cy="206" r="4" fill="#ffe28a" />
        </svg>
        <div className={`story-sleeper is-${sleep}`}>
          <CastFigure member={owner} bust />
          {sleep !== 'looking' && (
            <svg viewBox="0 0 100 30" className="story-lids" aria-hidden="true">
              <path fill="none" stroke="#2b1b2f" strokeWidth="6" strokeLinecap="round" d="M12 12Q24 24 36 12M64 12Q76 24 88 12" />
            </svg>
          )}
        </div>
        <b key={sleep} className={`story-snore is-${sleep}`}>
          {SAYS[sleep]}
        </b>
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true" stroke="#5f7a2c" strokeWidth="3">
          {house.puddles.map((x) => (
            <ellipse key={x} cx={toX(x + PUDDLE / 2)} cy={FLOOR + 3} rx={((PUDDLE / ROOM) * (RIGHT - LEFT)) / 2 + 4} ry="6" fill="#a9c24a" />
          ))}
        </svg>
        <div
          ref={(element) => {
            walker.current = element;
            if (element && phase === 'ready') draw();
          }}
          className="story-runner is-me story-tiptoe"
        >
          {me}
        </div>
      </Arena>
    </Contest>
  );
};
