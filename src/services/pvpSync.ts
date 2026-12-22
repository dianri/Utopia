import { supabase } from '../lib/supabase';

/** Impacto enviado al rival que su cliente aún no ha confirmado. */
export interface PendingHit {
  seq: number;
  damage: number;
}

/**
 * Salud real del rival según la última que él mismo comunicó, menos los impactos
 * que todavía van de camino. Los impactos confirmados o perdidos dejan de contar.
 */
export function reconcileOpponentHp(
  reportedHp: number,
  ackSeq: number,
  pending: PendingHit[]
): { hp: number; pending: PendingHit[] } {
  const stillPending = pending.filter((hit) => hit.seq > ackSeq);
  const inFlight = stillPending.reduce((sum, hit) => sum + hit.damage, 0);
  return { hp: Math.max(0, reportedHp - inFlight), pending: stillPending };
}

export type PvPDuelResult = 'won' | 'lost' | 'error';

const RESOLVE_TIMEOUT_MS = 4000;

/**
 * Registra en la base de datos la derrota del rival. Si ambos se abaten a la vez,
 * el servidor da por ganador al primero y devuelve 'lost' al otro.
 */
export async function resolvePvPDuel(loserId: string): Promise<PvPDuelResult> {
  const request = async (): Promise<PvPDuelResult> => {
    try {
      const { data, error } = await (supabase.rpc as any)('resolve_pvp_duel', { p_loser_id: loserId });
      if (error) {
        console.error('resolve_pvp_duel falló:', error);
        return 'error';
      }
      return data === 'lost' ? 'lost' : 'won';
    } catch (err) {
      console.error('resolve_pvp_duel falló:', err);
      return 'error';
    }
  };
  const timeout = new Promise<PvPDuelResult>((resolve) => {
    setTimeout(() => resolve('error'), RESOLVE_TIMEOUT_MS);
  });
  return Promise.race([request(), timeout]);
}
