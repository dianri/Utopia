import React, { useRef, useState } from 'react';
import { soundEffects } from '../../../services/soundEffects';
import { sounds } from '../services/sounds';
import type { AntennaBuild, AntennaPart } from '../services/chapter';
import { PART_SPOTS, PartIcon, Rig } from './AntennaParts';

/** Tablero: medidas, pie del mástil y escala de la antena. */
const WIDTH = 360;
const HEIGHT = 270;
const FOOT = [150, 240];
const SCALE = 1.4;
/** Lo lejos que se puede soltar una pieza de un hueco, en medidas del tablero. */
const REACH = 62;

const SPOTS = (Object.keys(PART_SPOTS) as AntennaPart[]).map((part) => ({
  part,
  x: FOOT[0] + PART_SPOTS[part][0] * SCALE,
  y: FOOT[1] + PART_SPOTS[part][1] * SCALE,
}));

/** Montar la antena: cada pieza se arrastra a su hueco, o se toca la pieza y luego el hueco. */
export const AntennaBuilder: React.FC<{ build: AntennaBuild; onDone: () => void }> = ({ build, onDone }) => {
  const [placed, setPlaced] = useState<AntennaPart[]>([]);
  const [picked, setPicked] = useState<AntennaPart | null>(null);
  const [drag, setDrag] = useState<{ part: AntennaPart; from: [number, number]; x: number; y: number } | null>(null);
  const [notice, setNotice] = useState(build.text);
  const [misses, setMisses] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const isBuilt = placed.length === build.parts.length;

  const attempt = (part: AntennaPart, spot: AntennaPart) => {
    const { needs = [], early, placed: praise } = build.parts.find((candidate) => candidate.part === part)!;
    const isEarly = needs.some((need) => !placed.includes(need));
    if (part !== spot || isEarly) {
      sounds.wrong();
      setNotice(part === spot && early ? early : build.misfits[misses % build.misfits.length]);
      if (part !== spot) setMisses(misses + 1);
      return;
    }
    setPlaced([...placed, part]);
    setPicked(null);
    setNotice(praise);
    if (placed.length + 1 === build.parts.length) soundEffects.playVictoryFanfare();
    else sounds.thunk();
  };

  const drop = (event: React.PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    const board = boardRef.current!.getBoundingClientRect();
    const x = ((event.clientX - board.left) / board.width) * WIDTH;
    const y = ((event.clientY - board.top) / board.height) * HEIGHT;
    const distance = (spot: { x: number; y: number }) => Math.hypot(spot.x - x, spot.y - y);
    const nearest = SPOTS.filter(({ part }) => !placed.includes(part)).sort((a, b) => distance(a) - distance(b))[0];
    if (distance(nearest) <= REACH) attempt(drag.part, nearest.part);
  };

  return (
    <main className="story-panel">
      <h1>{build.title}</h1>
      <div ref={boardRef} className="story-build">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
          <path fill="#28204f" d={`M0 0H${WIDTH}V${HEIGHT}H0Z`} />
          <path fill="#5d4a63" d={`M0 246Q180 218 ${WIDTH} 246V${HEIGHT}H0Z`} />
          <g transform={`translate(${FOOT.join(' ')}) scale(${SCALE})`}>
            <g className="story-blueprint">
              <Rig parts={SPOTS.map(({ part }) => part)} />
            </g>
            <Rig parts={placed} isOn={isBuilt} />
          </g>
        </svg>
        {SPOTS.filter(({ part }) => !placed.includes(part)).map(({ part, x, y }, i) => (
          <button
            key={part}
            type="button"
            aria-label={`Hueco ${i + 1}`}
            className={picked ? 'story-spot is-open' : 'story-spot'}
            disabled={!picked}
            style={{ left: `${(x / WIDTH) * 100}%`, top: `${(y / HEIGHT) * 100}%` }}
            onClick={() => picked && attempt(picked, part)}
          />
        ))}
      </div>
      <p role="status" className="story-build-notice">
        {notice}
      </p>
      {isBuilt ? (
        <button type="button" className="story-button main" onClick={onDone}>
          Seguir
        </button>
      ) : (
        <div className="story-parts">
          {build.parts
            .filter(({ part }) => !placed.includes(part))
            .map(({ part, name }) => (
              <button
                key={part}
                type="button"
                aria-pressed={picked === part}
                style={drag?.part === part ? { transform: `translate(${drag.x}px, ${drag.y}px)`, zIndex: 1 } : undefined}
                onClick={() => setPicked(part)}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDrag({ part, from: [event.clientX, event.clientY], x: 0, y: 0 });
                }}
                onPointerMove={(event) =>
                  drag && setDrag({ ...drag, x: event.clientX - drag.from[0], y: event.clientY - drag.from[1] })
                }
                onPointerUp={drop}
                onPointerCancel={() => setDrag(null)}
              >
                <PartIcon part={part} />
                {name}
              </button>
            ))}
        </div>
      )}
    </main>
  );
};
