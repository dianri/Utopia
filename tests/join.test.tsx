import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { map } from './support/device';
import { server } from './support/fakeSupabase';
import {
  advance,
  CENTER,
  click,
  enterRunningGame,
  isVisible,
  me,
  metersBetween,
  ME,
  openApp,
  pointAt,
  RIVAL,
  seedGame,
  seedPlayer,
  type,
} from './support/game';

const myRows = () => server.tables.players.filter((p) => p.user_id === server.userId);

async function joinWithCode(code: string, nickname: string, role = 'Tanque') {
  await click('Unirse con Código');
  await type('ABCDEF', code);
  await type('Ej. Sombra_01', nickname);
  fireEvent.click(screen.getByText(role));
  await click('Unirse a la Partida');
}

describe('unirse a una partida', () => {
  it('entra en la sala de espera con el código, el apodo y la clase elegidos', async () => {
    const game = seedGame();
    seedPlayer(game.id);
    await openApp();

    await joinWithCode('abc123', ME);

    expect(isVisible('Sala de Despliegue')).toBe(true);
    expect(isVisible('Escuadra Conectada (2/4)')).toBe(true);
    expect(isVisible(RIVAL)).toBe(true);
    expect(isVisible(/Esperando a que el líder/)).toBe(true);

    const [row] = myRows();
    expect(row).toMatchObject({ game_id: game.id, nickname: ME, role: 'tank', hp: 450, max_hp: 450, status: 'active' });
    const fromCenter = metersBetween(CENTER, row as any);
    expect(fromCenter).toBeGreaterThanOrEqual(300 * 0.2 - 1);
    expect(fromCenter).toBeLessThanOrEqual(300 * 0.7 + 1);
    expect(localStorage.getItem('utopia_active_room')).toBe('ABC123');
  });

  it('añade un sufijo si el apodo ya está en uso', async () => {
    const game = seedGame();
    seedPlayer(game.id, { nickname: 'diego' });
    await openApp();

    await joinWithCode('ABC123', ME);

    expect(myRows()[0].nickname).toBe('Diego_2');
  });

  it('avisa si el código no existe y no crea ningún jugador', async () => {
    await openApp();
    await joinWithCode('NOHAY1', ME);

    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Código de sala no encontrado'));
    expect(myRows()).toHaveLength(0);
    expect(map.current).toBeNull();
  });

  it('no deja entrar en una partida terminada', async () => {
    seedGame({ status: 'victory', ended_at: new Date().toISOString() });
    await openApp();
    await joinWithCode('ABC123', ME);

    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('ya ha concluido'));
    expect(myRows()).toHaveLength(0);
  });

  it('exige un apodo', async () => {
    seedGame();
    await openApp();
    await joinWithCode('ABC123', '   ');

    expect(isVisible(/El nombre de agente es obligatorio/)).toBe(true);
    expect(myRows()).toHaveLength(0);
  });

  it('abre el formulario con el código al entrar con un enlace compartido', async () => {
    seedGame();
    window.history.replaceState({}, '', '/?room=abc123');
    await openApp();

    expect(screen.getByPlaceholderText<HTMLInputElement>('ABCDEF').value).toBe('ABC123');
  });

  it('pasa al mapa cuando el anfitrión inicia la partida', async () => {
    const game = seedGame();
    seedPlayer(game.id);
    await openApp();
    await joinWithCode('ABC123', ME);

    server.patchRow('games', game, { status: 'playing', started_at: new Date().toISOString() });
    await advance(500);

    expect(isVisible('Sala de Despliegue')).toBe(false);
    expect(me().nickname).toBe(ME);
  });

  it('al reconectar recupera su jugador, posición y vida sin duplicarse', async () => {
    const position = pointAt(CENTER, 150, 45);
    const game = seedGame({ status: 'playing' });
    seedPlayer(game.id);
    seedPlayer(game.id, { user_id: server.userId, nickname: ME, hp: 180, ...position });
    localStorage.setItem('utopia_active_room', 'ABC123');
    await openApp();

    await click(/Reanudar Misión en Curso/);

    expect(myRows()).toHaveLength(1);
    expect(me()).toMatchObject({ nickname: ME, hp: 180, maxHp: 300 });
    expect(metersBetween(me(), position)).toBeLessThan(1);
  });

  it('el anfitrión envía el estado de la partida a quien se incorpora', async () => {
    await enterRunningGame();

    server.receive('request_state_sync', {});

    expect(server.sentEvents('full_state_sync')).toEqual([
      expect.objectContaining({
        currentChestIndex: 1,
        chestPhase: 1,
        monsters: [expect.objectContaining({ id: 'monster_1', hp: 1200 })],
      }),
    ]);
  });

  it('al salir de la sala borra su jugador y vuelve al inicio', async () => {
    const game = seedGame();
    seedPlayer(game.id);
    await openApp();
    await joinWithCode('ABC123', ME);

    await click('Salir');
    await click('Sí, Abandonar');

    expect(myRows()).toHaveLength(0);
    expect(isVisible('Unirse con Código')).toBe(true);
    expect(localStorage.getItem('utopia_active_room')).toBeNull();
  });
});

describe('crear una partida', () => {
  it('crea la sala como anfitrión y la inicia', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    const buttons = screen.getAllByRole('button', { name: 'Crear Partida' });
    fireEvent.click(buttons[buttons.length - 1]);
    await advance();

    expect(isVisible('NUEVA1')).toBe(true);
    expect(server.tables.games[0]).toMatchObject({ host_id: server.userId, status: 'lobby' });
    expect(myRows()).toHaveLength(1);

    await click('Comenzar Operación de Caza');

    expect(server.tables.games[0].status).toBe('playing');
    expect(isVisible('Sala de Despliegue')).toBe(false);
  });
});
