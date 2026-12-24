import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MapControls } from '../src/components/MapControls';
import { syncBuildings3d } from '../src/services/mapBuildings3d';

describe('botones del mapa', () => {
  it('están plegados en uno y se vuelven a plegar al elegir', () => {
    const onToggleBuildings3d = vi.fn();
    render(
      <MapControls
        isSatelliteView hasBuildings3d isFollowing onResetNorth={vi.fn()} onToggleStyle={vi.fn()}
        onToggleBuildings3d={onToggleBuildings3d} onCenter={vi.fn()}
      />
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Opciones del mapa' }));
    expect(screen.getAllByRole('button')).toHaveLength(5);

    fireEvent.click(screen.getByTitle('Edificios en 3D'));
    expect(onToggleBuildings3d).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('edificios en 3D', () => {
  function fakeMap(sources: string[]) {
    const layers = new Map<string, any>();
    const sourceIds = new Set(sources);
    return {
      layers,
      sourceIds,
      getLayer: (id: string) => layers.get(id),
      addLayer: (layer: any) => layers.set(layer.id, layer),
      removeLayer: (id: string) => layers.delete(id),
      getSource: (id: string) => sourceIds.has(id) || undefined,
      addSource: (id: string) => sourceIds.add(id),
      removeSource: (id: string) => sourceIds.delete(id),
      setLight: () => {},
    };
  }

  it('en satélite descargan su fuente y al quitarlos la sueltan', () => {
    const map = fakeMap([]);
    syncBuildings3d(map as any, true, 'zona');
    expect(map.layers.size).toBe(1);
    expect(map.sourceIds.size).toBe(1);

    syncBuildings3d(map as any, false, 'zona');
    expect(map.layers.size).toBe(0);
    expect(map.sourceIds.size).toBe(0);
  });

  it('en la vista táctica usan los datos que ya trae el mapa', () => {
    const map = fakeMap(['openmaptiles']);
    syncBuildings3d(map as any, true, 'zona');
    expect([...map.layers.values()][0].source).toBe('openmaptiles');

    syncBuildings3d(map as any, false, 'zona');
    expect([...map.sourceIds]).toEqual(['openmaptiles']);
  });
});
