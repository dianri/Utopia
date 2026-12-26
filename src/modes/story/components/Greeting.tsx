import React, { useEffect } from 'react';
import type { Hello } from '../hooks/useCompanions';
import { sounds } from '../services/sounds';
import { Character } from './Character';

const SHOWN_MS = 7000;

interface GreetingProps {
  hello: Hello;
  portrait: string | null;
  onReply: () => void;
  onClose: () => void;
}

/** Alguien que está en el mapa ha saludado. Se va solo. */
export const Greeting: React.FC<GreetingProps> = ({ hello, portrait, onReply, onClose }) => {
  useEffect(() => {
    sounds.right();
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [hello, onClose]);

  const { from, isReply } = hello;
  return (
    <div className="story-greeting" role="status">
      <Character avatar={from.avatar} portrait={portrait} bust />
      <p>
        <strong>{from.name}</strong> {isReply ? 'te devuelve el saludo' : 'te saluda'}
      </p>
      {!isReply && (
        <button type="button" className="story-button main" onClick={onReply}>
          Saludar
        </button>
      )}
    </div>
  );
};
