import { useCallback, useEffect, useState } from 'react';
import { joinCast } from '../services/chapter';
import type { StoryCast } from '../services/roles';

const NOBODY: StoryCast = { is_director: false, roles: [], players: [] };

/** Quién hace de cada personaje. Sin conexión, nadie: los personajes salen con su dibujo de siempre. */
export function useCast(profileId: string) {
  const [cast, setCast] = useState(NOBODY);
  const refresh = useCallback(async () => {
    try {
      setCast((await joinCast()) ?? NOBODY);
    } catch (err) {
      console.warn('No se ha podido cargar el reparto:', err);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [profileId, refresh]);
  return { cast, refresh };
}
