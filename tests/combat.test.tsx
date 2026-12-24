import { act, fireEvent, screen } from '@testing-library/react';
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
  ME,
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

const fleeButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /HUIR/ });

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

  it('al abatirlo se le ve caer y la arena se cierra a los 1,2 s', async () => {
    await enterRunningGame({ rival: true });
    await faceMonster();
    while (monster().hp > 0) await shoot(MONSTER, 100);

    expect(isVisible('¡ABATIDO!')).toBe(true);
    await advance(900);
    expect(isInArena()).toBe(true);
    await advance(400);
    expect(isInArena()).toBe(false);
    expect(me().monsterKills).toBe(1);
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

  it('HUIR solo se activa con menos de un cuarto de vida', async () => {
    await enterRunningGame({ rival: true, me: { hp: 99 } });
    await faceMonster();
    expect(me().hp).toBe(99);
    expect(fleeButton().disabled).toBe(true);
    expect(fleeButton().textContent).toContain('menos de 75 HP');

    // Justo en 75 sigue apagado
    await waitUntil('primer golpe', () => me().hp < 99, 3000);
    expect(me().hp).toBe(75);
    expect(fleeButton().disabled).toBe(true);

    await waitUntil('segundo golpe', () => me().hp < 75, 3000);
    expect(fleeButton().disabled).toBe(false);
  });

  it('huir cierra la arena y da 5 s de inmunidad', async () => {
    await enterRunningGame({ rival: true, me: { hp: 74 } });
    await faceMonster();

    await click(/HUIR/);
    await advance(4000);
    expect(isInArena()).toBe(false);

    await advance(1500);
    expect(isInArena()).toBe(true);
  });
});

