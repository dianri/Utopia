import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchStory, saveProgress } from '../services/chapter';
import type { Progress, StoryData } from '../services/chapter';

const RETRY_MS = 5000;
const SAVE_TRIES = 8;

/** Capítulos y progreso de este perfil. Lo que no se ha podido guardar se reintenta solo. */
export function useStory(profileId: string | null) {
  const [story, setStory] = useState<StoryData | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const pendingRef = useRef(new Map<number, Progress>());
  const isSavingRef = useRef(false);

  const flush = useCallback(async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    try {
      while (pendingRef.current.size > 0) {
        const [chapter, progress] = pendingRef.current.entries().next().value!;
        await saveProgress(progress);
        // Si mientras tanto ha avanzado más, la siguiente vuelta guarda lo nuevo
        if (pendingRef.current.get(chapter) === progress) pendingRef.current.delete(chapter);
      }
    } catch (err) {
      console.warn('No se ha podido guardar el progreso, se reintentará:', err);
    }
    isSavingRef.current = false;
  }, []);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      setStory(await fetchStory());
    } catch (err) {
      console.warn('No se ha podido cargar la historia:', err);
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    pendingRef.current.clear();
    setStory(null);
    if (profileId) void load();
  }, [profileId, load]);

  useEffect(() => {
    const retryId = window.setInterval(() => pendingRef.current.size > 0 && void flush(), RETRY_MS);
    return () => window.clearInterval(retryId);
  }, [flush]);

  const advance = useCallback(
    (progress: Progress) => {
      setStory((prev) =>
        prev && { ...prev, progress: [...prev.progress.filter(({ chapter }) => chapter !== progress.chapter), progress] }
      );
      pendingRef.current.set(progress.chapter, progress);
      void flush();
    },
    [flush]
  );

  /** Al terminar un capítulo se abre el siguiente: su contenido hay que pedirlo cuando ya consta. */
  const refresh = useCallback(async () => {
    // Si ya se estaba guardando, se espera a que acabe
    for (let tries = 0; ; tries++) {
      await flush();
      if (pendingRef.current.size === 0) break;
      if (tries === SAVE_TRIES) return;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    try {
      const latest = await fetchStory();
      if (pendingRef.current.size === 0) setStory(latest);
    } catch (err) {
      console.warn('No se ha podido comprobar si hay otro capítulo abierto:', err);
    }
  }, [flush]);

  return { story, hasFailed, load, refresh, advance };
}
