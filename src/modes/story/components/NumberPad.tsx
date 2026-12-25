import React, { useEffect, useRef } from 'react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Backspace', '0', 'Enter'];

interface NumberPadProps {
  value: string;
  digits: number;
  isDisabled: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
}

/** Teclado de números en pantalla, para que el del móvil no tape el juego. También vale el del ordenador. */
export const NumberPad: React.FC<NumberPadProps> = ({ value, digits, isDisabled, onChange, onSend }) => {
  const press = (key: string) => {
    if (isDisabled) return;
    if (key === 'Enter') value && onSend();
    else if (key === 'Backspace') onChange(value.slice(0, -1));
    else if (value.length < digits) onChange(value === '0' ? key : value + key);
  };
  const latest = useRef(press);
  latest.current = press;

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (!KEYS.includes(event.key)) return;
      event.preventDefault();
      latest.current(event.key);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  return (
    <div className="story-pad">
      <output aria-label="Tu número">{value || '?'}</output>
      {KEYS.map((key) => (
        <button
          key={key}
          type="button"
          className={key === 'Enter' ? 'is-send' : ''}
          aria-label={key === 'Backspace' ? 'Borrar' : undefined}
          disabled={isDisabled || (key === 'Enter' && !value)}
          onPointerDown={(event) => {
            event.preventDefault();
            press(key);
          }}
          // Los lectores de pantalla no mandan toques
          onClick={(event) => event.detail === 0 && press(key)}
        >
          {key === 'Backspace' ? '⌫' : key === 'Enter' ? 'Decir' : key}
        </button>
      ))}
    </div>
  );
};
