import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { PetType, Weapon, WeaponType } from '../../types/game';

/** Punto dentro de la zona de tiro, en píxeles desde su esquina superior izquierda. */
export interface FxPoint {
  x: number;
  y: number;
}

export interface ArenaFxHandle {
  /** Disparo o golpe propio que llega a `at`. Sin `hit`, ha dado en el fondo. */
  strike: (weapon: Weapon, at: FxPoint, hit: boolean) => void;
  /** Disparo del rival, desde su figura hacia la pantalla. */
  incoming: (from: FxPoint) => void;
  /** Estallido al caer el enemigo. */
  burst: (at: FxPoint, rgb: string) => void;
  /** Golpe de una mascota: zarpazo, rayo o disparo según cuál sea. */
  petStrike: (type: PetType, from: FxPoint, to: FxPoint) => void;
  /** La mascota para el golpe. */
  petGuard: (at: FxPoint) => void;
  petHeal: (at: FxPoint) => void;
}

const MAX_PARTICLES = 90;
/** Por encima de 1,5 no se aprecia en destellos y multiplica los píxeles que pinta el móvil. */
const MAX_PIXEL_RATIO = 1.5;

const GOLD = '255,200,90';
const ORANGE = '255,130,40';
const STEEL = '190,230,255';
const DUST = '148,163,184';
const RED = '255,70,70';
const ELECTRIC = '110,200,255';
const GREEN = '70,240,160';

export function getStrikeType(weapon: Weapon): WeaponType {
  return weapon.weaponType ?? (weapon.type === 'melee' ? 'knife' : 'rifle');
}

/** Sonido de disparo más parecido al arma equipada. */
export function getStrikeSound(weapon: Weapon): 'pistol' | 'shotgun' | 'rifle' | 'melee' {
  switch (getStrikeType(weapon)) {
    case 'fists':
    case 'knife':
    case 'axe':
      return 'melee';
    case 'shotgun':
    case 'grenade':
    case 'rocket_launcher':
      return 'shotgun';
    case 'pistol':
      return 'pistol';
    default:
      return 'rifle';
  }
}

export const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Centro de `el` medido dentro de `container`. */
export function centerWithin(el: Element | null, container: Element | null): FxPoint {
  if (!el || !container) return { x: 0, y: 0 };
  const a = el.getBoundingClientRect();
  const b = container.getBoundingClientRect();
  return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  size: number;
  rgb: string;
  age: number;
  life: number;
}

/** Trazo de duración fija; `t` va de 0 a 1. */
interface Shape {
  age: number;
  life: number;
  draw: (ctx: CanvasRenderingContext2D, t: number) => void;
}

/** Los halos se pintan una vez y se reutilizan: `shadowBlur` en cada fotograma es lento en el móvil. */
const glowCache = new Map<string, HTMLCanvasElement>();
function getGlow(rgb: string): HTMLCanvasElement {
  let glow = glowCache.get(rgb);
  if (!glow) {
    glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const ctx = glow.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, `rgba(${rgb},0.9)`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    glowCache.set(rgb, glow);
  }
  return glow;
}

function drawGlow(ctx: CanvasRenderingContext2D, rgb: string, x: number, y: number, radius: number, alpha: number) {
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(getGlow(rgb), x - radius, y - radius, radius * 2, radius * 2);
}

/**
 * Lienzo único para fogonazos, trazadoras, chispas y estallidos. Solo pide fotogramas mientras
 * queda algo que pintar y no pasa por el estado de React.
 */
