import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { MYSELF } from '../hooks/useCompanions';
import type { Company } from '../hooks/useCompanions';
import type { Companion } from '../services/companions';
import { FrozenContext } from '../hooks/useFrames';
import type { Point, TownData } from '../services/chapter';
import { sounds } from '../services/sounds';
import { buildStreets, distance, findPath, nearestNode } from '../services/streets';
import { createTownPainter } from '../services/townPainter';
import { Character } from './Character';

/** Píxeles de pantalla por metro. */
const SCALE = 2.5;
/** Metros por segundo. No es un paseo real: cruzar el pueblo no puede aburrir. */
const WALK_SPEED = 36;
const STEP_SECONDS = 0.3;
const FLEE_SPEED = 22;
const DASH_SPEED = 95;
const PATROL_SPEED = 26;
/** Lo que tarda en llegar la patrulla de una encerrona, por mucha vuelta que dé. */
const AMBUSH_SECONDS = 2.8;
/** Metros a los que se avisa de que llega una patrulla a quien está ocupado. */
const WARNING_GAP = 80;
/** Metros alrededor de su salida por los que escapa quien huye. */
const FLEE_RADIUS = 420;
/** Cada cuántos segundos se corrige el camino hacia alguien que se mueve. */
const FOLLOW_SECONDS = 0.5;
/** La flecha deja de llevar cuando el objetivo ya se ve: a esta parte del camino entre quien juega y el borde. */
const IN_SIGHT = 0.85;

/** Si alguien aparece más lejos que esto, no va andando: se le pone allí. */
const TOO_FAR = 260;
/** Metros a un lado, siempre los mismos para cada persona: si coinciden en un sitio, no se tapan. */
const sideOf = (id: string) => [-15, 13, -9, 18][id.charCodeAt(0) % 4];

