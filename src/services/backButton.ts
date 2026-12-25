/**
 * El botón de atrás del móvil cierra lo último que se abrió en vez de cerrar la app.
 * Cada capa abierta tiene su propia entrada en el historial del navegador: Chrome se salta
 * las que se añaden sin que nadie toque la pantalla, así que no vale con reponer siempre la misma.
 */
type Close = () => void;

const layers: Close[] = [];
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
  else layers.slice(depth).reverse().forEach((close) => close());
  syncHistory();
});

/** Abre una capa; devuelve cómo quitarla cuando se cierra por otro camino. */
export const addBackLayer = (close: Close) => {
  layers.push(close);
  syncHistory();
  return () => {
    layers.splice(layers.indexOf(close), 1);
    syncHistory();
  };
};

/** Tras recargar la página quedan entradas de pantallas que ya no están abiertas. */
export const discardStaleBackLayers = syncHistory;
