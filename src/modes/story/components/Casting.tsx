import React, { useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { toAvatarId } from '../services/avatars';
import { assignRole, unlockCasting } from '../services/chapter';
import { faceOf } from '../services/roles';
import type { CastPlayer, Role, StoryCast } from '../services/roles';
import { Character } from './Character';

interface CastingProps {
  cast: StoryCast;
  onChange: () => Promise<void>;
  onBack: () => void;
}

const Free: React.FC = () => <span className="story-role-free">?</span>;

const KEY_ERRORS = {
  wrong: 'Esa no es la clave.',
  wait: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
};

/** La clave del reparto. Solo se pide la primera vez en cada móvil. */
export const CastingKey: React.FC<{ onUnlock: () => Promise<void>; onBack: () => void }> = ({ onUnlock, onBack }) => {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  const check = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecking(true);
    setError('');
    try {
      const result = await unlockCasting(key.trim());
      if (result === 'ok') await onUnlock();
      else {
        setError(KEY_ERRORS[result]);
        setKey('');
      }
    } catch (err) {
      console.warn('No se ha podido comprobar la clave del reparto:', err);
      setError('No se ha podido comprobar. Mira la conexión y vuelve a intentarlo.');
    }
    setIsChecking(false);
  };

  return (
    <main>
      <h1>El reparto</h1>
      <form onSubmit={check} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-bold">Escribe la clave para cambiarlo</span>
          <input
            className="story-input"
            value={key}
            maxLength={40}
            inputMode="numeric"
            autoComplete="off"
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="story-error">
            {error}
          </p>
        )}
        <button type="submit" className="story-button main" disabled={isChecking || key.trim() === ''}>
          {isChecking ? 'Comprobando…' : 'Entrar'}
        </button>
        <button type="button" className="story-button" onClick={onBack}>
          Volver
        </button>
      </form>
    </main>
  );
};

/** Con la clave: se toca un personaje y se elige quién lo hace, o nadie. El de quien dirige es fijo. */
export const Casting: React.FC<CastingProps> = ({ cast, onChange, onBack }) => {
  const { roles, players } = cast;
  const [picked, setPicked] = useState<Role | null>(null);
  useBackButton(picked !== null, () => setPicked(null));
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState('');
  const nameOf = (id: string | null) => roles.find(({ role }) => role === id)?.name;

  const assign = async (player: CastPlayer, role: string | null, done: string) => {
    setIsSaving(true);
    setStatus('');
    try {
      if (!(await assignRole(player.id, role))) throw new Error('No se ha cambiado');
      await onChange();
      setStatus(done);
    } catch (err) {
      console.warn('No se ha podido cambiar el reparto:', err);
      setStatus('No se ha podido cambiar. Comprueba la conexión y vuelve a intentarlo.');
    }
    setPicked(null);
    setIsSaving(false);
  };

  if (picked) {
    const current = players.find(({ role }) => role === picked.role);
    return (
      <main>
        <h1 className="story-casting-title">¿Quién hace de {picked.name}?</h1>
        {players.map((player) => {
          const isCurrent = player === current;
          return (
            <button
              key={player.id}
              type="button"
              className={`story-card story-role ${isCurrent ? 'is-picked' : ''}`}
              aria-pressed={isCurrent}
              disabled={isSaving || isCurrent}
              onClick={() => {
                const swapped = current && (player.role ? ` ${current.nickname} pasa a ser ${nameOf(player.role)}.` : ` ${current.nickname} se queda sin personaje.`);
                void assign(player, picked.role, `${player.nickname} hace de ${picked.name}.${swapped ?? ''}`);
              }}
            >
              <Character avatar={toAvatarId(player.avatar)} portrait={faceOf(cast, player)} bust />
              <span>
                <strong>{player.nickname}</strong>
                {isCurrent ? 'Lo hace ahora' : player.role ? `Ahora hace de ${nameOf(player.role)}` : 'Sin personaje'}
              </span>
            </button>
          );
        })}
        {players.length === 0 && <p>Todavía no ha entrado nadie más.</p>}
        {current && (
          <button
            type="button"
            className="story-button"
            disabled={isSaving}
            onClick={() => assign(current, null, `${current.nickname} se queda sin personaje.`)}
          >
            Dejar a {current.nickname} sin personaje
          </button>
        )}
        <button type="button" className="story-button main" disabled={isSaving} onClick={() => setPicked(null)}>
          Volver
        </button>
      </main>
    );
  }

  const uncast = players.filter(({ role }) => !role);
  return (
    <main>
      <h1>El reparto</h1>
      <p>Cada persona que entra recibe el primer personaje libre. Toca uno para cambiar quién lo hace.</p>
      {status && (
        <p role="status" className="story-role-status">
          {status}
        </p>
      )}
      {roles.map((role) => (
        <button key={role.role} type="button" className="story-card story-role" disabled={role.is_fixed} onClick={() => setPicked(role)}>
          {role.avatar ? <Character avatar={toAvatarId(role.avatar)} portrait={role.portrait} bust /> : <Free />}
          <span>
            <strong>{role.name}</strong>
            {role.nickname ? `${role.nickname}${role.is_me ? ' (tú)' : ''}` : 'Libre: sale el personaje inventado'}
          </span>
        </button>
      ))}
      {uncast.length > 0 && <p>Sin personaje: {uncast.map(({ nickname }) => nickname).join(', ')}</p>}
      <button type="button" className="story-button main" onClick={onBack}>
        Volver
      </button>
    </main>
  );
};
