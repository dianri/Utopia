import React from 'react';
import { Footprints } from 'lucide-react';
import { getFleeHpThreshold } from '../../services/matchRules';

interface FleeButtonProps {
  maxHp: number;
  canFlee: boolean;
  onFlee: () => void;
}

/** Botón HUIR de las arenas. Apagado, dice cuándo se activa. */
export const FleeButton: React.FC<FleeButtonProps> = ({ maxHp, canFlee, onFlee }) => (
  <button
    type="button"
    onClick={onFlee}
    disabled={!canFlee}
    className={`w-full py-3 px-4 rounded-xl font-mono font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 border-2 transition-colors ${
      canFlee
        ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/60 shadow-lg shadow-amber-950/40 active:scale-95'
        : 'bg-slate-900 text-slate-400 border-slate-700 cursor-not-allowed'
    }`}
  >
    <Footprints className="w-4 h-4 shrink-0" />
    <span>{canFlee ? 'HUIR (5s SPRINT)' : `HUIR: con menos de ${getFleeHpThreshold(maxHp)} HP`}</span>
  </button>
);
