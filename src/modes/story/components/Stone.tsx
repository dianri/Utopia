import React from 'react';

/** Piedra de color pulida. */
export const Stone: React.FC<{ color: string; className?: string }> = ({ color, className }) => (
  <svg viewBox="0 0 120 100" className={className} aria-hidden="true" stroke="#2b1b2f" strokeWidth="5" strokeLinejoin="round">
    <path fill={color} d="M22 34Q40 6 72 12Q108 18 110 52Q110 86 70 90Q22 94 12 66Q8 48 22 34Z" />
    <path fill="#fff" fillOpacity=".45" stroke="none" d="M32 36Q46 18 68 22Q50 28 42 46Q34 48 32 36Z" />
    <path fill="#2b1b2f" fillOpacity=".16" stroke="none" d="M20 70Q60 84 104 58Q100 84 68 86Q32 88 20 70Z" />
  </svg>
);