describe('a quién persigue el monstruo', () => {
  /** El jugador local mueve los monstruos; el rival está conectado a 20 m del monstruo y él a 60 m. */
  async function hostWithAlly(myRole: 'tank' | 'marksman', allyRole: 'tank' | 'marksman') {
    await enterRunningGame({ role: myRole, rival: { role: allyRole }, game: { host_id: server.userId } });
    const ally = player(RIVAL);
    server.setOnline('user-rival', { playerId: ally.id, userId: 'user-rival', joinedAt: Number.MAX_SAFE_INTEGER });
    const { lat, lng } = pointAt(monster(), 20, 90);
    server.receive('player_move', { ...ally, playerId: ally.id, lat, lng });
    await walkTo(pointAt(monster(), 60, 270));
    await advance(1000);
    return ally;
  }
  const hitBy = (playerId: string) =>
    server.receive('monster_damaged', { damage: 10, fromPlayerId: playerId, currentHp: 1190, monsterId: 'monster_1' });

  it('la provocación del tanque local atrae al monstruo 8 s y después vuelve a por quien le disparó', async () => {
    const ally = await hostWithAlly('tank', 'marksman');
    hitBy(ally.id);
    await advance(1000);
    expect(monster().targetPlayerId).toBe(ally.id);

    await click(/Provocación y Escudo/);
    expect(server.sentEvents('monster_taunted')).toEqual([
      { playerId: me().id, playerNickname: ME, durationMs: 8000 },
    ]);
    await advance(1000);
    expect(monster().targetPlayerId).toBe(me().id);

    await advance(8000);
    expect(monster().targetPlayerId).toBe(ally.id);
  });

  it('la provocación de un compañero le quita el monstruo a quien le disparó y le protege a la mitad', async () => {
    const ally = await hostWithAlly('marksman', 'tank');
    hitBy(me().id);
    await advance(1000);
    expect(monster().targetPlayerId).toBe(me().id);

    server.receive('monster_taunted', { playerId: ally.id, playerNickname: RIVAL, durationMs: 8000 });
    await advance(1000);
    expect(monster().targetPlayerId).toBe(ally.id);

    await waitUntil('golpea al tanque', () => server.sentEvents('player_hit').length > 0, 6000);
    expect(server.sentEvents('player_hit')[0]).toMatchObject({ playerId: ally.id, damage: 12 });
  });

  it('la provocación aparta al monstruo de la defensa del cofre', async () => {
    const ally = await hostWithAlly('marksman', 'tank');
    server.receive('chest_interacting', { isInteracting: true, playerId: ally.id });
    await advance(1000);
    server.receive('monster_taunted', { playerId: ally.id, playerNickname: RIVAL, durationMs: 8000 });
    await advance(1000);
    expect(monster()).toMatchObject({ state: 'chase', targetPlayerId: ally.id });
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

  // ---------- Reparto del daño ----------
  const DAMAGE = 61; // Fusil 45 +35 % de tirador
  const inDuel = () => screen.queryAllByRole('dialog', { name: 'Arena de Combate PvP' }).length > 0;
  const row = (nickname: string) => server.tables.players.find((p) => p.nickname === nickname)!;
  const hits = () => server.sentEvents('pvp_attack');

  async function startDuel(options: Parameters<typeof enterRunningGame>[0] = {}) {
    await enterRunningGame({ ...options, rival: { ...rivalSpot } });
    await walkTo(pointAt(rivalSpot, 20, 180));
    await waitUntil('se abre el duelo', inDuel);
    await advance(100);
  }

  async function rivalSends(event: string, payload: Record<string, unknown>) {
    await act(async () => server.receive(event, payload));
    await advance(100);
  }
  const rivalHits = (damage: number, seq: number) =>
    rivalSends('pvp_attack', { attackerId: row(RIVAL).id, damage, weaponId: 'x', seq, timestamp: 1 });
  const rivalReports = (hp: number, ackSeq: number) =>
    rivalSends('pvp_sync_hp', { playerId: row(RIVAL).id, hp, maxHp: 300, ackSeq });

  it('abatir al rival lo deja herido de muerte en la base de datos', async () => {
    await startDuel();
    for (let i = 0; i < 5; i++) await shoot(RIVAL);

    expect(hits().map((h) => h.damage)).toEqual([DAMAGE, DAMAGE, DAMAGE, DAMAGE, DAMAGE]);
    expect(row(RIVAL)).toMatchObject({ hp: 0, status: 'critically_wounded' });
    expect(row(ME)).toMatchObject({ hp: 300, status: 'active' });
    expect(isVisible(/VICTORIA EN DUELO/)).toBe(true);
    await advance(2500);
    expect(inDuel()).toBe(false);
    expect(player(RIVAL)).toMatchObject({ hp: 0, status: 'critically_wounded' });
  });

  it('el daño recibido se guarda y se confirma al rival', async () => {
    await startDuel();
    await rivalHits(40, 1);
    await rivalHits(40, 2);
    await advance(2500);

    expect(me().hp).toBe(220);
    expect(row(ME).hp).toBe(220);
    expect(server.sentEvents('pvp_sync_hp').at(-1)).toMatchObject({ hp: 220, ackSeq: 2 });
  });

  it('un impacto que se pierde por el camino no cuenta', async () => {
    await startDuel();
    await shoot(RIVAL);
    await shoot(RIVAL);
    expect(player(RIVAL).hp).toBe(300 - 2 * DAMAGE);

    // El rival solo recibió el segundo
    await rivalReports(300 - DAMAGE, 2);
    expect(player(RIVAL).hp).toBe(300 - DAMAGE);
  });

  it('un impacto aún sin confirmar sigue contando', async () => {
    await startDuel();
    await shoot(RIVAL);
    await shoot(RIVAL);

    await rivalReports(300 - DAMAGE, 1);
    expect(player(RIVAL).hp).toBe(300 - 2 * DAMAGE);
  });

  it('caer en el duelo queda guardado y un guardado atrasado no lo revive', async () => {
    await startDuel();
    await rivalHits(40, 1);
    await rivalHits(300, 2);

    expect(isVisible(/CAÍDO EN DUELO/)).toBe(true);
    await advance(5000);
    expect(inDuel()).toBe(false);
    expect(row(ME)).toMatchObject({ hp: 0, status: 'critically_wounded' });
    expect(me()).toMatchObject({ hp: 0, status: 'critically_wounded' });
  });

  it('si los dos se abaten a la vez gana quien llegó antes al servidor', async () => {
    await startDuel();
    for (let i = 0; i < 4; i++) await shoot(RIVAL);
    // La petición del rival llega primero, pero el aviso aún no
    Object.assign(row(ME), { hp: 0, status: 'critically_wounded' });
    await shoot(RIVAL);

    expect(isVisible(/CAÍDO EN DUELO/)).toBe(true);
    expect(row(RIVAL).status).toBe('active');
  });

  it('una derrota ocurrida sin conexión se aplica al leerla de la base de datos', async () => {
    await startDuel();
    await act(async () => server.downPlayer(row(ME)));
    await waitUntil('se cierra el duelo', () => !inDuel(), 3000);

    expect(me()).toMatchObject({ hp: 0, status: 'critically_wounded' });
  });

  it('al reconectar, una derrota registrada manda sobre la copia local', async () => {
    const snapshot = { hp: 300, status: 'active', isCriticallyWounded: false };
    localStorage.setItem('utopia_player_session_games-1', JSON.stringify(snapshot));
    await enterRunningGame({ rival: true, me: { hp: 0, status: 'critically_wounded' } });

    expect(me()).toMatchObject({ hp: 1, status: 'critically_wounded', isCriticallyWounded: true });
  });

  it('en un duelo HUIR también espera a tener menos de un cuarto de vida', async () => {
    await startDuel();
    await rivalHits(225, 1);
    expect(me().hp).toBe(75);
    expect(fleeButton().disabled).toBe(true);

    await rivalHits(1, 2);
    await click(/HUIR/);
    await advance(500);
    expect(server.sentEvents('pvp_flee')).toHaveLength(1);
    expect(inDuel()).toBe(false);
  });

  it('sin conexión con el rival se puede huir a los 10 s con cualquier vida', async () => {
    await startDuel();
    await act(async () => server.channels.find((c) => c.name.startsWith('pvp_combat_'))!.drop());
    await advance(9000);
    expect(fleeButton().disabled).toBe(true);
    await advance(1500);
    expect(me().hp).toBe(300);
    expect(fleeButton().disabled).toBe(false);
  });

  it('si el rival huye hay 8 s de tregua', async () => {
    await startDuel();
    await rivalSends('pvp_flee', { fleeingPlayerId: row(RIVAL).id });
    await advance(2000);
    expect(inDuel()).toBe(false);

    await walkTo(pointAt(rivalSpot, 18, 180));
    expect(inDuel()).toBe(false);
    await advance(8000);
    await walkTo(pointAt(rivalSpot, 16, 180));
    expect(inDuel()).toBe(true);
  });
});
