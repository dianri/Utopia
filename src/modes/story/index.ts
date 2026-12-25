import { lazy } from 'react';
import type { GameMode } from '../types';

export const story: GameMode = {
  id: 'story',
  name: 'Historia',
  tagline: '',
  cover: '/assets/modes/story/cover.svg',
  needsRelease: true,
  Screen: lazy(() => import('./Story')),
};
