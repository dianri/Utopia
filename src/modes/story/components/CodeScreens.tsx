import React, { useState } from 'react';
import type { ClaimResult, Profile } from '../../../services/profile';

/** Enseña el código personal. Recién creado el personaje, y después desde el inicio. */
export const MyCode: React.FC<{ profile: Profile; onRenew: () => Promise<void>; onBack: () => void }> = ({
  profile, onRenew, onBack,
}) => {
  const [message, setMessage] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);
  const [isRenewing, setIsRenewing] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(profile.code);
      setMessage('Copiado.');
    } catch {
      setMessage('No se ha podido copiar. Apúntalo a mano.');
    }
  };

  const renew = async () => {
    setIsRenewing(true);
    setMessage('');
    try {
      await onRenew();
      setMessage('Este es tu código nuevo. El anterior ya no vale.');
    } catch (err) {
      console.warn('No se ha podido cambiar el código:', err);
      setMessage('No se ha podido cambiar. Comprueba la conexión y vuelve a intentarlo.');
    }
    setIsRenewing(false);
    setIsConfirming(false);
  };

  return (
    <main>
      <h1>Tu código</h1>
      <p>Apúntalo. Si cambias de móvil o pierdes este, escríbelo en el nuevo y recuperas tu personaje.</p>
      <p className="story-code">{profile.code}</p>
      <button type="button" className="story-button" onClick={copy}>
        Copiar el código
      </button>
      <p role="status">{message}</p>
      <p>No se lo des a nadie: quien lo tenga puede entrar como tú.</p>
      <button type="button" className="story-button main" onClick={onBack}>
        Listo
      </button>
      {isConfirming ? (
        <div className="flex flex-col gap-2">
          <p>El código de ahora dejará de valer. ¿Lo cambias?</p>
          <div className="story-row">
            <button type="button" className="story-button" onClick={() => setIsConfirming(false)}>
              No
            </button>
            <button type="button" className="story-button" disabled={isRenewing} onClick={renew}>
              Sí, cambiarlo
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="story-link" onClick={() => setIsConfirming(true)}>
          Cambiar el código por otro
        </button>
      )}
    </main>
  );
};

const CLAIM_ERRORS = {
  wrong: 'Ese código no existe. Revisa que esté bien escrito.',
  wait: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
};

/** Escribir el código en un móvil nuevo. */
export const EnterCode: React.FC<{
  onClaim: (code: string) => Promise<ClaimResult['status']>;
  onBack: () => void;
}> = ({ onClaim, onBack }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setIsChecking(true);
    try {
      const status = await onClaim(code);
      if (status === 'ok') return;
      setError(CLAIM_ERRORS[status]);
    } catch (err) {
      console.warn('No se ha podido comprobar el código:', err);
      setError('No se ha podido comprobar. Mira la conexión y vuelve a intentarlo.');
    }
    setIsChecking(false);
  };

  return (
    <main>
      <h1>Ya tengo un código</h1>
      <p>Tu personaje pasará a este móvil y se cerrará en el otro.</p>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Tu código</span>
          <input
            className="story-input"
            value={code}
            maxLength={40}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="PALABRA-PALABRA-1234"
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="story-error">
            {error}
          </p>
        )}
        <button type="submit" className="story-button main" disabled={isChecking || !code.trim()}>
          {isChecking ? 'Comprobando…' : 'Entrar'}
        </button>
      </form>
      <button type="button" className="story-link" onClick={onBack}>
        Volver
      </button>
    </main>
  );
};
