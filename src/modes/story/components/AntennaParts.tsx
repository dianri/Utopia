import React from 'react';
import type { AntennaPart } from '../services/chapter';

/** Dibujadas alrededor de su centro, al tamaño de la antena montada. */
const Mast = () => (
  <>
    <path d="M-5 -56H5V56H-5Z" fill="#d9a05b" />
    <path d="M-5 -56Q0 -66 5 -56V-38H-5Z" fill="#c8432b" />
  </>
);
const Dish = () => (
  <>
    <path d="M-44 -4H-58V8H-42M44 -4H58V8H42" fill="none" stroke="#2b1b2f" strokeWidth="11" />
    <path d="M-44 -4H-58V8H-42M44 -4H58V8H42" fill="none" stroke="#d9282b" strokeWidth="5" />
    <path d="M-46 -4Q-38 22 0 22T46 -4Z" fill="#7d838f" />
    <ellipse cy="-4" rx="46" ry="13" fill="#d5dae2" />
    <ellipse cy="-2" rx="34" ry="7" fill="#aab1bd" stroke="none" />
  </>
);
const Router: React.FC<{ isOn?: boolean }> = ({ isOn }) => (
  <>
    <path d="M-18 -6L-24 -34M18 -6L24 -34" fill="none" strokeWidth="6" />
    <rect x="-30" y="-8" width="60" height="24" rx="6" fill="#f4efe2" />
    <g fill={isOn ? '#3fbf6b' : '#d9282b'} strokeWidth="2">
      <circle cx="-16" cy="4" r="4" />
      <circle cx="0" cy="4" r="4" />
      <circle cx="16" cy="4" r="4" />
    </g>
  </>
);
const Coil = () => (
  <g fill="none">
    {['#2b1b2f', '#f2b632'].map((color, i) => (
      <path key={color} stroke={color} strokeWidth={i ? 5 : 11} d="M-24 0A24 20 0 1 1 24 0A24 20 0 1 1 -24 0M-13 0A13 10 0 1 1 13 0A13 10 0 1 1 -13 0M20 12Q28 30 44 24" />
    ))}
  </g>
);

const ICONS: Record<AntennaPart, React.ReactNode> = {
  mast: (
    <g transform="rotate(40) scale(0.85)">
      <Mast />
    </g>
  ),
  dish: <Dish />,
  cable: <Coil />,
  router: (
    <g transform="translate(0 8) scale(1.3)">
      <Router />
    </g>
  ),
};

export const PartIcon: React.FC<{ part: AntennaPart }> = ({ part }) => (
  <svg viewBox="-64 -56 128 112" className="story-part-icon" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {ICONS[part]}
  </svg>
);

/** Centro del hueco de cada pieza, desde el pie del mástil. */
export const PART_SPOTS: Record<AntennaPart, [x: number, y: number]> = {
  mast: [0, -52],
  dish: [0, -116],
  cable: [40, -66],
  router: [78, -14],
};

const WIRE_UP = 'M4 -98C46 -92 44 -52 5 -30';
/** Del mástil, esté como esté de inclinado, al rúter. */
const wireDown = (tilt: number) => {
  const angle = (tilt * Math.PI) / 180;
  const x = 5 * Math.cos(angle) + 30 * Math.sin(angle);
  const y = 5 * Math.sin(angle) - 30 * Math.cos(angle);
  return `M${x} ${y}C20 0 34 2 50 -8`;
};
const Wire: React.FC<{ path: string }> = ({ path }) => (
  <g fill="none">
    <path strokeWidth="9" d={path} />
    <path stroke="#f2b632" strokeWidth="4" d={path} />
  </g>
);

interface RigProps {
  parts: AntennaPart[];
  /** Inclinación en grados; el rúter se queda en el suelo. */
  tilt?: number;
  isOn?: boolean;
  /** Se inclina con la antena, por ejemplo las ondas de la señal. */
  children?: React.ReactNode;
}

/** La antena con las piezas puestas hasta ahora. El origen es el pie del mástil. */
export const Rig: React.FC<RigProps> = ({ parts, tilt = 0, isOn, children }) => {
  const at = (part: AntennaPart) => `translate(${PART_SPOTS[part].join(' ')})`;
  return (
    <g stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <g transform={`rotate(${tilt})`}>
        {parts.includes('mast') && <g transform={at('mast')}><Mast /></g>}
        {parts.includes('cable') && <Wire path={WIRE_UP} />}
        {parts.includes('dish') && <g transform={at('dish')}><Dish /></g>}
        {children}
      </g>
      {parts.includes('cable') && <Wire path={wireDown(tilt)} />}
      {parts.includes('router') && <g transform={at('router')}><Router isOn={isOn} /></g>}
    </g>
  );
};
