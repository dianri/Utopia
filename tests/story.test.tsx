import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { missionAt } from '../src/modes/story/services/chapter';
import type { ChapterContent, TownData } from '../src/modes/story/services/chapter';
import { buildStreets, findPath, nearestNode } from '../src/modes/story/services/streets';
import { server } from './support/fakeSupabase';
import { advance, click, isVisible, ME, openApp, waitUntil } from './support/game';

// Una manzana cuadrada con una calle que la cruza
const TOWN: TownData = {
  width: 300, height: 300, parks: [], water: [], houses: [], trees: [], credit: 'Mapa de prueba',
  roads: [
    [8, [[20, 20], [280, 20], [280, 280], [20, 280], [20, 20]]],
    [6, [[20, 20], [280, 280]]],
  ],
};

const CONTENT: ChapterContent = {
  map: 'prueba',
  start: [20, 20],
  cast: { ana: { name: 'Personaje', look: {} }, bicho: { name: 'Bicho', look: { creature: '#888' } } },
  steps: [
    { type: 'talk', mission: 'Uno', lines: [{ text: 'Empieza' }, { who: 'me', text: 'Vamos' }] },
    { type: 'balloon', mission: 'Uno', title: 'Tu globo', text: 'Elige' },
    {
      type: 'visit', mission: 'Dos', goal: 'Busca', stops: [
        { id: 'a', at: [280, 20], who: 'ana', label: 'Persona A', lines: [{ who: 'ana', text: 'Hola' }], choices: [
          { text: 'Mala', reply: 'Eso no' }, { text: 'Buena', reply: 'Eso sí', ok: true },
        ] },
        { id: 'b', at: [280, 280], label: 'Sitio B', lines: [{ text: 'Has llegado' }] },
      ],
    },
    { type: 'lamps', mission: 'Dos', goal: 'Luces', start: [280, 280], lamps: [[20, 280]], patrol: [[280, 20], [270, 20]], caught: [[{ text: 'Te han visto' }]] },
    { type: 'stone', mission: 'Dos', name: 'piedra de prueba', color: '#888', title: 'Recuerdo de prueba', text: 'Pasó esto' },
    { type: 'chase', mission: 'Tres', goal: 'Corre', who: 'bicho', start: [20, 20], rounds: [
      { line: 'Excusa', choices: [{ text: 'Vale', reply: 'Gano yo' }, { text: 'No vale', reply: 'Vaya', ok: true }] },
    ] },
    { type: 'end', mission: 'Tres', title: 'Fin de prueba', text: 'Ya está', crowd: ['ana'] },
  ],
};

const saved = () => server.storyProgress.get('profile-seed')?.[0];
const walkTo = async (label: string, text: string) => {
  await waitUntil(`llegar a ${label}`, () => {
    if (isVisible(text)) return true;
    fireEvent.click(screen.getByRole('button', { name: label }));
    return false;
  }, 40_000);
};

beforeEach(() => {
  server.openModes = [{ mode_id: 'story', name: 'Modo de prueba', tagline: '' }];
  server.profiles.push({ id: 'profile-seed', code: 'SOL-MESA-1234', nickname: ME, avatar: 'mage', portrait: null, active_user_id: server.userId });
  server.storyMap = TOWN;
  server.chapters = [
    { chapter: 1, title: 'Capítulo de prueba', opens_at: '2026-01-01T00:00:00Z', content: CONTENT },
    { chapter: 2, title: 'Título secreto', opens_at: '2026-02-28T12:00:00Z', content: CONTENT },
  ];
});

const openStory = async () => {
  await openApp();
  await click(/Modo de prueba/);
};

describe('capítulos', () => {
  it('un capítulo cerrado solo enseña su fecha', async () => {
    await openStory();
    expect(isVisible(/Capítulo 2: se abre el 28 de febrero/)).toBe(true);
    expect(isVisible(/Título secreto/)).toBe(false);
  });

  it('se juega de principio a fin, guarda cada paso y deja el recuerdo en el álbum', async () => {
    await openStory();
    await click('Empezar');
    expect(isVisible('Misión 1 de 3')).toBe(true);
    await click('Seguir');
    await click('Seguir');
    await click('Verde');
    await click('Lunares');
    await click('Este es mi globo');
    expect(saved()).toMatchObject({ step: 2, state: { balloon: { color: '#4f9a4a', pattern: 'dots' } } });

    await walkTo('Persona A', 'Hola');
    await click('Mala');
    expect(isVisible('Eso no')).toBe(true);
    await click('Seguir');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mala' }).disabled).toBe(true);
    await click('Buena');
    await click('Seguir');
    expect(saved()).toMatchObject({ step: 2, state: { done: ['a'] } });

    await walkTo('Sitio B', 'Has llegado');
    await click('Seguir');
    await walkTo('Farola apagada', 'Recuerdo de prueba');
    await click('Guardar el recuerdo');

    await walkTo('Bicho', 'Excusa');
    await click('Vale');
    await click('Seguir');
    expect(isVisible('Excusa')).toBe(false);
    await walkTo('Bicho', 'Excusa');
    await click('No vale');
    await click('Seguir');
    await click('Terminar');

    expect(saved()).toMatchObject({ step: 7 });
    expect(isVisible('Volver a jugar')).toBe(true);
    await click('Tus recuerdos (1)');
    expect(isVisible('Pasó esto')).toBe(true);
  });

  it('sigue donde lo dejó, y repetir un capítulo terminado no borra lo guardado', async () => {
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 4, state: {} }]);
    await openStory();
    await click('Seguir');
    expect(isVisible('Recuerdo de prueba')).toBe(true);
    await click('Guardar el recuerdo');
    await click('Salir del capítulo');

    saved()!.step = 7;
    await click('Cambiar de modo');
    await click(/Modo de prueba/);
    await click('Volver a jugar');
    await click('Seguir');
    await click('Seguir');
    expect(isVisible('Tu globo')).toBe(true);
    expect(saved()!.step).toBe(7);
  });

  it('reintenta guardar cuando vuelve la conexión', async () => {
    await openStory();
    await click('Empezar');
    const rpc = server.client.rpc;
    server.client.rpc = (() => Promise.resolve({ data: null, error: { message: 'sin red' } })) as any;
    await click('Seguir');
    await click('Seguir');
    expect(saved()).toBeUndefined();
    server.client.rpc = rpc;
    await advance(6000);
    expect(saved()).toMatchObject({ step: 1 });
  });

  it('avanzar mientras se está guardando no deja nada atrás', async () => {
    await openStory();
    await click('Empezar');
    const rpc = server.client.rpc;
    server.client.rpc = ((name: string, args: any) =>
      new Promise((resolve) => setTimeout(resolve, 300)).then(() => rpc(name, args))) as any;
    await click('Seguir');
    await click('Seguir');
    await click('Este es mi globo');
    await advance(1000);
    server.client.rpc = rpc;
    expect(saved()).toMatchObject({ step: 2 });
  });
});

describe('calles', () => {
  it('va por el camino más corto y solo por las calles', () => {
    const streets = buildStreets(TOWN.roads);
    const path = findPath(streets, nearestNode(streets, [20, 20]), nearestNode(streets, [280, 280]));
    expect(path.at(-1)).toEqual([280, 280]);
    expect(path.every(([x, y]) => Math.abs(x - y) < 0.01)).toBe(true);
  });

  it('cuenta las misiones por su nombre', () => {
    expect(missionAt(CONTENT.steps, 3)).toEqual({ name: 'Dos', number: 2, total: 3 });
  });
});
