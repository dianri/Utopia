import type { Point, TownData } from './chapter';

const INK = '#2b1b2f';
const ROOFS = ['#c8704b', '#b85f40', '#d48a5c', '#a9553c', '#cf7f58'];
const WALLS = '#fff6e0';
/** Lado de cada pieza del mapa, en metros, y cuántas se guardan ya pintadas. */
const TILE = 100;
const MAX_TILES = 40;

/**
 * Pinta el trozo de pueblo que se ve. Trazar cada casa en cada fotograma es demasiado para un móvil:
 * el mapa se pinta por piezas, una sola vez, y al andar solo se mueven.
 */
export function createTownPainter(canvas: HTMLCanvasElement, town: TownData) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;

  const trace = (path: Path2D, points: Point[], close = false) => {
    points.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    if (close) path.closePath();
  };

  const parks = new Path2D();
  town.parks.forEach((park) => trace(parks, park, true));
  const riverbed = new Path2D();
  const streams = new Path2D();
  town.water.forEach(([isArea, points]) => trace(isArea ? riverbed : streams, points, isArea === 1));

  const roads = new Map<number, Path2D>();
  for (const [width, points] of town.roads) {
    if (!roads.has(width)) roads.set(width, new Path2D());
    trace(roads.get(width)!, points);
  }

  const walls = new Path2D();
  const ridges = new Path2D();
  const roofs = ROOFS.map(() => new Path2D());
  for (const [x, y, width, depth, angle, color] of town.houses) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const corner = (i: number, j: number, lift = 0): Point => [
      x + (cos * i * width - sin * j * depth) / 2,
      y + (sin * i * width + cos * j * depth) / 2 - lift,
    ];
    // El tejado va levantado sobre la planta: lo que asoma debajo es la fachada
    const roof = [corner(-1, -1, 4), corner(1, -1, 4), corner(1, 1, 4), corner(-1, 1, 4)];
    const base = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    base.forEach((point, i) => {
      const next = (i + 1) % 4;
      trace(walls, [point, base[next], roof[next], roof[i]], true);
    });
    trace(roofs[color % ROOFS.length], roof, true);
    trace(ridges, [corner(-1, 0, 4), corner(1, 0, 4)]);
  }

  const trunks = new Path2D();
  const leaves = new Path2D();
  for (const [x, y] of town.trees) {
    trunks.rect(x - 0.6, y - 3, 1.2, 4);
    leaves.moveTo(x + 4, y - 6);
    leaves.arc(x, y - 6, 4, 0, Math.PI * 2);
  }

  const drawTown = (context: CanvasRenderingContext2D) => {
    const outlined = (path: Path2D, fill: string, line: number) => {
      context.fillStyle = fill;
      context.fill(path);
      context.lineWidth = line;
      context.strokeStyle = INK;
      context.stroke(path);
    };
    context.lineCap = 'round';
    context.lineJoin = 'round';

    context.fillStyle = '#b3bf6c';
    context.fill(parks);
    context.fillStyle = '#cfae7c';
    context.fill(riverbed);
    context.strokeStyle = '#a98656';
    context.lineWidth = 1;
    context.stroke(riverbed);
    context.strokeStyle = '#7fb9c9';
    context.lineWidth = 3;
    context.stroke(streams);

    context.strokeStyle = '#a98656';
    for (const [size, path] of roads) {
      context.lineWidth = size + 1.4;
      context.stroke(path);
    }
    context.strokeStyle = '#fbeed0';
    for (const [size, path] of roads) {
      context.lineWidth = size;
      context.stroke(path);
    }

    outlined(walls, WALLS, 0.8);
    roofs.forEach((path, i) => outlined(path, ROOFS[i], 0.8));
    context.lineWidth = 0.6;
    context.stroke(ridges);
    outlined(trunks, '#6b4630', 0.6);
    outlined(leaves, '#6f8f45', 0.8);
  };

  let tiles = new Map<string, HTMLCanvasElement>();
  let tileSize = 0;
  const tileAt = (column: number, row: number) => {
    const key = `${column},${row}`;
    let tile = tiles.get(key);
    if (tile) {
      tiles.delete(key); // Pasa a ser la usada más recientemente
    } else {
      tile = document.createElement('canvas');
      tile.width = tileSize;
      tile.height = tileSize;
      const brush = tile.getContext('2d', { alpha: false })!;
      brush.fillStyle = '#e8cf9c';
      brush.fillRect(0, 0, tileSize, tileSize);
      brush.setTransform(tileSize / TILE, 0, 0, tileSize / TILE, -column * tileSize, -row * tileSize);
      drawTown(brush);
      if (tiles.size >= MAX_TILES) tiles.delete(tiles.keys().next().value!);
    }
    tiles.set(key, tile);
    return tile;
  };

  let painted = '';
  return {
    /** `center` es el punto del pueblo que queda en medio de la pantalla. */
    paint(center: Point, scale: number, width: number, height: number, night: boolean) {
      const density = Math.min(window.devicePixelRatio || 1, 2);
      // Parado no hay nada que repintar
      const view = [center, scale, width, height, density, night].join();
      if (view === painted) return;
      painted = view;

      const [w, h] = [Math.round(width * density), Math.round(height * density)];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const size = Math.round(TILE * scale * density);
      if (size !== tileSize) {
        tileSize = size;
        tiles = new Map();
      }
      const left = Math.round((center[0] / TILE) * size - w / 2);
      const top = Math.round((center[1] / TILE) * size - h / 2);
      for (let row = Math.floor(top / size); row * size < top + h; row++) {
        for (let column = Math.floor(left / size); column * size < left + w; column++) {
          context.drawImage(tileAt(column, row), column * size - left, row * size - top);
        }
      }
      if (night) {
        context.fillStyle = 'rgba(22, 16, 58, 0.62)';
        context.fillRect(0, 0, w, h);
      }
    },
  };
}
