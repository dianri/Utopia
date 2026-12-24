import type { ComponentType } from 'react';
import type { ModeContent } from '../services/modeContent';

/** Un modo de juego. Todo lo suyo está en `src/modes/<id>/` y en `public/assets/modes/<id>/`. */
export interface GameMode {
  /** Igual que el nombre de sus carpetas. */
  id: string;
  name: string;
  content: ModeContent;
  /** Todas sus pantallas, desde la de inicio hasta la del final. */
  Screen: ComponentType;
}
