import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from './support/fakeSupabase';
import { gps, map } from './support/device';
import { setModeContent } from '../src/services/modeContent';
import { TREASURE_HUNT_CONTENT } from '../src/modes/treasure-hunt/content';

vi.mock('../src/lib/supabase', async () => {
  const { server } = await import('./support/fakeSupabase');
  return {
    supabase: server.client,
    supabaseSchema: 'staging',
    supabaseUrl: 'http://supabase.test',
    supabaseAnonKey: 'test',
    isSupabaseConfigured: true,
    ensureAnonymousAuth: async () => server.userId,
  };
});

// El mapa necesita WebGL. Se sustituye por un doble que guarda lo que App le pide pintar.
vi.mock('../src/components/GameMap', async () => {
  const { map } = await import('./support/device');
  const GameMap = (props: any) => {
    map.current = props;
    return null;
  };
  return { GameMap, default: GameMap };
});
vi.mock('maplibre-gl', () => ({ default: {} }));
vi.mock('canvas-confetti', () => ({ default: () => {} }));

/** Aleatoriedad reproducible: mismas posiciones, críticos y cerrojos en cada ejecución. */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// jsdom no pinta: sin contexto 2D, los efectos de combate no hacen nada
HTMLCanvasElement.prototype.getContext = (() => null) as any;

beforeEach(() => {
  vi.useFakeTimers({
    now: new Date('2026-01-10T12:00:00Z'),
    toFake: [
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'Date',
      'performance',
      'requestAnimationFrame',
      'cancelAnimationFrame',
    ],
  });
  vi.spyOn(Math, 'random').mockImplementation(seededRandom(7));
  window.alert = vi.fn();
  setModeContent(TREASURE_HUNT_CONTENT);
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  server.reset();
  gps.install();
  map.current = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