export const ArenaFx = forwardRef<ArenaFxHandle>((_props, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const shapesRef = useRef<Shape[]>([]);
  const frameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    []
  );

  useImperativeHandle(ref, () => {
    /** Ajusta el lienzo a su tamaño en pantalla. Devuelve null si no se puede pintar. */
    const prepare = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return null;
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      return { width: canvas.clientWidth, height: canvas.clientHeight };
    };

    const frame = (time: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      // Tras un parón (cambio de app) no se da un salto. El primer fotograma puede traer una hora
      // anterior a la de `start`; un tiempo negativo haría fallar `arc` y pararía los efectos.
      const dt = Math.max(0, Math.min(50, time - lastTimeRef.current));
      lastTimeRef.current = time;
      const seconds = dt / 1000;

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      shapesRef.current = shapesRef.current.filter((shape) => {
        shape.age += dt;
        if (shape.age >= shape.life) return false;
        shape.draw(ctx, shape.age / shape.life);
        return true;
      });

      particlesRef.current = particlesRef.current.filter((p) => {
        p.age += dt;
        if (p.age >= p.life) return false;
        p.vy += p.gravity * seconds;
        p.x += p.vx * seconds;
        p.y += p.vy * seconds;
        drawGlow(ctx, p.rgb, p.x, p.y, p.size, 1 - p.age / p.life);
        return true;
      });
      ctx.globalAlpha = 1;

      if (shapesRef.current.length || particlesRef.current.length) {
        frameRef.current = requestAnimationFrame(frame);
      } else {
        frameRef.current = null;
        ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      }
    };

    const start = () => {
      if (frameRef.current !== null) return;
      lastTimeRef.current = performance.now();
      frameRef.current = requestAnimationFrame(frame);
    };

    const addShape = (life: number, draw: Shape['draw']) => shapesRef.current.push({ age: 0, life, draw });

    const sparks = (at: FxPoint, count: number, rgb: string, speed: number, size = 5, gravity = 500) => {
      if (prefersReducedMotion()) return;
      const room = MAX_PARTICLES - particlesRef.current.length;
      for (let i = 0; i < Math.min(count, room); i++) {
        const angle = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.65);
        particlesRef.current.push({
          x: at.x,
          y: at.y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v - speed * 0.25,
          gravity,
          size: size * (0.6 + Math.random() * 0.8),
          rgb,
          age: 0,
          life: 260 + Math.random() * 320,
        });
      }
    };

    const flash = (at: FxPoint, rgb: string, radius: number, life = 140) =>
      addShape(life, (ctx, t) => drawGlow(ctx, rgb, at.x, at.y, radius * (0.6 + t * 0.6), 1 - t));

    const ring = (at: FxPoint, rgb: string, radius: number, width: number, life = 380) =>
      addShape(life, (ctx, t) => {
        const eased = 1 - (1 - t) ** 3;
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = `rgb(${rgb})`;
        ctx.lineWidth = width * (1 - t) + 0.5;
        ctx.beginPath();
        ctx.arc(at.x, at.y, radius * eased, 0, Math.PI * 2);
        ctx.stroke();
      });

    const tracer = (from: FxPoint, to: FxPoint, rgb: string, width: number, life = 130) =>
      addShape(life, (ctx, t) => {
        // La cola persigue a la punta
        const tail = Math.min(1, t * 1.3);
        const x = from.x + (to.x - from.x) * tail;
        const y = from.y + (to.y - from.y) * tail;
        for (const [color, w, alpha] of [[rgb, width * 3, 0.35], ['255,255,255', width, 1]] as const) {
          ctx.globalAlpha = alpha * (1 - t);
          ctx.strokeStyle = `rgb(${color})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
        }
      });

    /** Tajo curvo que cruza el punto de impacto en diagonal. */
    const slash = (at: FxPoint, rgb: string, length: number, width: number) => {
      const side = Math.random() < 0.5 ? -1 : 1;
      addShape(230, (ctx, t) => {
        const reveal = Math.min(1, t * 2.4);
        const half = length / 2;
        const point = (k: number) => ({
          x: at.x + side * (-half + length * k),
          y: at.y - half + length * k - Math.sin(k * Math.PI) * length * 0.2,
        });
        for (const [color, w, alpha] of [[rgb, width * 2.6, 0.4], ['255,255,255', width, 1]] as const) {
          ctx.globalAlpha = alpha * (1 - t);
          ctx.strokeStyle = `rgb(${color})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          for (let i = 0; i <= 10; i++) {
            const { x, y } = point((i / 10) * reveal);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      });
    };

    /** Rayo quebrado que cambia de forma mientras dura. */
    const bolt = (from: FxPoint, to: FxPoint) =>
      addShape(320, (ctx, t) => {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy) || 1;
        const points = Array.from({ length: 9 }, (_, i) => {
          const k = i / 8;
          const sway = i === 0 || i === 8 ? 0 : (Math.random() - 0.5) * 30;
          return { x: from.x + dx * k - (dy / length) * sway, y: from.y + dy * k + (dx / length) * sway };
        });
        for (const [color, w, alpha] of [[ELECTRIC, 7, 0.45], ['255,255,255', 2.2, 1]] as const) {
          ctx.globalAlpha = alpha * (1 - t);
          ctx.strokeStyle = `rgb(${color})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          points.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
          ctx.stroke();
        }
      });

    const explosion = (at: FxPoint, size: number) => {
      flash(at, ORANGE, size * 1.5, 320);
      flash(at, GOLD, size * 0.8, 200);
      ring(at, GOLD, size * 1.4, 7, 420);
      sparks(at, 22, ORANGE, size * 4.5, 8);
      sparks(at, 12, GOLD, size * 6, 5);
    };

    return {
      strike: (weapon, at, hit) => {
        const area = prepare();
        if (!area) return;
        const muzzle = { x: area.width / 2, y: area.height + 6 };
        const sparkColor = hit ? GOLD : DUST;

        switch (getStrikeType(weapon)) {
          case 'fists':
            flash(at, sparkColor, 34);
            if (hit) ring(at, GOLD, 40, 6, 260);
            sparks(at, hit ? 8 : 3, sparkColor, 190);
            break;
          case 'knife':
            slash(at, STEEL, 74, 2.5);
            sparks(at, hit ? 7 : 3, hit ? STEEL : DUST, 180, 4);
            break;
          case 'axe':
            slash(at, ORANGE, 118, 6);
            if (hit) flash(at, ORANGE, 46, 180);
            sparks(at, hit ? 14 : 5, hit ? ORANGE : DUST, 250, 6);
            break;
          case 'shotgun':
            flash(muzzle, ORANGE, 105);
            for (let i = 0; i < 6; i++) {
              const pellet = { x: at.x + (Math.random() - 0.5) * 62, y: at.y + (Math.random() - 0.5) * 62 };
              tracer(muzzle, pellet, ORANGE, 1.4, 110);
              flash(pellet, sparkColor, 13, 160);
              sparks(pellet, hit ? 4 : 2, sparkColor, 190, 4);
            }
            break;
          case 'grenade':
            explosion(at, 58);
            break;
          case 'rocket_launcher':
            flash(muzzle, ORANGE, 125, 200);
            tracer(muzzle, at, ORANGE, 6, 260);
            explosion(at, 82);
            break;
          case 'pistol':
            flash(muzzle, GOLD, 62);
            tracer(muzzle, at, GOLD, 1.8);
            flash(at, sparkColor, 20);
            sparks(at, hit ? 9 : 4, sparkColor, 200, 4);
            break;
          default:
            flash(muzzle, STEEL, 84);
            tracer(muzzle, at, STEEL, 2.6);
            flash(at, sparkColor, 27);
            sparks(at, hit ? 13 : 5, sparkColor, 270, 5);
        }
        start();
      },

      incoming: (from) => {
        const area = prepare();
        if (!area) return;
        const target = { x: area.width / 2, y: area.height + 6 };
        flash(from, RED, 44);
        tracer(from, target, RED, 3, 170);
        sparks({ x: target.x, y: area.height - 8 }, 8, RED, 230, 5);
        start();
      },

      burst: (at, rgb) => {
        if (!prepare()) return;
        flash(at, rgb, 115, 420);
        ring(at, rgb, 125, 8, 620);
        ring(at, '255,255,255', 78, 3, 420);
        sparks(at, 34, rgb, 330, 8, 420);
        sparks(at, 12, GOLD, 390, 5, 420);
        start();
      },

      petStrike: (type, from, to) => {
        if (!prepare()) return;
        switch (type) {
          case 'electric_mouse':
            flash(from, ELECTRIC, 30);
            bolt(from, to);
            flash(to, ELECTRIC, 42, 260);
            sparks(to, 10, ELECTRIC, 210, 4);
            break;
          case 'drone':
          case 'med_bot': {
            const rgb = type === 'drone' ? STEEL : GREEN;
            flash(from, rgb, 24);
            tracer(from, to, rgb, 2, 170);
            flash(to, rgb, 22);
            sparks(to, 6, rgb, 180, 4);
            break;
          }
          default:
            slash(to, GOLD, 58, 3);
            flash(to, GOLD, 26);
            sparks(to, 7, GOLD, 190, 4);
        }
        start();
      },

      petGuard: (at) => {
        if (!prepare()) return;
        flash(at, GREEN, 60, 260);
        ring(at, GREEN, 62, 7, 420);
        sparks(at, 10, GREEN, 220, 5);
        start();
      },

      petHeal: (at) => {
        if (!prepare()) return;
        flash(at, GREEN, 42, 420);
        ring(at, GREEN, 44, 4, 520);
        sparks(at, 9, GREEN, 120, 5, -160);
        start();
      },
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 w-full h-full z-20 pointer-events-none" />;
});
ArenaFx.displayName = 'ArenaFx';
