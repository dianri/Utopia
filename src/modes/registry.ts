import { treasureHunt } from './treasure-hunt';
import type { GameMode } from './types';

/** Modos disponibles. Para añadir uno se crea su carpeta y se apunta aquí. */
export const GAME_MODES: [GameMode, ...GameMode[]] = [treasureHunt];
