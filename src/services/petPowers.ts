import type { Pet, PetType } from '../types/game';
import { getModeContent } from './modeContent';

/** Dibujo de una mascota en el modo activo. No se usa `pet.icon`: puede venir guardado de otra versión. */
export const getPetIcon = (pet: Pick<Pet, 'type' | 'icon'>) => getModeContent().pets[pet.type]?.icon ?? pet.icon;

export const getRabbitTripMs = (meters: number) =>
  Math.max(700, Math.round((meters / getModeContent().petRules.rabbitSpeedMps) * 1000));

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
