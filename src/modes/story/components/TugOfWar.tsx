import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { sounds } from '../services/sounds';
import { isDistracted, markOf, newTug, passTime, tug, WINS_NEEDED, zoneOf } from '../services/tug';
import type { TugMoment } from '../services/tug';
import { CastFigure } from './Character';
import { Confetti } from './Confetti';

const TAUNT_SECONDS = 3.5;

interface TugOfWarProps {
  step: StepOf<'tug'>;
  name: string;
  /** Quienes tiran al otro lado, de delante atrás. */
  team: CastMember[];
  me: React.ReactNode;
  onWin: () => void;
}

/** Nube de pelea de tebeo. */
const Brawl: React.FC = () => (
  <svg viewBox="0 0 160 120" className="story-brawl" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
    <path fill="#efe6d8" d="M30 96Q4 92 12 68Q0 44 26 38Q30 12 58 20Q78 2 98 20Q128 12 130 40Q156 48 146 72Q152 98 124 98Q104 116 80 102Q52 116 30 96Z" />
    <path fill="none" strokeWidth="3" d="M46 60Q58 44 72 58T98 54M60 82Q76 70 92 82" />
    <path fill="#e3b48f" d="M10 34L2 22L12 14L24 20L28 34ZM140 30L150 16L160 26L154 40Z" />
    <g fill="#f2b632" strokeWidth="3">
      <path d="M54 8L60 -4L66 8L78 10L68 17L70 28L60 22L50 28L52 17L42 10Z" />
      <path d="M112 74L117 64L122 74L133 76L125 83L127 93L117 88L107 93L109 83L101 76Z" />
    </g>
  </svg>
);

