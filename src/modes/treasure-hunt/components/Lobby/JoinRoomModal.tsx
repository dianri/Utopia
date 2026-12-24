import React, { useState, useEffect, useRef } from 'react';
import type { PlayerRole } from '../../../../types/game';
import { supabase, ensureAnonymousAuth } from '../../../../lib/supabase';
import { soundEffects } from '../../../../services/soundEffects';
import { LogIn, RefreshCw, Lock, ShieldAlert } from 'lucide-react';
import { ROLE_OPTIONS, RoleSelectorGrid } from './RoleSelectionModal';
import { getRememberedNickname } from '../../services/playerSession';

interface JoinRoomModalProps {
  initialCode?: string;
  /** Se ha abierto con un enlace compartido: basta con escribir el nombre. */
  isInvite?: boolean;
  targetPrivateGame?: { id: string; code: string; name?: string } | null;
  onConfirm: (config: { code: string; nickname: string; role: PlayerRole }) => void;
  onCancel: () => void;
}

export const JoinRoomModal: React.FC<JoinRoomModalProps> = ({
  initialCode = '',
  isInvite = false,
  targetPrivateGame = null,
  onConfirm,
  onCancel,
}) => {
  const [code, setCode] = useState<string>(initialCode.toUpperCase());
  const [nickname, setNickname] = useState<string>(getRememberedNickname);
  // Con enlace la clase se reparte al azar y se puede cambiar
  const [role, setRole] = useState<PlayerRole>(() =>
    isInvite ? ROLE_OPTIONS[Math.floor(Math.random() * ROLE_OPTIONS.length)].id : 'medic'
  );
  const [showRoles, setShowRoles] = useState<boolean>(!isInvite);
  const [invite, setInvite] = useState<{ name?: string; nicknames: string[] } | null>(null);
  const [inviteFailed, setInviteFailed] = useState<boolean>(false);
  const isSimple = isInvite && !inviteFailed;
  const [isExistingMember, setIsExistingMember] = useState<boolean>(false);
  const [existingNickname, setExistingNickname] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState<boolean>(false);
  const playerNameInputRef = useRef<HTMLInputElement>(null);
  const roomCodeInputRef = useRef<HTMLInputElement>(null);

  const isPlayerNameValid = isExistingMember || nickname.trim().length > 0;
  const chosenRole = ROLE_OPTIONS.find((r) => r.id === role) ?? ROLE_OPTIONS[0];
  const isRoomCodeValid = code.trim().length > 0;

  useEffect(() => {
    if (initialCode) {
      setCode(initialCode.toUpperCase());
      setAccessError(null);
    }
  }, [initialCode]);

  // Con enlace: enseñar de qué sala se trata y quién está dentro, o avisar si ya no existe
  useEffect(() => {
    if (!isInvite || !initialCode) return;
    let isMounted = true;
    (async () => {
      await ensureAnonymousAuth();
      const { data, error } = await (supabase.rpc as any)('find_game_by_code', { p_code: initialCode }).maybeSingle();
      if (!isMounted || error) return;
      if (!data || data.ended_at || !['lobby', 'playing'].includes(data.status)) {
        setInviteFailed(true);
        setShowRoles(true);
        setCode('');
        setAccessError('Esta partida ya ha terminado o no existe. Pide a tu amigo el enlace de la nueva.');
        return;
      }
      setInvite({ name: data.name ?? undefined, nicknames: data.nicknames ?? [] });
    })();
    return () => {
      isMounted = false;
    };
  }, [isInvite, initialCode]);

  // Comprobar si el usuario actual ya pertenece a esta sala para facilitar reconexión
  useEffect(() => {
    const cleanCode = code.trim().toUpperCase();
    if (cleanCode.length === 6) {
      let isMounted = true;
      ensureAnonymousAuth().then(async (uid) => {
        try {
          const { data: g } = await (supabase.from('games') as any)
            .select('id')
            .eq('code', cleanCode)
            .in('status', ['lobby', 'playing'])
            .is('ended_at', null)
            .maybeSingle();

          if (g && isMounted) {
            const { data: p } = await (supabase.from('players') as any)
              .select('nickname, role')
              .eq('game_id', g.id)
              .eq('user_id', uid)
              .maybeSingle();

            if (p && isMounted) {
              setIsExistingMember(true);
              setExistingNickname(p.nickname);
              if (p.role) setRole(p.role as PlayerRole);
              if (!nickname) setNickname(p.nickname);
              return;
            }
          }
        } catch (err) {
          console.warn('Error al verificar membresía existente:', err);
        }
        if (isMounted) {
          setIsExistingMember(false);
          setExistingNickname(null);
        }
      });

      return () => {
        isMounted = false;
      };
    } else {
      setIsExistingMember(false);
      setExistingNickname(null);
    }
  }, [code]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);

    if (!isRoomCodeValid) {
      roomCodeInputRef.current?.focus();
      return;
    }

    if (!isPlayerNameValid) {
      playerNameInputRef.current?.focus();
      return;
    }

    if (code.trim().length < 6) {
      setAccessError('El código de sala debe tener exactamente 6 caracteres.');
      roomCodeInputRef.current?.focus();
      return;
    }

    // Validación estricta de código para operaciones privadas
    if (targetPrivateGame && code.trim().toUpperCase() !== targetPrivateGame.code.toUpperCase()) {
      setAccessError('Código de acceso incorrecto. Verifica la clave con el anfitrión.');
      try {
        soundEffects.playAlarm();
      } catch (err) {
        console.warn('No se pudo reproducir alarma:', err);
      }
      return;
    }

    setAccessError(null);
    const finalNick = nickname.trim() || existingNickname || 'Cazador';

    onConfirm({
      code: code.trim().toUpperCase(),
      nickname: finalNick,
      role,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-hud-dark border border-hud-border/80 w-full max-w-lg rounded-2xl shadow-2xl p-5 sm:p-6 flex flex-col gap-5 my-auto">
        <div className="flex items-center justify-between border-b border-hud-border pb-3">
          <div className="flex items-center gap-2">
            {isExistingMember ? (
              <span className="text-xl">🔄</span>
            ) : targetPrivateGame ? (
              <Lock className="w-5 h-5 text-amber-400" />
            ) : (
              <span className="text-xl">🎯</span>
            )}
            <h2 className="text-lg font-mono font-black text-white uppercase tracking-wider">
              {isExistingMember
                ? 'Reconectar a Operación'
                : targetPrivateGame
                ? 'Acceso Restringido: Desbloquear Sala'
                : isSimple
                ? 'Te han invitado a jugar'
                : 'Unirse a Operación'}
            </h2>
          </div>
          <button
            onClick={onCancel}
            className="text-hud-muted hover:text-white font-mono text-sm"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {/* AVISO DE SALA PRIVADA */}
          {targetPrivateGame && !isExistingMember && (
            <div className="bg-amber-500/10 border border-amber-500/40 p-3 rounded-xl flex items-center gap-2.5 text-xs font-mono text-amber-300">
              <Lock className="w-4 h-4 text-amber-400 flex-shrink-0" />
              <div className="flex flex-col">
                <span className="font-bold text-white uppercase tracking-wider">
                  {targetPrivateGame.name || 'Operación Privada'}
                </span>
                <span className="text-[11px] text-amber-200/80">
                  Introduce el código de 6 letras para desbloquear el acceso a esta operación táctica.
                </span>
              </div>
            </div>
          )}

          {/* MENSAJE DE ERROR DE ACCESO / CÓDIGO INCORRECTO */}
          {accessError && (
            <div className="bg-red-500/15 border border-red-500/60 p-3 rounded-xl flex items-center gap-2.5 text-xs font-mono text-red-300">
              <ShieldAlert className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span className="font-semibold">{accessError}</span>
            </div>
          )}

          {/* AVISO DE JUGADOR REGISTRADO PREVIAMENTE */}
          {isExistingMember && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 p-3 rounded-xl flex items-center justify-between text-xs font-mono text-emerald-300">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>
                  Registro encontrado como: <strong className="text-white">{existingNickname}</strong>
                </span>
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider bg-emerald-500/20 px-2 py-0.5 rounded text-emerald-200">
                Reconexión Activa
              </span>
            </div>
          )}

          {isSimple && invite && (
            <p className="text-sm text-slate-300">
              Sala <strong className="text-white">{invite.name || initialCode}</strong>
              {invite.nicknames.length > 0 && <>. Ya están dentro: {invite.nicknames.join(', ')}</>}
            </p>
          )}

          {/* CÓDIGO DE SALA Y APODO */}
          <div className={`grid grid-cols-1 gap-3 ${isSimple ? '' : 'sm:grid-cols-2'}`}>
            <div className={isSimple ? 'hidden' : 'flex flex-col gap-1.5'}>
              <label className="text-xs font-semibold text-slate-300">
                {targetPrivateGame ? 'CLAVE DE ACCESO' : 'CÓDIGO DE SALA'} <span className="text-red-400">*</span>
              </label>
              <input
                ref={roomCodeInputRef}
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (accessError) setAccessError(null);
                }}
                maxLength={6}
                placeholder="ABCDEF"
                className={`w-full rounded-lg border px-3.5 py-2.5 text-base font-mono font-black tracking-widest text-center uppercase transition-all outline-none ${
                  hasAttemptedSubmit && !isRoomCodeValid
                    ? 'border-red-500 bg-red-950/25 text-red-200 placeholder-red-400/50 shadow-[0_0_12px_rgba(239,68,68,0.35)] focus:border-red-400 focus:ring-red-500/50'
                    : 'border-slate-700 bg-slate-900/80 text-hud-cyan placeholder-slate-500 focus:border-cyan-400'
                }`}
              />
              {hasAttemptedSubmit && !isRoomCodeValid && (
                <span className="flex items-center gap-1 text-[11px] font-medium text-red-400 animate-fadeIn">
                  ⚠️ El código de sala es obligatorio para unirte a la operación.
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">
                {isExistingMember ? 'APODO REGISTRADO' : 'NOMBRE DE AGENTE'}{' '}
                {!isExistingMember && <span className="text-red-400">*</span>}
              </label>
              <input
                ref={playerNameInputRef}
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={16}
                placeholder="Ej. Sombra_01"
                className={`w-full rounded-lg border px-3.5 py-2.5 text-sm transition-all outline-none ${
                  hasAttemptedSubmit && !isPlayerNameValid
                    ? 'border-red-500 bg-red-950/25 text-red-200 placeholder-red-400/50 shadow-[0_0_12px_rgba(239,68,68,0.35)] focus:border-red-400 focus:ring-red-500/50'
                    : 'border-slate-700 bg-slate-900/80 text-slate-100 placeholder-slate-500 focus:border-cyan-400'
                }`}
              />
              {hasAttemptedSubmit && !isPlayerNameValid && (
                <span className="flex items-center gap-1 text-[11px] font-medium text-red-400 animate-fadeIn">
                  ⚠️ El nombre de agente es obligatorio para desplegarte en la zona.
                </span>
              )}
            </div>
          </div>

          {/* ELECCIÓN DE CLASE */}
          {!showRoles ? (
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-hud-border bg-hud-panel/60">
              <div className="flex items-center gap-3 min-w-0">
                <img src={chosenRole.imageSrc} alt="" className="w-12 h-12 object-contain shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="text-sm font-bold text-white">Jugarás como {chosenRole.label}</span>
                  <span className="text-xs text-slate-300">{chosenRole.desc}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRoles(true)}
                className="shrink-0 px-3 py-2.5 rounded-lg border border-hud-cyan/60 text-xs font-bold text-hud-cyan"
              >
                Cambiar
              </button>
            </div>
          ) : (
          <div>
            <label className="block text-xs font-mono text-hud-muted mb-2">
              {isExistingMember ? 'Clase Asignada (Confirmar)' : 'Selecciona tu Clase de Combate'}
            </label>
            <RoleSelectorGrid selectedRole={role} onSelectRole={setRole} />
          </div>
          )}

          {/* BOTÓN ENTRAR */}
          <button
            type="submit"
            className={`w-full mt-2 py-3 rounded-xl text-black font-mono font-black text-sm uppercase tracking-wider shadow-lg hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2 ${
              targetPrivateGame && !isExistingMember
                ? 'bg-gradient-to-r from-amber-500 to-orange-400 shadow-amber-500/30'
                : 'bg-gradient-to-r from-emerald-500 to-teal-400 shadow-emerald-500/30'
            }`}
          >
            {isExistingMember ? (
              <RefreshCw className="w-4 h-4 animate-spin-slow" />
            ) : targetPrivateGame ? (
              <Lock className="w-4 h-4" />
            ) : (
              <LogIn className="w-4 h-4" />
            )}
            <span>
              {isExistingMember
                ? 'Reconectar a la Misión'
                : targetPrivateGame
                ? 'Desbloquear y Unirse'
                : isSimple
                ? 'Entrar en la partida'
                : 'Unirse a la Partida'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
