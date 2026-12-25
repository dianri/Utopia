import React from 'react';

export const PatrolCar: React.FC = () => (
  <svg viewBox="0 0 150 84" className="story-police" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
    {/* La carrocería mira hacia donde va; el letrero no se da la vuelta */}
    <g className="story-police-body">
      <path fill="#fff" d="M6 62V42Q8 36 18 35L36 15H88L110 34L136 39Q144 42 144 50V62Z" />
      <path fill="#bfe3f2" d="M30 34L42 20H60V34ZM66 20H86L100 34H66Z" />
      <path fill="#ffe28a" strokeWidth="3" d="M134 43H143V51H134Z" />
      <path fill="#d9482b" strokeWidth="3" d="M7 43H13V51H7Z" />
    </g>
    <path fill="#2458b8" d="M14 41H132V56H14Z" />
    <text x="73" y="53" textAnchor="middle" fill="#fff" stroke="none" fontSize="14" fontWeight="800">
      POLICÍA
    </text>
    <path fill="#4a4458" d="M48 11H78V16H48Z" />
    <path className="story-siren" d="M50 3H62V12H50Z" />
    <path className="story-siren is-second" d="M64 3H76V12H64Z" />
    <g fill="#3a3140">
      <circle cx="38" cy="64" r="13" />
      <circle cx="112" cy="64" r="13" />
    </g>
    <g fill="#c9c6d6" strokeWidth="2">
      <circle cx="38" cy="64" r="5" />
      <circle cx="112" cy="64" r="5" />
    </g>
  </svg>
);
