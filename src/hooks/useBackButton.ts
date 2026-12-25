import { useEffect, useRef } from 'react';
import { addBackLayer } from '../services/backButton';

/** Orden de las pantallas: lo que se abre encima de una partida va antes que preguntar si se sale de ella. */
export const BACK_LEVEL = { exitMode: 0, screen: 1, overlay: 2 };

/** Mientras `isOpen`, el botón de atrás del móvil llama a `onBack` en vez de salir de la app. */
export function useBackButton(isOpen: boolean, onBack: () => void, level = BACK_LEVEL.overlay) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => (isOpen ? addBackLayer(() => latest.current(), level) : undefined), [isOpen, level]);
}
