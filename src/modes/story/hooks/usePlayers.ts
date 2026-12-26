import { useEffect, useState } from 'react';
import { fetchPlayers } from '../services/chapter';
import type { StoryPlayer } from '../services/chapter';

/** Las demás personas que juegan de verdad. Sin conexión, nadie: no hacen falta para seguir. */
export function usePlayers(): StoryPlayer[] {
  const [players, setPlayers] = useState<StoryPlayer[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchPlayers()
      .then((list) => !cancelled && setPlayers(list.filter(({ is_me, chapter }) => !is_me && chapter !== null)))
      .catch((err) => console.warn('No se ha podido cargar quién juega:', err));
    return () => {
      cancelled = true;
    };
  }, []);
  return players;
}
