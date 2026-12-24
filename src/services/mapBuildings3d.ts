import type { Map as MapLibreMap } from 'maplibre-gl';

const STORAGE_KEY = 'utopia_buildings_3d';
const LAYER_ID = 'buildings-3d';
const OWN_SOURCE_ID = 'buildings-3d-source';
/** Fuente que ya trae el estilo táctico, con los mismos datos. */
const TACTICAL_SOURCE_ID = 'openmaptiles';
/** De lejos no se aprecia el volumen y habría que dibujar muchos más edificios. */
const MIN_ZOOM = 15;
/** Con la cámara a 45° la altura real se nota poco; se exagera. */
const HEIGHT_SCALE = 1.8;

export const areBuildings3dEnabled = () => localStorage.getItem(STORAGE_KEY) !== 'off';
export const saveBuildings3dEnabled = (enabled: boolean) =>
  localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');

/** Pone o quita los edificios con volumen, por debajo de la capa `beforeId`. */
export function syncBuildings3d(map: MapLibreMap, enabled: boolean, beforeId: string) {
  const isShown = Boolean(map.getLayer(LAYER_ID));
  if (enabled === isShown) return;

  if (!enabled) {
    map.removeLayer(LAYER_ID);
    if (map.getSource(OWN_SOURCE_ID)) map.removeSource(OWN_SOURCE_ID);
    return;
  }

  const isTactical = Boolean(map.getSource(TACTICAL_SOURCE_ID));
  if (!isTactical && !map.getSource(OWN_SOURCE_ID)) {
    map.addSource(OWN_SOURCE_ID, { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
  }

  // Luz lateral, para que paredes y tejados se distingan
  map.setLight({ anchor: 'map', position: [1.5, 210, 50], intensity: 0.9 });
  map.addLayer(
    {
      id: LAYER_ID,
      type: 'fill-extrusion',
      source: isTactical ? TACTICAL_SOURCE_ID : OWN_SOURCE_ID,
      'source-layer': 'building',
      minzoom: MIN_ZOOM,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': isTactical ? '#2a6484' : '#5b8aa5',
        // Crecen al acercarse, en vez de aparecer de golpe
        'fill-extrusion-height': [
          'interpolate', ['linear'], ['zoom'],
          MIN_ZOOM, 0,
          MIN_ZOOM + 0.7, ['*', ['coalesce', ['get', 'render_height'], 5], HEIGHT_SCALE],
        ],
        'fill-extrusion-base': [
          'interpolate', ['linear'], ['zoom'],
          MIN_ZOOM, 0,
          MIN_ZOOM + 0.7, ['*', ['coalesce', ['get', 'render_min_height'], 0], HEIGHT_SCALE],
        ],
        'fill-extrusion-opacity': isTactical ? 0.8 : 0.62,
      },
    },
    map.getLayer(beforeId) ? beforeId : undefined
  );
}
