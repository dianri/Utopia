import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { server } from './support/fakeSupabase';
import { advance, click, enterRunningGame, isVisible, openApp, waitUntil } from './support/game';

const ASKS = /Seguro que deseas/;

const back = async (what: string, condition: () => unknown) => {
  await advance();
  window.history.back();
  await waitUntil(what, condition);
};

describe('botón de atrás del móvil', () => {
  it('en una partida pregunta antes de salir, y otra vez atrás es quedarse', async () => {
    // Con dos modos, salir de la partida no puede saltar a elegir modo
    server.openModes = [{ mode_id: 'story', name: 'Otro modo', tagline: '' }];
    const game = await enterRunningGame();
    await back('cerrar las reglas', () => screen.queryByRole('dialog') === null);
    await back('la pregunta', () => isVisible(ASKS));
    await back('seguir jugando', () => !isVisible(ASKS));
    await back('la pregunta', () => isVisible(ASKS));
    expect(server.tables.games.find((row) => row.id === game.id)!.status).toBe('playing');
    await click('Sí, Cancelar Misión');
    await waitUntil('el inicio', () => isVisible('Crear Partida'));
    await back('elegir modo', () => isVisible('Otro modo'));
  });

  it('con algo abierto encima del mapa, lo cierra sin preguntar', async () => {
    await enterRunningGame();
    await click('Saltar');
    await click(/Mochila/i);
    expect(isVisible(/Mochila Táctica/)).toBe(true);
    await back('cerrar la mochila', () => !isVisible(/Mochila Táctica/));
    expect(isVisible(ASKS)).toBe(false);
  });

  it('en el inicio cierra la ventana abierta', async () => {
    await openApp();
    await click('Cómo se juega');
    await back('cerrar las reglas', () => screen.queryByRole('dialog') === null);
    expect(isVisible('Crear Partida')).toBe(true);
  });
});
