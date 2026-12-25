import type { ComponentType } from 'react';
import type { ModeContent } from '../services/modeContent';

export interface ModeScreenProps {
  /** Vuelve a la pantalla para elegir modo. No viene si solo hay un modo abierto. */
  onExit?: () => void;
}

/** Un modo de juego. Todo lo suyo está en `src/modes/<id>/` y en `public/assets/modes/<id>/`. */
export interface GameMode {
  /** Igual que el nombre de sus carpetas. */
  id: string;
  name: string;
  tagline: string;
  /** Imagen de su tarjeta en la pantalla para elegir modo. */
  cover: string;
  /** Lo que el motor necesita de él. Falta mientras el modo no use el mapa ni el combate. */
  content?: ModeContent;
  /**
   * Solo se enseña cuando la base de datos lo da por abierto (`list_open_modes`), con el nombre y el
   * texto que haya allí. El repositorio es público: aquí no se cuenta nada de su contenido.
   */
  needsRelease?: boolean;
  /** Hay que acertar su clave antes de entrar. Lo dice la base de datos. */
  isLocked?: boolean;
  /** Todas sus pantallas, desde la de inicio hasta la del final. */
  Screen: ComponentType<ModeScreenProps>;
}
