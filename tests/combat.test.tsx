import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getBearing } from '../src/services/geoUtils';
import { map } from './support/device';
import { server } from './support/fakeSupabase';
import {
  advance,
  CENTER,
  chest,
  click,
  enterRunningGame,
  isInArena,
  isVisible,
  killMonster,
  me,
  metersBetween,
  monster,
  player,
  pointAt,
  RIVAL,
  shoot,
  waitUntil,
  walkTo,
} from './support/game';

const MONSTER = 'Rastreador Sombrío';

async function faceMonster() {
  await walkTo(pointAt(monster(), 5, 0));
  await waitUntil('se abre la arena', isInArena);
}

describe('combate contra el monstruo', () => {
  it('abre la arena al acercarse a menos de 20 m, no antes', async () => {
    await enterRunningGame({ rival: true });
    const awayFromChest = getBearing(chest(), monster());
    await walkTo(pointAt(monster(), 30, awayFromChest));
    await advance(600);
    expect(isInArena()).toBe(false);

    await walkTo(pointAt(monster(), 15, awayFromChest));
    await advance(600);
    expect(isInArena()).toBe(true);
  });

  it('cada acierto quita vida al monstruo, gasta una bala y se comunica a la escuadra', async () => {
    await enterRunningGame({ rival: true });
    await faceMonster();
    const ammo = me().equippedWeapon.ammo;

    await shoot(MONSTER);

    // Fusil 45 +35 % de tirador = 61; un crítico hace un 30 % más
    const damage = 1200 - monster().hp;
    expect([61, 79]).toContain(damage);
    expect(me().equippedWeapon.ammo).toBe(ammo - 1);
    expect(me().damageDealt).toBe(damage);
    expect(server.sentEvents('monster_damaged')).toEqual([
      expect.objectContaining({ damage, currentHp: 1200 - damage, monsterId: 'monster_1' }),
    ]);
  });

  it('un disparo fallado gasta bala pero no hace daño', async () => {
    await enterRunningGame({ rival: true });
    await faceMonster();
    const ammo = me().equippedWeapon.ammo;

    const images = screen.getAllByAltText(MONSTER);
    fireEvent.click(images[images.length - 1].closest('.cursor-crosshair')!);
    await advance(300);

    expect(isVisible('¡FALLO!')).toBe(true);
    expect(monster().hp).toBe(1200);
    expect(me().equippedWeapon.ammo).toBe(ammo - 1);
  });

  it('al agotar un arma equipa la siguiente mejor', async () => {
    await enterRunningGame({ rival: true, role: 'medic' });
    await faceMonster();
    expect(me().equippedWeapon.weaponType).toBe('pistol');
    me().inventory.find((i: any) => i.type === 'pistol').ammo = 1;
    me().equippedWeapon.ammo = 1;

    await shoot(MONSTER);

    expect(me().equippedWeapon.weaponType).toBe('knife');
    expect(me().inventory.map((i: any) => i.type)).toEqual(['knife']);
  });

  it('abatirlo cierra la arena, suma la baja y suelta un botín que se recoge al estar al lado', async () => {
    await enterRunningGame();
    await killMonster('monster_1');
    await advance(1500);

    expect(monster()).toMatchObject({ hp: 0, status: 'wounded' });
    expect(me().monsterKills).toBe(1);
    const dropped = server.sentEvents('item_dropped').map(({ dropped }) => dropped.item.category);
    expect(dropped.sort()).toEqual(['health', 'weapon']);
    expect(server.sentEvents('item_picked')).toHaveLength(2);
    expect(me().inventory).toHaveLength(3);
  });

  it('el monstruo abatido vuelve con toda la vida a los 35 s', async () => {
    await enterRunningGame();
    await killMonster('monster_1');
    await walkTo(pointAt(CENTER, 280, 180));

    await advance(25_000);
    expect(monster().hp).toBe(0);
    await advance(12_000);
    expect(monster().hp).toBe(1200);
  });

  it('el monstruo golpea 24 cada 2,5 s y a 1 de vida deja herido de muerte', async () => {
    await enterRunningGame({ rival: true, me: { hp: 60 } });
    await faceMonster();

    await waitUntil('primer golpe', () => me().hp < 60, 3000);
    expect(me().hp).toBe(36);
    await waitUntil('segundo golpe', () => me().hp < 36, 3000);
    expect(me().hp).toBe(12);
    await waitUntil('tercer golpe', () => me().hp < 12, 3000);

    expect(me()).toMatchObject({ hp: 1, isCriticallyWounded: true, status: 'critically_wounded', isAlive: true });
    expect(isInArena()).toBe(false);
  });

  it('un herido de muerte se recupera en el hospital', async () => {
    await enterRunningGame({ rival: true, me: { hp: 1, status: 'critically_wounded' } });
    expect(me().isCriticallyWounded).toBe(true);

    await walkTo(map.current.structures.find((s: any) => s.type === 'hospital'));
    await waitUntil('se cura del todo', () => me().hp === 300, 20_000, 500);

    expect(me()).toMatchObject({ isCriticallyWounded: false, status: 'active' });
  });

  it('huir cierra la arena y da 5 s de inmunidad', async () => {
    await enterRunningGame({ rival: true });
    await faceMonster();

    await click(/HUIR/);
    await advance(4000);
    expect(isInArena()).toBe(false);

    await advance(1500);
    expect(isInArena()).toBe(true);
  });
});

describe('duelo entre jugadores', () => {
  const rivalSpot = pointAt(CENTER, 100, 180);

  it('empieza al acercarse a menos de 28 m del rival', async () => {
    await enterRunningGame({ rival: { ...rivalSpot } });
    await walkTo(pointAt(rivalSpot, 40, 180));
    expect(screen.queryAllByAltText(RIVAL)).toHaveLength(0);

    await walkTo(pointAt(rivalSpot, 20, 180));
    expect(metersBetween(me(), player(RIVAL))).toBeLessThan(28);
    expect(isVisible(/RETIRAD|HUIR/)).toBe(true);
  });

  it('no empieza si el rival está herido de muerte', async () => {
    await enterRunningGame({ rival: { ...rivalSpot, hp: 0, status: 'critically_wounded' } });
    await walkTo(pointAt(rivalSpot, 10, 180));
    await advance(1000);

    expect(isVisible(/RETIRAD|HUIR/)).toBe(false);
  });
});
