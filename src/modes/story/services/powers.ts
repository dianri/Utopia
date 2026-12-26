import type { AvatarId } from './avatars';
import type { Step } from './chapter';

export interface Power {
  text: string;
  /** Paso en el que sirve. */
  in: Step['type'];
}

/** Ayudas pequeñas de cada disfraz, una por capítulo que las tenga. Ninguna hace falta para ganar. */
export const POWERS: Record<AvatarId, Power[]> = {
  merchant: [
    { text: 'Aguantas dos golpes más en la guerra de migas.', in: 'crumbs' },
    { text: 'Ves de lejos qué quiere cada persona a cambio.', in: 'visit' },
  ],
  monster: [
    { text: 'Das miedo: en las colas, los rivales tardan más en ir a por ti.', in: 'tails' },
    { text: 'De noche, los monstruos se te acercan más despacio.', in: 'torch' },
  ],
  assassin: [
    { text: 'Empiezas la guerra de migas tirando de tres en tres.', in: 'crumbs' },
    { text: 'Conduces con suavidad: te perdonan un bote más en el coche.', in: 'drive' },
  ],
  detective: [
    { text: 'Ves desde lejos qué hay detrás de cada flecha y a qué distancia.', in: 'visit' },
    { text: 'Tu linterna alumbra más.', in: 'torch' },
  ],
  captive: [
    { text: 'Te escapas de la policía una vez.', in: 'lamps' },
    { text: 'Sabes de nudos: tienes más tiempo para deshacerlos.', in: 'tangle' },
  ],
  mage: [
    { text: 'Recibes una pista en cada pregunta de la patata caliente.', in: 'potato' },
    { text: 'En la cueva, lo que te persigue va más lento.', in: 'cave' },
  ],
  jester: [
    { text: 'Tienes una vida más en la patata caliente.', in: 'potato' },
    { text: 'Tienes oído: te perdonan tres notas más.', in: 'song' },
  ],
  bandit: [
    { text: 'Empiezas las colas de zorro con dos colas.', in: 'tails' },
    { text: 'Trepas mejor: es más fácil acertar con el salto.', in: 'wall' },
  ],
};
