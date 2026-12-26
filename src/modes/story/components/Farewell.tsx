import React, { useEffect, useState } from 'react';
import { usePlayers } from '../hooks/usePlayers';
import { toAvatarId } from '../services/avatars';
import type { Balloon, CastMember, StepOf } from '../services/chapter';
import { faceOf, notCast } from '../services/roles';
import type { StoryCast } from '../services/roles';
import { sounds } from '../services/sounds';
import { BALLOON_COLORS, BalloonShape } from './BalloonShape';
import { Bulbs } from './Bulbs';
import { CastFigure, Character } from './Character';
import { TableTop } from './Feast';

/** Quienes juegan de verdad y caben a la mesa. */
const SEATS = 8;
/** Milisegundos que tarda el globo en perderse de vista. */
const RISE = 7000;

interface FarewellProps {
  step: StepOf<'farewell'>;
  crowd: CastMember[];
  /** De donde salen las caras de quienes no están en `crowd`. */
  casting: StoryCast;
  me: React.ReactNode;
  balloon?: Balloon;
  onDone: () => void;
}

/** Toda la gente a la mesa, quien juega de verdad también. Se cuenta algo, línea a línea, y se suelta el globo. */
export const Farewell: React.FC<FarewellProps> = ({ step, crowd, casting, me, balloon, onDone }) => {
  const players = notCast(usePlayers(), crowd).slice(0, SEATS);
  const [line, setLine] = useState(0);
  const [stage, setStage] = useState<'telling' | 'rising' | 'gone'>('telling');
  const isLast = line === step.lines.length - 1;

  useEffect(() => sounds.chord(line), [line]);
  useEffect(() => {
    if (stage !== 'rising') return;
    const chords = [0, 1700, 3400, 5100].map((wait, i) => setTimeout(() => sounds.chord(i), wait));
    const timer = setTimeout(() => setStage('gone'), RISE);
    return () => [...chords, timer].forEach(clearTimeout);
  }, [stage]);

  return (
    <main className="story-panel story-farewell">
      <div className="story-board story-supper">
        <svg viewBox="0 0 360 330" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <path fill="#c08a5c" d="M-6 190Q80 120 170 168T366 150V336H-6Z" />
          <path fill="#8f9b4f" d="M-6 216Q160 188 366 214V336H-6Z" />
          <path fill="#fff6e0" d="M246 178V122H334V178Z" />
          <path fill="#c8432b" d="M236 124L290 88L344 124Z" />
          <path fill="#ffe28a" d="M262 136H284V156H262ZM300 136H320V178H300Z" />
          <Bulbs total={9} lit={9} />
        </svg>
        <div className="story-seats">
          {players.map((player, i) => (
            <span key={`p${i}`}>
              <Character avatar={toAvatarId(player.avatar)} portrait={faceOf(casting, player)} bust />
              <small>{player.nickname}</small>
            </span>
          ))}
          {crowd.map((member, i) => (
            <span key={i}>
              <CastFigure member={member} bust />
              {member.person && <small>{member.person.nickname}</small>}
            </span>
          ))}
        </div>
        <div className="is-me">{me}</div>
        <svg viewBox="0 100 360 76" className="story-supper-table" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <TableTop />
        </svg>
        <svg viewBox="-16 -16 112 156" className={`story-released ${stage === 'telling' ? '' : 'is-rising'}`} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
          <BalloonShape {...(balloon ?? { color: BALLOON_COLORS[0].id, pattern: 'plain' })} />
        </svg>
      </div>
      <p key={stage === 'telling' ? line : stage} className="story-telling" role="status">
        {stage === 'telling' ? step.lines[line] : step.last}
      </p>
      {stage === 'telling' ? (
        <button type="button" className="story-button main" onClick={() => (isLast ? setStage('rising') : setLine(line + 1))}>
          {isLast ? step.release : 'Seguir'}
        </button>
      ) : (
        <button type="button" className="story-button main" style={{ visibility: stage === 'gone' ? undefined : 'hidden' }} onClick={onDone}>
          Seguir
        </button>
      )}
    </main>
  );
};
