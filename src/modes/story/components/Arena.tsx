import React from 'react';
import type { Point } from '../services/chapter';

/** Todos los dibujos miden esto de ancho; el resto de medidas van en la misma escala. */
const WIDTH = 360;
/** Lo que se adelanta el personaje al dedo, para que no quede debajo. */
const FINGER = 34;

const cqw = (value: number) => `${(value / WIDTH) * 100}cqw`;

/** Mueve un elemento del dibujo sin pasar por React: se hace en cada fotograma. */
export function moveTo(element: HTMLElement | null | undefined, [x, y]: Point, extra = '') {
  if (element) element.style.transform = `translate(${cqw(x)}, ${cqw(y)}) ${extra}`;
}

/** Guarda en un mapa los elementos que se mueven. */
export const keep = <K,>(refs: React.RefObject<Map<K, HTMLElement>>, key: K) => (element: HTMLElement | null) => {
  if (element) refs.current!.set(key, element);
  else refs.current!.delete(key);
};

interface ArenaProps {
  height: number;
  className: string;
  /** Punto del dibujo al que apunta el dedo, o null al levantarlo. */
  onPoint?: (point: Point | null) => void;
  children: React.ReactNode;
}

/** Tablero que se juega arrastrando el dedo. */
export const Arena: React.FC<ArenaProps> = ({ height, className, onPoint, children }) => {
  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = WIDTH / (box.width || WIDTH);
    onPoint?.([
      (event.clientX - box.left) * scale,
      (event.clientY - box.top) * scale - (event.pointerType === 'touch' ? FINGER : 0),
    ]);
  };
  return (
    <div
      className={`story-board story-arena ${className}`}
      style={{ '--ratio': WIDTH / height } as React.CSSProperties}
      onPointerDown={(event) => {
        if (!onPoint) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        point(event);
      }}
      onPointerMove={(event) => event.buttons > 0 && point(event)}
      onPointerUp={() => onPoint?.(null)}
      onPointerCancel={() => onPoint?.(null)}
    >
      {children}
    </div>
  );
};
