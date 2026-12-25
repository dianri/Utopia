import React, { useEffect, useRef, useState } from 'react';
import { captureVideo } from '../services/portrait';

interface SelfieCameraProps {
  onPhoto: (photo: HTMLCanvasElement) => void;
  onClose: () => void;
  /** No hay cámara o no se ha dado permiso. */
  onUnavailable: () => void;
}

/**
 * Cámara dentro de la app. No se usa `<input capture>`: en algunos Android abre la galería.
 */
export const SelfieCamera: React.FC<SelfieCameraProps> = ({ onPhoto, onClose, onUnavailable }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isLive, setIsLive] = useState(false);
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        });
        if (cancelled) return stop();
        videoRef.current!.srcObject = stream;
        await videoRef.current!.play();
        if (!cancelled) setIsLive(true);
      } catch (err) {
        if (cancelled) return;
        console.warn('No se ha podido abrir la cámara:', err);
        unavailableRef.current();
      }
    })();

    // Al salir de la app no se deja la cámara encendida
    const handleVisibility = () => document.hidden && closeRef.current();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div className="story-camera" role="dialog" aria-modal="true" aria-label="Cámara">
      <video ref={videoRef} playsInline muted />
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <ellipse cx="50" cy="45" rx="29" ry="39" fill="none" stroke="#fff" strokeWidth="1" strokeDasharray="4 3" />
      </svg>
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
