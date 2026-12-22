import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/supabase';

// Fallback directo con la URL y clave pública (anon key) del proyecto Supabase
const DEFAULT_SUPABASE_URL = 'https://iadiswktxduqetzjujli.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhZGlzd2t0eGR1cWV0emp1amxpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI5NTY5NzEsImV4cCI6MjEwODUzMjk3MX0._tt0ROWwTrktVBuZ173pYQQHV1TXUi_AXjgMZVjvZLc';

const envUrl = import.meta.env.VITE_SUPABASE_URL;
const envSchema = import.meta.env.VITE_SUPABASE_SCHEMA;
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseUrl = envUrl || DEFAULT_SUPABASE_URL;
export const supabaseAnonKey =
  envAnonKey && envAnonKey !== 'tu_clave_anonima_aqui' && envAnonKey.trim().length > 15
    ? envAnonKey
    : DEFAULT_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = true;

/**
 * Esquema de base de datos del entorno activo.
 * - `public`  -> producción (rama `main`, utopia.dianrie.com).
 * - `staging` -> pre-producción (rama `develop`, dev.utopia.dianrie.com y previews de Vercel).
 * Se fija con `VITE_SUPABASE_SCHEMA`; si falta o no es válido se usa `public`.
 */
export const supabaseSchema: 'public' | 'staging' = envSchema === 'staging' ? 'staging' : 'public';

// `staging` tiene la misma estructura que `public`, así que se reutilizan los tipos de `public`.
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  db: {
    schema: supabaseSchema as 'public',
  },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

/**
 * Asegura una sesión anónima en Supabase Auth o genera un identificador local
 * persistente en caso de fallo de red puntual.
 *
 * Las llamadas simultáneas comparten la misma petición: si cada una creara su propia sesión, la
 * app podría quedarse con un id distinto al de la sesión activa y RLS rechazaría al jugador.
 */
export function ensureAnonymousAuth(): Promise<string> {
  if (!pendingAuth) {
    pendingAuth = requestAnonymousAuth().finally(() => {
      pendingAuth = null;
    });
  }
  return pendingAuth;
}

let pendingAuth: Promise<string> | null = null;

async function requestAnonymousAuth(): Promise<string> {
  const localId = localStorage.getItem('monster_hunt_anon_id') || crypto.randomUUID();
  localStorage.setItem('monster_hunt_anon_id', localId);

  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      console.warn('Error al recuperar sesión de Supabase:', sessionError);
    }
    if (session?.user) {
      return session.user.id;
    }

    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      console.warn('Login anónimo falló:', error);
      return localId;
    }
    return data.user?.id || localId;
  } catch (err) {
    console.warn('Excepción en autenticación de Supabase:', err);
    return localId;
  }
}
