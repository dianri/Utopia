import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/App';
import { getDefaultInventoryForRole } from '../../src/services/combatEngine';
import { getDestinationPoint, getDistanceMeters } from '../../src/services/geoUtils';
import type { Coordinates, Monster, PlayerRole } from '../../src/types/game';
import { gps, map } from './device';
import { server } from './fakeSupabase';

export const CENTER: Coordinates = { lat: 40.3458, lng: -3.8249 };
export const ME = 'Diego';
export const RIVAL = 'Rival';

/** Avanza el reloj del juego `ms` milisegundos y deja que React y las promesas terminen. */
export async function advance(ms = 50) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
    // Los import() diferidos se resuelven fuera del reloj simulado
    await vi.dynamicImportSettled();
  });
}

/** Avanza el reloj a pasos hasta que se cumpla la condición; falla si no ocurre a tiempo. */
export async function waitUntil(what: string, condition: () => unknown, maxMs = 10_000, stepMs = 100) {
  for (let elapsed = 0; elapsed <= maxMs; elapsed += stepMs) {
    if (condition()) return;
    await advance(stepMs);
  }
  throw new Error(`No ocurrió en ${maxMs} ms: ${what}`);
}

export async function openApp() {
  const view = render(<App />);
  await advance();
  return view;
}

export async function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
  await advance();
}

export async function type(placeholder: string, value: string) {
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
  await advance();
}

export async function walkTo(position: Coordinates) {
  await act(async () => gps.moveTo(position));
  await advance();
}

export const isVisible = (text: string | RegExp) => screen.queryAllByText(text).length > 0;

// ---------- Estado visible en el mapa ----------
export const me = () => map.current.myPlayer;
export const player = (nickname: string) => map.current.players.find((p: any) => p.nickname === nickname);
export const monster = (id = 'monster_1'): Monster => map.current.monsters.find((m: Monster) => m.id === id);
export const chest = (): Coordinates => map.current.treasureLocation;
export const metersBetween = getDistanceMeters;
export const pointAt = getDestinationPoint;

// ---------- Datos de partida ----------
export function seedGame(overrides: Record<string, any> = {}) {
  const treasure = pointAt(CENTER, 60, 0);
  return server.insertRow('games', {
    code: 'ABC123',
    name: 'Operación Test',
    host_id: 'user-rival',
    status: 'lobby',
    is_public: true,
    movement_mode: 'gps',
    player_speed: 'normal',
    play_area_radius: 300,
    center_lat: CENTER.lat,
    center_lng: CENTER.lng,
    treasure_lat: treasure.lat,
    treasure_lng: treasure.lng,
    // Los tests de otras reglas no deben cruzarse con un evento
    events_enabled: false,
    active_crates: [],
    active_wild_pets: [],
    active_dropped_items: [],
    settings: { player_speed: 'normal', current_chest_index: 1 },
    ...overrides,
  });
}

/** Añade un jugador a la partida. El rival queda además conectado (si no, la app releva al anfitrión). */
export function seedPlayer(gameId: string, overrides: Record<string, any> = {}) {
  const role: PlayerRole = overrides.role ?? 'medic';
  const position = pointAt(CENTER, 200, 90);
  const row = server.insertRow('players', {
    game_id: gameId,
    user_id: 'user-rival',
    nickname: RIVAL,
    role,
    hp: 300,
    max_hp: 300,
    is_alive: true,
    status: 'active',
    lat: position.lat,
    lng: position.lng,
    inventory: getDefaultInventoryForRole(role),
    pets: [],
    ...overrides,
  });
  if (row.user_id !== server.userId) {
    server.setOnline(row.user_id, { playerId: row.id, userId: row.user_id, joinedAt: 1 });
  }
  return row;
}

/**
 * Entra en una partida ya empezada. Con `rival` hay otro jugador conectado, que es el anfitrión
 * (y quien mueve los monstruos); sin él, el jugador local juega solo como anfitrión.
 */
