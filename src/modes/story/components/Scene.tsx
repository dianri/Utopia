import React from 'react';
import { Character } from './Character';
import { toAvatarId } from '../services/avatars';

/** El personaje sobre un paisaje de campo. */
export const Scene: React.FC<{ avatar: string; portrait: string | null }> = ({ avatar, portrait }) => (
  <div className="story-scene">
    <svg viewBox="0 0 720 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="story-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5fb8dc" />
          <stop offset="1" stopColor="#ffe3a6" />
        </linearGradient>
      </defs>
      <path fill="url(#story-sky)" d="M0 0H720V420H0Z" />
      <circle cx="600" cy="110" r="46" fill="#fff3c4" />
      <path fill="#d9b48a" d="M0 260Q120 150 250 220T500 190T720 240V560H0Z" />
      <path fill="#c08a5c" d="M0 330Q180 240 360 320T720 300V560H0Z" />
      <path fill="#7fb9c9" d="M0 420Q200 370 400 410T720 390V460Q500 480 330 460T0 500Z" />
      <path fill="#8f9b4f" d="M0 480Q200 430 420 470T720 450V560H0Z" />
    </svg>
    <Character avatar={toAvatarId(avatar)} portrait={portrait} className="story-character" />
  </div>
);
