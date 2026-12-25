import React, { useRef, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { BRUSHES, extendStroke, INKS, isFull, startStroke, undoStroke } from '../services/balloonArt';
import type { Balloon, Point } from '../services/chapter';
import { BALLOON_COLORS, BALLOON_PATTERNS, BalloonShape } from './BalloonShape';
import { LeavePrompt } from './LeavePrompt';

interface BalloonMakerProps {
  title: string;
  text?: string;
  /** El que ya se tenía, para retocarlo. */
  initial?: Balloon;
  onDone: (balloon: Balloon) => void;
  /** Cerrar sin guardar, si se puede. */
  onCancel?: () => void;
}

const VIEW = { x: -16, y: -16, width: 112, height: 156 };

/** Decorar el globo: color, estampado y, encima, lo que se pinte con el dedo. */
export const BalloonMaker: React.FC<BalloonMakerProps> = ({ title, text, initial, onDone, onCancel }) => {
  const [balloon, setBalloon] = useState<Balloon>(initial ?? { color: BALLOON_COLORS[0].id, pattern: BALLOON_PATTERNS[0].id });
  const [isPainting, setIsPainting] = useState(true);
  const [isLeaving, setIsLeaving] = useState(false);
  useBackButton(onCancel !== undefined, () => (balloon === initial ? onCancel?.() : setIsLeaving(true)));
  const [ink, setInk] = useState(0);
  const [brush, setBrush] = useState(1);
  /** Solo pinta un dedo a la vez. */
  const finger = useRef<number | null>(null);
  const drawing = balloon.drawing ?? '';

  const draw = (change: (drawing: string) => string) =>
    setBalloon((prev) => ({ ...prev, drawing: change(prev.drawing ?? '') || undefined }));

  const pointAt = (event: React.PointerEvent<SVGSVGElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      VIEW.x + ((event.clientX - box.left) / (box.width || 1)) * VIEW.width,
      VIEW.y + ((event.clientY - box.top) / (box.height || 1)) * VIEW.height,
    ];
  };
  const handleDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (finger.current !== null) return;
    finger.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const at = pointAt(event);
    setIsPainting(true);
    draw((prev) => startStroke(prev, ink, brush, at));
  };
  const handleMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (finger.current !== event.pointerId) return;
    const at = pointAt(event);
    draw((prev) => extendStroke(prev, at));
  };
  const handleUp = (event: React.PointerEvent) => {
    if (finger.current === event.pointerId) finger.current = null;
  };

  return (
    <main className="story-panel">
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      <svg
        className="story-balloon"
        viewBox={Object.values(VIEW).join(' ')}
        stroke="#2b1b2f"
        strokeWidth="4"
        strokeLinejoin="round"
        role="img"
        aria-label="Tu globo. Píntalo con el dedo"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
      >
        <BalloonShape {...balloon} />
      </svg>
      <div className="story-tabs">
        <button type="button" aria-pressed={isPainting} onClick={() => setIsPainting(true)}>
          Pintar
        </button>
        <button type="button" aria-pressed={!isPainting} onClick={() => setIsPainting(false)}>
          Globo
        </button>
      </div>
      {isPainting ? (
        <>
          <div className="story-swatches" role="group" aria-label="Color del pincel">
            {INKS.map(({ color, name }, i) => (
              <button key={color} type="button" aria-label={name} aria-pressed={ink === i} style={{ background: color }} onClick={() => setInk(i)} />
            ))}
          </div>
          <div className="story-patterns" role="group" aria-label="Pincel">
            {BRUSHES.map(({ width, name }, i) => (
              <button key={name} type="button" aria-label={name} aria-pressed={brush === i} onClick={() => setBrush(i)}>
                <span className="story-dot" style={{ width: width * 1.8, height: width * 1.8 }} />
              </button>
            ))}
          </div>
          <div className="story-tools">
            <button type="button" disabled={!drawing} onClick={() => draw(undoStroke)}>
              Deshacer
            </button>
            <button type="button" disabled={!drawing} onClick={() => draw(() => '')}>
              Borrar todo
            </button>
          </div>
          {isFull(drawing) && <p role="status">Ya no cabe más pintura. Deshaz algo para seguir.</p>}
        </>
      ) : (
        <>
          <div className="story-swatches" role="group" aria-label="Color">
            {BALLOON_COLORS.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                aria-label={name}
                aria-pressed={balloon.color === id}
                style={{ background: id }}
                onClick={() => setBalloon({ ...balloon, color: id })}
              />
            ))}
          </div>
          <div className="story-patterns" role="group" aria-label="Dibujo">
            {BALLOON_PATTERNS.map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={balloon.pattern === id} onClick={() => setBalloon({ ...balloon, pattern: id })}>
                {name}
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" className="story-button main" onClick={() => onDone(balloon)}>
        Este es mi globo
      </button>
      {isLeaving && (
        <LeavePrompt
          title="¿Salir sin guardar el globo?"
          text="Perderás lo que acabas de cambiar."
          stay="Seguir pintando"
          leave="Salir sin guardar"
          onStay={() => setIsLeaving(false)}
          onLeave={onCancel!}
        />
      )}
    </main>
  );
};
