import React from 'react';
import type { GameMode } from '../modes/types';
import { soundEffects } from '../services/soundEffects';
import { VersionBadge } from './VersionBadge';

interface ModeChooserProps {
  modes: GameMode[];
  onChoose: (mode: GameMode) => void;
}

export const ModeChooser: React.FC<ModeChooserProps> = ({ modes, onChoose }) => (
  <div className="w-screen h-screen overflow-y-auto bg-hud-dark p-4 sm:p-8 flex flex-col gap-6">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <img src="/assets/icons/app/app-logo.png" alt="" className="w-8 h-8 object-contain" />
        <span className="text-lg font-bold text-white">Utopia</span>
      </div>
      <VersionBadge />
    </div>
    <div className="my-auto w-full max-w-md mx-auto flex flex-col gap-4 pb-6">
      <h1 className="text-3xl font-bold text-white">¿A qué jugamos?</h1>
      {modes.map((mode) => (
        <button
          key={mode.id}
          type="button"
          onClick={() => {
            soundEffects.initOnUserInteraction();
            onChoose(mode);
          }}
          className="flex items-center gap-4 p-4 rounded-2xl bg-hud-panel border-2 border-hud-border hover:border-hud-cyan focus-visible:border-hud-cyan text-left active:scale-[0.98] transition-all"
        >
          <img src={mode.cover} alt="" className="w-20 h-20 shrink-0 rounded-xl object-contain" />
          <span className="flex flex-col gap-1">
            <span className="text-xl font-bold text-white leading-tight">{mode.name}</span>
            {mode.tagline && <span className="text-base text-slate-300 leading-snug">{mode.tagline}</span>}
            {mode.isLocked && <span className="text-base font-bold text-hud-cyan leading-snug">🔒 Hace falta una clave</span>}
          </span>
        </button>
      ))}
    </div>
  </div>
);
