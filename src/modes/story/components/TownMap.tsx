import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FrozenContext } from '../hooks/useFrames';
import { soundEffects } from '../../../services/soundEffects';
import type { Point, TownData } from '../services/chapter';
import { buildStreets, distance, findPath, nearestNode } from '../services/streets';
import { createTownPainter } from '../services/townPainter';

/** Píxeles de pantalla por metro. */
const SCALE = 2.5;
/** Metros por segundo. No es un paseo real: cruzar el pueblo no puede aburrir. */
const WALK_SPEED = 36;
const FLEE_SPEED = 22;
const DASH_SPEED = 95;
const PATROL_SPEED = 26;
/** Lo que tarda en llegar la patrulla de una encerrona, por mucha vuelta que dé. */
const AMBUSH_SECONDS = 2.8;
/** Metros alrededor de su salida por los que escapa quien huye. */
const FLEE_RADIUS = 420;

export interface Actor {
  id: string;
  at: Point;
  label: string;
  figure: React.ReactNode;
  /** Metros a los que se da por alcanzado. */
  reach: number;
  /** Segundos que hay que quedarse al lado para alcanzarlo. Al alejarse se va perdiendo lo hecho. */
  holdSeconds?: number;
  /** Solo alcanza a quien juega mientras está manipulando algo (`holdSeconds`). */
  onlyWhileHolding?: boolean;
  /** `patrol` recorre `route` sin parar; `flee` escapa por las calles. */
  moves?: 'patrol' | 'flee';
  route?: Point[];
  /** En cuanto se manipula algo, el más cercano va a por quien juega, y no se puede terminar hasta que llega. */
  ambush?: boolean;
  /** Enseña a qué distancia alcanza. */
  showReach?: boolean;
  /** Sin flecha en el borde cuando no cabe en pantalla. */
  quiet?: boolean;
}

interface TownMapProps {
  town: TownData;
  start: Point;
  me: React.ReactNode;
  actors: Actor[];
  night?: boolean;
  /** Todo quieto mientras hay un diálogo delante. */
  paused: boolean;
  onReach: (id: string, at: Point) => void;
  /** Lleva a quien juega a un punto cada vez que llega un objeto nuevo. */
  warp?: { to: Point };
}

interface Walker {
  at: Point;
  path: Point[];
  leg: number;
  dash: boolean;
  /** Metros por segundo mientras va a por quien juega. */
  rush?: number;
}

/** Avanza `meters` por el camino. */
function walk(walker: Walker, meters: number) {
  while (meters > 0 && walker.path.length > 0) {
    const next = walker.path[0];
    const left = distance(walker.at, next);
    if (left <= meters) {
      walker.at = next;
      walker.path.shift();
      meters -= left;
    } else {
      const t = meters / left;
      walker.at = [walker.at[0] + (next[0] - walker.at[0]) * t, walker.at[1] + (next[1] - walker.at[1]) * t];
      meters = 0;
    }
  }
}

