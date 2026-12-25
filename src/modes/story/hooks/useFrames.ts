import { useEffect, useRef } from 'react';

/** Llama a `onFrame` en cada fotograma con los segundos transcurridos, mientras `isActive`. */
export function useFrames(isActive: boolean, onFrame: (seconds: number) => void) {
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
