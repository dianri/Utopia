import { useCallback, useEffect, useState } from 'react';
import { joinCast } from '../services/chapter';
import type { StoryCast } from '../services/roles';

const NOBODY: StoryCast = { can_cast: false, roles: [], players: [] };

/**
 * Quién hace de cada personaje. Sin conexión, nadie: los personajes salen con su dibujo de siempre.
 * Se vuelve a pedir al salir de un capítulo y al volver a la app, pero nunca en mitad de uno (`isPlaying`).
 */
export function useCast(profileId: string, isPlaying: boolean) {
  const [cast, setCast] = useState(NOBODY);
  const refresh = useCallback(async () => {
    try {
      setCast((await joinCast()) ?? NOBODY);
    } catch (err) {
      console.warn('No se ha podido cargar el reparto:', err);
    }
  }, []);
  useEffect(() => {
    if (isPlaying) return;
    void refresh();
    const handleReturn = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', handleReturn);
    return () => document.removeEventListener('visibilitychange', handleReturn);
  }, [profileId, isPlaying, refresh]);
  return { cast, refresh };
}
