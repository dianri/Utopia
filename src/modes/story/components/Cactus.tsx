import React from 'react';

/** Cactus en flor, en mitad de la calle. */
export const Cactus: React.FC = () => (
  <svg viewBox="0 0 80 100" className="story-cactus" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
    <path fill="#4f9a4a" d="M29 92V26Q29 10 41 10Q53 10 53 26V58H58Q62 58 62 53V40Q62 32 69 32Q76 32 76 40V56Q76 71 61 71H53V92Z" />
    <path fill="#4f9a4a" d="M29 76H20Q5 76 5 60V48Q5 40 12 40Q19 40 19 48V58Q19 62 23 62H29" />
    <path fill="none" stroke="#fff6e0" strokeWidth="3" d="M41 26V32M41 44V50M41 62V68M12 50V54M69 44V48M35 36L33 34M47 54L49 52M35 72L33 74" />
    <circle cx="41" cy="9" r="6" fill="#e87aa8" />
    <path fill="#c8704b" d="M20 86H62L57 98H25Z" />
  </svg>
);
