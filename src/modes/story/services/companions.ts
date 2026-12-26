import { ensureAnonymousAuth, supabase, supabaseSchema } from '../../../lib/supabase';
import { toAvatarId } from './avatars';
import type { AvatarId } from './avatars';
import type { Balloon, Point } from './chapter';

/** Otras personas que están ahora en el mismo mapa. */
export interface Companion {
  id: string;
  name: string;
  avatar: AvatarId;
  /** Sin el dibujo hecho a mano, que pesa demasiado para enviarlo cada poco. */
  balloon?: Balloon;
  /** Su personaje en el reparto. */
  role?: string;
}

export type CompanionMessage =
  /** Aquí estoy. Con `isNew`, además, que conteste quien ya estaba. */
  | { type: 'here'; from: Companion; at: Point; isNew?: boolean }
  | { type: 'hello'; from: Companion; to: string; isReply?: boolean }
  | { type: 'bye'; id: string };

/** El plan gratuito admite 100 mensajes por segundo, y cada uno cuenta por cada persona que lo recibe. */
const MESSAGES_PER_SECOND = 90;
export const SHORTEST_PAUSE = 3;
/** Segundos entre dos avisos de posición: con mucha gente se avisa menos. */
export const pauseFor = (people: number) => Math.max(SHORTEST_PAUSE, people ** 2 / MESSAGES_PER_SECOND);

const NAME_MAX = 20;
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isPoint = (value: unknown): value is Point => Array.isArray(value) && value.length === 2 && value.every(isNumber);

function readCompanion(value: any): Companion | null {
  if (typeof value?.id !== 'string' || typeof value.name !== 'string' || !value.name.trim()) return null;
  const { color, pattern } = value.balloon ?? {};
  const hasBalloon = /^#[0-9a-f]{6}$/i.test(color) && typeof pattern === 'string';
  return {
    id: value.id,
    name: value.name.trim().slice(0, NAME_MAX),
    avatar: toAvatarId(String(value.avatar)),
    role: typeof value.role === 'string' ? value.role : undefined,
    balloon: hasBalloon ? { color, pattern } : undefined,
  };
}

/** Lo que llega lo escribe otro móvil: solo pasa lo que tiene la forma esperada. */
export function readMessage(value: any): CompanionMessage | null {
  if (value?.type === 'bye') return typeof value.id === 'string' ? { type: 'bye', id: value.id } : null;
  const from = readCompanion(value?.from);
  if (!from) return null;
  if (value.type === 'here' && isPoint(value.at)) return { type: 'here', from, at: value.at, isNew: value.isNew === true };
  if (value.type === 'hello' && typeof value.to === 'string') return { type: 'hello', from, to: value.to, isReply: value.isReply === true };
  return null;
}

/** Canal de un capítulo. Es privado: solo entra quien tiene acceso al modo (`add_story_companions`). */
export function joinCompanions(chapter: number, onReady: () => void, onMessage: (message: CompanionMessage) => void) {
  const channel = supabase.channel(`story:${supabaseSchema}:${chapter}`, { config: { private: true, broadcast: { self: false } } });
  let isClosed = false;
  let isReady = false;
  channel.on('broadcast', { event: 'story' }, ({ payload }) => {
    const message = readMessage(payload);
    if (message) onMessage(message);
  });
  const send = (message: CompanionMessage) => {
    if (isReady) void channel.send({ type: 'broadcast', event: 'story', payload: message });
  };
  void ensureAnonymousAuth()
    .then(() => supabase.realtime.setAuth())
    .then(() => {
      if (isClosed) return;
      channel.subscribe((status) => {
        isReady = status === 'SUBSCRIBED';
        if (isReady) onReady();
      });
    })
    // Sin compañía se juega igual
    .catch((err) => console.warn('No se ha podido ver a quien está en el mapa:', err));
  return {
    send,
    leave: (id: string) => {
      send({ type: 'bye', id });
      isClosed = true;
      isReady = false;
      void supabase.removeChannel(channel);
    },
  };
}
