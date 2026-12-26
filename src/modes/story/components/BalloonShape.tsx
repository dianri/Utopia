import React, { useId, useMemo } from 'react';
import { readDrawing } from '../services/balloonArt';
import type { Balloon } from '../services/chapter';

const PAINT = '#fff6e0';

export const BALLOON_COLORS = [
  { id: '#d9482b', name: 'Rojo' },
  { id: '#f2b632', name: 'Amarillo' },
  { id: '#4f9a4a', name: 'Verde' },
  { id: '#3b7fc4', name: 'Azul' },
  { id: '#7a4bb0', name: 'Morado' },
  { id: '#e87aa8', name: 'Rosa' },
];

export const BALLOON_PATTERNS = [
  { id: 'plain', name: 'Liso', shape: null },
  {
    id: 'dots',
    name: 'Lunares',
    shape: (
      <g fill={PAINT}>
        {[[10, 20], [50, 5], [70, 45], [30, 55], [5, 75], [55, 90]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="9" />
        ))}
      </g>
    ),
  },
  { id: 'stripes', name: 'Rayas', shape: <path fill={PAINT} d="M-30 5H110V22H-30ZM-30 45H110V62H-30ZM-30 85H110V102H-30Z" /> },
  { id: 'star', name: 'Estrella', shape: <path fill={PAINT} d="M40 12l11 23l25 4l-18 18l4 25l-22-12l-22 12l4-25l-18-18l25-4Z" /> },
  { id: 'heart', name: 'Corazón', shape: <path fill={PAINT} d="M40 84Q0 52 12 28Q26 12 40 34Q54 12 68 28Q80 52 40 84Z" /> },
  {
    id: 'face',
    name: 'Cara',
    shape: (
      <>
        <g fill="#2b1b2f">
          <circle cx="22" cy="38" r="7" />
          <circle cx="58" cy="38" r="7" />
        </g>
        <path fill="none" stroke="#2b1b2f" strokeWidth="6" strokeLinecap="round" d="M16 62Q40 86 64 62" />
      </>
    ),
  },
];

/** Dónde va cada tirita y su giro; a partir de la tercera ya no se ven más. */
export const PATCHES = [[58, 66, -38], [18, 74, 30], [54, 20, 14]];

export const Plaster: React.FC = () => (
  <>
    <rect x="-19" y="-7" width="38" height="14" rx="7" fill="#f0c4a0" strokeWidth="3" />
    <rect x="-6" y="-7" width="12" height="14" fill="#fff6e0" stroke="none" />
  </>
);

/** Globo de 80 × 130, para usar dentro de un SVG. */
export const BalloonShape: React.FC<Balloon> = ({ color, pattern, drawing, patches = 0 }) => {
  const clip = useId();
  const strokes = useMemo(() => readDrawing(drawing ?? ''), [drawing]);
  const outline = 'M40 -10Q92 -8 90 45Q86 92 40 116Q-6 92 -10 45Q-12 -8 40 -10Z';
  return (
    <>
      <clipPath id={clip}>
        <path d={outline} />
      </clipPath>
      <path fill={color} d="M40 114l-11 17h22Z" />
      <path fill={color} stroke="none" d={outline} />
      <g clipPath={`url(#${clip})`} stroke="none">
        {BALLOON_PATTERNS.find(({ id }) => id === pattern)?.shape}
        {strokes.map((stroke, i) => (
          <path key={i} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round" d={stroke.path} />
        ))}
      </g>
      {PATCHES.slice(0, patches).map(([x, y, turn]) => (
        <g key={turn} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <Plaster />
        </g>
      ))}
      <path fill="none" d={outline} />
      <path fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".7" d="M5 30Q8 10 24 6" />
    </>
  );
};
