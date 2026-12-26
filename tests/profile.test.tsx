import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from './support/fakeSupabase';
import { advance, click, isVisible, ME, openApp, type } from './support/game';

const MODE = { mode_id: 'story', name: 'Modo de prueba', tagline: 'Texto de la base de datos' };

const seedProfile = (overrides: Record<string, unknown> = {}) => {
  const profile = {
    id: 'profile-seed', code: 'SOL-MESA-1234', nickname: ME, avatar: 'mage', portrait: 'data:image/webp;base64,AAAA', shares_portrait: true,
    active_user_id: server.userId, ...overrides,
  };
  server.profiles.push(profile);
  return profile;
};

const openMode = async () => {
  await openApp();
  await click(/Modo de prueba/);
};

const enterCode = async (code: string) => {
  await type('PALABRA-PALABRA-1234', code);
  await click('Entrar');
};

describe('elegir modo', () => {
  it('con un solo modo abierto entra directo, sin preguntar ni ofrecer cambiar', async () => {
    await openApp();
    expect(isVisible('¿A qué jugamos?')).toBe(false);
    expect(isVisible('Unirse con Código')).toBe(true);
    expect(isVisible('Cambiar de modo')).toBe(false);
  });

  it('cuando se abre otro pregunta, con el nombre que da la base de datos, y se puede volver', async () => {
    server.openModes = [MODE];
    await openApp();
    expect(isVisible('Texto de la base de datos')).toBe(true);

    await click(/Caza del tesoro/);
    expect(isVisible('Unirse con Código')).toBe(true);
    await click('Cambiar de modo');
    expect(isVisible('¿A qué jugamos?')).toBe(true);
  });

  it('un modo con clave no se abre hasta acertarla, y luego no la vuelve a pedir', async () => {
    server.openModes = [MODE];
    server.modeKey = '4321';
    await openMode();
    fireEvent.change(screen.getByLabelText('Escribe la clave para entrar'), { target: { value: '1111' } });
    await click('Entrar');
    expect(isVisible('Esa no es la clave.')).toBe(true);
    expect(isVisible('Crear mi personaje')).toBe(false);
    fireEvent.change(screen.getByLabelText('Escribe la clave para entrar'), { target: { value: '4321' } });
    await click('Entrar');
    await advance(100);
    expect(isVisible('Crear mi personaje')).toBe(true);

    await click('Cambiar de modo');
    expect(isVisible(/Hace falta una clave/)).toBe(false);
    await click(/Modo de prueba/);
    expect(isVisible('Crear mi personaje')).toBe(true);
  });

  it('un enlace de invitación va directo a la partida', async () => {
    server.openModes = [MODE];
    window.history.replaceState({}, '', '/?room=ABC123');
    await openApp();
    expect(isVisible('¿A qué jugamos?')).toBe(false);
  });

  it('si la consulta falla vale lo último que se supo', async () => {
    localStorage.setItem('utopia_open_modes', JSON.stringify([{ id: 'story', name: 'Modo guardado', tagline: '' }]));
    server.openModes = null as any;
    await openApp();
    expect(isVisible('Modo guardado')).toBe(true);
  });
});