/** Duelo de cuerda: tirar a ritmo, aguantar cuando pegan el tirón y aprovechar cuando resbalan o se pelean. */
export const TugOfWar: React.FC<TugOfWarProps> = ({ step, name, team, me, onWin }) => {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'round' | 'won' | 'lost'>('ready');
  const [score, setScore] = useState({ me: 0, rival: 0 });
  const [moment, setMoment] = useState<TugMoment>('calm');
  const [taunt, setTaunt] = useState(0);
  const [verdict, setVerdict] = useState('');
  const [isBracing, setIsBracing] = useState(false);
  const ropeRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);
  const zoneRef = useRef<HTMLSpanElement>(null);
  const game = useRef(newTug(0));

  const start = () => {
    const next = phase === 'round' ? score : { me: 0, rival: 0 };
    game.current = newTug(next.me + next.rival);
    setScore(next);
    setMoment('calm');
    setVerdict('');
    setIsBracing(false);
    setPhase('playing');
  };

  useFrames(phase === 'playing', (seconds) => {
    const state = game.current;
    passTime(state, seconds);
    if (state.moment !== moment) {
      setMoment(state.moment);
      setVerdict('');
      if (state.moment === 'warning') soundEffects.playTone(240, 0.3, 'sawtooth');
      if (state.moment === 'slipping') sounds.slip();
      if (state.moment === 'fighting') sounds.punches();
    }
    setTaunt(Math.floor(state.clock / TAUNT_SECONDS));
    if (ropeRef.current) ropeRef.current.style.transform = `translateX(${-state.pull * 0.13}%)`;
    if (markRef.current) markRef.current.style.left = `${markOf(state) * 100}%`;
    if (zoneRef.current) {
      const [from, to] = zoneOf(state);
      zoneRef.current.style.left = `${from * 100}%`;
      zoneRef.current.style.width = `${(to - from) * 100}%`;
    }
    if (Math.abs(state.pull) < 100) return;

    const isMine = state.pull > 0;
    const next = { me: score.me + (isMine ? 1 : 0), rival: score.rival + (isMine ? 0 : 1) };
    setScore(next);
    setPhase(next.me >= WINS_NEEDED ? 'won' : next.rival >= WINS_NEEDED ? 'lost' : 'round');
    if (!isMine) return soundEffects.playDefeat();
    soundEffects.playVictoryFanfare();
    sounds.cheer();
  });

  const brace = (isHeld: boolean) => {
    game.current.isBracing = isHeld;
    setIsBracing(isHeld);
  };
  const press = () => {
    brace(true);
    const result = tug(game.current);
    if (!result) return;
    const { streak } = game.current;
    setVerdict(result === 'bad' ? 'Se te escapa…' : streak > 1 ? `¡${streak} tirones seguidos!` : '¡Buen tirón!');
    soundEffects.playTone(result === 'good' ? 480 + Math.min(streak, 5) * 50 : 170, 0.12, 'triangle');
    sounds.heave();
  };

  const orders: Record<TugMoment, string> = {
    calm: verdict || 'Toca cuando la marca esté en lo verde',
    warning: '¡Van a tirar fuerte! Mantén pulsado',
    yank: isBracing ? '¡Aguanta! No sueltes' : '¡Mantén pulsado!',
    slipping: '¡Se resbalan! ¡Toca muy rápido!',
    fighting: '¡Se están peleando! ¡Toca muy rápido!',
  };
  const says =
    phase === 'lost' ? step.lost
    : phase !== 'playing' ? ''
    : moment === 'slipping' ? step.slip
    : moment === 'fighting' ? step.fight
    : moment === 'calm' ? step.taunts[taunt % step.taunts.length]
    : step.yank;
  const isPulling = moment === 'warning' || moment === 'yank';
  return (
    <main className="story-panel">
      {phase === 'won' && <Confetti />}
      <h1>{step.title}</h1>
      {phase === 'ready' && <p>{step.text}</p>}
      {phase !== 'ready' && (
        <p className="story-score">
          Tú <strong>{score.me}</strong> – <strong>{score.rival}</strong> {name}
        </p>
      )}
      <div className={`story-tug ${phase === 'playing' ? `is-${moment}` : ''} ${isBracing ? 'is-bracing' : ''}`}>
        {says && <p className="story-taunt">{says}</p>}
        <div ref={ropeRef} className="story-rope">
          <span className="story-rope-line" />
          <span className="story-rope-flag" />
          <div>{me}</div>
          <div className="story-tug-team">
            {team.map((member, i) => (
              <CastFigure key={i} member={member} />
            ))}
            {moment === 'fighting' && phase === 'playing' && <Brawl />}
          </div>
        </div>
        <span className="story-tug-centre" />
      </div>
      {phase === 'playing' && (
        <>
          <div className={`story-meter ${moment === 'calm' ? '' : 'is-off'}`} aria-hidden="true">
            <span ref={zoneRef} className="story-meter-zone" />
            <span ref={markRef} className="story-meter-mark" />
          </div>
          <p role="status" className={`story-verdict ${isPulling ? 'is-alert' : ''}`}>
            {orders[moment]}
          </p>
          <button
            type="button"
            className="story-button main story-tug-button"
            onPointerDown={press}
            onPointerUp={() => brace(false)}
            onPointerLeave={() => brace(false)}
            onPointerCancel={() => brace(false)}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => event.key === 'Enter' && !event.repeat && press()}
            onKeyUp={() => brace(false)}
          >
            {isPulling ? '¡Aguanta!' : '¡Tira!'}
          </button>
        </>
      )}
      {phase === 'round' && <h2>{game.current.pull > 0 ? '¡Esta ronda es tuya!' : 'Esta ronda es suya'}</h2>}
      {phase === 'won' && <h2>¡Has ganado!</h2>}
      {phase !== 'playing' && (
        <button type="button" className="story-button main" onClick={phase === 'won' ? onWin : start}>
          {{ ready: 'Empezar', round: 'Siguiente ronda', won: 'Seguir', lost: 'Otra vez' }[phase]}
        </button>
      )}
    </main>
  );
};
