import React, { Suspense, lazy } from 'react';

/**
 * MapLibre pesa más que el resto de la app junta y la pantalla de inicio no lo usa.
 * Se carga aparte y se adelanta en segundo plano para que entrar en una partida no tenga que esperar.
 */
const loadGameMap = () => import('./GameMap');
const loadLocationPicker = () => import('./Lobby/LocationPickerModal');

const GameMapChunk = lazy(() => loadGameMap().then((m) => ({ default: m.GameMap })));
const LocationPickerChunk = lazy(() =>
  loadLocationPicker().then((m) => ({ default: m.LocationPickerModal }))
);

const preloadMap = () => {
  // Si falla (sin cobertura), se vuelve a intentar al abrir el mapa.
  Promise.all([loadGameMap(), loadLocationPicker()]).catch(() => undefined);
};

if (document.readyState === 'complete') {
  setTimeout(preloadMap, 1500);
} else {
  window.addEventListener('load', () => setTimeout(preloadMap, 1500), { once: true });
}

export const GameMap: React.FC<React.ComponentProps<typeof GameMapChunk>> = (props) => (
  <Suspense
    fallback={
      <div className="absolute inset-0 flex items-center justify-center bg-hud-dark text-hud-cyan text-xs font-mono uppercase tracking-widest">
        Cargando mapa...
      </div>
    }
  >
    <GameMapChunk {...props} />
  </Suspense>
);

export const LocationPickerModal: React.FC<React.ComponentProps<typeof LocationPickerChunk>> = (props) =>
  props.isOpen ? (
    <Suspense fallback={null}>
      <LocationPickerChunk {...props} />
    </Suspense>
  ) : null;
