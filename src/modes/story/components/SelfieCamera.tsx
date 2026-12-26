import React, { useEffect, useRef, useState } from 'react';
import { captureVideo } from '../services/portrait';
import { Loading } from './Loading';

interface SelfieCameraProps {
  onPhoto: (photo: HTMLCanvasElement) => void;
  onClose: () => void;
  /** No hay cámara o no se ha dado permiso. */
  onUnavailable: () => void;
}

/** Si tarda más que esto, casi siempre es que falta dar permiso. En milisegundos. */
const SLOW_AFTER = 5000;

/**
 * Cámara dentro de la app. No se usa `<input capture>`: en algunos Android abre la galería.
 */
export const SelfieCamera: React.FC<SelfieCameraProps> = ({ onPhoto, onClose, onUnavailable }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isLive, setIsLive] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let isAsking = false;
    const stop = () => {
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    };
    const fail = (err: unknown) => {
      console.warn('No se ha podido abrir la cámara:', err);
      unavailableRef.current();
    };

    const open = async () => {
      if (isAsking || stream) return;
      isAsking = true;
      let camera: MediaStream | null = null;
      try {
        camera = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        });
      } catch (err) {
        // Fuera de la app no se puede: se vuelve a pedir al regresar
        if (!cancelled && !document.hidden) fail(err);
      }
      isAsking = false;
      if (!camera) return;
      stream = camera;
      if (cancelled || document.hidden) return stop();
      try {
        videoRef.current!.srcObject = camera;
        await videoRef.current!.play();
        if (stream === camera) setIsLive(true);
      } catch (err) {
        if (stream === camera) fail(err);
      }
    };
    void open();
    const slowId = setTimeout(() => setIsSlow(true), SLOW_AFTER);

    // Al salir de la app no se deja la cámara encendida, y se abre otra vez al volver. Esta pantalla no se
    // cierra: en algunos móviles, la pregunta del permiso cuenta como salir
    const handleVisibility = () => {
      if (!document.hidden) return void open();
      stop();
      setIsLive(false);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      clearTimeout(slowId);
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div className="story-camera" role="dialog" aria-modal="true" aria-label="Cámara">
      <video ref={videoRef} playsInline muted />
      {isLive ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <ellipse cx="50" cy="45" rx="29" ry="39" fill="none" stroke="#fff" strokeWidth="1" strokeDasharray="4 3" />
        </svg>
      ) : (
        <Loading>
          Abriendo la cámara…
          {isSlow && <small>Si el móvil pregunta, dale permiso. Si no arranca, cancela y elige una foto.</small>}
        </Loading>
      )}
      <div className="story-row">
        <button type="button" className="story-button" onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className="story-button main"
          disabled={!isLive}
          onClick={() => onPhoto(captureVideo(videoRef.current!))}
        >
          Hacer la foto
        </button>
      </div>
    </div>
  );
};
