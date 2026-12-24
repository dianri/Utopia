import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  FIRST_EVENT_MS,
  MAX_EVENT_GAP_MS,
  MIN_EVENT_GAP_MS,
  getEventAt,
  getGoldenChestLocation,
  getHuntedPlayer,
} from '../src/modes/treasure-hunt/services/gameEvents';
import type { GameEvent, GameEventType } from '../src/modes/treasure-hunt/services/gameEvents';
import type { Player } from '../src/types/game';
import { map } from './support/device';
import { server } from './support/fakeSupabase';
import {
  advance,
  CENTER,
  click,
  enterRunningGame,
  isInArena,
  isVisible,
  me,
  ME,
  metersBetween,
  monster,
  openApp,
  player,
  pointAt,
  RIVAL,
  type,
  waitUntil,
  walkTo,
} from './support/game';

const agile = (id: string) => ({ id, movementMode: 'manual' as const, playerSpeed: 'agile' as const });
const gpsRoom = (id: string) => ({ id, movementMode: 'gps' as const });

/** Id de partida cuyo primer evento es el pedido. */
function gameWithFirst(eventType: GameEventType) {
  for (let i = 0; ; i++) {
    if (getEventAt(gpsRoom(`evento-${i}`), FIRST_EVENT_MS)!.type === eventType) return `evento-${i}`;
  }
}

/** Entra en una partida a la que le faltan `secondsLeft` segundos para el primer evento. */
const enterBefore = (eventType: GameEventType, options: Parameters<typeof enterRunningGame>[0] = {}, secondsLeft = 5) =>
  enterRunningGame({
    ...options,
    game: {
      id: gameWithFirst(eventType),
      events_enabled: true,
      started_at: new Date(Date.now() - FIRST_EVENT_MS + secondsLeft * 1000).toISOString(),
      ...options.game,
    },
  });

function schedule(id: string, minutes: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let ms = 0; ms < minutes * 60_000; ms += 500) {
    const event = getEventAt(agile(id), ms);
    if (event && event.index !== events.at(-1)?.index) events.push(event);
  }
  return events;
}

describe('calendario de eventos', () => {
  it('empieza a los 2 minutos, deja 2 o 3 entre eventos y no repite el mismo dos veces seguidas', () => {
    for (let game = 0; game < 30; game++) {
      const events = schedule(`partida-${game}`, 40);
      expect(events[0].startMs).toBe(FIRST_EVENT_MS);
      expect(new Set(events.slice(0, 3).map((e) => e.type)).size).toBe(3);
      events.slice(1).forEach((event, i) => {
        const gap = event.startMs - events[i].startMs;
        expect(gap).toBeGreaterThanOrEqual(MIN_EVENT_GAP_MS);
        expect(gap).toBeLessThanOrEqual(MAX_EVENT_GAP_MS);
        expect(event.type).not.toBe(events[i].type);
        // Límite que comprueba `claim_golden_chest` en el servidor
        expect(event.startMs).toBeGreaterThanOrEqual(event.index * MIN_EVENT_GAP_MS);
      });
    }
  });

  it('el cofre dorado sale dentro de la zona y lejos de los refugios', () => {
    const shelter = pointAt(CENTER, 100, 0);
    for (let index = 1; index < 60; index++) {
      const room: any = { ...agile('zona'), playAreaRadius: 500, centerLat: CENTER.lat, centerLng: CENTER.lng };
      const place = getGoldenChestLocation(room, index, [shelter]);
      expect(metersBetween(place, CENTER)).toBeLessThanOrEqual(301);
      expect(metersBetween(place, shelter)).toBeGreaterThanOrEqual(50);
    }
  });

  it('el perseguido es quien más cofres tiene en pie, sin depender del orden de la lista', () => {
    const p = (id: string, chests_opened: number, extra = {}) => ({ id, chests_opened, isAlive: true, ...extra }) as Player;
    const list = [p('a', 1), p('b', 2), p('c', 3, { status: 'critically_wounded' })];
    expect(getHuntedPlayer(list, 'g', 1)!.id).toBe('b');
    const tied = [p('a', 1), p('b', 1), p('d', 1)];
    expect(getHuntedPlayer(tied, 'g', 1)!.id).toBe(getHuntedPlayer([...tied].reverse(), 'g', 1)!.id);
  });
});

