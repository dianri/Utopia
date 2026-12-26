import React, { useState } from 'react';
import { swapRoles } from '../services/chapter';
import { toAvatarId } from '../services/avatars';
import type { Role } from '../services/roles';
import { Character } from './Character';

interface CastingProps {
  roles: Role[];
  onChange: () => Promise<void>;
  onBack: () => void;
}

/** Para quien dirige: se tocan dos personajes y se cambian de manos. El primero, el suyo, es fijo. */
export const Casting: React.FC<CastingProps> = ({ roles, onChange, onBack }) => {
  const [picked, setPicked] = useState<Role | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState('');

  const pick = async (role: Role) => {
    setStatus('');
    if (!picked) return setPicked(role);
    setPicked(null);
    if (picked.role === role.role || (!picked.nickname && !role.nickname)) return;
    setIsSaving(true);
    try {
      if (!(await swapRoles(picked.role, role.role))) throw new Error('No se ha cambiado');
      await onChange();
      setStatus('Cambiado.');
    } catch (err) {
      console.warn('No se ha podido cambiar el reparto:', err);
      setStatus('No se ha podido cambiar. Comprueba la conexión y vuelve a intentarlo.');
    }
    setIsSaving(false);
  };

  return (
    <main>
      <h1>El reparto</h1>
      <p>Cada persona que entra recibe el primer personaje libre. Toca dos para cambiarlos.</p>
      {roles.map((role) => (
        <button
          key={role.role}
          type="button"
          className={`story-card story-role ${picked?.role === role.role ? 'is-picked' : ''}`}
          aria-pressed={picked?.role === role.role}
          disabled={isSaving || role.is_me}
          onClick={() => pick(role)}
        >
          {role.avatar ? <Character avatar={toAvatarId(role.avatar)} portrait={null} bust /> : <span className="story-role-free">?</span>}
          <span>
            <strong>{role.name}</strong>
            {role.nickname ? `${role.nickname}${role.is_me ? ' (tú)' : ''}` : 'Libre'}
          </span>
        </button>
      ))}
      <p role="status" className="story-role-status">
        {picked ? `Elige con quién se cambia ${picked.name}` : status}
      </p>
      <button type="button" className="story-button main" onClick={onBack}>
        Volver
      </button>
    </main>
  );
};
