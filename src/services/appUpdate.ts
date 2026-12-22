/** Versión publicada en el servidor, o null si no se puede saber (sin conexión, por ejemplo). */
export async function fetchPublishedVersion(): Promise<string | null> {
  try {
    // El parámetro evita cualquier caché intermedia; el Service Worker no guarda este archivo.
    const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data?.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}

/**
 * Quita el Service Worker y sus cachés y recarga, para que todo se descargue de nuevo.
 * No toca localStorage: se conservan la sesión, el nombre y la partida en curso.
 * Sin conexión no hace nada y devuelve false, porque dejaría la app sin poder abrirse.
 */
export async function updateApp(): Promise<boolean> {
  if ((await fetchPublishedVersion()) === null) return false;

  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  }
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
  window.location.reload();
  return true;
}
