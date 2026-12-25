import type { GameMode } from '../types';
import { TREASURE_HUNT_CONTENT } from './content';
import { TreasureHunt } from './TreasureHunt';

export const treasureHunt: GameMode = {
  id: 'treasure-hunt',
  name: 'Caza del tesoro',
  tagline: 'Una partida rápida con tus amigos: llega antes que nadie a los cofres.',
  cover: '/assets/icons/app/app-hero.png',
  content: TREASURE_HUNT_CONTENT,
  Screen: TreasureHunt,
};
