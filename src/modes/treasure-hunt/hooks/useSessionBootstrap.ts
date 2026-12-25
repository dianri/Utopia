import { useEffect, useCallback } from 'react';
import { supabase, ensureAnonymousAuth } from '../../../lib/supabase';
import { soundEffects } from '../../../services/soundEffects';
import { clearPlayerSessionSnapshot } from '../services/playerSession';
import type { GameState } from './useGameState';

/** Arranque: sesión anónima, partida en curso, enlace `?room=` y cancelación remota. */
export function useSessionBootstrap({
  setCurrentUserId, setSavedActiveRoomCode, handleJoinRoomRef, setJoinModalInitialCode,
  setShowJoinModal, setCancelledAlertMessage, setRoom, setMyPlayer, setPlayers,
  setCrates, setIsInviteLink,
}: GameState) {
  // 1. INICIALIZAR SESIÓN ANÓNIMA, VERIFICAR SESIÓN ACTIVA Y DETECTAR URL PARAM ?room=CODE
  useEffect(() => {
    // Limpieza oportunista de partidas inactivas en segundo plano al cargar el lobby principal
    const runStaleCleanup = async () => {
      const { error } = await (supabase.rpc as any)('cleanup_stale_games');
      if (error) {
        console.warn('No se pudo ejecutar cleanup_stale_games:', error);
      }
    };
    runStaleCleanup();

    ensureAnonymousAuth().then(async (uid) => {
      setCurrentUserId(uid);

      // Comprobar si existe una sala activa guardada en localStorage
      const activeCode = localStorage.getItem('utopia_active_room');
      if (activeCode) {
        try {
          const { data: activeGame } = await (supabase
            .from('games') as any)
            .select('id, code, status, ended_at')
            .eq('code', activeCode.toUpperCase())
            .in('status', ['lobby', 'playing'])
            .is('ended_at', null)
            .maybeSingle();

          if (activeGame && !activeGame.ended_at && (activeGame.status === 'playing' || activeGame.status === 'lobby')) {
            const { data: existingPlayer } = await (supabase
              .from('players') as any)
              .select('id')
              .eq('game_id', activeGame.id)
              .eq('user_id', uid)
              .maybeSingle();

            if (existingPlayer) {
              setSavedActiveRoomCode(activeGame.code);
            } else {
              localStorage.removeItem('utopia_active_room');
              if (activeGame.id) clearPlayerSessionSnapshot(activeGame.id);
              setSavedActiveRoomCode(null);
            }
          } else {
            localStorage.removeItem('utopia_active_room');
            setSavedActiveRoomCode(null);
          }
        } catch (err) {
          console.warn('Error al verificar sesión activa previa:', err);
        }
      }

      // Comprobar parámetro ?room=CODE en la URL
      const params = new URLSearchParams(window.location.search);
      const roomCodeParam = params.get('room');
      if (roomCodeParam) {
        const codeUpper = roomCodeParam.toUpperCase();
        try {
          const { data: urlGame } = await (supabase
            .from('games') as any)
            .select('id, code, status, ended_at')
            .eq('code', codeUpper)
            .in('status', ['lobby', 'playing'])
            .is('ended_at', null)
            .maybeSingle();

          if (urlGame && !urlGame.ended_at && (urlGame.status === 'playing' || urlGame.status === 'lobby')) {
            const { data: existingPlayer } = await (supabase
              .from('players') as any)
              .select('id')
              .eq('game_id', urlGame.id)
              .eq('user_id', uid)
              .maybeSingle();

            if (existingPlayer && handleJoinRoomRef.current) {
              // Reconexión automática directa si ya es participante registrado
              handleJoinRoomRef.current({ code: codeUpper });
              return;
            }
          } else {
            // La partida ya concluyó o no existe, limpiar parámetro de URL
            window.history.replaceState(window.history.state, '', window.location.pathname);
          }
        } catch {
          // continuar a abrir el modal
        }
        setIsInviteLink(true);
        setJoinModalInitialCode(codeUpper);
        setShowJoinModal(true);
      }
    });
  }, []);

  // Reacción ante cancelación remota de la partida por el anfitrión
  const handleRemoteGameCancelled = useCallback((reason: string = 'Misión abortada por el anfitrión') => {
    soundEffects.playAlarm();
    setCancelledAlertMessage(reason);
    soundEffects.stopAll();
    localStorage.removeItem('utopia_active_room');
    setSavedActiveRoomCode(null);

    setTimeout(() => {
      setRoom(null);
      setMyPlayer(null);
      setPlayers([]);
      setCrates([]);
      setCancelledAlertMessage(null);
    }, 2000);
  }, []);

  return {
    handleRemoteGameCancelled,
  };
}

export type SessionBootstrapApi = ReturnType<typeof useSessionBootstrap>;
