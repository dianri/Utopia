import React, { useEffect, useMemo, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { takeSnapshot } from '../services/snapshot';
import { sounds } from '../services/sounds';

interface ShareButtonProps {
  screenRef: React.RefObject<HTMLElement>;
  isOpen: boolean;
  /** Mientras está abierto, el juego de debajo se para. */
  onToggle: (isOpen: boolean) => void;
}

const gameLink = () => `${window.location.origin}/`;

/** Hace una captura de la pantalla y la enseña antes de compartirla con el enlace al juego. */
export const ShareButton: React.FC<ShareButtonProps> = ({ screenRef, isOpen, onToggle }) => {
  const [image, setImage] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const url = useMemo(() => image && URL.createObjectURL(image), [image]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    sounds.shutter();
    takeSnapshot(screenRef.current!)
      .then((file) => !cancelled && setImage(file))
      .catch((err) => {
        console.warn('No se ha podido hacer la captura:', err);
        if (!cancelled) setMessage('No se ha podido hacer la captura. Vuelve a intentarlo.');
      });
    return () => {
      cancelled = true;
      // Al volver a abrirlo no puede salir la captura anterior
      setImage(null);
      setMessage('');
      setIsCopied(false);
    };
  }, [isOpen, screenRef]);

  const close = () => onToggle(false);
  useBackButton(isOpen, close);

  // Se comparte con otro toque: el navegador no deja si la captura ha tardado desde el primero
  const canShare = image !== null && Boolean(navigator.canShare?.({ files: [image] }));
  const share = async () => {
    try {
      // En `text` y no en `url`: así WhatsApp lo pone como pie de la foto
      await navigator.share({ files: [image!], text: `¡Ven a jugar! ${gameLink()}` });
      close();
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      console.warn('No se ha podido compartir:', err);
      setMessage('No se ha podido compartir. Prueba a guardar la imagen.');
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(gameLink());
      setIsCopied(true);
    } catch (err) {
      console.warn('No se ha podido copiar el enlace:', err);
      setMessage(`No se ha podido copiar. El enlace es ${gameLink()}`);
    }
  };

  return (
    <div data-no-snapshot="">
      <button type="button" className="story-close story-share" aria-label="Compartir una captura" onClick={() => onToggle(true)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M8.2 10.8L15.8 6.6M8.2 13.2L15.8 17.4" />
          <circle cx="6" cy="12" r="2.6" fill="currentColor" />
          <circle cx="18" cy="5.4" r="2.6" fill="currentColor" />
          <circle cx="18" cy="18.6" r="2.6" fill="currentColor" />
        </svg>
      </button>
      {isOpen && (
        <div className="story-snapshot" role="dialog" aria-modal="true" aria-label="Compartir una captura">
          {url && <img src={url} alt="Captura de la pantalla" />}
          {!image && !message && <p role="status">Haciendo la captura…</p>}
          {message && <p role="alert">{message}</p>}
          {canShare && (
            <button type="button" className="story-button main" onClick={share}>
              Compartir
            </button>
          )}
          <button type="button" className="story-button" onClick={copyLink}>
            {isCopied ? 'Enlace copiado' : 'Copiar el enlace al juego'}
          </button>
          <div className="story-row">
            {url && (
              <a className="story-button" href={url} download={image!.name}>
                Guardar
              </a>
            )}
            <button type="button" className="story-button" onClick={close}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
