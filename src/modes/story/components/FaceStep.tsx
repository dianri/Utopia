import React, { useRef, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { NoFaceError, drawPortrait, readPhoto } from '../services/portrait';
import { Scene } from './Scene';
import { SelfieCamera } from './SelfieCamera';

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

  const usePhoto = async (getPhoto: () => Promise<HTMLCanvasElement>) => {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    setError('');
    setIsDrawing(true);
    try {
      const photo = await getPhoto();
      // Deja que se pinte el aviso: el dibujo ocupa el móvil un momento
      await new Promise((resolve) => setTimeout(resolve, 50));
      setPortrait(await drawPortrait(photo));
    } catch (err) {
      console.warn('No se ha podido hacer el dibujo:', err);
      setError(
        err instanceof NoFaceError
          ? 'No encuentro una cara. Prueba de frente y con más luz.'
          : 'No he podido hacer el dibujo. Comprueba la conexión o prueba con otra foto.'
      );
    } finally {
      isBusyRef.current = false;
      setIsDrawing(false);
    }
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
      <Scene avatar={avatar} portrait={portrait} />
      {isDrawing ? (
        <p role="status">Dibujando tu cara… La primera vez tarda un poco más.</p>
      ) : hasFace ? (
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
        <button type="button" className={`story-button ${hasFace ? '' : 'main'}`} disabled={isBusy} onClick={() => setIsCameraOpen(true)}>
          {hasFace ? 'Repetir el selfie' : 'Hacerme un selfie'}
        </button>
        <label className="story-button">
          Elegir una foto
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={isBusy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void usePhoto(() => readPhoto(file));
            }}
          />
        </label>
      </div>
      <button type="button" className="story-link" disabled={isBusy} onClick={onSkip}>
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
