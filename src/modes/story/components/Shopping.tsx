import React from 'react';
import type { Purchase } from '../services/chapter';

/** Cada compra, dibujada en un cuadro de 26 x 30 apoyado abajo. */
const DRAWINGS: Record<Purchase, React.ReactNode> = {
  cola: (
    <>
      <rect x="6" y="6" width="15" height="24" rx="3" fill="#d9282b" />
      <path d="M6 20Q13 13 21 18" fill="none" stroke="#fff" />
    </>
  ),
  snacks: (
    <>
      <path d="M4 5H22L20 30H6Z" fill="#f2b632" />
      <circle cx="13" cy="18" r="4" fill="#fff6e0" />
    </>
  ),
  umbrella: (
    <>
      <path d="M13 0V-22" fill="none" />
      <path d="M13 30L6 2Q13-6 20 2Z" fill="#4f7fb0" />
    </>
  ),
  ice: (
    <>
      <path d="M3 8L8 3H20L24 8V30H3Z" fill="#d8f1f8" />
      <path d="M8 14H14V20H8ZM14 21H20V27H14Z" fill="#8fd0e6" strokeWidth="2" />
    </>
  ),
  torch: <path d="M8 30V14L4 8V2H22V8L18 14V30Z" fill="#8a8f98" />,
  plant: (
    <>
      <path d="M13 18Q-4 12 2-6Q13-2 13 18Q13-8 24-10Q30 10 13 18Z" fill="#4f9a4a" />
      <path d="M4 17H22L19 30H7Z" fill="#c77b4a" />
    </>
  ),
  mop: (
    <>
      <path d="M13 30V-8" fill="none" />
      <path d="M5-8H21L25-30L18-24L13-32L8-24L1-30Z" fill="#fff6e0" />
    </>
  ),
  melon: (
    <>
      <ellipse cx="13" cy="17" rx="17" ry="13" fill="#7fb04c" />
      <path d="M-2 14Q13 6 28 14M-2 21Q13 28 28 21" fill="none" stroke="#4f7a30" />
    </>
  ),
};

const PER_ROW = 3;
/** Más allá, lo nuevo tapa a lo de abajo. */
const MOST = 12;

/** Lo que asoma por el maletero. Cada compra llega volando desde la tienda; va dentro del dibujo del coche. */
export const Cargo: React.FC<{ items: Purchase[] }> = ({ items }) => (
  <g strokeWidth="3">
    {items.map((item, i) => {
      const slot = i % MOST;
      const row = Math.floor(slot / PER_ROW);
      return (
        <g key={i} transform={`translate(${6 + (slot % PER_ROW) * 13 + (row % 2) * 4} ${24 - row * 19})`}>
          <g className="story-purchase">{DRAWINGS[item]}</g>
        </g>
      );
    })}
  </g>
);

export const Shop: React.FC<{ name: string }> = ({ name }) => (
  <svg viewBox="0 0 150 130" className="story-shop" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" aria-hidden="true">
    <path fill="#f3dfb4" d="M6 28H144V130H6Z" />
    <path fill="#ffe28a" d="M16 66H84V108H16Z" />
    <path fill="none" strokeWidth="3" d="M16 87H84" />
    <path fill="#d9282b" strokeWidth="2" d="M23 72H31V87H23ZM35 72H43V87H35ZM62 94H76V108H62Z" />
    <path fill="#4f9a4a" strokeWidth="2" d="M52 75H60V87H52ZM66 71H74V87H66ZM24 95H34V108H24ZM42 97H52V108H42Z" />
    <path fill="#6a4b7a" d="M96 66H134V130H96Z" />
    <path fill="#c8432b" d="M2 46H148L142 62H8Z" />
    <path fill="#28204f" d="M6 4H144V46H6Z" />
    <g fill="#ffe28a" stroke="none" fontWeight="800" textAnchor="middle">
      <text x="75" y="25" fontSize="20">{name}</text>
      <text x="75" y="41" fontSize="13">24 h</text>
    </g>
  </svg>
);
