import React, { useRef, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { NICKNAME_MAX, NICKNAME_MIN } from '../../../services/profile';
import type { Profile, ProfileDraft } from '../../../services/profile';
import { AVATARS, toAvatarId } from '../services/avatars';
import { POWERS } from '../services/powers';
import { NoFaceError, drawPortrait, readPhoto } from '../services/portrait';
import { Character } from './Character';
import { LeavePrompt } from './LeavePrompt';
import { Scene } from './Scene';
import { SelfieCamera } from './SelfieCamera';

interface CharacterEditorProps {
  profile: Profile | null;
  onSave: (draft: ProfileDraft) => Promise<unknown>;
  onCancel: () => void;
}

/** Nombre, avatar y cara. Sirve para crear el personaje y para cambiarlo. */
export const CharacterEditor: React.FC<CharacterEditorProps> = ({ profile, onSave, onCancel }) => {
  const [nickname, setNickname] = useState(profile?.nickname ?? '');
  const [avatar, setAvatar] = useState<string>(profile?.avatar ?? AVATARS[0].id);
  const [portrait, setPortrait] = useState(profile?.portrait ?? null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  useBackButton(isCameraOpen, () => setIsCameraOpen(false));
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [isLeaving, setIsLeaving] = useState(false);
  const hasChanges =
    nickname !== (profile?.nickname ?? '') || avatar !== (profile?.avatar ?? AVATARS[0].id) || portrait !== (profile?.portrait ?? null);
  const leave = () => (hasChanges ? setIsLeaving(true) : onCancel());
  useBackButton(true, () => !isSaving && leave());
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

  const trimmed = nickname.trim();
  const handleSave = async () => {
    if (trimmed.length < NICKNAME_MIN) {
      setError(`Escribe un nombre de al menos ${NICKNAME_MIN} letras.`);
      return;
    }
    setError('');
    setIsSaving(true);
    try {
      await onSave({ nickname: trimmed, avatar, portrait });
    } catch (err) {
      console.warn('No se ha podido guardar el personaje:', err);
      setError('No se ha podido guardar. Comprueba la conexión y vuelve a intentarlo.');
      setIsSaving(false);
    }
  };

  return (
    <main>
      <h1>{profile ? 'Cambiar mi personaje' : 'Crea tu personaje'}</h1>
      <Scene avatar={avatar} portrait={portrait} />

      <label className="flex flex-col gap-1">
        <span className="font-bold">Tu nombre</span>
        <input
          className="story-input"
          value={nickname}
          maxLength={NICKNAME_MAX}
          autoComplete="nickname"
          placeholder="Como te conocen todos"
          onChange={(event) => setNickname(event.target.value)}
        />
      </label>

      <section className="flex flex-col gap-2">
        <h2>Tu disfraz</h2>
        <div className="story-avatars">
          {AVATARS.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={avatar === id} aria-label={name} onClick={() => setAvatar(id)}>
              <Character avatar={id} portrait={null} />
              {name}
            </button>
          ))}
        </div>
        <div className="story-power">
          Sus poderes:
          {POWERS[toAvatarId(avatar)].map(({ text }) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2>Tu cara (si quieres)</h2>
        <p>
          Tu móvil convierte la foto en dibujo. La foto no se envía a ningún sitio. La primera vez descarga unos 10 MB.
        </p>
        <div className="story-row">
          <button type="button" className="story-button" disabled={isDrawing} onClick={() => setIsCameraOpen(true)}>
            Hacerme un selfie
          </button>
          <label className="story-button">
            Elegir una foto
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={isDrawing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void usePhoto(() => readPhoto(file));
              }}
            />
          </label>
        </div>
        {isDrawing && <p role="status">Dibujando tu cara…</p>}
        {portrait && !isDrawing && (
          <button type="button" className="story-link" onClick={() => setPortrait(null)}>
            Quitar mi cara
          </button>
        )}
      </section>

      {error && (
        <p role="alert" className="story-error">
          {error}
        </p>
      )}
      <button type="button" className="story-button main" disabled={isSaving || isDrawing} onClick={handleSave}>
        {isSaving ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="story-link" disabled={isSaving} onClick={leave}>
        Volver
      </button>

      {isLeaving && (
        <LeavePrompt
          title="¿Salir sin guardar?"
          text="Perderás los cambios de tu personaje."
          stay="Quedarme"
          leave="Salir sin guardar"
          onStay={() => setIsLeaving(false)}
          onLeave={onCancel}
        />
      )}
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
