import type { GameMode } from '../types';
import { TREASURE_HUNT_CONTENT } from './content';
import { TreasureHunt } from './TreasureHunt';

export const treasureHunt: GameMode = {
  id: 'treasure-hunt',
  name: 'Caza del tesoro',
  content: TREASURE_HUNT_CONTENT,
  Screen: TreasureHunt,
};
