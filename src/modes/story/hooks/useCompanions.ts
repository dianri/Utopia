import { useCallback, useEffect, useRef, useState } from 'react';
import type { Balloon, Point } from '../services/chapter';
import { joinCompanions, pauseFor } from '../services/companions';
import type { Companion } from '../services/companions';
import type { AvatarId } from '../services/avatars';
import { distance } from '../services/streets';

/** Aunque no se mueva, avisa cada tanto de que sigue ahí; quien calla más tiempo desaparece. En segundos. */
const HEARTBEAT = 25;
const GONE_AFTER = 70;
/** Lo que se reparten las respuestas a quien llega, para no contestar todos de golpe. */
const REPLY_WITHIN = 3;
const HELLO_SECONDS = 4;
const HELLO_PAUSE = 2;

export interface Company {
  people: Companion[];
  /** Hacia dónde va cada persona. Cambia sin volver a pintar. */
  spots: React.RefObject<Map<string, Point>>;
  /** Quiénes están saludando ahora mismo, con su nombre para `me`. */
  waving: Set<string>;
  /** Mi posición, que apunta el mapa. */
  mine: React.MutableRefObject<Point | null>;
  greet: (id: string, isReply?: boolean) => void;
}

export interface Hello {
  from: Companion;
  isReply: boolean;
}

export const MYSELF = 'me';

/** Quién más está ahora en este capítulo, por dónde anda y los saludos. */
export function useCompanions(chapter: number, me: { name: string; avatar: AvatarId; balloon?: Balloon; role?: string }) {
  const [people, setPeople] = useState<Companion[]>([]);
  const [waving, setWaving] = useState<Set<string>>(new Set());
  /** El último saludo recibido. */
  const [greeting, setGreeting] = useState<Hello | null>(null);
  const spots = useRef(new Map<string, Point>());
  const mine = useRef<Point | null>(null);
  const id = useRef<string>(null as never);
  id.current ??= crypto.randomUUID();
  const { name, avatar, role } = me;
  const color = me.balloon?.color;
  const pattern = me.balloon?.pattern;
  const card = useRef<Companion>(null as never);
  card.current = { id: id.current, name, avatar, role, balloon: color && pattern ? { color, pattern } : undefined };
  const room = useRef<ReturnType<typeof joinCompanions> | null>(null);
  const lastHello = useRef(0);

  const wave = useCallback((who: string) => {
    setWaving((all) => new Set(all).add(who));
    setTimeout(() => {
      setWaving((all) => new Set([...all].filter((other) => other !== who)));
    }, HELLO_SECONDS * 1000);
  }, []);

  useEffect(() => {
    const seen = new Map<string, number>();
    const known = new Map<string, Companion>();
    let sentAt = 0;
    let sent: Point | null = null;
    let sentCard = '';
    let reply: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => setPeople([...known.values()]);
    const forget = (who: string) => {
      seen.delete(who);
      spots.current.delete(who);
      if (known.delete(who)) refresh();
    };
    const tell = (isNew?: boolean) => {
      if (!mine.current) return;
      sentAt = performance.now();
      sent = mine.current;
      sentCard = JSON.stringify(card.current);
      room.current?.send({ type: 'here', from: card.current, at: [Math.round(sent[0]), Math.round(sent[1])], isNew });
    };

    room.current = joinCompanions(chapter, () => tell(true), (message) => {
      if (message.type === 'bye') return forget(message.id);
      const { from } = message;
      if (from.id === id.current) return;
      seen.set(from.id, performance.now());
      if (message.type === 'here') {
        spots.current.set(from.id, message.at);
        if (JSON.stringify(known.get(from.id)) !== JSON.stringify(from)) {
          known.set(from.id, from);
          refresh();
        }
        if (message.isNew) {
          clearTimeout(reply);
          reply = setTimeout(tell, Math.random() * REPLY_WITHIN * 1000);
        }
        return;
      }
      wave(from.id);
      if (message.to === id.current) setGreeting({ from, isReply: message.isReply === true });
    });

    const timer = setInterval(() => {
      const now = performance.now();
      for (const [who, at] of seen) if (now - at > GONE_AFTER * 1000) forget(who);
      if (document.hidden || !mine.current) return;
      const since = (now - sentAt) / 1000;
      const hasNews = !sent || distance(sent, mine.current) > 2 || sentCard !== JSON.stringify(card.current);
      if (since >= HEARTBEAT || (hasNews && since >= pauseFor(known.size + 1))) tell();
    }, 500);
    const leave = () => room.current?.leave(id.current);
    return () => {
      clearInterval(timer);
      clearTimeout(reply);
      leave();
      room.current = null;
      spots.current.clear();
    };
  }, [chapter, wave]);

  const greet = useCallback(
    (to: string, isReply = false) => {
      const now = performance.now();
      setGreeting((current) => (current?.from.id === to ? null : current));
      if (now - lastHello.current < HELLO_PAUSE * 1000) return;
      lastHello.current = now;
      room.current?.send({ type: 'hello', from: card.current, to, isReply });
      wave(MYSELF);
    },
    [wave]
  );
  const dismiss = useCallback(() => setGreeting(null), []);

  return { company: { people, spots, waving, mine, greet } satisfies Company, greeting, dismiss };
}