/** Mapa dibujado del pueblo. Se anda tocando una calle o a un personaje. */
export const TownMap: React.FC<TownMapProps> = ({ town, start, me, actors, night, paused: isPaused, onReach, warp }) => {
  const paused = useContext(FrozenContext) || isPaused;
  const streets = useMemo(() => buildStreets(town.roads), [town]);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meRef = useRef<HTMLDivElement>(null);
  const actorRefs = useRef(new Map<string, HTMLElement>());
  const arrowRefs = useRef(new Map<string, HTMLElement>());
  const reachRefs = useRef(new Map<string, HTMLElement>());
  /** Segundos que lleva manipulado cada uno. */
  const heldRef = useRef(new Map<string, number>());
  const [hasWalked, setHasWalked] = useState(false);

  const snap = (point: Point) => streets.nodes[nearestNode(streets, point)];
  const playerRef = useRef<Walker>({ at: snap(start), path: [], leg: 0, dash: false });
  const walkersRef = useRef(new Map<string, Walker>());
  /** Alcanzados que aún no se han dejado atrás: no vuelven a avisar. */
  const touchedRef = useRef(new Set<string>());
  const latest = useRef({ actors, paused, night, onReach });
  latest.current = { actors, paused, night, onReach };

  const goTo = (target: Point) => {
    const player = playerRef.current;
    setHasWalked(true);
    player.path = findPath(streets, nearestNode(streets, player.at), nearestNode(streets, target));
  };

  useEffect(() => {
    if (!warp) return;
    playerRef.current.at = streets.nodes[nearestNode(streets, warp.to)];
    playerRef.current.path = [];
  }, [warp, streets]);

  // Al cerrar un diálogo, quien huía sale corriendo
  useEffect(() => {
    if (!paused) return;
    playerRef.current.path = [];
    return () => {
      for (const walker of walkersRef.current.values()) {
        walker.dash = true;
        walker.path = [];
      }
    };
  }, [paused]);

  useEffect(() => {
    const painter = canvasRef.current && createTownPainter(canvasRef.current, town);
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let last = performance.now();
    let frame = 0;

    const walkerFor = (actor: Actor): Walker => {
      let walker = walkersRef.current.get(actor.id);
      if (!walker) {
        walker = { at: streets.nodes[nearestNode(streets, actor.at)], path: [], leg: 0, dash: false };
        walkersRef.current.set(actor.id, walker);
      }
      return walker;
    };

    const moveActor = (actor: Actor, seconds: number, isAmbushing: boolean) => {
      const walker = walkerFor(actor);
      if (!actor.moves) return walker;
      if (isAmbushing) {
        const { at } = playerRef.current;
        // El camino se busca una vez: rehacerlo en cada fotograma lo dejaría dudando entre dos calles
        if (walker.path.at(-1) !== at) {
          walker.path = [...findPath(streets, nearestNode(streets, walker.at), nearestNode(streets, at)), at];
          const meters = walker.path.reduce((sum, point, i) => sum + distance(i ? walker.path[i - 1] : walker.at, point), 0);
          walker.rush = Math.max(PATROL_SPEED, meters / AMBUSH_SECONDS);
        }
        walk(walker, (walker.rush ?? PATROL_SPEED) * seconds);
        return walker;
      }
      if (walker.path.length === 0) {
        const from = nearestNode(streets, walker.at);
        if (actor.moves === 'patrol') {
          const route = actor.route ?? [];
          walker.path = findPath(streets, from, nearestNode(streets, route[walker.leg++ % route.length]));
        } else {
          // Lejos de quien persigue, pero sin salirse del barrio donde empezó
          const options = Array.from({ length: 40 }, () => Math.floor(Math.random() * streets.nodes.length)).filter(
            (id) => distance(streets.nodes[id], actor.at) < FLEE_RADIUS
          );
          const far = (id: number) => Math.abs(distance(streets.nodes[id], playerRef.current.at) - 190);
          const target = options.sort((a, b) => far(a) - far(b))[0];
          if (target !== undefined) walker.path = findPath(streets, from, target);
        }
      }
      const speed = actor.moves === 'patrol' ? PATROL_SPEED : walker.dash ? DASH_SPEED : FLEE_SPEED;
      walk(walker, speed * seconds);
      if (walker.path.length === 0) walker.dash = false;
      return walker;
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      const { actors, paused, night, onReach } = latest.current;
      const player = playerRef.current;
      if (!paused) walk(player, WALK_SPEED * seconds);

      const width = boxRef.current?.clientWidth || 390;
      const height = boxRef.current?.clientHeight || 700;
      const place = (element: HTMLElement | null | undefined, [x, y]: Point) => {
        if (element) {
          element.style.transform = `translate3d(${width / 2 + (x - player.at[0]) * SCALE}px, ${height / 2 + (y - player.at[1]) * SCALE}px, 0)`;
          element.style.zIndex = String(Math.round(y));
        }
      };

      // Manipular es estar parado al lado: pasar de largo no cuenta
      const canHold = ({ at, reach, holdSeconds }: Actor) =>
        holdSeconds !== undefined && player.path.length === 0 && distance(streets.nodes[nearestNode(streets, at)], player.at) <= reach;
      const isHolding = actors.some(canHold);
      const gapTo = (actor: Actor) => distance(walkerFor(actor).at, player.at);
      const ambusher = isHolding ? actors.filter(({ ambush }) => ambush).sort((a, b) => gapTo(a) - gapTo(b))[0] : undefined;

      for (const actor of actors) {
        const walker = paused ? walkerFor(actor) : moveActor(actor, seconds, actor === ambusher);
        const gap = distance(walker.at, player.at);
        const pin = actorRefs.current.get(actor.id);
        place(pin, walker.at);
        place(reachRefs.current.get(actor.id), walker.at);
        if (actor.moves === 'patrol' && walker.path.length > 0) {
          const dx = walker.path[0][0] - walker.at[0];
          if (Math.abs(dx) > 1) pin?.classList.toggle('is-left', dx < 0);
        }

        const arrow = arrowRefs.current.get(actor.id);
        if (arrow) {
          const dx = (walker.at[0] - player.at[0]) * SCALE;
          const dy = (walker.at[1] - player.at[1]) * SCALE;
          const fit = Math.min((width / 2 - 34) / Math.abs(dx || 1), (height / 2 - 120) / Math.abs(dy || 1));
          arrow.hidden = fit >= 1;
          arrow.style.transform = `translate(${width / 2 + dx * fit}px, ${height / 2 + dy * fit}px) rotate(${Math.atan2(dy, dx)}rad)`;
        }

        // Una persecución no se gana en plena carrera
        let isReached = gap <= actor.reach && !(actor.moves === 'flee' && walker.dash) && (isHolding || !actor.onlyWhileHolding);
        if (actor.holdSeconds && !paused) {
          isReached = canHold(actor);
          const before = heldRef.current.get(actor.id) ?? 0;
          const most = ambusher ? actor.holdSeconds * 0.9 : Infinity;
          const held = Math.min(most, Math.max(0, before + (isReached ? seconds : -seconds)));
          heldRef.current.set(actor.id, held);
          pin?.classList.toggle('is-held', isReached);
          pin?.style.setProperty('--held', String(Math.min(1, held / actor.holdSeconds)));
          // Un chispazo cada medio segundo
          if (isReached && Math.floor(held * 2) > Math.floor(before * 2)) soundEffects.playTone(200 + held * 90, 0.06, 'square');
          isReached = held >= actor.holdSeconds;
        }
        if (!isReached) touchedRef.current.delete(actor.id);
        else if (!paused && !touchedRef.current.has(actor.id)) {
          touchedRef.current.add(actor.id);
          player.path = [];
          onReach(actor.id, player.at);
          break;
        }
      }
      place(meRef.current, player.at);
      const isWalking = player.path.length > 0 && !paused && !reducedMotion;
      meRef.current?.classList.toggle('is-walking', isWalking);
      painter?.paint(player.at, SCALE, width, height, night === true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [streets, town]);

  const handleTap = (event: React.PointerEvent<HTMLDivElement>) => {
    if (paused) return;
    const box = event.currentTarget.getBoundingClientRect();
    const { at } = playerRef.current;
    goTo([
      at[0] + (event.clientX - box.left - box.width / 2) / SCALE,
      at[1] + (event.clientY - box.top - box.height / 2) / SCALE,
    ]);
  };
  const goToActor = (actor: Actor) => !paused && goTo(walkersRef.current.get(actor.id)?.at ?? actor.at);
  const keepRef = (refs: React.RefObject<Map<string, HTMLElement>>, id: string) => (element: HTMLElement | null) => {
    if (element) refs.current!.set(id, element);
    else refs.current!.delete(id);
  };

  return (
    <div ref={boxRef} className={`story-town ${night ? 'is-night' : ''}`} onPointerDown={handleTap}>
      <canvas ref={canvasRef} aria-hidden="true" />
      {actors
        .filter(({ showReach }) => showReach)
        .map(({ id, reach }) => (
          <div key={id} ref={keepRef(reachRefs, id)} className="story-pin">
            <span className="story-reach" style={{ width: reach * SCALE * 2, height: reach * SCALE * 2 }} />
          </div>
        ))}
      {actors.map((actor) => (
        <div key={actor.id} ref={keepRef(actorRefs, actor.id)} className="story-pin">
          <button
            type="button"
            className="story-actor"
            aria-label={actor.label}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => goToActor(actor)}
          >
            {actor.figure}
            {actor.holdSeconds && !actor.quiet && <span className="story-hold" aria-hidden="true" />}
          </button>
        </div>
      ))}
      <div ref={meRef} className="story-pin">
        <div className="story-actor is-me">{me}</div>
      </div>
      {actors
        .filter(({ quiet }) => !quiet)
        .map((actor) => (
          <span key={actor.id} ref={keepRef(arrowRefs, actor.id)} className="story-arrow" aria-hidden="true" hidden />
        ))}
      {!hasWalked && !paused && <p className="story-hint">Toca una calle para andar</p>}
      <small className="story-credit">{town.credit}</small>
    </div>
  );
};
