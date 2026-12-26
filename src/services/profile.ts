import { ensureAnonymousAuth, supabase } from '../lib/supabase';

/** Quién eres en Utopia. Vale para todos los modos y se lleva a otro móvil con `code`. */
export interface Profile {
  id: string;
  code: string;
  nickname: string;
  avatar: string;
  /** Tu cara en dibujo (`data:image/…`), o null si usas la del avatar. */
  portrait: string | null;
  /** Falso mientras no haya visto el aviso de que las demás personas verán su dibujo. */
  shares_portrait?: boolean;
}

export type ProfileDraft = Pick<Profile, 'nickname' | 'avatar' | 'portrait'>;

export type ClaimResult = { status: 'ok'; profile: Profile } | { status: 'wrong' | 'wait' };

/** Igual que en la tabla `profiles`. */
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 20;

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  await ensureAnonymousAuth();
  const { data, error } = await (supabase.rpc as any)(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Null si este móvil no tiene perfil o si se ha abierto en otro. */
export const fetchMyProfile = () => call<Profile | null>('get_my_profile');

export const saveProfile = (draft: ProfileDraft) =>
  call<Profile>('save_profile', { p_nickname: draft.nickname, p_avatar: draft.avatar, p_portrait: draft.portrait });

/** Desde ahora las demás personas ven el dibujo. Se llama cuando ya se ha avisado. */
export const sharePortrait = () => call<Profile>('share_portrait');

export const claimProfile = (code: string) => call<ClaimResult>('claim_profile', { p_code: code });

export const renewProfileCode = () => call<Profile>('renew_profile_code');
