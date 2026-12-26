import { useCallback, useEffect, useRef, useState } from 'react';
import { claimProfile, fetchMyProfile, renewProfileCode, saveProfile, sharePortrait } from '../services/profile';
import type { ClaimResult, Profile, ProfileDraft } from '../services/profile';

/** Recuerda que este móvil tenía perfil, para distinguir «nunca tuvo» de «se ha abierto en otro». */
const PROFILE_KEY = 'utopia_profile_id';
const CHECK_INTERVAL_MS = 20_000;

export type ProfileState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'none' }
  /** El perfil de este móvil se ha abierto en otro. */
  | { status: 'moved' }
  | { status: 'ready'; profile: Profile };

const hadProfile = () => {
  try {
    return localStorage.getItem(PROFILE_KEY) !== null;
  } catch {
    return false;
  }
};

const rememberProfile = (id: string | null) => {
  try {
    if (id) localStorage.setItem(PROFILE_KEY, id);
    else localStorage.removeItem(PROFILE_KEY);
  } catch {
    // Sin almacenamiento solo se pierde el aviso de «se ha abierto en otro móvil»
  }
};

export function useProfile() {
  const [state, setState] = useState<ProfileState>({ status: 'loading' });
  /** Una respuesta pedida antes de guardar o de cambiar de código ya no vale. */
  const requestRef = useRef(0);

  const accept = useCallback((profile: Profile) => {
    requestRef.current++;
    rememberProfile(profile.id);
    setState({ status: 'ready', profile });
  }, []);

  /** Pregunta a la base de datos. Devuelve si el perfil sigue siendo de este móvil. */
  const refresh = useCallback(async (): Promise<boolean> => {
    const request = ++requestRef.current;
    try {
      const profile = await fetchMyProfile();
      if (request !== requestRef.current) return profile !== null;
      if (profile) {
        rememberProfile(profile.id);
        setState({ status: 'ready', profile });
      } else {
        setState({ status: hadProfile() ? 'moved' : 'none' });
      }
      return profile !== null;
    } catch (err) {
      console.warn('No se ha podido leer el perfil:', err);
      // Un corte de red no echa a nadie: solo es un error si aún no había nada que enseñar
      if (request === requestRef.current) setState((prev) => (prev.status === 'loading' ? { status: 'error' } : prev));
      throw err;
    }
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Mientras se usa, comprueba que no se haya abierto en otro móvil
  const isReady = state.status === 'ready';
  useEffect(() => {
    if (!isReady) return;
    const check = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => {});
    };
    const intervalId = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', check);
    };
  }, [isReady, refresh]);

  /** Crea el perfil o cambia el que hay. Falso si mientras tanto se ha abierto en otro móvil. */
  const save = useCallback(
    async (draft: ProfileDraft): Promise<boolean> => {
      // `save_profile` crearía uno nuevo si este móvil ya no tiene el suyo
      if (isReady && !(await refresh())) return false;
      const profile = await saveProfile(draft);
      // Donde se guarda la cara se avisa de que la verán
      accept(profile.portrait && profile.shares_portrait === false ? await sharePortrait() : profile);
      return true;
    },
    [accept, isReady, refresh]
  );

  const claim = useCallback(
    async (code: string): Promise<ClaimResult['status']> => {
      const result = await claimProfile(code);
      if (result.status === 'ok') accept(result.profile);
      return result.status;
    },
    [accept]
  );

  const renewCode = useCallback(async () => accept(await renewProfileCode()), [accept]);

  /** Deja de esperar al perfil que se abrió en otro móvil y empieza de cero. */
  const startOver = useCallback(() => {
    rememberProfile(null);
    setState({ status: 'none' });
  }, []);

  return { state, retry, save, claim, renewCode, startOver };
}

export type ProfileApi = ReturnType<typeof useProfile>;