export async function enterRunningGame(options: {
  role?: PlayerRole;
  at?: Coordinates;
  rival?: boolean | Record<string, any>;
  me?: Record<string, any>;
  game?: Record<string, any>;
} = {}) {
  const { role = 'marksman', at = CENTER, rival = false } = options;
  const game = seedGame({
    status: 'playing',
    started_at: new Date().toISOString(),
    host_id: rival ? 'user-rival' : server.userId,
    ...options.game,
  });
  if (rival) seedPlayer(game.id, rival === true ? {} : rival);
  const maxHp = role === 'tank' ? 450 : 300;
  seedPlayer(game.id, {
    user_id: server.userId,
    nickname: ME,
    role,
    hp: maxHp,
    max_hp: maxHp,
    ...at,
    ...options.me,
  });
  localStorage.setItem('utopia_active_room', game.code);
  await openApp();
  await click(/Reanudar Misión en Curso/);
  if (!map.current) throw new Error('No se ha entrado en la partida');
  return game;
}

// ---------- Combate ----------
export const isInArena = () => isVisible('VITALIDAD COMPARTIDA');

/** Dispara a la figura del enemigo y espera a que el arma vuelva a estar lista. */
export async function shoot(enemyName: string, cooldownMs = 1000) {
  const images = screen.getAllByAltText(enemyName);
  fireEvent.click(images[images.length - 1]);
  await advance(cooldownMs);
}

/** Se planta junto al monstruo y le dispara hasta abatirlo. */
export async function killMonster(id: string) {
  await walkTo(pointAt(monster(id), 5, 0));
  await waitUntil('se abre la arena', isInArena);
  const { name } = monster(id);
  for (let shots = 0; monster(id).hp > 0; shots++) {
    if (shots > 60) throw new Error(`${name} no cae tras ${shots} disparos`);
    await shoot(name!, 300);
  }
  await waitUntil('se cierra la arena', () => !isInArena());
}

// ---------- Cofre ----------
export const isChestOpen = () => isVisible(/Desencriptando Cofre/);
const lockLabel = () => screen.queryByText(/Fase \d de 3 • Cerrojo \d\/2/)?.textContent ?? 'cerrado';

async function openTimingLock() {
  const button = screen.getByRole('button', { name: '¡DESACTIVAR PERNO!' });
  const cursor = button.parentElement!.querySelector<HTMLElement>('.bg-white')!;
  const position = () => parseFloat(cursor.style.left);
  await waitUntil('el cursor entra en la zona verde', () => position() > 42 && position() < 58, 5000, 32);
  fireEvent.click(button);
}

async function openSequenceLock() {
  const colors = ['cyan', 'emerald', 'amber', 'purple'];
  const lit = () => colors.find((c) => screen.getByRole('button', { name: c }).className.includes('ring-2'));
  const sequence: string[] = [];
  let previous: string | undefined;
  await waitUntil(
    'termina la secuencia de luces',
    () => {
      const current = lit();
      if (current && !previous) sequence.push(current);
      previous = current;
      return isVisible(/Tu turno/);
    },
    8000,
    50
  );
  for (const color of sequence) {
    fireEvent.click(screen.getByRole('button', { name: color }));
    await advance(250);
  }
}

async function openDialLock() {
  const dial = screen.getByRole('slider');
  for (let value = 0; value <= 100 && !isVisible('¡FRECUENCIA ALINEADA!'); value += 4) {
    fireEvent.change(dial, { target: { value: String(value) } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'CONFIRMAR FRECUENCIA' }));
}

/** Resuelve el cerrojo que esté en pantalla. */
export async function openLock() {
  const before = lockLabel();
  if (before.startsWith('Fase 1')) await openTimingLock();
  else if (before.startsWith('Fase 2')) await openSequenceLock();
  else if (before.startsWith('Fase 3')) await openDialLock();
  else throw new Error('El cofre no está abierto');
  await advance();
  if (lockLabel() === before) throw new Error(`No se ha superado: ${before}`);
}

/** Va al cofre y resuelve sus seis cerrojos. */
export async function openChest() {
  await walkTo(chest());
  await waitUntil('se abre el cofre', isChestOpen);
  for (let lock = 0; lock < 6; lock++) await openLock();
}
