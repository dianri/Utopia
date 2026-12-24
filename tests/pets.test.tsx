import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createPet } from '../src/services/mapEntities';
import type { PetCue } from '../src/services/petPowers';
import type { PetType } from '../src/types/game';
import { map } from './support/device';
import { server } from './support/fakeSupabase';
import {
  advance, CENTER, enterRunningGame, isInArena, isVisible, me, monster, player, pointAt, RIVAL, waitUntil, walkTo,
} from './support/game';

const withPets = (...types: PetType[]) => types.map((type) => createPet(type));
const cues = (kind: PetCue['kind']) => (map.current.petCues as PetCue[]).filter((cue) => cue.kind === kind);
const FAR_SOUTH = pointAt(CENTER, 280, 180);

const medkit = (id: string, at: { lat: number; lng: number }) => ({
  id, ...at, opened: false, droppedAt: 0, crateType: 'medkit', healReward: 100, ammoReward: 0,
});

async function faceMonster() {
  await walkTo(pointAt(monster(), 5, 0));
  await waitUntil('se abre la arena', isInArena);
}

describe('mascotas en la arena', () => {
  it('sus golpes no gastan la munición del jugador', async () => {
    await enterRunningGame({ rival: true, me: { pets: withPets('dog', 'cat') } });
    await faceMonster();
    const ammo = me().equippedWeapon.ammo;

    await advance(2050);

    // Golpean a la vez y cuentan los dos: 6 del perro y 7 del gato
    expect(monster().hp).toBe(1200 - 13);
    expect(me().damageDealt).toBe(13);
    expect(me().equippedWeapon.ammo).toBe(ammo);
  });

  it('la mascota recibe el golpe por su dueño', async () => {
    await enterRunningGame({ rival: true, me: { pets: withPets('dog') } });
    await faceMonster();
    await advance(2600);

    expect(me().hp).toBe(300);
    expect(me().pets[0].hp).toBe(36);
    expect(isVisible('🛡️ -24')).toBe(true);
  });

  it('el ratón paraliza al monstruo 2 s y retrasa su golpe', async () => {
    await enterRunningGame({ rival: true, me: { pets: withPets('electric_mouse') } });
    await faceMonster();
    await waitUntil('lo paraliza', () => isVisible('¡PARALIZADO!'), 2500, 50);
    const mouse = () => me().pets[0].hp;

    // Sin parálisis habría golpeado a los 2,5 s. A pasos cortos, para que React pinte entre medias
    for (let ms = 0; ms < 4000; ms += 100) await advance(100);
    expect(mouse()).toBe(50);
    await waitUntil('vuelve a golpear', () => mouse() === 26, 1000);
  });

  it('el gato esquiva 1 de cada 4 golpes', async () => {
    await enterRunningGame({ rival: true, me: { pets: withPets('cat') } });
    await faceMonster();
    vi.mocked(Math.random).mockReturnValue(0.24);
    await advance(2600);
    expect(isVisible('¡ESQUIVADO!')).toBe(true);
    expect(me().pets[0].hp).toBe(45);

    vi.mocked(Math.random).mockReturnValue(0.26);
    await advance(2500);
    expect(me().pets[0].hp).toBe(21);
  });

  it('el robot médico cura 10 cada 5 s aunque golpeen a las mascotas', async () => {
    await enterRunningGame({ rival: true, me: { hp: 200, pets: withPets('dog', 'med_bot') } });
    await faceMonster();
    await advance(5000);

    expect(me().pets[0].hp).toBeLessThan(60);
    expect(me().hp).toBe(210);
  });
});

describe('mascotas en el mapa', () => {
  it('el conejo trae una caja que está a 90 m', async () => {
    const crate = medkit('lejos', pointAt(FAR_SOUTH, 90, 180));
    await enterRunningGame({
      rival: true, at: FAR_SOUTH, me: { hp: 150, pets: withPets('rabbit') }, game: { active_crates: [crate] },
    });
    await waitUntil('sale a por ella', () => cues('fetch').length === 1, 2000);
    expect(me().hp).toBe(150);
    expect(map.current.crates).toHaveLength(1);

    await advance(4500);
    expect(me().hp).toBe(250);
    expect(map.current.crates).toHaveLength(0);
    expect(server.sentEvents('crate_looted')).toHaveLength(1);
    expect(server.tables.games[0].active_crates).toEqual([]);
  });

  it('si otro abre antes la caja, el conejo vuelve sin nada', async () => {
    const crate = medkit('lejos', pointAt(FAR_SOUTH, 90, 180));
    await enterRunningGame({
      rival: true, at: FAR_SOUTH, me: { hp: 150, pets: withPets('rabbit') }, game: { active_crates: [crate] },
    });
    await waitUntil('sale a por ella', () => cues('fetch').length === 1, 2000);
    await act(async () => server.receive('crate_looted', { crateId: 'lejos', playerNickname: RIVAL, weaponName: 'x' }));
    await advance(4500);

    expect(me().hp).toBe(150);
    expect(server.sentEvents('crate_looted')).toHaveLength(0);
  });

  it('el dron dispara a un monstruo a menos de 60 m, no a uno más lejos', async () => {
    await enterRunningGame({ rival: true, me: { pets: withPets('drone') } });
    await walkTo(pointAt(monster(), 75, 0));
    await advance(3000);
    const others = map.current.monsters.filter((m: any) => m.id !== 'monster_1');
    expect(monster().hp).toBe(1200);

    await walkTo(pointAt(monster(), 50, 0));
    await advance(600);
    const total = [monster(), ...others.map((m: any) => monster(m.id))].reduce((sum, m) => sum + (m.maxHp - m.hp), 0);
    expect(total).toBe(40);
    expect(isInArena()).toBe(false);
  });

  it('el perro ladra una vez cuando se acerca un rival', async () => {
    await enterRunningGame({ rival: true, at: FAR_SOUTH, me: { pets: withPets('dog') } });
    const rival = player(RIVAL);
    const rivalAt = (meters: number) =>
      act(async () =>
        server.receive('player_move', { ...rival, playerId: rival.id, ...pointAt(FAR_SOUTH, meters, 90) })
      );
    const barks = () => cues('bark').length;

    await rivalAt(110);
    await advance(2600);
    expect(barks()).toBe(0);
    await rivalAt(80);
    await advance(2600);
    expect(barks()).toBe(1);
    expect(screen.queryAllByText(/GUAU! Se acerca Rival, a 80 m/)).not.toHaveLength(0);
    await rivalAt(60);
    await advance(2600);
    expect(barks()).toBe(1);
  });
});

describe('mascotas en los duelos', () => {
  it('el robot médico cura y se lo confirma al rival', async () => {
    const rivalSpot = pointAt(CENTER, 100, 180);
    await enterRunningGame({ rival: { ...rivalSpot }, me: { hp: 200, pets: withPets('med_bot') } });
    await walkTo(pointAt(rivalSpot, 20, 180));
    await waitUntil('se abre el duelo', () => screen.queryAllByRole('dialog', { name: 'Arena de Combate PvP' }).length > 0);
    await advance(5200);

    expect(me().hp).toBe(210);
    expect(server.sentEvents('pvp_sync_hp').at(-1)).toMatchObject({ hp: 210 });
  });
});
