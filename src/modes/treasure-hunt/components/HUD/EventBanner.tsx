import React from 'react';
import type { Game } from '../../hooks/useGame';
import type { Player } from '../../../../types/game';

const STYLES = {
  golden_chest: 'bg-amber-950/90 border-amber-400 text-amber-100',
  loose_monster: 'bg-red-950/90 border-red-500 text-red-100',
  fog: 'bg-slate-800/95 border-slate-300 text-slate-100',
};

/** Aviso del evento en curso, con el tiempo que le queda. */
export const EventBanner: React.FC<{ game: Game; myPlayer: Player }> = ({ game, myPlayer }) => {
  const { activeEvent, eventSecondsLeft, goldenChestDistance, huntedPlayer } = game;
  if (!activeEvent) return null;

  const isHunted = huntedPlayer?.id === myPlayer.id;
  const { title, detail } = {
    golden_chest: {
      title: '¡Cofre dorado!',
      detail: `Vale por 2. El primero que llegue se lo queda${
        goldenChestDistance === null ? '.' : `: está a ${Math.round(goldenChestDistance)} m.`
      }`,
    },
    loose_monster: {
      title: '¡Monstruo suelto!',
      detail: isHunted
        ? 'Viene a por ti. En un refugio estás a salvo.'
        : huntedPlayer
        ? `Va a por ${huntedPlayer.nickname}. ¡Aprovecha!`
        : 'Busca a quien va en cabeza.',
    },
    fog: { title: '¡Niebla!', detail: 'Solo ves lo que tienes cerca.' },
  }[activeEvent.type];

  return (
    <div
      role="status"
      className={`pointer-events-auto w-full border-2 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md flex items-center gap-3 font-mono ${
        STYLES[activeEvent.type]
      }`}
    >
      <div className="flex-1 min-w-0">
        <span className="block text-xs font-black uppercase tracking-wider">{title}</span>
        <span className="block text-[11px] leading-tight">{detail}</span>
      </div>
      <span className="shrink-0 text-sm font-black tabular-nums" aria-label="Tiempo restante">
        {Math.floor(eventSecondsLeft / 60)}:{String(eventSecondsLeft % 60).padStart(2, '0')}
      </span>
    </div>
  );
};
