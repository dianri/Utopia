import type { CastMember } from './chapter';

/** Un personaje de la historia y quién hace de él, si ya hay alguien. */
export interface Role {
  /** Clave en `cast`. */
  role: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  /** Su cara en dibujo, si la tiene y sabe que se ve. */
  portrait: string | null;
  is_me: boolean;
}

/** Alguien a quien se le puede dar un personaje. */
export interface CastPlayer {
  id: string;
  nickname: string;
  avatar: string;
  /** El que tiene ahora. */
  role: string | null;
}

export interface StoryCast {
  /** Quien dirige puede cambiar los papeles de manos. */
  is_director: boolean;
  roles: Role[];
  /** Vacío si no se dirige. */
  players: CastPlayer[];
}

/**
 * Pone a cada persona en su personaje. El de quien juega se queda como estaba,
 * para no hablar consigo.
 */
export function castPeople(cast: Record<string, CastMember>, roles: Role[]): Record<string, CastMember> {
  const people = new Map(roles.map((role) => [role.role, role]));
  return Object.fromEntries(
    Object.entries(cast).map(([id, member]) => {
      const role = people.get(id);
      if (!role?.nickname || !role.avatar || role.is_me || member.look.creature) return [id, member];
      return [id, { ...member, person: { nickname: role.nickname, avatar: role.avatar, portrait: role.portrait } }];
    })
  );
}

/** Quienes juegan y no salen ya en ese grupo haciendo de su personaje. */
export const notCast = <T extends { nickname: string }>(players: T[], members: CastMember[]): T[] =>
  players.filter(({ nickname }) => !members.some(({ person }) => person?.nickname === nickname));

/** Cara de quien juega con ese nombre. Si hay dos personas que se llaman igual, ninguna. */
export function faceOf(roles: Role[], nickname: string): string | null {
  const found = roles.filter((role) => role.nickname === nickname);
  return found.length === 1 ? found[0].portrait : null;
}
