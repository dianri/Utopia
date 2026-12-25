import { ensureAnonymousAuth, supabase } from '../lib/supabase';

/** Un modo abierto según la base de datos. */
export interface OpenMode {
  id: string;
  name: string;
  tagline: string;
  /** Pide una clave que este móvil aún no ha acertado. */
  isLocked: boolean;
}

const CACHE_KEY = 'utopia_open_modes';
const TIMEOUT_MS = 2500;

const readCache = (): OpenMode[] => {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]');
    return Array.isArray(cached) ? cached : [];
  } catch {
    return [];
  }
};

/**
 * Modos nuevos que ya están abiertos. Si no hay conexión o tarda, vale lo último que se supo: el
 * juego de siempre no puede quedarse esperando a esta consulta.
 */
export async function fetchOpenModes(): Promise<OpenMode[]> {
  const request = (async () => {
    const { data, error } = await (supabase.rpc as any)('list_open_modes');
    if (error) throw error;
    const modes = (data as { mode_id: string; name: string; tagline: string; is_locked: boolean }[]).map((row) => ({
      id: row.mode_id,
      name: row.name,
      tagline: row.tagline,
      isLocked: row.is_locked,
    }));
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(modes));
    } catch {
      // Sin almacenamiento se vuelve a preguntar la próxima vez
    }
    return modes;
  })();
  const timeout = new Promise<OpenMode[]>((resolve) => setTimeout(() => resolve(readCache()), TIMEOUT_MS));
  try {
    return await Promise.race([request, timeout]);
  } catch (err) {
    console.warn('No se ha podido consultar qué modos están abiertos:', err);
    return readCache();
  }
}

/** Prueba la clave de un modo. Quien la acierta no tiene que volver a escribirla en ese móvil. */
export async function unlockMode(id: string, key: string): Promise<'ok' | 'wrong' | 'wait'> {
  await ensureAnonymousAuth();
  const { data, error } = await (supabase.rpc as any)('unlock_mode', { p_mode: id, p_key: key });
  if (error) throw new Error(error.message);
  return data;
}
