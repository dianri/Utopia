import type { CastMember } from './chapter';

/** Un personaje de la historia y quién hace de él, si ya hay alguien. */
export interface Role {
  /** Clave en `cast`. */
  role: string;
  name: string;
  nickname: string | null;
  avatar: string | null;
  is_me: boolean;
}

export interface StoryCast {
  /** Quien dirige puede cambiar los papeles de manos. */
  is_director: boolean;
  roles: Role[];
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
      return [id, { ...member, person: { nickname: role.nickname, avatar: role.avatar } }];
    })
  );
}

/** Quienes juegan y no salen ya en ese grupo haciendo de su personaje. */
export const notCast = <T extends { nickname: string }>(players: T[], members: CastMember[]): T[] =>
  players.filter(({ nickname }) => !members.some(({ person }) => person?.nickname === nickname));
