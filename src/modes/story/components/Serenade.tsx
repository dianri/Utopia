import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { useFrames } from '../hooks/useFrames';
import { usePower } from '../hooks/usePower';
import type { CastMember, StepOf } from '../services/chapter';
import { fallOf, isOver, MOST_MISSES, newSong, passSongTime, pluck, STRINGS, verseOf, visibleNotes } from '../services/song';
import { sounds } from '../services/sounds';
import { Arena, keep, moveTo } from './Arena';
import { CastFigure } from './Character';
import { Contest } from './Contest';
import type { Phase } from './Contest';

const HEIGHT = 400;
/** Donde hay que tocar, y por dónde salen las notas. */
const LINE = 338;
const TOP = 116;
const LANES = [78, 180, 282];
const COLORS = ['#d9482b', '#f2b632', '#3b7fc4'];

interface SerenadeProps {
  step: StepOf<'song'>;
  band: CastMember[];
  onWin: () => void;
}

/** Acompañar una canción: se toca cada cuerda cuando su nota llega a la raya. */
export const Serenade: React.FC<SerenadeProps> = ({ step, band, onWin }) => {
  const mostMisses = MOST_MISSES + (usePower('jester') ? 3 : 0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [verdict, setVerdict] = useState('');
  const [misses, setMisses] = useState(0);
  const [verse, setVerse] = useState(0);
  const [shown, setShown] = useState<number[]>([]);
  const [plucked, setPlucked] = useState<{ string: number; isRight: boolean; count: number } | null>(null);
  const song = useRef(newSong());
  const pins = useRef(new Map<number, HTMLElement>());

  const draw = () => {
    for (const note of visibleNotes(song.current)) {
      moveTo(pins.current.get(note.id), [LANES[note.string], TOP + (LINE - TOP) * fallOf(song.current, note)]);
    }
  };
  const miss = () => {
    setMisses(song.current.misses);
    setVerdict(step.missed[song.current.misses % step.missed.length]);
  };

  useFrames(phase === 'playing', (seconds) => {
    const state = song.current;
    if (passSongTime(state, seconds) > 0) miss();
    const visible = visibleNotes(state).map(({ id }) => id);
    if (visible.join() !== shown.join()) setShown(visible);
    setVerse(verseOf(state));
    draw();
    if (state.misses >= mostMisses) {
      setPhase('lost');
      soundEffects.playDefeat();
    } else if (isOver(state)) {
      setPhase('won');
      soundEffects.playVictoryFanfare();
    }
  });

  const play = (string: number) => {
    if (phase !== 'playing') return;
    const note = pluck(song.current, string);
    setPlucked({ string, isRight: note !== null, count: (plucked?.count ?? 0) + 1 });
    if (note) {
      sounds.guitar(note.pitch);
      setVerdict('¡Olé!');
    } else {
      sounds.badString();
      miss();
    }
  };

  const start = () => {
    song.current = newSong();
    setMisses(0);
    setVerse(0);
    setShown([]);
    setVerdict('');
    setPhase('playing');
  };

  return (
    <Contest
      {...{ step, phase, onWin }}
      verdict={verdict || 'Toca cada color cuando la nota llegue a la raya'}
      score={`Notas falladas: ${Math.min(misses, mostMisses)} de ${mostMisses}`}
      onStart={start}
    >
      <Arena height={HEIGHT} className="story-song">
        {band.map((member, i) => (
          <div key={i} className={`story-runner ${phase === 'playing' ? 'is-walking' : ''}`} style={{ left: `${12 + i * 76}%`, top: '26%' }}>
            <CastFigure member={member} />
          </div>
        ))}
        {phase === 'playing' && (
          <p key={verse} className="story-verse">
            {step.verses[verse % step.verses.length]}
          </p>
        )}
        <svg viewBox={`0 0 360 ${HEIGHT}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#a8642f" d="M34 118H326L342 404H18Z" />
          <path fill="none" stroke="#ffe28a" strokeWidth="5" d={LANES.map((x) => `M${x} 120V404`).join('')} />
          <path stroke="#fff6e0" strokeWidth="7" strokeLinecap="round" d={`M30 ${LINE}H330`} />
        </svg>
        {shown.map((id) => {
          const note = song.current.notes[id];
          return (
            <i
              key={id}
              ref={(element) => {
                keep(pins, id)(element);
                if (element) draw();
              }}
              className={`story-note ${note.result === 'missed' ? 'is-missed' : ''}`}
              style={{ background: COLORS[note.string] }}
            />
          );
        })}
        {Array.from({ length: STRINGS }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Cuerda ${i + 1}`}
            className="story-string"
            style={{ left: `${(i / STRINGS) * 100}%`, '--color': COLORS[i] } as React.CSSProperties}
            onPointerDown={() => play(i)}
          >
            <i key={plucked?.string === i ? plucked.count : 0} className={plucked?.string !== i ? '' : plucked.isRight ? 'is-right' : 'is-wrong'} />
          </button>
        ))}
      </Arena>
    </Contest>
  );
};
