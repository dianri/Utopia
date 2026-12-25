import { useEffect, useRef } from 'react';
import { addBackLayer } from '../services/backButton';

/** Mientras `isOpen`, el botón de atrás del móvil llama a `onBack` en vez de salir de la app. */
export function useBackButton(isOpen: boolean, onBack: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => (isOpen ? addBackLayer(() => latest.current()) : undefined), [isOpen]);
}