export interface Actor {
  id: string;
  at: Point;
  label: string;
  /** Apodo de quien hace de ese personaje. */
  name?: string;
  figure: React.ReactNode;
  /** Metros a los que se da por alcanzado. */
  reach: number;
  /** Hay que pararse al lado: pasar de largo no cuenta. Si se sigue ahí, al tocarlo vuelve a avisar. */
  onlyWhenStopped?: boolean;
  /** Solo alcanza a quien juega mientras está ocupado (`isBusy`). */
  onlyWhileBusy?: boolean;
  /** `patrol` recorre `route` sin parar; `flee` escapa por las calles. */
  moves?: 'patrol' | 'flee';
  route?: Point[];
  /** En cuanto quien juega se ocupa, el más cercano va a por él. */
  ambush?: boolean;
  /** Enseña a qué distancia alcanza. */
  showReach?: boolean;
  /** No se puede tocar, pero sí alcanzar. */
  isUntouchable?: boolean;
  /** Solo adorna: no se puede tocar ni alcanzar. */
  isScenery?: boolean;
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
  /** Quien juega está quieto haciendo algo en la mitad de abajo de la pantalla; lo demás se sigue moviendo. */
  isBusy?: boolean;
  onReach: (id: string, at: Point) => void;
  /** Lleva a quien juega a un punto cada vez que llega un objeto nuevo. */
  warp?: { to: Point };
  /** Otras personas que andan por el mapa. */
  company?: Company;
  /** Dibujo de la cara de cada persona, por su personaje del reparto. */
  faceOf?: (person: Companion) => string | null;
  /** Las flechas dicen a qué llevan y a cuántos metros. */
  hasLongSight?: boolean;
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

/** Mapa dibujado del pueblo. Se anda tocando una calle, a un personaje o la flecha que acerca hasta que se ve. */
export const TownMap: React.FC<TownMapProps> = ({ town, start, me, actors, night, paused: isPaused, isBusy = false, onReach, warp, company, faceOf, hasLongSight }) => {
  const paused = useContext(FrozenContext) || isPaused;
  const streets = useMemo(() => buildStreets(town.roads), [town]);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meRef = useRef<HTMLDivElement>(null);
  const actorRefs = useRef(new Map<string, HTMLElement>());
  const arrowRefs = useRef(new Map<string, HTMLElement>());
  const reachRefs = useRef(new Map<string, HTMLElement>());
  const [hasWalked, setHasWalked] = useState(false);

  const snap = (point: Point) => streets.nodes[nearestNode(streets, point)];
  const playerRef = useRef<Walker>({ at: snap(start), path: [], leg: 0, dash: false });
  const walkersRef = useRef(new Map<string, Walker>());
  /** Objetivo al que está acercando la flecha, y lo que falta para corregir el camino si se mueve. */
  const approachRef = useRef<{ id: string; until: number } | null>(null);
  /** Alcanzados que aún no se han dejado atrás: no vuelven a avisar. */
  const touchedRef = useRef(new Set<string>());
  const latest = useRef({ actors, paused, isBusy, night, onReach, company });
  latest.current = { actors, paused, isBusy, night, onReach, company };
  const peopleRefs = useRef(new Map<string, HTMLElement>());
  const peopleRef = useRef(new Map<string, Walker & { to?: Point }>());

  const goTo = (target: Point) => {
    const player = playerRef.current;
    setHasWalked(true);
    approachRef.current = null;
    player.path = findPath(streets, nearestNode(streets, player.at), nearestNode(streets, target));
  };

  useEffect(() => {
    if (!warp) return;
    approachRef.current = null;
    playerRef.current.at = streets.nodes[nearestNode(streets, warp.to)];
    playerRef.current.path = [];
  }, [warp, streets]);

  // Al cerrar un diálogo, quien huía sale corriendo
  useEffect(() => {
    if (!paused) return;
    playerRef.current.path = [];
    approachRef.current = null;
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
    let wasNear = false;
    let untilStep = 0;
    let untilCricket = 1;

    const walkerFor = (actor: Actor): Walker => {
      let walker = walkersRef.current.get(actor.id);
      if (!walker) {
        walker = { at: actor.isScenery ? actor.at : streets.nodes[nearestNode(streets, actor.at)], path: [], leg: 0, dash: false };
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
      const { actors, paused, isBusy, night, onReach } = latest.current;
      const player = playerRef.current;
      const approach = approachRef.current;
      if (approach && !paused && (approach.until -= seconds) <= 0) {
        approach.until = FOLLOW_SECONDS;
        const target = walkersRef.current.get(approach.id)?.at;
        // Desde la esquina a la que ya va: volver a la más cercana sería dar marcha atrás
        if (target) player.path = findPath(streets, nearestNode(streets, player.path[0] ?? player.at), nearestNode(streets, target));
      }
      if (!paused) walk(player, WALK_SPEED * seconds);

      const width = boxRef.current?.clientWidth || 390;
      const height = boxRef.current?.clientHeight || 700;
      const place = (element: HTMLElement | null | undefined, [x, y]: Point) => {
        if (element) {
          element.style.transform = `translate3d(${width / 2 + (x - player.at[0]) * SCALE}px, ${height / 2 + (y - player.at[1]) * SCALE}px, 0)`;
          element.style.zIndex = String(Math.round(y));
        }
      };

      const gapTo = (actor: Actor) => distance(walkerFor(actor).at, player.at);
      const ambusher = isBusy ? actors.filter(({ ambush }) => ambush).sort((a, b) => gapTo(a) - gapTo(b))[0] : undefined;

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
          // El último tramo es de quien juega
          if (approachRef.current?.id === actor.id && fit * IN_SIGHT >= 1) {
            player.path = [];
            approachRef.current = null;
          }
          const angle = Math.atan2(dy, dx);
          arrow.style.transform = `translate(${width / 2 + dx * fit}px, ${height / 2 + dy * fit}px) rotate(${angle}rad)`;
          const note = arrow.firstElementChild as HTMLElement | null;
          if (note && !arrow.hidden) {
            // Hacia dentro de la pantalla y siempre derecho
            note.style.transform = `translate(-50%, -50%) rotate(${-angle}rad) translate(${-Math.cos(angle) * 62}px, ${-Math.sin(angle) * 40}px)`;
            const meters = `${Math.round(gap / 10) * 10} m`;
            if (note.lastElementChild!.textContent !== meters) note.lastElementChild!.textContent = meters;
          }
        }

        // Una persecución no se gana en plena carrera
        const isReached =
          !actor.isScenery &&
          gap <= actor.reach &&
          !(actor.moves === 'flee' && walker.dash) &&
          (isBusy || !actor.onlyWhileBusy) &&
          (player.path.length === 0 || !actor.onlyWhenStopped);
        if (!isReached) touchedRef.current.delete(actor.id);
        else if (!paused && !touchedRef.current.has(actor.id)) {
          touchedRef.current.add(actor.id);
          player.path = [];
          approachRef.current = null;
          onReach(actor.id, player.at);
          break;
        }
      }
      place(meRef.current, player.at);

      const { company } = latest.current;
      if (company) {
        company.mine.current = player.at;
        for (const { id } of company.people) {
          const to = company.spots.current?.get(id);
          if (!to) continue;
          let walker = peopleRef.current.get(id);
          if (!walker || distance(walker.at, to) > TOO_FAR) {
            walker = { at: snap(to), to, path: [], leg: 0, dash: false };
            peopleRef.current.set(id, walker);
          } else if (walker.to !== to) {
            walker.to = to;
            walker.path = findPath(streets, nearestNode(streets, walker.path[0] ?? walker.at), nearestNode(streets, to));
          }
          // Un poco más deprisa, para no quedarse atrás entre aviso y aviso
          walk(walker, WALK_SPEED * 1.1 * seconds);
          const pin = peopleRefs.current.get(id);
          place(pin, [walker.at[0] + sideOf(id), walker.at[1] - 1]);
          pin?.classList.toggle('is-walking', walker.path.length > 0 && !reducedMotion);
        }
      }
      const isNear = isBusy && actors.some((actor) => actor.moves === 'patrol' && gapTo(actor) < WARNING_GAP);
      if (isNear && !wasNear) sounds.siren();
      wasNear = isNear;
      boxRef.current?.classList.toggle('is-near', isNear);
      const isWalking = player.path.length > 0 && !paused && !reducedMotion;
      meRef.current?.classList.toggle('is-walking', isWalking);
      if (player.path.length > 0 && !paused && (untilStep -= seconds) <= 0) {
        untilStep = STEP_SECONDS;
        sounds.step();
      }
      if (night && !paused && (untilCricket -= seconds) <= 0) {
        untilCricket = 1.5 + Math.random() * 3;
        sounds.cricket();
      }
      painter?.paint(player.at, SCALE, width, height, night === true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [streets, town]);

  const handleTap = (event: React.PointerEvent<HTMLDivElement>) => {
    if (paused || isBusy) return;
    const box = event.currentTarget.getBoundingClientRect();
    const { at } = playerRef.current;
    goTo([
      at[0] + (event.clientX - box.left - box.width / 2) / SCALE,
      at[1] + (event.clientY - box.top - box.height / 2) / SCALE,
    ]);
  };
  const goToActor = (actor: Actor) => {
    if (paused || isBusy) return;
    if (actor.onlyWhenStopped) touchedRef.current.delete(actor.id);
    goTo(walkersRef.current.get(actor.id)?.at ?? actor.at);
  };
  const approachActor = (actor: Actor) => {
    if (paused || isBusy) return;
    goToActor(actor);
    approachRef.current = { id: actor.id, until: FOLLOW_SECONDS };
  };
  const keepRef = (refs: React.RefObject<Map<string, HTMLElement>>, id: string) => (element: HTMLElement | null) => {
    if (element) refs.current!.set(id, element);
    else refs.current!.delete(id);
  };

  return (
    <div ref={boxRef} className={`story-town ${night ? 'is-night' : ''} ${isBusy ? 'is-busy' : ''}`} onPointerDown={handleTap}>
      <canvas ref={canvasRef} aria-hidden="true" />
      {actors
        .filter(({ showReach }) => showReach)
        .map(({ id, reach }) => (
          <div key={id} ref={keepRef(reachRefs, id)} className="story-pin">
            <span className="story-reach" style={{ width: reach * SCALE * 2, height: reach * SCALE * 2 }} />
          </div>
        ))}
      {actors.map((actor) => (
        <div key={actor.id} ref={keepRef(actorRefs, actor.id)} className={`story-pin ${actor.isUntouchable || actor.isScenery ? 'is-untouchable' : ''}`}>
          <button
            type="button"
            className="story-actor"
            aria-label={actor.label}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => goToActor(actor)}
          >
            {actor.figure}
            {actor.name && <small>{actor.name}</small>}
          </button>
        </div>
      ))}
      {company?.people.map((person) => {
        const { id, name, avatar, balloon } = person;
        return (
          <div key={id} ref={keepRef(peopleRefs, id)} className="story-pin">
            <button
              type="button"
              className="story-actor story-companion"
              aria-label={`Saludar a ${name}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => company.greet(id)}
            >
              {company.waving.has(id) && <b>¡Hola!</b>}
              <Character avatar={avatar} portrait={faceOf?.(person) ?? null} balloon={balloon} />
              <small>{name}</small>
            </button>
          </div>
        );
      })}
      <div ref={meRef} className="story-pin">
        <div className="story-actor is-me">
          {company?.waving.has(MYSELF) && <b>¡Hola!</b>}
          {me}
        </div>
      </div>
      {actors
        .filter(({ quiet }) => !quiet)
        .map((actor) => (
          <button
            key={actor.id}
            ref={keepRef(arrowRefs, actor.id)}
            type="button"
            className="story-arrow"
            // El personaje ya es un botón que lleva hasta él
            aria-hidden="true"
            tabIndex={-1}
            hidden
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => approachActor(actor)}
          >
            {hasLongSight && (
              <span>
                {actor.label}
                <small />
              </span>
            )}
          </button>
        ))}
      {!hasWalked && !paused && (
        <p className="story-hint">
          Toca una calle para andar
          <br />o una flecha roja para acercarte
        </p>
      )}
      <small className="story-credit">{town.credit}</small>
    </div>
  );
};
