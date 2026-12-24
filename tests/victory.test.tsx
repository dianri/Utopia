import { describe, expect, it } from 'vitest';
import type { Coordinates } from '../src/types/game';
import { server } from './support/fakeSupabase';
import {
  advance,
  chest,
  click,
  enterRunningGame,
  isChestOpen,
  isVisible,
  killMonster,
  me,
  ME,
  metersBetween,
  monster,
  openChest,
  openLock,
  pointAt,
  RIVAL,
  waitUntil,
  walkTo,
} from './support/game';

/** Aleja a los monstruos del cofre, como haría el anfitrión rival al moverlos. */
async function clearMonsters(count: number) {
  const far = pointAt(chest(), 150, 180);
  server.receive('monsters_update', {
    monsters: Array.from({ length: count }, (_, i) => ({ ...monster(`monster_${i + 1}`), ...far })),
  });
  await advance();
}

function expectMyPositionIs(position: Coordinates) {
  const saved = server.tables.players.find((p) => p.nickname === ME)!;
  const sent = server.sentEvents('player_move').at(-1);
  for (const seen of [me(), saved, sent]) {
    expect(metersBetween(position, seen as Coordinates)).toBeLessThan(1);
  }
}

describe('cofres', () => {
  it('el monstruo guardián impide abrir el cofre hasta que se aleja', async () => {
    await enterRunningGame({ rival: true });
    server.receive('monsters_update', { monsters: [{ ...monster(), ...pointAt(chest(), 24, 0) }] });
    await walkTo(pointAt(chest(), 5, 180));
    await advance(1000);
    expect(isChestOpen()).toBe(false);

    await clearMonsters(1);
    await walkTo(pointAt(chest(), 4, 180));
    await waitUntil('se abre el cofre', isChestOpen);
  });

  it('cada cerrojo se guarda en la partida y se comunica a la escuadra', async () => {
    const game = await enterRunningGame({ rival: true });
    await clearMonsters(1);
    await walkTo(chest());
    await waitUntil('se abre el cofre', isChestOpen);

    await openLock();
    await openLock();

    expect(game).toMatchObject({ chest_unlocked_steps: 2, chest_current_phase: 2, chest_progress_pct: 33 });
    expect(server.sentEvents('chest_progress').map(({ phase, step }) => [phase, step])).toEqual([
      [1, 1],
      [2, 0],
    ]);
  });

  it('abrir un cofre suma un punto y pasa al siguiente, lejos del anterior y con otro monstruo', async () => {
    const game = await enterRunningGame({ rival: true });
    const firstChest = chest();
    await clearMonsters(1);

    await openChest();

    expect(me().chests_opened).toBe(1);
    expect(metersBetween(firstChest, chest())).toBeGreaterThanOrEqual(69);
    expect(monster('monster_2')).toMatchObject({ name: 'Devorador Alfa', hp: 1400 });
    expect(game).toMatchObject({ status: 'playing', current_chest_index: 2, treasure_lat: chest().lat });
    expect(server.sentEvents('chest_claimed')).toEqual([
      expect.objectContaining({ playerNickname: ME, chestIndex: 1 }),
    ]);
  });

  it('la posición se sigue guardando y comunicando con el cofre custodiado', async () => {
    await enterRunningGame({ rival: true });
    server.receive('monsters_update', { monsters: [{ ...monster(), ...pointAt(chest(), 24, 0) }] });
    const nearChest = pointAt(chest(), 10, 180);
    await walkTo(nearChest);
    await advance(2500);

    expectMyPositionIs(nearChest);
  });

  it('la posición se sigue guardando y comunicando junto al cofre recién abierto', async () => {
    await enterRunningGame({ rival: true });
    await clearMonsters(1);
    const firstChest = chest();
    await openChest();
    const besideOldChest = pointAt(firstChest, 20, 90);
    await walkTo(besideOldChest);
    await advance(2500);

    expectMyPositionIs(besideOldChest);
  });
});

describe('ganar la partida', () => {
  it('partida completa: abate a los tres monstruos, abre los tres cofres y gana', async () => {
    const game = await enterRunningGame({ role: 'marksman' });

    for (const id of ['monster_1', 'monster_2', 'monster_3']) {
      await killMonster(id);
      await openChest();
    }
    await advance(500);

    expect(isVisible('¡VICTORIA ABSOLUTA!')).toBe(true);
    expect(game).toMatchObject({ status: 'victory', winner: ME });
    expect(server.tables.match_stats).toEqual([
      expect.objectContaining({ nickname: ME, won: true, chests_opened: 3, monster_kills: 3 }),
    ]);
    expect(server.tables.match_stats[0].damage_dealt).toBeGreaterThanOrEqual(4200);
    expect(localStorage.getItem('utopia_active_room')).toBeNull();

    await click(/Volver al Lobby/);
    expect(isVisible('Unirse con Código')).toBe(true);
  });

  it('gana quien más cofres tiene, aunque otro abra el último', async () => {
    const game = await enterRunningGame({
      rival: true,
      game: { settings: { player_speed: 'normal', current_chest_index: 3 } },
      // Más bajas y daño que el rival: solo los cofres deben decidir
      me: { damage_dealt: 5000, monster_kills: 5 },
    });
    const rival = server.tables.players.find((p) => p.nickname === RIVAL)!;
    rival.chests_opened = 2;
    for (const chestIndex of [1, 2]) {
      server.receive('chest_claimed', { playerId: rival.id, playerNickname: RIVAL, chestIndex });
    }
    await clearMonsters(3);

    await openChest();
    await advance(500);

    expect(isVisible('OPERACIÓN FINALIZADA')).toBe(true);
    expect(game).toMatchObject({ status: 'victory', winner: RIVAL });
    // El móvil del rival no envía nada: su resultado lo guarda el servidor.
    expect(server.tables.match_stats).toHaveLength(2);
    expect(server.tables.match_stats).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ nickname: ME, won: false, chests_opened: 1 }),
        expect.objectContaining({ nickname: RIVAL, won: true, chests_opened: 2 }),
      ])
    );
  });

  it('muestra el final cuando gana otro jugador', async () => {
    const game = await enterRunningGame({ rival: true });

    server.receive('game_victory', { winnerTeam: true, unlockedBy: RIVAL });
    await advance(500);

    expect(isVisible('OPERACIÓN FINALIZADA')).toBe(true);
    expect(isVisible('¡VICTORIA ABSOLUTA!')).toBe(false);
    expect(game).toMatchObject({ status: 'victory', winner: RIVAL });
  });

  it('la clasificación final enseña los méritos de los demás, no solo los propios', async () => {
    await enterRunningGame({ rival: true });
    const rival = server.tables.players.find((p) => p.nickname === RIVAL)!;
    // Lo que guarda el móvil del rival mientras juega; dos cofres vienen de uno dorado
    server.patchRow('players', rival, { chests_opened: 5, monster_kills: 7, damage_dealt: 5926 });
    await advance(500);

    server.receive('game_victory', { winnerTeam: true, unlockedBy: RIVAL });
    await advance(500);

    expect(isVisible('5926 de daño')).toBe(true);
    expect(isVisible('7')).toBe(true);
    expect(isVisible('5/3')).toBe(false);
  });

  it('el daño y las bajas propias se guardan durante la partida', async () => {
    await enterRunningGame({ role: 'marksman' });

    await killMonster('monster_1');
    await advance(2500);

    const mine = server.tables.players.find((p) => p.nickname === ME)!;
    expect(mine.monster_kills).toBe(1);
    expect(mine.damage_dealt).toBeGreaterThan(0);
  });
});
