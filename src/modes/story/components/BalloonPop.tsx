import React, { useEffect, useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import type { Balloon, Point } from '../services/chapter';
import { sounds } from '../services/sounds';
import { distance } from '../services/streets';
import { BalloonShape, PATCHES, Plaster } from './BalloonShape';

const BREATHS = 5;
/** Medidas del dibujo, con el centro arriba. */
const VIEW = { left: -90, top: -100, width: 180, height: 230 };
const PLASTER_AT: Point = [0, 104];
/** Lo cerca que hay que soltar la tirita, y lo que se adelanta al dedo para que se vea. */
const CLOSE_ENOUGH = 24;
const FINGER = 26;
/** Globo dentro del dibujo: dónde empieza y cuánto se aumenta. */
const BALLOON_AT: Point = [-44, -76];
const BALLOON_SCALE = 1.1;

interface BalloonPopProps {
  balloon: Balloon;
  /** Vuelve a tener globo, con una tirita más. */
  onDone: (balloon: Balloon) => void;
}

/** El globo se ha pinchado con un cactus: se lleva la tirita al agujero con el dedo y se sopla. */
export const BalloonPop: React.FC<BalloonPopProps> = ({ balloon, onDone }) => {
  const patches = balloon.patches ?? 0;
  const [x, y, turn] = PATCHES[patches % PATCHES.length];
  const hole: Point = [BALLOON_AT[0] + x * BALLOON_SCALE, BALLOON_AT[1] + y * BALLOON_SCALE];
  const [plaster, setPlaster] = useState<Point>(PLASTER_AT);
  const [isHeld, setIsHeld] = useState(false);
  const [isPatched, setIsPatched] = useState(false);
  const [breaths, setBreaths] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const isFull = breaths >= BREATHS;
  const patched = { ...balloon, patches: patches + 1 };

  useEffect(() => {
    sounds.pop();
    soundEffects.vibrate(150);
  }, []);

  const pointAt = (event: React.PointerEvent): Point => {
    const box = svg.current!.getBoundingClientRect();
    return [
      VIEW.left + ((event.clientX - box.left) / (box.width || VIEW.width)) * VIEW.width,
      VIEW.top + ((event.clientY - box.top) / (box.height || VIEW.height)) * VIEW.height - (event.pointerType === 'touch' ? FINGER : 0),
    ];
  };
  const drop = (event: React.PointerEvent) => {
    if (!isHeld) return;
    setIsHeld(false);
    if (distance(pointAt(event), hole) <= CLOSE_ENOUGH) {
      setIsPatched(true);
      sounds.stamp();
      soundEffects.vibrate(30);
    } else setPlaster(PLASTER_AT);
  };
  const blow = () => {
    setBreaths(breaths + 1);
    if (breaths + 1 >= BREATHS) sounds.right();
    else sounds.toss();
  };

  const text = !isPatched
    ? 'Tu globo ha tocado un cactus. Arrastra la tirita hasta el agujero.'
    : isFull ? 'Como nuevo. Bueno, con una tirita.' : '¡Tapado! Ahora sopla para inflarlo otra vez.';
  // Desinflado queda más bajo, con el nudo en su sitio
  const size = isPatched ? 0.72 + (0.28 * breaths) / BREATHS : 1;
  return (
    <main className="story-panel">
      <h1>¡PUM!</h1>
      <p>{text}</p>
      <svg
        ref={svg}
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        className="story-pop"
        role="img"
        aria-label={isPatched ? 'Globo con la tirita puesta' : 'Globo con un agujero y una tirita debajo'}
        stroke="#2b1b2f"
        strokeWidth="4"
        strokeLinejoin="round"
        onPointerDown={(event) => {
          if (isPatched) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setIsHeld(true);
          setPlaster(pointAt(event));
        }}
        onPointerMove={(event) => isHeld && setPlaster(pointAt(event))}
        onPointerUp={drop}
        onPointerCancel={() => {
          setIsHeld(false);
          setPlaster(PLASTER_AT);
        }}
      >
        <path
          className="story-bang"
          fill="#ffe28a"
          d="M0 -100L18 -64L66 -84L48 -40L90 -20L52 2L74 50L22 38L0 86L-22 38L-74 50L-52 2L-90 -20L-48 -40L-66 -84L-18 -64Z"
        />
        <g transform={`translate(0 ${BALLOON_AT[1] + 130 * BALLOON_SCALE}) scale(${size * BALLOON_SCALE}) translate(-40 -130)`}>
          <BalloonShape {...(isPatched ? patched : balloon)} />
          {!isPatched && (
            <path
              className="story-hole"
              transform={`translate(${x} ${y})`}
              fill="#2b1b2f"
              stroke="#fff6e0"
              strokeWidth="3"
              d="M0 -13L4 -5L12 -7L7 1L12 9L3 6L-2 13L-4 5L-13 7L-7 -1L-11 -9L-3 -6Z"
            />
          )}
        </g>
        {!isPatched && (
          <g
            className={isHeld ? '' : 'story-plaster'}
            transform={`translate(${plaster[0]} ${plaster[1]}) rotate(${isHeld ? turn : 0}) scale(${BALLOON_SCALE})`}
          >
            <Plaster />
          </g>
        )}
      </svg>
      {isPatched && (
        <button type="button" className="story-button main" onClick={isFull ? () => onDone(patched) : blow}>
          {isFull ? 'Seguir' : '¡Sopla!'}
        </button>
      )}
    </main>
  );
};
