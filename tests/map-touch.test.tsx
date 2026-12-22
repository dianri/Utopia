import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pointAt, CENTER } from './support/game';

const fake = vi.hoisted(() => ({
  container: null as unknown as HTMLElement,
  handlers: {} as Record<string, ((e?: any) => void)[]>,
  easeTo: vi.fn(),
}));

// Doble de MapLibre: solo lo justo para montar GameMap y ver qué eventos le llegan.
vi.mock('maplibre-gl', () => {
  class Map {
    constructor() {
      fake.handlers = {};
      fake.container = document.body.appendChild(document.createElement('div'));
      const own: Record<string, any> = {
        on: (type: string, cb: () => void) => (fake.handlers[type] ??= []).push(cb),
        getCanvasContainer: () => fake.container,
        easeTo: fake.easeTo,
        isStyleLoaded: () => false,
        project: () => ({ x: 0, y: 0 }),
        remove: () => fake.container.remove(),
      };
      return new Proxy(own, { get: (target, key: string) => target[key] ?? (() => undefined) }) as any;
    }
  }
  class Marker {
    private element: HTMLElement;
    private position = { lng: 0, lat: 0 };
    constructor({ element }: { element: HTMLElement }) {
      this.element = element;
    }
    setLngLat([lng, lat]: [number, number]) {
      this.position = { lng, lat };
      return this;
    }
    getLngLat() {
      return this.position;
    }
    addTo() {
      fake.container.appendChild(this.element);
      return this;
    }
    getElement() {
      return this.element;
    }
    remove() {
      this.element.remove();
      return this;
    }
  }
  return { default: { Map, Marker } };
});

const shelter = { id: 's1', type: 'shelter', name: 'Refugio', radius: 14, ...pointAt(CENTER, 70, 0) };
const loot = { id: 'd1', item: { name: 'Botiquín', type: 'medkit' }, ...pointAt(CENTER, 70, 90) };

async function mountMap() {
  const { GameMap } = await vi.importActual<any>('../src/components/GameMap');
  const onMapClick = vi.fn();
  const element = (position: { lat: number; lng: number }) => {
    const me = { id: 'me', nickname: 'Diego', role: 'medic', hp: 300, maxHp: 300, isAlive: true, pets: [], ...position };
    return (
      <GameMap
        center={CENTER} playAreaRadius={300} treasureLocation={pointAt(CENTER, 200, 180)}
        myPlayer={me} players={[me]} monster={{ id: 'm', hp: 0, status: 'defeated', ...CENTER }}
        crates={[]} ghostPings={[]} movementMode="manual" isRadarActive={false}
        structures={[shelter]} droppedItems={[loot]} onMapClick={onMapClick}
      />
    );
  };
  const view = render(element(CENTER));
  act(() => fake.handlers.load.forEach((cb) => cb()));
  return { onMapClick, walkTo: (position: typeof CENTER) => view.rerender(element(position)) };
}

describe('tocar el mapa', () => {
  afterEach(() => fake.easeTo.mockClear());

  it.each([
    ['un refugio', '.structure-marker-s1', shelter],
    ['un objeto del suelo', '.dropped-item-d1', loot],
  ])('MapLibre se entera de que se levanta el dedo de %s', async (_name, selector, target) => {
    const { onMapClick } = await mountMap();
    const touchEnd = vi.fn();
    fake.container.addEventListener('touchend', touchEnd);
    const marker = fake.container.querySelector(selector)!;

    fireEvent.touchEnd(marker);
    expect(touchEnd).toHaveBeenCalledTimes(1);
    expect(onMapClick).not.toHaveBeenCalled();

    fireEvent.click(marker);
    expect(onMapClick).toHaveBeenCalledTimes(1);
    expect(onMapClick).toHaveBeenCalledWith({ lat: target.lat, lng: target.lng });
  });

  it('la cámara no sigue al jugador mientras hay un dedo en el mapa', async () => {
    const { walkTo } = await mountMap();
    fake.easeTo.mockClear();

    fireEvent.pointerDown(fake.container);
    walkTo(pointAt(CENTER, 5, 0));
    expect(fake.easeTo).not.toHaveBeenCalled();

    fireEvent.pointerUp(fake.container);
    walkTo(pointAt(CENTER, 10, 0));
    expect(fake.easeTo).toHaveBeenCalledTimes(1);
  });
});
