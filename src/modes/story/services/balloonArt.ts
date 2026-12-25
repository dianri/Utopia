import type { Point } from './chapter';

/**
 * El dibujo del globo se guarda como texto corto, porque viaja con el progreso y ahí caben menos de 4 KB:
 * un trazo por palabra, con su color, su grosor y dos caracteres por punto.
 */
export const INKS = [
  { color: '#2b1b2f', name: 'Negro' },
  { color: '#fffdf6', name: 'Blanco' },
  { color: '#d9482b', name: 'Rojo' },
  { color: '#f2b632', name: 'Amarillo' },
  { color: '#4f9a4a', name: 'Verde' },
  { color: '#3b7fc4', name: 'Azul' },
  { color: '#e87aa8', name: 'Rosa' },
];
export const BRUSHES = [
  { width: 3, name: 'Fino' },
  { width: 7, name: 'Medio' },
  { width: 15, name: 'Gordo' },
];

const MAX_LENGTH = 3000;
/** Separación mínima entre puntos: más juntos no se nota y ocupa sitio. */
const MIN_GAP = 2.5;
/** Zona del globo que se puede pintar, en las unidades de su dibujo. */
const AREA = { left: -12, top: -12, width: 104, height: 130 };

// Letras y signos corrientes, sin espacio, comillas ni barra invertida: el JSON no los alarga
const DIGITS = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((char) => char !== '"' && char !== '\\');
const LAST = DIGITS.length - 1;

const toDigit = (share: number) => DIGITS[Math.round(Math.min(1, Math.max(0, share)) * LAST)];
const toPair = ([x, y]: Point) => toDigit((x - AREA.left) / AREA.width) + toDigit((y - AREA.top) / AREA.height);
const toPoint = (pair: string): Point => [
  AREA.left + (DIGITS.indexOf(pair[0]) / LAST) * AREA.width,
  AREA.top + (DIGITS.indexOf(pair[1]) / LAST) * AREA.height,
];

export const isFull = (drawing: string) => drawing.length >= MAX_LENGTH;

export function startStroke(drawing: string, ink: number, brush: number, at: Point) {
  if (isFull(drawing)) return drawing;
  return `${drawing}${drawing && ' '}${DIGITS[ink]}${DIGITS[brush]}${toPair(at)}`;
}

/** Alarga el último trazo. */
export function extendStroke(drawing: string, at: Point) {
  const last = toPoint(drawing.slice(-2));
  if (isFull(drawing) || Math.hypot(at[0] - last[0], at[1] - last[1]) < MIN_GAP) return drawing;
  return drawing + toPair(at);
}

export const undoStroke = (drawing: string) => drawing.split(' ').slice(0, -1).join(' ');

export interface Stroke {
  color: string;
  width: number;
  /** Trazado SVG, con las esquinas suavizadas. */
  path: string;
}

export function readDrawing(drawing: string): Stroke[] {
  return drawing.split(' ').flatMap((word) => {
    const ink = INKS[DIGITS.indexOf(word[0])];
    const brush = BRUSHES[DIGITS.indexOf(word[1])];
    const points = (word.slice(2).match(/../g) ?? []).map(toPoint);
    if (!ink || !brush || points.length === 0) return [];
    const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    const curves = points.slice(1, -1).map((point, i) => {
      const next = points[i + 2];
      return `Q${at(point)} ${at([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2])}`;
    });
    return [{ color: ink.color, width: brush.width, path: `M${at(points[0])}${curves.join('')}L${at(points[points.length - 1])}` }];
  });
}
