import React from 'react';

export const Lamp: React.FC<{ isLit: boolean }> = ({ isLit }) => (
  <svg viewBox="0 0 60 120" className={isLit ? 'story-lamp is-lit' : 'story-lamp'} aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
    <path fill="#4a4458" d="M26 46H34V108H44V116H16V108H26Z" />
    <path fill={isLit ? '#ffe28a' : '#6b6880'} d="M16 14H44L38 46H22Z" />
    <path fill="#4a4458" d="M12 14Q30 -4 48 14Z" />
  </svg>
);
