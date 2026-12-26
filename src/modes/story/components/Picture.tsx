import React from 'react';
import type { PictureKind } from '../services/chapter';
import { Spider } from './CaveEscape';
import { Clue } from './Clue';
import { Lamp } from './Lamp';
import { Shade } from './Shade';

const Drawn: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
    {children}
  </svg>
);

const PICTURES: Record<PictureKind, React.ReactNode> = {
  lamp: <Lamp isLit />,
  blanket: <Clue icon="blanket" />,
  plants: <Shade kind="plants" isKnown />,
  tractor: <Shade kind="tractor" isKnown />,
  cola: (
    <Drawn>
      <path fill="#d9282b" d="M30 18H70L74 28V84L68 92H32L26 84V28Z" />
      <path fill="#d8dde0" d="M32 10H68L70 18H30Z" />
      <path fill="none" stroke="#fff" strokeWidth="8" d="M30 62Q46 40 70 50" />
    </Drawn>
  ),
  guitar: (
    <Drawn>
      <path fill="#6b4630" d="M58 34L82 8L92 18L66 42Z" />
      <path fill="#c98a4b" d="M46 34Q60 30 66 42Q72 52 62 58Q66 78 46 90Q26 96 12 82Q2 66 14 50Q24 34 42 40Z" />
      <circle cx="42" cy="60" r="10" fill="#2b1b2f" />
      <path fill="none" strokeWidth="3" d="M24 78L78 22" />
    </Drawn>
  ),
  wall: (
    <Drawn>
      <path fill="#b9a184" d="M6 34Q26 22 48 32Q72 20 94 34V86H6Z" />
      <path fill="none" d="M6 52H94M6 69H94M34 34V52M66 32V52M20 52V69M50 52V69M80 52V69M34 69V86M66 69V86" />
    </Drawn>
  ),
  spider: (
    <Drawn>
      <path d="M50 0V40" />
      <Spider x={50} y={56} size={2.3} />
    </Drawn>
  ),
};

/** Dibujo de una carta. */
export const Picture: React.FC<{ kind: PictureKind }> = ({ kind }) => <span className="story-picture">{PICTURES[kind]}</span>;
