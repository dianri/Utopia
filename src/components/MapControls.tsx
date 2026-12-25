import React, { useState } from 'react';
import { useBackButton } from '../hooks/useBackButton';
import { Building2, Map as MapIcon, X } from 'lucide-react';

interface MapControlsProps {
  isSatelliteView: boolean;
  hasBuildings3d: boolean;
  isFollowing: boolean;
  onResetNorth: () => void;
  onToggleStyle: () => void;
  onToggleBuildings3d: () => void;
  onCenter: () => void;
}

const BUTTON =
  'w-12 h-12 rounded-xl bg-slate-950/90 border flex flex-col items-center justify-center gap-0.5 text-[8px] leading-none font-mono font-bold tracking-tighter transition-all active:scale-95';
const OFF = 'border-cyan-400/60 text-cyan-300';
const ON = 'border-cyan-300 text-white ring-2 ring-cyan-400/60';

/**
 * Botones del mapa, plegados en uno sobre el de habilidad. Al elegir uno se vuelve a plegar.
 * `fixed` y no `absolute`: en el móvil 100vh es más alto que la pantalla visible.
 */
export const MapControls: React.FC<MapControlsProps> = ({
  isSatelliteView,
  hasBuildings3d,
  isFollowing,
  onResetNorth,
  onToggleStyle,
  onToggleBuildings3d,
  onCenter,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  useBackButton(isOpen, () => setIsOpen(false));
  const pick = (action: () => void) => () => {
    action();
    setIsOpen(false);
  };

  return (
    <div className="hud-map-controls fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom,0.5rem))] sm:bottom-[calc(5.5rem+env(safe-area-inset-bottom,0.5rem))] z-40 flex flex-col-reverse items-center gap-2 pointer-events-auto">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Cerrar opciones del mapa' : 'Opciones del mapa'}
        className={`${BUTTON} ${isOpen ? ON : OFF}`}
      >
        {isOpen ? <X className="w-5 h-5" /> : <MapIcon className="w-5 h-5" />}
        {isOpen ? 'CERRAR' : 'MAPA'}
      </button>

      {isOpen && (
        <>
          <button type="button" onClick={pick(onCenter)} title="Centrar en mi posición" className={`${BUTTON} ${isFollowing ? ON : OFF}`}>
            <img src="/assets/icons/hud/hud-locate-center.png" alt="" className="w-6 h-6 object-contain" />
            CENTRAR
          </button>
          <button
            type="button"
            onClick={pick(onToggleBuildings3d)}
            title="Edificios en 3D"
            aria-pressed={hasBuildings3d}
            className={`${BUTTON} ${hasBuildings3d ? ON : OFF}`}
          >
            <Building2 className="w-5 h-5" />
            {hasBuildings3d ? '3D: SÍ' : '3D: NO'}
          </button>
          <button type="button" onClick={pick(onToggleStyle)} title="Cambiar vista de mapa" className={`${BUTTON} ${OFF}`}>
            <img
              src={`/assets/icons/hud/${isSatelliteView ? 'hud-map-tactical' : 'hud-map-satellite'}.png`}
              alt=""
              className="w-5 h-5 object-contain"
            />
            {isSatelliteView ? 'TÁCTICO' : 'SATÉLITE'}
          </button>
          <button type="button" onClick={pick(onResetNorth)} title="Orientar al Norte" className={`${BUTTON} ${OFF}`}>
            <img src="/assets/icons/hud/hud-compass.png" alt="" className="w-6 h-6 object-contain" />
            NORTE
          </button>
        </>
      )}
    </div>
  );
};