describe('perfil', () => {
  beforeEach(() => {
    server.openModes = [MODE];
  });

  it('crea el personaje, enseña su código y lo recuerda al volver', async () => {
    await openMode();
    await click('Crear mi personaje');
    expect(isVisible('Ponle tu cara')).toBe(true);
    await click('Ahora no');
    await click('Guardar');
    expect(isVisible(/al menos 2 letras/)).toBe(true);
    expect(server.profiles).toEqual([]);

    await type('Como te conocen todos', `  ${ME} `);
    await click('Detective');
    await click('Guardar');
    expect(server.profiles).toMatchObject([{ nickname: ME, avatar: 'detective', portrait: null }]);
    expect(isVisible(server.profiles[0].code)).toBe(true);

    await click('Listo');
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
  });

  it('cambiar el personaje conserva el mismo perfil y código', async () => {
    const { code } = seedProfile();
    await openMode();
    await click('Cambiar mi personaje');
    await click('Juglar');
    await click('Guardar');
    expect(server.profiles).toMatchObject([{ code, avatar: 'jester', nickname: ME }]);
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
  });

  it('el código trae el personaje a este móvil y lo cierra en el otro', async () => {
    const profile = seedProfile({ active_user_id: 'otro-movil' });
    await openMode();
    await click('Ya tengo un código');
    await enterCode('sol-mesa-1234');
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
    expect(profile.active_user_id).toBe(server.userId);

    // Ahora se abre en otro: este se entera solo y deja de poder usarlo
    profile.active_user_id = 'otro-movil';
    await advance(21_000);
    expect(isVisible('Has entrado desde otro móvil')).toBe(true);
    await click(/Traerlo aquí/);
    await enterCode('SOL-MESA-1234');
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
  });

  it('no guarda encima si el personaje se ha abierto en otro móvil', async () => {
    const profile = seedProfile();
    await openMode();
    await click('Cambiar mi personaje');
    profile.active_user_id = 'otro-movil';
    await click('Guardar');
    expect(server.profiles).toHaveLength(1);
    expect(isVisible('Has entrado desde otro móvil')).toBe(true);

    await click('Empezar con otro personaje');
    expect(screen.getByRole('button', { name: 'Crear mi personaje' })).toBeTruthy();
  });

  it('avisa de un código equivocado y frena a quien prueba muchos', async () => {
    seedProfile({ active_user_id: 'otro-movil' });
    await openMode();
    await click('Ya tengo un código');
    for (let i = 0; i < 5; i++) await enterCode(`MAL-${i}`);
    expect(isVisible(/Ese código no existe/)).toBe(true);
    await enterCode('SOL-MESA-1234');
    expect(isVisible(/Espera 15 minutos/)).toBe(true);
  });

  it('renovar el código invalida el anterior', async () => {
    const profile = seedProfile();
    await openMode();
    await click('Ver mi código');
    await click('Cambiar el código por otro');
    await click('Sí, cambiarlo');
    expect(profile.code).not.toBe('SOL-MESA-1234');
    expect(isVisible(profile.code)).toBe(true);
  });

  it('sin cámara lo explica y se puede seguir', async () => {
    await openMode();
    await click('Crear mi personaje');
    await click('Hacerme un selfie');
    expect(isVisible(/No puedo usar la cámara/)).toBe(true);
    await click('Ahora no');
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(isVisible('¿Quién vas a ser?')).toBe(true);
  });

  it('mientras se abre la cámara lo dice, y salir de la app no la cierra', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] };
    let allow = (_: unknown) => {};
    const getUserMedia = vi.fn(() => new Promise((resolve) => (allow = resolve)));
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    const hide = async (isHidden: boolean) => {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(isHidden);
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    };
    await openMode();
    await click('Crear mi personaje');
    await click('Hacerme un selfie');
    expect(isVisible(/Abriendo la cámara/)).toBe(true);
    // La pregunta del permiso puede contar como salir de la app
    await hide(true);
    await act(async () => allow(stream));
    expect(stop).toHaveBeenCalledTimes(1);
    await hide(false);
    await act(async () => allow(stream));
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Abriendo la cámara/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Hacer la foto' }) as HTMLButtonElement).disabled).toBe(false);
    Reflect.deleteProperty(navigator, 'mediaDevices');
    vi.restoreAllMocks();
  });

  it('pide la cara al entrar a quien no la tiene, y se puede dejar para otro día', async () => {
    seedProfile({ portrait: null, shares_portrait: false });
    await openMode();
    expect(isVisible('Ponle tu cara')).toBe(true);
    await click('Ahora no');
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
    expect(server.profiles[0].shares_portrait).toBe(false);
  });

  it('a quien ya tenía el dibujo le avisa antes de enseñarlo', async () => {
    const profile = seedProfile({ shares_portrait: false });
    await openMode();
    expect(isVisible(/Tus amigos verán este dibujo/)).toBe(true);
    expect(profile.shares_portrait).toBe(false);
    await click('Me gusta');
    expect(profile.shares_portrait).toBe(true);
    expect(isVisible(`¡Hola, ${ME}!`)).toBe(true);
  });
});
