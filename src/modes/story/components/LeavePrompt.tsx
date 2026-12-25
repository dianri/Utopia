import React from 'react';
import { useBackButton } from '../../../hooks/useBackButton';

interface LeavePromptProps {
  title: string;
  text: string;
  stay: string;
  leave: string;
  onStay: () => void;
  onLeave: () => void;
}

/** Pregunta antes de salir de donde se perdería algo. Atrás otra vez es quedarse. */
export const LeavePrompt: React.FC<LeavePromptProps> = ({ title, text, stay, leave, onStay, onLeave }) => {
  useBackButton(true, onStay);
  return (
    <div className="story-leave">
      <div role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <p>{text}</p>
        <button type="button" className="story-button main" onClick={onStay}>
          {stay}
        </button>
        <button type="button" className="story-button" onClick={onLeave}>
          {leave}
        </button>
      </div>
    </div>
  );
};
