import { story } from './story';
import { treasureHunt } from './treasure-hunt';
import type { GameMode } from './types';

/** Modos que existen. Para añadir uno se crea su carpeta y se apunta aquí. El primero está siempre abierto. */
export const GAME_MODES: [GameMode, ...GameMode[]] = [treasureHunt, story];
