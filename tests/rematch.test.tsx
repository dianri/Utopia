import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MonsterAIController } from '../src/services/monsterAI';
import { getMonsterSpeedScale } from '../src/services/matchRules';
import { PLAYER_SPEED_MPS } from '../src/types/game';
import { map } from './support/device';
import { server } from './support/fakeSupabase';
import {
  advance,
  CENTER,
  click,
  enterRunningGame,
  isVisible,
  me,
  ME,
  metersBetween,
  monster,
  openApp,
  pointAt,
  RIVAL,
  seedGame,
  seedPlayer,
  type,
} from './support/game';

const myRowIn = (gameId: string) =>
  server.tables.players.find((p) => p.game_id === gameId && p.user_id === server.userId);

/** Partida con un rival que acaba de ganar. */
async function finishGame(options: Parameters<typeof enterRunningGame>[0] = {}) {
  const game = await enterRunningGame({ rival: true, ...options });
  server.receive('game_victory', { winnerTeam: true, unlockedBy: RIVAL });
  await advance(500);
  return game;
}

/** Sala de revancha que ha creado el rival. */
function seedRivalRematch(finished: any) {
  const room = seedGame({ code: 'OTRA22' });
  seedPlayer(room.id);
  finished.rematch_code = room.code;
  return room;
}

describe('revancha', () => {
  it('el primero que la pide crea una sala igual, limpia, y avisa a los demás', async () => {
    const old = await finishGame({
      role: 'tank',
      me: { hp: 1, status: 'critically_wounded', monster_kills: 4, chests_opened: 1 },
      game: { is_public: false, play_area_radius: 650, player_speed: 'agile', settings: { player_speed: 'agile', current_chest_index: 3 } },
    });

    await click('Revancha');
    await advance(500);

    const room = server.tables.games.find((g) => g.code === 'NUEVA1')!;
    expect(room).toMatchObject({
      status: 'lobby', host_id: server.userId, is_public: false, play_area_radius: 650, player_speed: 'agile', movement_mode: 'gps',
    });
    expect(old.rematch_code).toBe('NUEVA1');
    // La partida terminada no tenía eventos: la revancha tampoco
    expect(room.events_enabled).toBe(false);
    expect(server.sent.filter((m) => m.event === 'rematch_ready')).toEqual([
      { channel: `game_room:${old.id}`, event: 'rematch_ready', payload: { code: 'NUEVA1', nickname: ME } },
    ]);
    expect(isVisible('Sala de Despliegue')).toBe(true);
    expect(isVisible('OPERACIÓN FINALIZADA')).toBe(false);
    expect(me()).toMatchObject({ role: 'tank', hp: 450, status: 'active', monsterKills: 0 });
    expect(me().chests_opened ?? 0).toBe(0);
    expect(map.current.monsters).toHaveLength(1);

    await click('Comenzar Operación de Caza');
    await advance(1500);
    expect(room.status).toBe('playing');
    expect(monster()).toMatchObject({ hp: 1200 });
  });

  it('los demás ven quién la ha pedido y entran en la misma sala', async () => {
    const old = await finishGame();
    const room = seedRivalRematch(old);
    server.receive('rematch_ready', { code: room.code, nickname: RIVAL });
    await advance();
    expect(isVisible(`${RIVAL} quiere la revancha`)).toBe(true);

    await click('Unirme a la revancha');
    await advance(500);

    expect(isVisible('Escuadra Conectada (2/4)')).toBe(true);
    expect(isVisible(/Esperando a que el líder/)).toBe(true);
    expect(myRowIn(room.id)).toMatchObject({ nickname: ME, hp: 300 });
    expect(server.tables.games).toHaveLength(2);
  });

  it('sin haber recibido el aviso, también entra en la sala que ya existe', async () => {
    const room = seedRivalRematch(await finishGame());

    await click('Revancha');
    await advance(500);

    expect(myRowIn(room.id)).toBeDefined();
    expect(server.tables.games).toHaveLength(2);
  });

  it('si dos la piden a la vez, la sala sobrante se cancela y todos acaban en la misma', async () => {
    const old = await finishGame();
    // La sala del rival aparece justo después de comprobar que no había ninguna
    const insertRow = server.insertRow.bind(server);
    let room: any;
    server.insertRow = (table, values) => {
      const row = insertRow(table, values);
      if (table === 'games' && row.code === 'NUEVA1') {
        room = insertRow('games', { ...old, id: 'games-rival', code: 'OTRA22', status: 'lobby', ended_at: null, host_id: 'user-rival' });
        old.rematch_code = 'OTRA22';
      }
      return row;
    };
    try {
      await click('Revancha');
      await advance(500);
    } finally {
      server.insertRow = insertRow;
    }

    expect(server.tables.games.find((g) => g.code === 'NUEVA1')!.status).toBe('cancelled');
    expect(myRowIn(room.id)).toBeDefined();
    expect(isVisible('OTRA22')).toBe(true);
    expect(server.sentEvents('rematch_ready')).toHaveLength(0);
  });
});

