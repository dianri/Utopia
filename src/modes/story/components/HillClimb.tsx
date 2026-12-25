import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import type { CastMember, StepOf } from '../services/chapter';
import { drink, FINISH, heightAt, isSteep, jetOf, jump, liftOf, newHillRace, passHillTime, ROCKS, SIP, TOP } from '../services/hillRace';
import type { HillRace } from '../services/hillRace';
import { sounds } from '../services/sounds';
import { Arena, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const HEIGHT = 300;
/** Dibujo por metro, a lo largo y a lo alto. */
const [ACROSS, UP] = [8, 4];
const [MY_X, GROUND_Y] = [140, 200];
const STEP_SECONDS = 0.28;
/** Lo que dura cada grito y dónde está quien mira, en metros. */
const SHOUT_SECONDS = 3.4;
const WATCHER_X = -7;

/** Lo que lleva el rival en cada mano. */
const BusyHands: React.FC = () => (
  <div className="story-hands">
    <svg viewBox="0 0 120 70" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <path className="story-smoke" fill="none" stroke="#fff" strokeWidth="5" d="M5 22Q-3 14 5 7T3 -10" />
      <path strokeWidth="10" d="M8 30L26 38" />
      <path stroke="#fff" strokeWidth="5" d="M9 30L25 37" />
      <circle cx="7" cy="29" r="3.5" fill="#f2752d" stroke="none" />
      <path fill="none" strokeWidth="5" d="M110 30H118V48H110" />
      <path fill="#f2b632" d="M88 22H110V56H88Z" />
      <path fill="#fff" d="M85 24Q83 13 92 14Q98 7 105 13Q115 13 113 24Z" />
    </svg>
  </div>
);

interface HillClimbProps {
  step: StepOf<'hill'>;
  rival: CastMember;
  watcher?: CastMember;
  me: React.ReactNode;
  onWin: () => void;
}

/** Carrera al cerro: se corre manteniendo pulsado, arriba se bebe y al bajar se salta. */
export const HillClimb: React.FC<HillClimbProps> = ({ step, rival, watcher, me, onWin }) => {
  const [phase, setPhase] = useState<Phase>('ready');
  const [stage, setStage] = useState<HillRace['phase']>('up');
  const [verdict, setVerdict] = useState('');
  const race = useRef(newHillRace());
  const ground = useRef<SVGGElement>(null);
  const jet = useRef<SVGPathElement>(null);
  const myRef = useRef<HTMLDivElement | null>(null);
  const rivalRef = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const level = useRef<HTMLSpanElement>(null);
  const marks = useRef<(HTMLSpanElement | null)[]>([]);
  const untilStep = useRef(0);
  const watcherRef = useRef<HTMLDivElement>(null);
  const [shout, setShout] = useState(0);
  const untilShout = useRef(SHOUT_SECONDS);
  const shouts = step.shouts ?? [];

  const draw = () => {
    const state = race.current;
    const floor = heightAt(state.x);
    ground.current?.setAttribute('transform', `translate(${MY_X - state.x * ACROSS} ${GROUND_Y + floor * UP})`);
    const isMoving = state.stun <= 0 && (state.phase === 'down' || (state.phase === 'up' && state.isRunning));
    moveTo(myRef.current, [MY_X, GROUND_Y - liftOf(state) * 46], state.stun > 0 ? 'rotate(-24deg)' : '');
    myRef.current?.classList.toggle('is-walking', isMoving && state.air <= 0);
    moveTo(rivalRef.current, [MY_X + (state.rival - state.x) * ACROSS, GROUND_Y + (floor - heightAt(state.rival)) * UP]);
    moveTo(watcherRef.current, [MY_X + (WATCHER_X - state.x) * ACROSS, GROUND_Y + (floor - heightAt(WATCHER_X)) * UP]);
    // El chorro sale hacia quien bebe
    const force = jetOf(state);
    jet.current?.setAttribute('d', `M0 0Q${-10 - force * 14} ${-20 - force * 62} ${-24 - force * 12} ${-8 - force * 30}`);
    if (bar.current) bar.current.style.width = `${state.strength * 100}%`;
    if (level.current) level.current.style.left = `${force * 100}%`;
    [state.x, state.rival].forEach((x, i) => {
      const mark = marks.current[i];
      if (mark) mark.style.left = `${Math.min(100, (x / FINISH) * 100)}%`;
    });
  };

  useFrames(phase === 'playing', (seconds) => {
    const state = race.current;
    const event = passHillTime(state, seconds);
    draw();
    if (shouts.length > 0 && (untilShout.current -= seconds) <= 0) {
      untilShout.current = SHOUT_SECONDS;
      setShout(shout + 1);
      const { who, text } = shouts[(shout + 1) % shouts.length];
      if (who) sounds.voice(who, text);
    }
    if (state.stun <= 0 && state.phase !== 'drink' && state.air <= 0 && (untilStep.current -= seconds) <= 0) {
      untilStep.current = state.phase === 'up' && !state.isRunning ? STEP_SECONDS * 2 : STEP_SECONDS;
      sounds.step();
    }
    if (event === 'exhausted' || event === 'tripped') {
      setVerdict(step[event]);
      sounds.wrong();
      soundEffects.vibrate(100);
    } else if (event === 'arrived') {
      setVerdict('');
      sounds.right();
    }
    if (state.phase === stage) return;
    setStage(state.phase);
    if (state.phase !== 'won' && state.phase !== 'lost') return;
    setPhase(state.phase);
    if (state.phase === 'won') soundEffects.playVictoryFanfare();
    else soundEffects.playDefeat();
  });

  const start = () => {
    race.current = newHillRace();
    untilShout.current = SHOUT_SECONDS;
    setShout(0);
    setStage('up');
    setVerdict('');
    setPhase('playing');
  };

  const press = () => {
    const state = race.current;
    if (state.phase === 'up') {
      state.isRunning = true;
      setVerdict('');
      return;
    }
    if (state.phase === 'down') {
      if (!jump(state)) return;
      setVerdict('');
      sounds.toss();
      return;
    }
    const result = drink(state);
    if (!result) return;
    if (result === 'sip') {
      setVerdict('¡Qué rica! Y ahora, abajo');
      sounds.gulp();
      return;
    }
    setVerdict(step[result]);
    if (result === 'eye') sounds.fizz();
    else sounds.wrong();
  };
  const release = () => {
    race.current.isRunning = false;
  };

  const orders = {
    up: isSteep(race.current.x) ? 'Cuesta dura: corre a ratos y descansa' : 'Mantén pulsado para correr. Suelta para coger aire',
    drink: 'Bebe cuando la marca esté en lo verde',
    down: 'Toca para saltar las piedras',
    won: '',
    lost: '',
  };
  const path = Array.from({ length: (FINISH + 100) / 3 }, (_, i) => -40 + i * 3).map((x) => `${x * ACROSS} ${-heightAt(x) * UP}`);
  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || orders[stage]}
      onStart={start}
      controls={
        <>
          <div className="story-meter" aria-hidden="true">
            {stage === 'drink' ? (
              <>
                <span className="story-meter-zone" style={{ left: `${SIP[0] * 100}%`, width: `${(SIP[1] - SIP[0]) * 100}%` }} />
                <span ref={level} className="story-meter-mark" />
              </>
            ) : (
              <span ref={bar} className="story-meter-fill" />
            )}
          </div>
          <button
            type="button"
            className="story-button main story-tug-button"
            onPointerDown={press}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => event.key === 'Enter' && !event.repeat && press()}
            onKeyUp={release}
          >
            {{ up: '¡Corre!', drink: '¡Bebe!', down: '¡Salta!', won: '', lost: '' }[stage]}
          </button>
        </>
      }
    >
      <div className="story-route" aria-hidden="true">
        <span>Salida</span>
        <div>
          {['is-me', ''].map((name, i) => (
            <span key={i} ref={(mark) => void (marks.current[i] = mark)} className={name} />
          ))}
        </div>
        <span>Meta</span>
      </div>
      <Arena height={HEIGHT} className="story-hill">
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="3" strokeLinejoin="round">
          <path fill="#a9c7a0" stroke="none" d="M0 190Q70 130 150 176T360 150V300H0Z" />
          <g ref={ground} transform={`translate(${MY_X} ${GROUND_Y})`}>
            <path fill="#d8b879" d={`M${path.join('L')}V900H-400Z`} />
            <path fill="none" stroke="#8fa85a" strokeWidth="7" d={`M${path.join('L')}`} transform="translate(0 4)" />
            {Array.from({ length: 15 }, (_, i) => -12 + i * 16 + (i % 3) * 3).map((x) => (
              <g key={x} transform={`translate(${x * ACROSS} ${-heightAt(x) * UP + 30 + (Math.abs(x) % 4) * 7})`}>
                <path fill="#6f8f45" d="M0 0Q-14 -4 -10 -16Q0 -26 10 -16Q14 -4 0 0Z" />
              </g>
            ))}
            {ROCKS.map((x) => (
              <path key={x} fill="#8d8f98" transform={`translate(${x * ACROSS} ${-heightAt(x) * UP})`} d="M-15 5L-11 -12L1 -19L12 -10L16 6Z" />
            ))}
            <g transform={`translate(${(TOP + 4) * ACROSS} ${-heightAt(TOP) * UP})`}>
              <path ref={jet} fill="none" stroke="#5fb4d8" strokeWidth="7" strokeLinecap="round" transform="translate(-4 -38)" />
              <path fill="#c9a876" d="M-14 2V-34H16V2Z" />
              <path fill="#8d8f98" d="M-18 -34H20V-43H-18Z" />
            </g>
            <g transform={`translate(${FINISH * ACROSS} 0)`}>
              <path d="M0 0V-84" strokeWidth="5" />
              <path fill="#c8432b" d="M0 -84L44 -70L0 -56Z" />
            </g>
          </g>
        </svg>
        <div ref={rivalRef} className="story-runner">
          <CastFigure member={rival} />
          {step.isCarefree && <BusyHands />}
        </div>
        {watcher && (
          <div ref={watcherRef} className="story-runner">
            <CastFigure member={watcher} />
          </div>
        )}
        {shouts.length > 0 && phase === 'playing' && (
          <p key={shout} className={`story-shout ${shouts[shout % shouts.length].who === step.watcher ? '' : 'is-rival'}`}>
            {shouts[shout % shouts.length].text}
          </p>
        )}
        <div
          ref={(element) => {
            myRef.current = element;
            if (element && phase === 'ready') draw();
          }}
          className="story-runner is-me"
        >
          {me}
        </div>
      </Arena>
    </Contest>
  );
};
