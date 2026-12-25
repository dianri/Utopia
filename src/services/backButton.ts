/**
 * El botón de atrás del móvil cierra lo último que se abrió en vez de cerrar la app.
 * Cada capa abierta tiene su propia entrada en el historial del navegador: Chrome se salta
 * las que se añaden sin que nadie toque la pantalla, así que no vale con reponer siempre la misma.
 */
interface Layer {
  close: () => void;
  level: number;
}

/** De abajo arriba: atrás cierra la última. */
const layers: Layer[] = [];
const readDepth = () => (window.history.state?.backDepth as number | undefined) ?? 0;
/** Entradas nuestras que hay ahora mismo en el historial. */
let depth = readDepth();
/** Se está retrocediendo por código, no porque lo haya pedido la persona. */
let isRewinding = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Iguala el historial a las capas abiertas, cuando ya han terminado de abrirse y cerrarse. */
const syncHistory = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (isRewinding) return;
    while (depth < layers.length) {
      depth += 1;
      window.history.pushState({ backDepth: depth }, '');
    }
    if (depth > layers.length) {
      isRewinding = true;
      window.history.go(layers.length - depth);
    }
  }, 0);
};

window.addEventListener('popstate', () => {
  depth = readDepth();
  if (isRewinding) isRewinding = false;
  else layers.slice(depth).reverse().forEach((layer) => layer.close());
  syncHistory();
});

/**
 * Abre una capa; devuelve cómo quitarla cuando se cierra por otro camino.
 * Va encima de las de su nivel y de los inferiores, aunque esas se abran después.
 */
export const addBackLayer = (close: () => void, level: number) => {
  const layer = { close, level };
  const above = layers.findIndex((other) => other.level > level);
  layers.splice(above < 0 ? layers.length : above, 0, layer);
  syncHistory();
  return () => {
    layers.splice(layers.indexOf(layer), 1);
    syncHistory();
  };
};

/** Tras recargar la página quedan entradas de pantallas que ya no están abiertas. */
export const discardStaleBackLayers = syncHistory;
