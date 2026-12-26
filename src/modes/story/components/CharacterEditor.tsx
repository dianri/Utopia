import React, { useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { NICKNAME_MAX, NICKNAME_MIN } from '../../../services/profile';
import type { Profile, ProfileDraft } from '../../../services/profile';
import { AVATARS, toAvatarId } from '../services/avatars';
import { POWERS } from '../services/powers';
import { Character } from './Character';
import { FaceStep } from './FaceStep';
import { LeavePrompt } from './LeavePrompt';
import { Scene } from './Scene';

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
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [isLeaving, setIsLeaving] = useState(false);
  const hasChanges =
    nickname !== (profile?.nickname ?? '') || avatar !== (profile?.avatar ?? AVATARS[0].id) || portrait !== (profile?.portrait ?? null);
  const leave = () => (hasChanges ? setIsLeaving(true) : onCancel());
  useBackButton(true, () => !isSaving && leave());
  /** Al crear el personaje, la cara va primero. */
  const [isOnFace, setIsOnFace] = useState(!profile);
  useBackButton(isOnFace && profile !== null, () => setIsOnFace(false));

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

  if (isOnFace) {
    return (
      <FaceStep
        avatar={avatar}
        portrait={portrait}
        onDone={(drawn) => {
          setPortrait(drawn);
          setIsOnFace(false);
        }}
        onSkip={() => setIsOnFace(false)}
      />
    );
  }

  return (
    <main>
      <h1>{profile ? 'Cambiar mi personaje' : 'Crea tu personaje'}</h1>
      <Scene avatar={avatar} portrait={portrait} />
      <button type="button" className={`story-button ${portrait ? '' : 'main'}`} onClick={() => setIsOnFace(true)}>
        {portrait ? 'Cambiar mi cara' : 'Ponle tu cara'}
      </button>
      {portrait && (
        <>
          <p>Tus amigos ven este dibujo.</p>
          <button type="button" className="story-link" onClick={() => setPortrait(null)}>
            Quitar mi cara
          </button>
        </>
      )}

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

      {error && (
        <p role="alert" className="story-error">
          {error}
        </p>
      )}
      <button type="button" className="story-button main" disabled={isSaving} onClick={handleSave}>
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
    </main>
  );
};