describe('cofre dorado', () => {
  it('quien llega primero suma 2 cofres una sola vez y desaparece del mapa', async () => {
    const game = await enterBefore('golden_chest', { rival: true });
    expect(map.current.goldenChest).toBeNull();
    await advance(6000);
    expect(isVisible('¡Cofre dorado!')).toBe(true);

    await walkTo(map.current.goldenChest);
    await advance(3000);

    expect(me().chests_opened).toBe(2);
    expect(server.tables.players.find((p) => p.nickname === ME)!.chests_opened).toBe(2);
    expect(game.golden_claims).toEqual({ 1: { id: me().id, nickname: ME } });
    expect(map.current.goldenChest).toBeNull();
    expect(isVisible('¡Cofre dorado!')).toBe(false);
  });

  it('si otro lo abre antes, no suma y se avisa de quién ha sido', async () => {
    const game = await enterBefore('golden_chest', { rival: true });
    await advance(6000);
    const place = map.current.goldenChest;
    const rival = server.tables.players.find((p) => p.nickname === RIVAL)!;
    server.patchRow('games', game, { golden_claims: { 1: { id: rival.id, nickname: RIVAL } } });
    server.patchRow('players', rival, { chests_opened: 2 });
    await advance(100);

    expect(isVisible(/Rival ha abierto el cofre dorado/)).toBe(true);
    expect(player(RIVAL).chests_opened).toBe(2);
    await walkTo(place);
    await advance(3000);
    expect(me().chests_opened).toBe(0);
  });

  it('al volver a entrar se conservan los cofres y no se suman otra vez', async () => {
    await enterBefore('golden_chest', { rival: true, me: { id: 'yo', chests_opened: 3 }, game: { golden_claims: { 1: { id: 'yo', nickname: ME } } } });
    await advance(8000);
    expect(me().chests_opened).toBe(3);
    expect(isVisible('¡Cofre dorado!')).toBe(false);
  });
});

describe('monstruo suelto', () => {
  const distance = () => metersBetween(monster(), me());

  it('va a por quien va en cabeza aunque esté lejos, y al acabar lo deja', async () => {
    const at = pointAt(CENTER, 280, 180);
    await enterBefore('loose_monster', { at, me: { chests_opened: 1 } });
    const before = distance();
    expect(before).toBeGreaterThan(250);
    await advance(5000);
    expect(distance()).toBeGreaterThan(before - 30);

    await waitUntil('empieza el evento', () => isVisible('¡Monstruo suelto!'));
    expect(isVisible(/Viene a por ti/)).toBe(true);
    await waitUntil('el monstruo llega', () => distance() < 60, 40_000);
    expect(monster().targetPlayerId).toBe(me().id);
    await advance(60_000);
    expect(isVisible('¡Monstruo suelto!')).toBe(false);
  });

  it('si va en cabeza el rival, persigue al rival', async () => {
    await enterBefore('loose_monster', {
      rival: { chests_opened: 2 },
      game: { host_id: server.userId },
    });
    await advance(8000);
    expect(isVisible(/Va a por Rival/)).toBe(true);
    expect(isInArena()).toBe(false);
  });
});

describe('niebla', () => {
  it('dura un minuto', async () => {
    await enterBefore('fog');
    expect(map.current.isFoggy).toBe(false);
    await advance(6000);
    expect(map.current.isFoggy).toBe(true);
    expect(isVisible('¡Niebla!')).toBe(true);
    await advance(60_000);
    expect(map.current.isFoggy).toBe(false);
  });
});

describe('todos los móviles a la vez', () => {
  it('manda la hora del servidor aunque el reloj del móvil vaya atrasado', async () => {
    server.clockAheadMs = 90_000;
    await enterRunningGame({
      game: {
        id: gameWithFirst('fog'),
        events_enabled: true,
        started_at: new Date(Date.now() + 90_000 - FIRST_EVENT_MS + 5000).toISOString(),
      },
    });
    expect(map.current.isFoggy).toBe(false);
    await advance(6000);
    expect(map.current.isFoggy).toBe(true);
  });

  it('sigue igual cuando se va el anfitrión', async () => {
    await enterBefore('fog', { rival: true });
    await advance(6000);
    server.setOnline('user-rival', null);
    await advance(1000);
    expect(map.current.isFoggy).toBe(true);
  });

  it('entrando a mitad del evento se ve el mismo, con el tiempo que le queda', async () => {
    await enterBefore('fog', {}, -40);
    await advance(1000);
    expect(isVisible('¡Niebla!')).toBe(true);
    expect(screen.getByLabelText('Tiempo restante').textContent).toMatch(/^0:(19|18)$/);
  });
});

describe('activar o quitar los eventos', () => {
  const createRoom = async () => {
    const buttons = screen.getAllByRole('button', { name: 'Crear Partida' });
    buttons[buttons.length - 1].click();
    await advance();
  };

  it('vienen activados al crear la partida', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    expect(screen.getByRole('switch', { name: 'Eventos' }).getAttribute('aria-checked')).toBe('true');
    await createRoom();
    expect(server.tables.games[0].events_enabled).toBe(true);
    expect(isVisible('Activados')).toBe(true);
  });

  it('se pueden quitar, y entonces no salta ninguno', async () => {
    await openApp();
    await click('Crear Partida');
    await type('Introduce tu alias o indicativo...', ME);
    screen.getByRole('switch', { name: 'Eventos' }).click();
    await advance();
    await createRoom();
    expect(server.tables.games[0].events_enabled).toBe(false);
    expect(isVisible('Desactivados')).toBe(true);
    await click('Comenzar Operación de Caza');
    await advance(130_000);
    expect(server.rpcCalls.some((call) => call.name === 'get_match_clock')).toBe(false);
    expect(screen.queryByLabelText('Tiempo restante')).toBeNull();
  });
});