describe('entrar con un enlace', () => {
  it('basta con escribir el nombre', async () => {
    const game = seedGame();
    seedPlayer(game.id);
    window.history.replaceState({}, '', '/?room=abc123');
    await openApp();

    expect(isVisible('Te han invitado a jugar')).toBe(true);
    expect(isVisible(/Ya están dentro: Rival/)).toBe(true);
    expect(isVisible(/Jugarás como/)).toBe(true);
    await type('Ej. Sombra_01', ME);
    await click('Entrar en la partida');

    expect(isVisible('Sala de Despliegue')).toBe(true);
    expect(myRowIn(game.id)).toMatchObject({ nickname: ME });
  });

  it('se puede cambiar la clase asignada', async () => {
    const game = seedGame();
    window.history.replaceState({}, '', '/?room=abc123');
    await openApp();
    await click('Cambiar');
    fireEvent.click(screen.getByText('Tanque'));
    await type('Ej. Sombra_01', ME);
    await click('Entrar en la partida');

    expect(myRowIn(game.id)).toMatchObject({ role: 'tank' });
  });

  it('avisa si la partida del enlace ya ha terminado', async () => {
    seedGame({ status: 'victory', ended_at: new Date().toISOString() });
    window.history.replaceState({}, '', '/?room=abc123');
    await openApp();

    expect(isVisible(/ya ha terminado o no existe/)).toBe(true);
    expect(screen.getByPlaceholderText('ABCDEF')).toBeTruthy();
  });

  it('recuerda el nombre para la siguiente partida', async () => {
    localStorage.setItem('utopia_nickname', ME);
    const game = seedGame();
    window.history.replaceState({}, '', '/?room=abc123');
    await openApp();
    await click('Entrar en la partida');

    expect(myRowIn(game.id)).toMatchObject({ nickname: ME });
  });
});

describe('cómo se juega', () => {
  it('sale sola la primera vez en tres pantallas y no vuelve a salir', async () => {
    const view = await enterRunningGame().then(() => screen.getByRole('dialog', { name: 'Cómo se juega' }));
    expect(view).toBeTruthy();
    await click('Siguiente');
    await click('Siguiente');
    await click('¡A jugar!');

    expect(screen.queryByRole('dialog', { name: 'Cómo se juega' })).toBeNull();
    expect(localStorage.getItem('utopia_rules_seen')).toBe('1');
  });

  it('no sale a quien ya la ha visto', async () => {
    localStorage.setItem('utopia_rules_seen', '1');
    await enterRunningGame();
    expect(screen.queryByRole('dialog', { name: 'Cómo se juega' })).toBeNull();
  });
});

describe('radio de la zona de juego', () => {
  it('no deja elegir menos de 500 m', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    fireEvent.change(screen.getByRole('slider', { name: 'Radio de la Zona:' }), { target: { value: '0.2' } });
    const buttons = screen.getAllByRole('button', { name: 'Crear Partida' });
    fireEvent.click(buttons[buttons.length - 1]);
    await advance();

    expect(server.tables.games[0].play_area_radius).toBe(500);
  });

  it('el máximo que deja elegir es el que admite la base de datos (2 km)', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    fireEvent.change(screen.getByRole('slider', { name: 'Radio de la Zona:' }), { target: { value: '3' } });
    const buttons = screen.getAllByRole('button', { name: 'Crear Partida' });
    fireEvent.click(buttons[buttons.length - 1]);
    await advance();

    expect(server.tables.games[0].play_area_radius).toBe(2000);
  });
});

describe('velocidad «Ágil»', () => {
  it('es la que viene elegida al crear la partida', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    const buttons = screen.getAllByRole('button', { name: 'Crear Partida' });
    fireEvent.click(buttons[buttons.length - 1]);
    await advance();

    expect(server.tables.games[0]).toMatchObject({ player_speed: 'agile', settings: { player_speed: 'agile' } });
  });

  it('el jugador recorre unos 6 metros por segundo', async () => {
    await enterRunningGame({ game: { movement_mode: 'manual', player_speed: 'agile', settings: { player_speed: 'agile' } } });
    const from = { lat: me().lat, lng: me().lng };
    map.current.onMapClick(pointAt(from, 150, 180));
    await advance(5000);
    expect(metersBetween(from, me())).toBeGreaterThan(27);
    expect(metersBetween(from, me())).toBeLessThan(31);
  });

  it('el monstruo recorta distancia al jugador que huye en línea recta', () => {
    const ai = new MonsterAIController(CENTER, CENTER, 1000);
    ai.setSpeedScale(getMonsterSpeedScale({ movementMode: 'manual', playerSpeed: 'agile' }));
    let beast: any = { id: 'monster_1', ...CENTER, hp: 1200, maxHp: 1200, state: 'patrol', isEnraged: false };
    let runner: any = { id: 'p', role: 'scout', isAlive: true, hp: 300, ...pointAt(CENTER, 60, 0) };
    for (let second = 0; second < 30; second++) {
      runner = { ...runner, ...pointAt(runner, PLAYER_SPEED_MPS.agile, 0) };
      beast = ai.update(beast, [runner]).updatedMonster;
    }
    expect(metersBetween(beast, runner)).toBeLessThan(45);
    expect(metersBetween(beast, runner)).toBeGreaterThan(20);
  });

  it('con GPS real y en las demás velocidades los monstruos no cambian', () => {
    expect(getMonsterSpeedScale({ movementMode: 'gps', playerSpeed: 'agile' })).toBe(1);
    for (const playerSpeed of ['slow', 'normal', 'fast', 'very_fast'] as const) {
      expect(getMonsterSpeedScale({ movementMode: 'manual', playerSpeed })).toBe(1);
    }
  });
});
