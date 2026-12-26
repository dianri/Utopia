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
  /** No se puede dar a otra persona. */
  is_fixed?: boolean;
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
  /** Ha acertado la clave: puede cambiar los papeles de manos. */
  can_cast: boolean;
  roles: Role[];
  /** Vacío sin la clave. */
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
      return [id, { ...member, person: { role: id, nickname: role.nickname, avatar: role.avatar, portrait: role.portrait } }];
    })
  );
}

/** Quienes juegan y no salen ya en ese grupo haciendo de su personaje. */
export const notCast = <T extends { role?: string | null }>(players: T[], members: CastMember[]): T[] =>
  players.filter(({ role }) => !role || !members.some(({ person }) => person?.role === role));

/** Cara de quien hace de ese personaje. Se busca así porque dos personas pueden llamarse igual. */
export const faceOf = (roles: Role[], role?: string | null): string | null =>
  (role && roles.find((entry) => entry.role === role)?.portrait) || null;
