import type { Point, TownData } from './chapter';

/** Red de calles por la que se anda. Los cruces son puntos que comparten varias calles. */
export interface Streets {
  nodes: Point[];
  links: { to: number; length: number }[][];
}

/** Ninguna calle deja más metros sin un punto en el que pararse. */
const MAX_GAP = 12;

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function buildStreets(roads: TownData['roads']): Streets {
  const nodes: Point[] = [];
  const links: Streets['links'] = [];
  const ids = new Map<string, number>();
  const nodeAt = (point: Point) => {
    const key = point.join();
    let id = ids.get(key);
    if (id === undefined) {
      id = nodes.push(point) - 1;
      links.push([]);
      ids.set(key, id);
    }
    return id;
  };

  for (const [, points] of roads) {
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const pieces = Math.max(1, Math.ceil(distance(from, to) / MAX_GAP));
      let previous = nodeAt(from);
      for (let piece = 1; piece <= pieces; piece++) {
        const t = piece / pieces;
        const next = nodeAt(piece === pieces ? to : [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
        const length = distance(nodes[previous], nodes[next]);
        links[previous].push({ to: next, length });
        links[next].push({ to: previous, length });
        previous = next;
      }
    }
  }
  return { nodes, links };
}

export function nearestNode({ nodes }: Streets, point: Point): number {
  let best = 0;
  for (let i = 1; i < nodes.length; i++) if (distance(nodes[i], point) < distance(nodes[best], point)) best = i;
  return best;
}

/** Camino más corto por las calles, sin incluir el punto de salida ni pasar por `avoid`. */
export function findPath({ nodes, links }: Streets, from: number, to: number, avoid?: Set<number>): Point[] {
  const cost = new Map<number, number>([[from, 0]]);
  const cameFrom = new Map<number, number>();
  const pending = new Set([from]);
  while (pending.size > 0) {
    let current = -1;
    let best = Infinity;
    for (const id of pending) {
      const estimate = cost.get(id)! + distance(nodes[id], nodes[to]);
      if (estimate < best) {
        best = estimate;
        current = id;
      }
    }
    if (current === to) break;
    pending.delete(current);
    for (const { to: next, length } of links[current]) {
      if (avoid?.has(next)) continue;
      const total = cost.get(current)! + length;
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total);
        cameFrom.set(next, current);
        pending.add(next);
      }
    }
  }
  const path: Point[] = [];
  for (let id: number | undefined = to; id !== undefined && id !== from; id = cameFrom.get(id)) path.unshift(nodes[id]);
  return cost.has(to) ? path : [];
}
