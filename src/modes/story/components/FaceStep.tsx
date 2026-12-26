import React, { useEffect, useRef, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { SlowDownloadError, loadFaceModels } from '../services/faceModels';
import { NoFaceError, drawPortrait, readPhoto } from '../services/portrait';
import { Loading } from './Loading';
import { Scene } from './Scene';
import { SelfieCamera } from './SelfieCamera';

/** Si el dibujo tarda más que esto, se explica por qué. En milisegundos. */
const SLOW_AFTER = 6000;

interface FaceStepProps {
  avatar: string;
  /** El dibujo que ya tiene, si tiene. */
  portrait: string | null;
  onDone: (portrait: string) => Promise<unknown> | void;
  /** Lo deja para otro día. */
  onSkip: () => void;
}

/** Hacerse el selfie y ver el dibujo. Avisa de que lo verán las demás personas, que es donde se decide. */
export const FaceStep: React.FC<FaceStepProps> = ({ avatar, portrait: initial, onDone, onSkip }) => {
  const [portrait, setPortrait] = useState(initial);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  useBackButton(isCameraOpen, () => setIsCameraOpen(false));
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const isBusyRef = useRef(false);
  /** La foto que se está dibujando, para que se vea que ya está hecha. */
  const [shot, setShot] = useState('');
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    setIsSlow(false);
    if (!isDrawing) return;
    const id = setTimeout(() => setIsSlow(true), SLOW_AFTER);
    return () => clearTimeout(id);
  }, [isDrawing]);

  /** Lo que hace falta para dibujar se va descargando mientras se posa o se elige la foto. */
  const prepare = () => void loadFaceModels().catch((err) => console.warn('No se ha podido preparar el dibujo:', err));

  const usePhoto = async (getPhoto: () => Promise<HTMLCanvasElement>) => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setError('');
    setShot('');
    setIsDrawing(true);
    try {
      const photo = await getPhoto();
      setShot(photo.toDataURL('image/jpeg', 0.7));
      // Deja que se pinte el aviso: el dibujo ocupa el móvil un momento
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50)));
      setPortrait(await drawPortrait(photo));
    } catch (err) {
      console.warn('No se ha podido hacer el dibujo:', err);
      setError(
        err instanceof NoFaceError
          ? 'No encuentro una cara. Prueba de frente y con más luz.'
          : err instanceof SlowDownloadError
          ? 'La conexión va muy lenta y no se ha podido hacer el dibujo. Vuelve a intentarlo.'
          : 'No he podido hacer el dibujo. Comprueba la conexión o prueba con otra foto.'
      );
    } finally {
      isBusyRef.current = false;
      setIsDrawing(false);
    }
  };

  const openCamera = () => {
    prepare();
    setIsCameraOpen(true);
  };

  const accept = async () => {
    setError('');
    setIsSaving(true);
    try {
      await onDone(portrait!);
    } catch (err) {
      console.warn('No se ha podido guardar la cara:', err);
      setError('No se ha podido guardar. Comprueba la conexión y vuelve a intentarlo.');
      setIsSaving(false);
    }
  };

  const isBusy = isDrawing || isSaving;
  const hasFace = portrait !== null && !isDrawing;
  return (
    <main className="story-face">
      <h1>{hasFace ? '¡Mira qué cara!' : 'Ponle tu cara'}</h1>
      <div className="story-face-scene">
        <Scene avatar={avatar} portrait={portrait} />
        {isDrawing && shot && <img src={shot} alt="" />}
        {isDrawing && (
          <Loading>
            Dibujando tu cara…
            {isSlow && <small>La primera vez tarda más, porque hay que descargar unos 10 MB. No cierres el juego.</small>}
          </Loading>
        )}
      </div>
      {hasFace ? (
        <p>Tus amigos verán este dibujo. La foto no sale de tu móvil.</p>
      ) : (
        <p>Hazte un selfie y tu móvil lo convierte en un dibujo. Tus amigos verán el dibujo; la foto no sale de tu móvil.</p>
      )}
      {error && (
        <p role="alert" className="story-error">
          {error}
        </p>
      )}
      {hasFace && (
        <button type="button" className="story-button main" disabled={isBusy} onClick={accept}>
          {isSaving ? 'Guardando…' : 'Me gusta'}
        </button>
      )}
      <div className={hasFace ? 'story-row' : 'story-face-ways'}>
        <button type="button" className={`story-button ${hasFace ? '' : 'main'}`} disabled={isBusy} onClick={openCamera}>
          {hasFace ? 'Repetir el selfie' : 'Hacerme un selfie'}
        </button>
        <label className="story-button">
          Elegir una foto
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={isBusy}
            onClick={prepare}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void usePhoto(() => readPhoto(file));
            }}
          />
        </label>
      </div>
      <button type="button" className="story-link" disabled={isSaving} onClick={onSkip}>
        Ahora no
      </button>
      {isCameraOpen && (
        <SelfieCamera
          onPhoto={(photo) => {
            setIsCameraOpen(false);
            void usePhoto(async () => photo);
          }}
          onClose={() => setIsCameraOpen(false)}
          onUnavailable={() => {
            setIsCameraOpen(false);
            setError('No puedo usar la cámara. Da permiso en el navegador o elige una foto.');
          }}
        />
      )}
    </main>
  );
};
