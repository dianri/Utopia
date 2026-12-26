import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, Point, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { FIELD, HERE, isAllFound, isFound, LIGHT, MOST_SCARES, newTorchHunt, passTorchTime, WIDE_LIGHT } from '../services/torch';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';
import { Shade } from './Shade';

/** Lo que va más despacio el monstruo a por quien da miedo. */
const WARY = 0.75;

interface TorchHuntProps {
  step: StepOf<'torch'>;
  monster: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Sombras en la oscuridad: se dejan alumbradas hasta ver qué son. */
export const TorchHunt: React.FC<TorchHuntProps> = ({ step, monster, me, onWin }) => {
  const radius = usePower('detective') ? WIDE_LIGHT : LIGHT;
  const pace = usePower('monster') ? WARY : 1;
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [found, setFound] = useState<boolean[]>([]);
  const [scares, setScares] = useState(0);
  const newHunt = () => newTorchHunt(step.shades.length, { radius, pace });
  const hunt = useRef<ReturnType<typeof newHunt>>(null as never);
  hunt.current ??= newHunt();
  const light = useRef<Point>([180, 250]);
  const dark = useRef<HTMLDivElement>(null);
  const beast = useRef<HTMLDivElement>(null);
  const rings = useRef(new Map<number, HTMLElement>());

  const draw = () => {
    const { monster: at, isLit, shades } = hunt.current;
    moveTo(beast.current, [at[0], at[1] + 30]);
    beast.current?.classList.toggle('is-lit', isLit);
    const [x, y] = light.current;
    dark.current?.style.setProperty('--x', `${(x / FIELD.width) * 100}%`);
    dark.current?.style.setProperty('--y', `${(y / FIELD.height) * 100}%`);
    shades.forEach((shade, i) => rings.current.get(i)?.style.setProperty('--seen', String(Math.min(1, shade.seen))));
  };

  useFrames(phase === 'playing', (seconds) => {
    const event = passTorchTime(hunt.current, light.current, seconds);
    draw();
    if (!event) return;
    if (event.type === 'repelled') {
      setVerdict(step.repelled);
      sounds.puff();
      return;
    }
    setFound(hunt.current.shades.map(isFound));
    if (event.type === 'found') {
      setVerdict(step.shades[event.shade].text);
      sounds.right();
      if (!isAllFound(hunt.current)) return;
      setPhase('won');
      soundEffects.playVictoryFanfare();
      return;
    }
    const total = hunt.current.scares;
    setScares(total);
    setVerdict(step.scared[(total - 1) % step.scared.length]);
    sounds.boo();
    soundEffects.vibrate(120);
    if (total < MOST_SCARES) return;
    setPhase('lost');
    soundEffects.playDefeat();
  });

  const start = () => {
    hunt.current = newHunt();
    light.current = [180, 250];
    setFound([]);
    setScares(0);
    setVerdict('');
    setPhase('playing');
  };

  const size = `${(radius / FIELD.width) * 100}cqw`;
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Mueve la linterna con el dedo y déjala quieta sobre una sombra'}
      score={`Sombras: ${found.filter(Boolean).length} de ${step.shades.length} · Sustos: ${scares} de ${MOST_SCARES}`}
      onStart={start}
    >
      <Arena height={FIELD.height} className="story-dark" onPoint={(point) => point && (light.current = point)}>
        {hunt.current.shades.map(({ at: [x, y] }, i) => (
          <div
            key={i}
            ref={keep(rings, i)}
            className="story-lurker"
            style={{ left: `${(x / FIELD.width) * 100}%`, top: `${(y / FIELD.height) * 100}%` }}
          >
            <Shade kind={step.shades[i].kind} isKnown={found[i] || phase === 'won'} />
          </div>
        ))}
        {phase !== 'won' && <div ref={dark} className="story-gloom" style={{ '--light': size } as React.CSSProperties} />}
        {hunt.current.shades.map(({ at: [x, y] }, i) =>
          found[i] || phase === 'won' ? null : (
            <i
              key={i}
              className="story-eyes"
              style={{ left: `${(x / FIELD.width) * 100}%`, top: `${((y - 10) / FIELD.height) * 100}%`, animationDelay: `${i * -0.9}s` }}
            />
          )
        )}
        <div ref={beast} className="story-runner story-beast" hidden={phase !== 'playing'}>
          <CastFigure member={monster} />
        </div>
        <div className="story-runner is-me" style={{ left: `${(HERE[0] / FIELD.width) * 100}%`, top: '99%' }}>
          {me}
        </div>
      </Arena>
    </Contest>
  );
};
