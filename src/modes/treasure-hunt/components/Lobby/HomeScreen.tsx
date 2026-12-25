import React from 'react';
import { Play, Users } from 'lucide-react';
import { soundEffects } from '../../../../services/soundEffects';
import { GameExplorer } from './GameExplorer';
import { VersionBadge } from '../../../../components/VersionBadge';
import type { ActiveGameItem } from './GameExplorer';
import type { Game } from '../../hooks/useGame';

interface HomeScreenProps {
  game: Game;
  onExit?: () => void;
}

/** Pantalla de inicio. Aquí no se importa nada que use MapLibre (ver LazyMap). */
export const HomeScreen: React.FC<HomeScreenProps> = ({ game, onExit }) => {
  const {
    setShowLeaderboard, savedActiveRoomCode, handleJoinRoom, setSavedActiveRoomCode,
    setShowCreateModal, setTargetPrivateGame, setJoinModalInitialCode, setShowJoinModal,
    setShowHowToPlay,
  } = game;

  return (
    <div className="w-full h-full flex flex-col justify-between p-4 sm:p-8 relative overflow-y-auto bg-gradient-to-b from-[#080c10] via-[#0d1520] to-[#080c10]">
      {/* LÍNEAS TÁCTICAS HUD */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#00f0ff08_1px,transparent_1px),linear-gradient(to_bottom,#00f0ff08_1px,transparent_1px)] bg-[size:3rem_3rem] pointer-events-none" />

      {/* CABECERA */}
      <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-hud-border/40">
        <div className="flex items-center gap-2">
          <img src="/assets/icons/app/app-logo.png" alt="Utopia Logo" className="w-8 h-8 object-contain" />
          <div className="flex flex-col items-start gap-1">
            <span className="text-xs font-mono font-black text-hud-cyan tracking-widest uppercase">
              UTOPIA // PROTOCOLO DE CAZA
            </span>
            <VersionBadge />
          </div>
        </div>

        <button
          onClick={() => {
            soundEffects.initOnUserInteraction();
            setShowLeaderboard(true);
          }}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-hud-panel border border-hud-border text-xs font-mono text-hud-muted hover:text-hud-cyan hover:border-hud-cyan transition-all"
        >
          <img src="/assets/icons/hud/hud-trophy.png" alt="Trofeo" className="w-4 h-4 object-contain" />
          <span>Salón de la Fama</span>
        </button>
      </div>

      {/* CONTENEDOR CENTRAL */}
      <div className="relative z-10 max-w-2xl mx-auto w-full flex flex-col items-center gap-6 my-auto py-6">
        {/* HERO PRINCIPAL */}
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-hud-cyan/10 border-2 border-hud-cyan/60 flex items-center justify-center p-2 shadow-2xl shadow-hud-cyan/20 animate-pulse">
            <img src="/assets/icons/app/app-hero.png" alt="Utopia Hero" className="w-16 h-16 sm:w-20 sm:h-20 object-contain drop-shadow" />
          </div>

          <h1 className="text-2xl sm:text-4xl font-mono font-black tracking-wider uppercase text-white drop-shadow">
            Las Meriendas <br />
            <span className="bg-gradient-to-r from-hud-cyan via-teal-300 to-emerald-400 bg-clip-text text-transparent">
              Monster Hunt
            </span>
          </h1>

          <p className="text-xs sm:text-sm font-mono text-slate-300 max-w-md">
            Juego cooperativo táctico en tiempo real. Explora el mapa con GPS o Tap-to-Move, saquea airdrops con tu escuadra y asegura el cofre antes de que el Monstruo os devore.
          </p>

          {/* BOTÓN DESTACADO: REANUDAR MISIÓN EN CURSO */}
          {savedActiveRoomCode && (
            <div className="w-full max-w-sm p-3.5 bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-amber-500/15 border-2 border-amber-500/80 rounded-2xl shadow-xl shadow-amber-500/10 flex flex-col gap-2 animate-pulse mt-1">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-amber-400 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  MISIÓN EN CURSO
                </span>
                <span className="text-white font-mono font-bold tracking-widest bg-hud-dark px-2.5 py-0.5 rounded border border-amber-500/50">
                  {savedActiveRoomCode}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    soundEffects.initOnUserInteraction();
                    handleJoinRoom({ code: savedActiveRoomCode });
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-mono font-black text-xs uppercase tracking-wider shadow-md hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Reanudar Misión en Curso</span>
                </button>
                <button
                  onClick={() => {
                    localStorage.removeItem('utopia_active_room');
                    setSavedActiveRoomCode(null);
                  }}
                  className="px-3 py-2.5 rounded-xl bg-hud-dark border border-hud-border text-hud-muted hover:text-white font-mono text-xs hover:border-red-500/50"
                  title="Descartar sesión previa"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* ACCIONES RÁPIDAS DE LOBBY */}
          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm mt-1">
            <button
              onClick={() => {
                soundEffects.initOnUserInteraction();
                setShowCreateModal(true);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-hud-cyan to-teal-400 text-black font-mono font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-hud-cyan/30 hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Crear Partida</span>
            </button>

            <button
              onClick={() => {
                soundEffects.initOnUserInteraction();
                setTargetPrivateGame(null);
                setJoinModalInitialCode('');
                setShowJoinModal(true);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-hud-panel border-2 border-hud-cyan/60 hover:border-hud-cyan text-hud-cyan font-mono font-black text-xs sm:text-sm uppercase tracking-wider shadow-md hover:bg-hud-cyan/10 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4" />
              <span>Unirse con Código</span>
            </button>
          </div>

          <button
            onClick={() => setShowHowToPlay(true)}
            className="py-2 px-3 text-xs font-mono text-slate-300 underline underline-offset-4 hover:text-hud-cyan"
          >
            Cómo se juega
          </button>
          {onExit && (
            <button
              onClick={onExit}
              className="py-2 px-3 text-xs font-mono text-slate-300 underline underline-offset-4 hover:text-hud-cyan"
            >
              Cambiar de modo
            </button>
          )}
        </div>

        {/* SEPARADOR TÁCTICO */}
        <div className="w-full flex items-center gap-3">
          <div className="flex-1 h-px bg-hud-border/60" />
          <span className="text-[10px] font-mono text-hud-muted uppercase tracking-widest">
            RADAR DE OPERACIONES TÁCTICAS
          </span>
          <div className="flex-1 h-px bg-hud-border/60" />
        </div>

        {/* EXPLORADOR DE OPERACIONES TÁCTICAS (PÚBLICAS Y PRIVADAS) */}
        <GameExplorer
          onJoinGame={(code: string, isPrivate?: boolean, targetGame?: ActiveGameItem) => {
            soundEffects.initOnUserInteraction();
            if (isPrivate && targetGame) {
              setTargetPrivateGame({ id: targetGame.id, code: targetGame.code, name: targetGame.name });
              setJoinModalInitialCode('');
            } else {
              setTargetPrivateGame(null);
              setJoinModalInitialCode(code);
            }
            setShowJoinModal(true);
          }}
          onCreateGame={() => {
            soundEffects.initOnUserInteraction();
            setShowCreateModal(true);
          }}
        />
      </div>

      {/* PIE DE PÁGINA */}
      <div className="relative z-10 text-center text-[10px] font-mono text-hud-muted pt-4 border-t border-hud-border/40">
        Desarrollado para Utopia • Supabase Realtime • MapLibre OpenFreeMap • Web Audio API
      </div>
    </div>
  );
};
