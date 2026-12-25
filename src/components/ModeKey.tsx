import React, { useState } from 'react';
import { useBackButton } from '../hooks/useBackButton';
import type { GameMode } from '../modes/types';
import { unlockMode } from '../services/openModes';

const ERRORS = {
  wrong: 'Esa no es la clave.',
  wait: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
};

interface ModeKeyProps {
  mode: GameMode;
  onUnlock: () => void;
  onBack: () => void;
}

/** Pide la clave de un modo antes de entrar por primera vez. */
export const ModeKey: React.FC<ModeKeyProps> = ({ mode, onUnlock, onBack }) => {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  useBackButton(true, onBack);

  const check = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecking(true);
    setError('');
    try {
      const result = await unlockMode(mode.id, key.trim());
      if (result === 'ok') return onUnlock();
      setError(ERRORS[result]);
      setKey('');
    } catch (err) {
      console.warn('No se ha podido comprobar la clave:', err);
      setError('No se ha podido comprobar. Mira la conexión y vuelve a intentarlo.');
    }
    setIsChecking(false);
  };

  return (
    <div className="w-screen h-screen overflow-y-auto bg-hud-dark p-4 sm:p-8 flex">
      <form onSubmit={check} className="m-auto w-full max-w-md flex flex-col gap-4 text-center">
        <img src={mode.cover} alt="" className="w-28 h-28 mx-auto rounded-2xl object-contain" />
        <h1 className="text-3xl font-bold text-white">{mode.name}</h1>
        <label htmlFor="mode-key" className="text-lg text-slate-300">
          Escribe la clave para entrar
        </label>
        <input
          id="mode-key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={40}
          className="h-16 rounded-2xl bg-hud-panel border-2 border-hud-border focus:border-hud-cyan outline-none text-center text-3xl font-bold tracking-[0.3em] text-white"
        />
        {error && (
          <p role="alert" className="text-lg font-bold text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={isChecking || key.trim() === ''}
          className="h-14 rounded-2xl bg-hud-cyan text-hud-dark text-xl font-bold disabled:opacity-50"
        >
          {isChecking ? 'Comprobando…' : 'Entrar'}
        </button>
        <button type="button" onClick={onBack} className="h-12 text-lg text-slate-300 underline">
          Volver
        </button>
      </form>
    </div>
  );
};
