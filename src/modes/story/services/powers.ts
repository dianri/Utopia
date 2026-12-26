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
    { text: 'En la barbacoa, la carne tarda más en quemarse.', in: 'grill' },
  ],
  monster: [
    { text: 'Das miedo: en las colas, los rivales tardan más en ir a por ti.', in: 'tails' },
    { text: 'De noche, los monstruos se te acercan más despacio.', in: 'torch' },
    { text: 'En la última pelea aguantas un golpe más.', in: 'showdown' },
  ],
  assassin: [
    { text: 'Empiezas la guerra de migas tirando de tres en tres.', in: 'crumbs' },
    { text: 'Conduces con suavidad: te perdonan un bote más en el coche.', in: 'drive' },
    { text: 'En la última pelea, tu primer golpe de cada ronda vale por dos.', in: 'showdown' },
  ],
  detective: [
    { text: 'Ves desde lejos qué hay detrás de cada flecha y a qué distancia.', in: 'visit' },
    { text: 'Tu linterna alumbra más.', in: 'torch' },
    { text: 'En las parejas, ves todas las cartas un momento al empezar.', in: 'pairs' },
  ],
  captive: [
    { text: 'Te escapas de la policía una vez.', in: 'lamps' },
    { text: 'Sabes de nudos: tienes más tiempo para deshacerlos.', in: 'tangle' },
    { text: 'En la barbacoa te perdonan una pieza quemada más.', in: 'grill' },
  ],
  mage: [
    { text: 'Recibes una pista en cada pregunta de la patata caliente.', in: 'potato' },
    { text: 'En la cueva, lo que te persigue va más lento.', in: 'cave' },
    { text: 'En las parejas te perdonan cuatro fallos más.', in: 'pairs' },
  ],
  jester: [
    { text: 'Tienes una vida más en la patata caliente.', in: 'potato' },
    { text: 'Tienes oído: te perdonan tres notas más.', in: 'song' },
    { text: 'En el voleibol llegas a pelotas más lejanas.', in: 'volley' },
  ],
  bandit: [
    { text: 'Empiezas las colas de zorro con dos colas.', in: 'tails' },
    { text: 'Trepas mejor: aguantas más tiempo agarrado al muro.', in: 'wall' },
    { text: 'En el voleibol corres más.', in: 'volley' },
  ],
};
