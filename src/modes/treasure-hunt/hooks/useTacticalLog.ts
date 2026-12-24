import { useCallback } from 'react';
import type { TacticalLogMessage } from '../../../types/game';
import type { GameState } from './useGameState';

/** Registro de mensajes tácticos en pantalla. */
export function useTacticalLog({
  setCombatLogs,
}: GameState) {
  // Logging táctico con descarte de duplicados y contador acumulativo
  const addLog = useCallback((text: string, type: TacticalLogMessage['type'] = 'info') => {
    setCombatLogs((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.text === text && last.type === type) {
        // Actualizar timestamp y contador acumulativo sin apilar avisos repetidos
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          timestamp: Date.now(),
          count: (last.count || 1) + 1,
        };
        return updated;
      }
      const newMsg: TacticalLogMessage = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        text,
        type,
        count: 1,
      };
      return [...prev.slice(-19), newMsg];
    });
  }, []);

  const handleDismissLog = useCallback((id: string) => {
    setCombatLogs((prev) => prev.filter((m) => m.id !== id));
  }, []);

  return {
    addLog, handleDismissLog,
  };
}

export type TacticalLogApi = ReturnType<typeof useTacticalLog>;
