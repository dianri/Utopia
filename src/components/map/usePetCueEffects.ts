import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import maplibregl from 'maplibre-gl';
import type { Coordinates, Pet } from '../../types/game';
import type { PetCue } from '../../services/petPowers';
import { prefersReducedMotion } from '../Combat/ArenaFx';
import { getPetIcon } from '../../services/petPowers';

const BARK_MS = 3500;
const SHOT_MS = 320;
const HEAL_MS = 1300;

interface PetCueEffectsOptions {
  mapRef: MutableRefObject<maplibregl.Map | null>;
  petCues: PetCue[];
  playerId: string;
  pets: Pet[] | undefined;
  /** Posición actual del jugador; el conejo vuelve a ella aunque su dueño se haya movido. */
  position: Coordinates;
}

/** Enseña una vez en el mapa cada cosa que hacen las mascotas propias. Pinta directamente en el DOM, sin React. */
export function usePetCueEffects({ mapRef, petCues, playerId, pets, position }: PetCueEffectsOptions) {
  const positionRef = useRef(position);
  positionRef.current = position;
  const shownRef = useRef(new Set<string>());
  const cleanupsRef = useRef(new Set<() => void>());

  useEffect(() => () => cleanupsRef.current.forEach((cleanup) => cleanup()), []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    /** Ejecuta `cleanup` a los `ms`, o antes si se cierra el mapa. */
    const endAfter = (ms: number, cleanup: () => void) => {
      const finish = () => {
        clearTimeout(timer);
        cleanupsRef.current.delete(finish);
        cleanup();
      };
      const timer = setTimeout(finish, ms);
      cleanupsRef.current.add(finish);
    };

    const show = (cue: PetCue) => {
      const index = (pets || []).findIndex((pet) => pet.id === cue.petId);
      const pet = pets?.[index];
      const escort = document.getElementById(`escort-pet-anchor-${playerId}-${index}`);
      if (!pet || !escort) return;

      const attach = (className: string, ms: number, text = '') => {
        const el = document.createElement('div');
        el.className = `pet-cue ${className}`;
        el.textContent = text;
        escort.appendChild(el);
        endAfter(ms, () => el.remove());
        return el;
      };
      const addMarker = (html: string, at: Coordinates) => {
        const el = document.createElement('div');
        el.className = 'map-marker-anchor';
        el.style.pointerEvents = 'none';
        el.style.zIndex = '45';
        el.innerHTML = html;
        return new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([at.lng, at.lat]).addTo(map);
      };
      /** Vector en pantalla desde la mascota hasta un punto del mapa. */
      const screenVector = (to: Coordinates) => {
        const mapBox = map.getContainer().getBoundingClientRect();
        const box = escort.getBoundingClientRect();
        const target = map.project([to.lng, to.lat]);
        const dx = mapBox.left + target.x - (box.left + box.width / 2);
        const dy = mapBox.top + target.y - (box.top + box.height / 2);
        return { length: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
      };

      switch (cue.kind) {
        case 'heal':
          attach('pet-cue-heal', HEAL_MS, `+${cue.amount}`);
          return;

        case 'shot': {
          const { length, angle } = screenVector(cue);
          const tracer = attach('pet-cue-tracer', SHOT_MS);
          tracer.style.width = `${length}px`;
          tracer.style.transform = `rotate(${angle}rad)`;
          const hit = addMarker('<div class="pet-cue-impact"></div>', cue);
          endAfter(SHOT_MS + 200, () => hit.remove());
          return;
        }

        case 'bark': {
          attach('pet-cue-bark', BARK_MS, '¡GUAU!');
          const arrow = attach('pet-cue-arrow', BARK_MS);
          arrow.style.transform = `rotate(${screenVector(cue).angle}rad)`;
          const alert = addMarker('<div class="pet-cue-threat">!</div>', cue);
          endAfter(BARK_MS, () => alert.remove());
          return;
        }

        case 'fetch': {
          const isGoing = cue.phase === 'going';
          const from = isGoing ? { ...positionRef.current } : cue;
          const marker = addMarker(
            `<div class="pet-cue-runner">
              <img src="${getPetIcon(pet)}" alt="" />
              ${cue.hasCrate ? '<span class="pet-cue-cargo">📦</span>' : ''}
            </div>`,
            from
          );
          escort.style.visibility = 'hidden';
          const startedAt = performance.now();
          let frame = 0;
          const step = () => {
            const t = Math.min(1, (performance.now() - startedAt) / cue.durationMs);
            const to = isGoing ? cue : positionRef.current;
            marker.setLngLat([from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t]);
            marker.getElement().classList.toggle('pet-cue-flip', map.project([to.lng, to.lat]).x < map.project([from.lng, from.lat]).x);
            if (t < 1) frame = requestAnimationFrame(step);
          };
          if (!prefersReducedMotion()) step();
          endAfter(cue.durationMs, () => {
            cancelAnimationFrame(frame);
            marker.remove();
            if (!isGoing) document.getElementById(escort.id)?.style.removeProperty('visibility');
          });
        }
      }
    };

    for (const cue of petCues) {
      if (shownRef.current.has(cue.id)) continue;
      shownRef.current.add(cue.id);
      show(cue);
    }
  }, [petCues]);
}
