import React, { useRef, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { soundEffects } from '../../../services/soundEffects';

/** Con un dibujo además del color, para quien no los distingue. */
const CABLES = [
  { name: 'rojo', color: '#d9482b', sign: '●' },
  { name: 'azul', color: '#3b7fc4', sign: '▲' },
  { name: 'amarillo', color: '#f2b632', sign: '■' },
  { name: 'verde', color: '#4f9a4a', sign: '★' },
  { name: 'morado', color: '#8a5fc0', sign: '◆' },
];
export const MOST_CABLES = CABLES.length;

function shuffled(count: number) {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Los dos lados de la caja, sin que salgan todos los cables ya enfrente del suyo. */
function newBox(count: number) {
  const left = shuffled(count);
  const right = shuffled(count);
  return { left, right: right.every((cable, i) => cable === left[i]) ? [...right.slice(1), right[0]] : right };
}

interface WiringProps {
  cables: number;
  /** Cerrada no se ve, pero lo ya unido se conserva. */
  isOpen: boolean;
  /** La patrulla ya viene: no da tiempo a cerrar. */
  isTooLate: boolean;
  onClose: () => void;
  onDone: () => void;
}

/** Caja de una farola: cada cable se arrastra hasta el de su color, o se toca uno y luego el otro. */
export const Wiring: React.FC<WiringProps> = ({ cables, isOpen, isTooLate, onClose, onDone }) => {
  const [{ left, right }] = useState(() => newBox(cables));
  const [joined, setJoined] = useState<number[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ cable: number; x: number; y: number } | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const close = () => !isTooLate && onClose();
  useBackButton(isOpen, close);
  if (!isOpen) return null;

  const join = (cable: number, end: number) => {
    setPicked(null);
    setHasFailed(cable !== end);
    if (cable !== end) {
      soundEffects.playTone(140, 0.25, 'square');
      return;
    }
    const all = [...joined, cable];
    setJoined(all);
    soundEffects.playTone(420 + all.length * 90, 0.12, 'triangle');
    if (all.length === cables) onDone();
  };

  /** Ancho de 0 a 100 y una unidad de alto por fila. */
  const toBoard = (event: React.PointerEvent) => {
    const box = boardRef.current!.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * cables };
  };
  const drop = (event: React.PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    const { x, y } = toBoard(event);
    const end = right[Math.floor(y)];
    if (x > 65 && end !== undefined && !joined.includes(end)) join(drag.cable, end);
  };

  const wire = (cable: number, x: number, y: number) => {
    const from = left.indexOf(cable) + 0.5;
    const d = `M10 ${from}C45 ${from} ${x - 35} ${y} ${x} ${y}`;
    return (
      <g key={cable}>
        <path d={d} stroke="#2b1b2f" strokeWidth="13" />
        <path d={d} stroke={CABLES[cable].color} strokeWidth="7" />
      </g>
    );
  };

  return (
    <section className="story-wiring" role="dialog" aria-label="Caja de la farola">
      <p role="status">{hasFailed ? '¡Chispazo! Ese no es su color' : 'Une cada cable con el de su color'}</p>
      <div ref={boardRef} className="story-wires" style={{ '--cables': cables } as React.CSSProperties}>
        <svg viewBox={`0 0 100 ${cables}`} preserveAspectRatio="none" fill="none" strokeLinecap="round" aria-hidden="true">
          {joined.map((cable) => wire(cable, 90, right.indexOf(cable) + 0.5))}
          {drag && wire(drag.cable, drag.x, drag.y)}
        </svg>
        <div>
          {left.map((cable) => (
            <button
              key={cable}
              type="button"
              aria-label={`Cable ${CABLES[cable].name}`}
              aria-pressed={picked === cable}
              disabled={joined.includes(cable)}
              style={{ background: CABLES[cable].color }}
              onClick={() => setPicked(cable)}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                setHasFailed(false);
                setDrag({ cable, ...toBoard(event) });
              }}
              onPointerMove={(event) => drag && setDrag({ ...drag, ...toBoard(event) })}
              onPointerUp={drop}
              onPointerCancel={() => setDrag(null)}
            >
              {CABLES[cable].sign}
            </button>
          ))}
        </div>
        <div>
          {right.map((cable) => (
            <button
              key={cable}
              type="button"
              aria-label={`Enganche ${CABLES[cable].name}`}
              disabled={joined.includes(cable)}
              style={{ background: CABLES[cable].color }}
              onClick={() => picked !== null && join(picked, cable)}
            >
              {CABLES[cable].sign}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="story-button" disabled={isTooLate} onClick={close}>
        Cerrar y disimular
      </button>
    </section>
  );
};
