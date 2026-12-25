import { createContext, useContext, useEffect, useRef } from 'react';

/** Para todos los juegos a la vez, por ejemplo mientras se comparte una captura. */
export const FrozenContext = createContext(false);

/** Llama a `onFrame` en cada fotograma con los segundos transcurridos, mientras `isWanted`. */
export function useFrames(isWanted: boolean, onFrame: (seconds: number) => void) {
  const isActive = !useContext(FrozenContext) && isWanted;
  const latest = useRef(onFrame);
  latest.current = onFrame;
  useEffect(() => {
    if (!isActive) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      // Un parón (cambiar de app) no cuenta como tiempo de juego
      const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      latest.current(seconds);
    });
    return () => cancelAnimationFrame(frame);
  }, [isActive]);
}
