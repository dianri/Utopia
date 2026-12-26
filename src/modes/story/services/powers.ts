import type { AvatarId } from './avatars';
import type { Step } from './chapter';

/** Ayuda pequeña de cada disfraz. Ninguna hace falta para ganar. */
export const POWERS: Record<AvatarId, { text: string; in: Step['type'] }> = {
  merchant: { text: 'Aguantas dos golpes más en la guerra de migas.', in: 'crumbs' },
  monster: { text: 'Das miedo: en las colas, los rivales tardan más en ir a por ti.', in: 'tails' },
  assassin: { text: 'Empiezas la guerra de migas tirando de tres en tres.', in: 'crumbs' },
  detective: { text: 'Ves desde lejos qué hay detrás de cada flecha y a qué distancia.', in: 'visit' },
  captive: { text: 'Te escapas de la policía una vez.', in: 'lamps' },
  mage: { text: 'Recibes una pista en cada pregunta de la patata caliente.', in: 'potato' },
  jester: { text: 'Tienes una vida más en la patata caliente.', in: 'potato' },
  bandit: { text: 'Empiezas las colas de zorro con dos colas.', in: 'tails' },
};
