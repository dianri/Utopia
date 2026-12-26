import React from 'react';
import type { ClueIcon } from '../services/chapter';

const Foot = () => (
  <>
    <path d="M-9 14Q-13 -8 -3 -18Q9 -22 10 -6Q10 4 6 14Z" />
    <path d="M-8 19H6Q8 30 -1 31Q-9 30 -8 19Z" />
  </>
);

const DRAWINGS: Record<ClueIcon, React.ReactNode> = {
  napkin: (
    <>
      <path fill="#fff" d="M10 22L70 10L90 72L28 90Z" />
      <path fill="#dfe8ee" d="M70 10L90 72L74 60Z" />
      <path fill="none" stroke="#3b7fc4" strokeWidth="4" strokeLinecap="round" d="M26 36Q34 28 40 34T54 30M31 50Q40 42 46 48T64 43M36 64Q42 58 50 62" />
    </>
  ),
  shells: (
    <>
      {[[26, 34, -30], [62, 24, 35], [48, 54, 80], [22, 72, 20], [76, 66, -20]].map(([x, y, turn]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <path fill="#fff6e0" d="M-15 0Q-4 -12 16 0Q-4 12 -15 0Z" />
          <path fill="none" strokeWidth="3" d="M-9 0H8M-4 -4L5 -3M-4 4L5 3" />
        </g>
      ))}
    </>
  ),
  footprints: (
    <g fill="#8a5a34">
      <g transform="translate(32 62) rotate(-8)">
        <Foot />
      </g>
      <g transform="translate(68 32) scale(-1 1) rotate(-8)">
        <Foot />
      </g>
    </g>
  ),
  blanket: (
    <>
      <path fill="#c8432b" d="M14 30L80 18L90 70L24 86Z" />
      <path fill="none" stroke="#fff1d6" strokeWidth="6" d="M36 26L46 81M60 22L70 75M17 48L84 35M20 67L87 53" />
      <path fill="none" d="M14 30L80 18L90 70L24 86Z" />
    </>
  ),
  batteries: (
    <>
      {[30, 66].map((x) => (
        <g key={x}>
          <path fill="#d8dde0" d={`M${x - 6} 14h12v10h-12Z`} />
          <path fill="#2f7d4f" d={`M${x - 14} 24h28v62h-28Z`} />
          <path fill="#f2b632" d={`M${x - 14} 24h28v20h-28Z`} />
          <path fill="none" stroke="#2b1b2f" d={`M${x} 28v12M${x - 6} 34h12`} />
        </g>
      ))}
    </>
  ),
  omelette: (
    <>
      <ellipse cx="50" cy="66" rx="42" ry="20" fill="#fff" />
      <path fill="#d9962b" d="M18 48V62Q50 82 82 62V48Z" />
      <ellipse cx="50" cy="48" rx="32" ry="15" fill="#f2c84b" />
      <path fill="none" stroke="#d9962b" strokeLinecap="round" d="M34 46h8M52 52h9M54 41h7" />
    </>
  ),
  keyRing: (
    <>
      <path fill="#f2b632" fillRule="evenodd" d="M50 18a30 30 0 1 0 .1 0ZM50 34a14 14 0 1 1 -.1 0Z" />
      <path fill="#f2b632" d="M43 76h14v12l-7 -5l-7 5Z" />
    </>
  ),
  keyStem: <path fill="#f2b632" d="M43 8l7 6l7 -6v84l-7 -6l-7 6Z" />,
  keyTeeth: <path fill="#f2b632" d="M34 12l8 6l8 -6v14h30v18H60v10h20v18H50v14H34Z" />,
  key: (
    <g transform="rotate(38 50 50)">
      <path fill="#f2b632" d="M44 42h12v52h-12ZM56 66h16v9H56ZM56 81h20v9H56Z" />
      <path fill="#f2b632" fillRule="evenodd" d="M50 2a21 21 0 1 0 .1 0ZM50 14a9 9 0 1 1 -.1 0Z" />
    </g>
  ),
  whistle: (
    <>
      <path fill="none" stroke="#c8432b" strokeWidth="5" d="M28 40Q8 24 24 10Q48 0 52 34" />
      <path fill="#f2b632" d="M40 34H92V52H70Q70 84 42 84Q16 82 16 58Q18 36 40 34Z" />
      <circle cx="42" cy="59" r="11" fill="#2b1b2f" />
      <path fill="none" stroke="#fff6e0" strokeWidth="4" d="M56 42H74" />
    </>
  ),
};

/** Dibujo de una pista o de un objeto. */
export const Clue: React.FC<{ icon: ClueIcon }> = ({ icon }) => (
  <svg viewBox="0 0 100 100" className="story-clue" aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
    {DRAWINGS[icon]}
  </svg>
);
