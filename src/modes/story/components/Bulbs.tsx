import React from 'react';

const COLORS = ['#ffe28a', '#ff9d7a', '#a9e0a0', '#9fd0ff', '#f3b6d6'];

/** Guirnalda de bombillas de lado a lado; se encienden las primeras `lit`. */
export const Bulbs: React.FC<{ total: number; lit: number }> = ({ total, lit }) => (
  <g>
    <path fill="none" d="M-6 14Q180 62 366 14" />
    {Array.from({ length: total }, (_, i) => {
      const k = (i + 0.5) / total;
      const x = -6 + 372 * k;
      const y = 14 + 96 * k * (1 - k);
      const isLit = i < lit;
      return (
        <g key={i}>
          {isLit && <circle cx={x} cy={y + 15} r="24" fill={COLORS[i % COLORS.length]} fillOpacity=".35" stroke="none" />}
          <path fill="#4a4458" strokeWidth="3" d={`M${x - 5} ${y - 2}h10v8h-10Z`} />
          <circle cx={x} cy={y + 15} r="10" fill={isLit ? COLORS[i % COLORS.length] : '#5c5666'} strokeWidth="3" />
        </g>
      );
    })}
  </g>
);
