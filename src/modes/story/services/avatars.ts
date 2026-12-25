/** Avatares que se pueden elegir. El id se guarda en el perfil: no se cambia. */
export const AVATARS = [
  { id: 'merchant', name: 'Vendedor/a' },
  { id: 'monster', name: 'Monstruo' },
  { id: 'assassin', name: 'Asesino/a' },
  { id: 'detective', name: 'Detective' },
  { id: 'captive', name: 'Secuestrado/a' },
  { id: 'mage', name: 'Mago/a' },
  { id: 'jester', name: 'Juglar' },
  { id: 'bandit', name: 'Bandolero/a' },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];

/** El perfil es común a todos los modos: puede traer un avatar que aquí no existe. */
export const toAvatarId = (id: string): AvatarId => AVATARS.find((avatar) => avatar.id === id)?.id ?? AVATARS[0].id;
