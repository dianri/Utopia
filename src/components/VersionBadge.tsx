import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackButton } from '../hooks/useBackButton';
import { RefreshCw, X } from 'lucide-react';
import { supabaseSchema } from '../lib/supabase';
import { fetchPublishedVersion, updateApp } from '../services/appUpdate';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Botón con la versión y panel para actualizar. Solo va en la pantalla de inicio: actualizar
 * recarga la app y no debe ocurrir en mitad de una partida.
 */
export const VersionBadge: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  useBackButton(isOpen, () => setIsOpen(false));
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [publishedVersion, setPublishedVersion] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateFailed, setUpdateFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const version = await fetchPublishedVersion();
      if (!cancelled && version) setPublishedVersion(version);
    };
    const handleConnection = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine) void check();
    };

    void check();
    const intervalId = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', handleConnection);
    window.addEventListener('offline', handleConnection);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', handleConnection);
      window.removeEventListener('offline', handleConnection);
    };
  }, [isOpen]);

  // Basta con que sea distinta: si se vuelve a una versión anterior, también hay que cargarla.
  const hasUpdate = publishedVersion !== null && publishedVersion !== __APP_VERSION__;

  const handleUpdate = async () => {
    setIsUpdating(true);
    setUpdateFailed(false);
    const started = await updateApp().catch((err) => {
      console.error('Error al actualizar la app:', err);
      return false;
    });
    if (!started) {
      setIsUpdating(false);
      setUpdateFailed(true);
    }
  };

  const details = [
    ['Versión', `v${__APP_VERSION__}`],
    ['Commit', __APP_COMMIT__],
    ['Compilada', new Date(__APP_BUILT_AT__).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })],
    ['Entorno', supabaseSchema === 'public' ? 'Producción' : 'Pruebas'],
    ['Conexión', isOnline ? 'En línea' : 'Sin conexión'],
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUpdateFailed(false);
          setIsOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-mono whitespace-nowrap transition-all ${
          hasUpdate
            ? 'bg-hud-cyan text-black border-hud-cyan font-bold'
            : 'bg-hud-panel text-slate-300 border-hud-border hover:border-hud-cyan'
        }`}
      >
        {hasUpdate ? (
          <>
            <RefreshCw className="w-3 h-3" />
            <span>Actualizar</span>
          </>
        ) : (
          <>
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-red-500'}`} />
            <span>v{__APP_VERSION__}</span>
          </>
        )}
      </button>

      {/* En <body>: la cabecera tiene su propio z-index y el resto del inicio taparía el panel. */}
      {isOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Versión de la app"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          >
            <div
              onClick={(event) => event.stopPropagation()}
              className="my-auto w-full max-w-sm bg-hud-dark border border-hud-cyan/50 rounded-2xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-white">Versión de la app</h2>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Cerrar"
                  className="p-2 -m-2 text-slate-300 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <dl className="flex flex-col divide-y divide-hud-border/60 text-sm">
                {details.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt className="text-slate-400">{label}</dt>
                    <dd className="font-mono text-slate-100 text-right">{value}</dd>
                  </div>
                ))}
              </dl>

              {hasUpdate && (
                <p className="text-sm font-bold text-hud-cyan">Hay una versión nueva: v{publishedVersion}</p>
              )}
              {publishedVersion === __APP_VERSION__ && (
                <p className="text-sm text-slate-300">Tienes la última versión.</p>
              )}

              <button
                type="button"
                onClick={handleUpdate}
                disabled={isUpdating}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-hud-cyan to-teal-400 text-black font-black text-sm active:scale-95 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <RefreshCw className={`w-4 h-4 ${isUpdating ? 'animate-spin' : ''}`} />
                {isUpdating ? 'Actualizando…' : hasUpdate ? 'Actualizar ahora' : 'Forzar actualización y limpiar caché'}
              </button>
              {updateFailed && (
                <p role="alert" className="text-sm text-red-400">
                  No se ha podido actualizar. Comprueba la conexión y vuelve a intentarlo.
                </p>
              )}
              <p className="text-xs text-slate-400">
                La app se recarga y descarga todo de nuevo. No pierdes tu nombre ni la partida en curso.
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
