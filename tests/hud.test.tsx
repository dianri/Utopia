import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { advance, CENTER, click, enterRunningGame, monster, pointAt, walkTo } from './support/game';

// jsdom no calcula posiciones: se comprueba que los avisos comparten columna, que es lo que
// impide que uno se dibuje encima de otro.
const alertColumn = () => document.querySelector('.hud-alerts')!;

describe('avisos de la partida', () => {
  it('el de herido, el del monstruo y el de fuera de zona van en la misma columna', async () => {
    await enterRunningGame({
      rival: true,
      me: { hp: 1, status: 'critically_wounded' },
      game: { play_area_radius: 200 },
    });
    await walkTo(pointAt(monster(), 60, 0));
    await advance(600);
    expect(alertColumn().contains(screen.getByText('¡HERIDO DE MUERTE!'))).toBe(true);
    expect(alertColumn().contains(screen.getByText('Monstruo detectado'))).toBe(true);

    await walkTo(pointAt(CENTER, 400, 0));
    await advance(600);
    expect(alertColumn().contains(screen.getByText('Fuera de Operaciones'))).toBe(true);
  });

  it('la confirmación de salir se monta fuera de la cabecera, por encima de la barra inferior', async () => {
    await enterRunningGame({ rival: true });
    await click(/Salir/);
    const dialog = screen.getByRole('button', { name: /Sí, Abandonar/ });
    expect(document.querySelector('.tactical-header')!.contains(dialog)).toBe(false);
  });
});
