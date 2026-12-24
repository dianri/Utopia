import type { Pet, PetType } from '../types/game';

/** El dueño abre por sí mismo las cajas que tiene a esta distancia; el conejo va a por las demás. */
export const CRATE_PICKUP_RADIUS_METERS = 40;

// Conejo: trae cajas
export const RABBIT_FETCH_RADIUS_METERS = 100;
const RABBIT_SPEED_MPS = 45;
export const getRabbitTripMs = (meters: number) => Math.max(700, Math.round((meters / RABBIT_SPEED_MPS) * 1000));

// Perro: avisa de quien se acerca
export const DOG_ALERT_RADIUS_METERS = 120;
/** Tiempo sin volver a ladrar a la misma amenaza. */
export const DOG_ALERT_COOLDOWN_MS = 20_000;

// Dron: dispara en el mapa
export const DRONE_RANGE_METERS = 60;
export const DRONE_MAP_DAMAGE = 40;
export const DRONE_COOLDOWN_MS = 2500;

// Ratón eléctrico: paraliza al monstruo en la arena
export const MOUSE_STUN_MS = 2000;
export const MOUSE_STUN_COOLDOWN_MS = 10_000;

// Gato: esquiva golpes del monstruo en la arena
export const CAT_DODGE_CHANCE = 0.25;

// Robot médico: cura en el mapa, en la arena y en los duelos
export const MEDBOT_HEAL = 10;
export const MEDBOT_INTERVAL_MS = 5000;

/** `tip` se lee al adoptarla, en un aviso de dos líneas; `desc`, en la mochila. */
export const PET_POWERS: Record<PetType, { title: string; tip: string; desc: string }> = {
  dog: {
    title: 'Alerta',
    tip: 'Ladra si alguien se acerca.',
    desc: `Ladra y señala a los rivales y monstruos que se acercan a menos de ${DOG_ALERT_RADIUS_METERS} m, también con niebla.`,
  },
  drone: {
    title: 'Fuego aéreo',
    tip: 'Dispara a monstruos cercanos.',
    desc: `Dispara en el mapa a los monstruos que estén a menos de ${DRONE_RANGE_METERS} m (${DRONE_MAP_DAMAGE} de daño) y amplía tu visión 15 m.`,
  },
  electric_mouse: {
    title: 'Descarga paralizante',
    tip: 'Paraliza al monstruo.',
    desc: `Cada ${MOUSE_STUN_COOLDOWN_MS / 1000} s deja paralizado al monstruo ${MOUSE_STUN_MS / 1000} segundos: ni ataca ni se mueve.`,
  },
  rabbit: {
    title: 'Recadero veloz',
    tip: 'Te trae cajas lejanas.',
    desc: `Sale corriendo a por las cajas que estén a menos de ${RABBIT_FETCH_RADIUS_METERS} m y te las trae.`,
  },
  cat: {
    title: 'Reflejos felinos',
    tip: 'Esquiva golpes del monstruo.',
    desc: `Esquiva 1 de cada ${1 / CAT_DODGE_CHANCE} golpes del monstruo.`,
  },
  med_bot: {
    title: 'Nanobots médicos',
    tip: 'Te cura poco a poco.',
    desc: `Te cura ${MEDBOT_HEAL} de vida cada ${MEDBOT_INTERVAL_MS / 1000} segundos, también en combate.`,
  },
};

export const isPetActive = (pet: Pet) => !pet.isWounded && pet.hp > 0;

export const findActivePet = (pets: Pet[] | undefined, type: PetType) =>
  pets?.find((pet) => pet.type === type && isPetActive(pet));

/** Algo que acaba de hacer una mascota propia y que el mapa o la arena enseñan una vez. */
export type PetCue = { id: string; petId: string } & (
  | { kind: 'bark'; lat: number; lng: number }
  | { kind: 'shot'; lat: number; lng: number }
  | { kind: 'heal'; amount: number }
  | { kind: 'fetch'; lat: number; lng: number; durationMs: number; phase: 'going' | 'returning'; hasCrate: boolean }
);
