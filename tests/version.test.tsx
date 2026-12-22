import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advance, click, isVisible, openApp } from './support/game';

/** Versión que publica el servidor; null = no hay conexión. La app de los tests es la 1.0.0. */
let published: string | null;
const unregister = vi.fn(async () => true);
const deleteCache = vi.fn(async () => true);

beforeEach(() => {
  published = '1.0.0';
  unregister.mockClear();
  deleteCache.mockClear();
  vi.stubGlobal('fetch', async () => {
    if (published === null) throw new TypeError('Failed to fetch');
    return { ok: true, json: async () => ({ version: published }) };
  });
  vi.stubGlobal('caches', { keys: async () => ['precache', 'mapa'], delete: deleteCache });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistrations: async () => [{ unregister }] },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (navigator as any).serviceWorker;
});

describe('Versión de la app', () => {
  it('enseña la versión en el inicio y dice que está al día', async () => {
    await openApp();
    await click('v1.0.0');
    expect(isVisible('abc1234')).toBe(true);
    expect(isVisible('Tienes la última versión.')).toBe(true);
  });

  it('avisa cuando se publica una versión nueva y al actualizar limpia la caché', async () => {
    await openApp();
    expect(isVisible('Actualizar')).toBe(false);

    published = '1.1.0';
    await advance(5 * 60 * 1000);
    await click('Actualizar');
    expect(isVisible('Hay una versión nueva: v1.1.0')).toBe(true);
    localStorage.setItem('utopia_active_room', 'ABC123');
    await click('Actualizar ahora');

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(deleteCache.mock.calls).toEqual([['precache'], ['mapa']]);
    expect(localStorage.getItem('utopia_active_room')).toBe('ABC123');
  });

  it('sin conexión no borra nada y lo explica', async () => {
    published = null;
    await openApp();
    await click('v1.0.0');
    fireEvent.click(screen.getByRole('button', { name: /Forzar actualización/ }));
    await advance();

    expect(unregister).not.toHaveBeenCalled();
    expect(deleteCache).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/No se ha podido actualizar/);
  });
});
