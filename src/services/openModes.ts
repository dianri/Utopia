import { supabase } from '../lib/supabase';

/** Un modo abierto según la base de datos. */
export interface OpenMode {
  id: string;
  name: string;
  tagline: string;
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
    const modes = (data as { mode_id: string; name: string; tagline: string }[]).map((row) => ({
      id: row.mode_id,
      name: row.name,
      tagline: row.tagline,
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
