import React, { useEffect, useState } from 'react';
import { useBackButton } from '../../../../hooks/useBackButton';
import type { Game } from '../../hooks/useGame';
import { TREASURE_HUNT_CONTENT } from '../../content';

const SEEN_KEY = 'utopia_rules_seen';

const hasSeenRules = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true;
  }
};

/** Reglas en tres pantallas, más una si la sala tiene eventos. Salen solas la primera vez que se entra en una sala. */
export const HowToPlay: React.FC<{ game: Game }> = ({ game }) => {
  const { room, showHowToPlay, setShowHowToPlay } = game;
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (room?.id && !hasSeenRules()) setShowHowToPlay(true);
  }, [room?.id]);

  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Ignorar
    }
    setShowHowToPlay(false);
    setPage(0);
  };
  useBackButton(showHowToPlay, close);

  if (!showHowToPlay) return null;

  const pages = [
    {
      image: TREASURE_HUNT_CONTENT.icons.chestActive,
      title: 'Abre más cofres que nadie',
      lines: [
        'Hay 3 cofres y aparecen de uno en uno. Gana quien más abra.',
        'Cada cofre tiene 6 cerrojos. El punto es para quien resuelve el último, aunque otro haya hecho los demás.',
      ],
    },
    {
      image: TREASURE_HUNT_CONTENT.monsters[0].visual.icon,
      title: 'Cuidado con el monstruo',
      lines: [
        room?.movementMode === 'gps'
          ? 'Te mueves caminando de verdad, con el GPS del móvil.'
          : 'Toca el mapa para moverte.',
        'Un monstruo guarda cada cofre. Si te acercas empieza el combate: tócalo para disparar.',
        'Pasa por encima de las cajas para conseguir armas y botiquines.',
      ],
    },
    {
      image: TREASURE_HUNT_CONTENT.icons.hospital,
      title: 'Los demás son rivales',
      lines: [
        'Si te acercas a otro jugador empieza un duelo.',
        'En los refugios y en el hospital nadie puede atacarte.',
        'Si caes, sigues en juego: ve al hospital y te curas.',
      ],
    },
    ...(room && !room.eventsEnabled
      ? []
      : [
          {
            image: '/assets/icons/hud/hud-trophy.png',
            title: 'Cada pocos minutos, un evento',
            lines: [
              'Cofre dorado: vale por 2 y es del primero que llegue.',
              'Monstruo suelto: persigue un minuto a quien más cofres tiene.',
              'Niebla: durante un minuto solo ves lo que tienes cerca.',
            ],
          },
        ]),
  ];
  const { image, title, lines } = pages[page];
  const isLast = page === pages.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cómo se juega"
      className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="my-auto w-full max-w-sm bg-hud-dark border border-hud-cyan/50 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between text-xs font-mono text-slate-300">
          <span>
            {page + 1} de {pages.length}
          </span>
          <button type="button" onClick={close} className="py-2 px-3 -mr-3 -my-2 underline underline-offset-4">
            Saltar
          </button>
        </div>
        <img src={image} alt="" className="w-20 h-20 object-contain self-center" />
        <h2 className="text-lg font-black text-white text-center text-balance">{title}</h2>
        <ul className="flex flex-col gap-2 text-sm text-slate-200 leading-snug min-h-[9rem]">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => (isLast ? close() : setPage(page + 1))}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-hud-cyan to-teal-400 text-black font-mono font-black text-sm uppercase tracking-wider active:scale-95 transition-all"
        >
          {isLast ? '¡A jugar!' : 'Siguiente'}
        </button>
      </div>
    </div>
  );
};
