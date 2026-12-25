import React, { useState } from 'react';

const COLORS = ['#d9482b', '#f2b632', '#4f9a4a', '#3b7fc4', '#e87aa8'];
const PIECES = 28;

/** Una sola lluvia de papelitos, solo con CSS. */
export const Confetti: React.FC = () => {
  const [pieces] = useState(() =>
    Array.from({ length: PIECES }, (_, i) => ({
      left: `${(i + Math.random()) * (100 / PIECES)}%`,
      background: COLORS[i % COLORS.length],
      animationDelay: `${Math.random() * 0.7}s`,
      animationDuration: `${1.7 + Math.random() * 1.1}s`,
    }))
  );
  return (
    <div className="story-confetti" aria-hidden="true">
      {pieces.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  );
};
