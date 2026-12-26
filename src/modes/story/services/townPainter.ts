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

  /** Caja que ocupa cada trazado, para no recorrerlo cuando queda lejos. */
  const boxed = <T,>(items: T[], pointsOf: (item: T) => Point[]) =>
    items.map((item) => {
      const xs = pointsOf(item).map(([x]) => x);
      const ys = pointsOf(item).map(([, y]) => y);
      return { item, left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    });
  const parkBoxes = boxed(town.parks, (points) => points);
  const waterBoxes = boxed(town.water, ([, points]) => points);
  const roadBoxes = boxed(town.roads, ([, points]) => points);

  /** Lo que puede asomar en la pieza cuya esquina es (left, top). */
  const nearby = (left: number, top: number) => {
    const touches = (x: number, y: number, margin: number) =>
      x > left - margin && x < left + TILE + margin && y > top - margin && y < top + TILE + margin;
    const pick = <T,>(boxes: ReturnType<typeof boxed<T>>) =>
      boxes
        .filter((box) => box.right > left - 15 && box.left < left + TILE + 15 && box.bottom > top - 15 && box.top < top + TILE + 15)
        .map(({ item }) => item);
    return {
      parks: pick(parkBoxes),
      water: pick(waterBoxes),
      roads: pick(roadBoxes),
      houses: town.houses.filter(([x, y]) => touches(x, y, 25)),
      trees: town.trees.filter(([x, y]) => touches(x, y, 12)),
      hills: (town.hills ?? []).filter(([x, y, radius]) => touches(x, y, radius)),
      landmarks: (town.landmarks ?? []).filter(([x, y]) => touches(x, y, 45)),
      labels: (town.labels ?? []).filter(([x, y]) => touches(x, y, 80)),
    };
  };

  /** Torre en ruinas, ermita, iglesia, casa, bar, toldo con mesas, hoguera, fuente, tractor, cueva o muro, con la base en el punto. */
  const drawLandmark = (context: CanvasRenderingContext2D, [x, y, kind]: NonNullable<TownData['landmarks']>[number]) => {
    const shape = (fill: string, points: Point[]) => {
      const path = new Path2D();
      trace(path, points.map(([dx, dy]): Point => [x + dx, y + dy]), true);
      context.fillStyle = fill;
      context.fill(path);
      context.stroke(path);
    };
    context.strokeStyle = INK;
    context.lineWidth = 1;
    if (kind === 'tower') {
      shape('#c9a876', [[-13, 0], [-13, -26], [-8, -26], [-8, -21], [-3, -21], [-3, -28], [3, -28], [3, -22], [8, -15], [13, -12], [13, 0]]);
      shape(INK, [[-3, 0], [-3, -8], [3, -8], [3, 0]]);
      return;
    }
    if (kind === 'bar') {
      shape('#d9a273', [[-13, 0], [-13, -20], [13, -20], [13, 0]]);
      shape(INK, [[-10, -21], [-10, -28], [10, -28], [10, -21]]);
      shape('#c8432b', [[-15, -9], [-12, -16], [12, -16], [15, -9]]);
      shape('#ffe28a', [[-10, -2], [-10, -9], [0, -9], [0, -2]]);
      shape(INK, [[4, 0], [4, -9], [10, -9], [10, 0]]);
      return;
    }
    if (kind === 'camp') {
      shape('#6b4630', [[-24, 4], [-24, -20], [-22, -20], [-22, 4]]);
      shape('#6b4630', [[22, 4], [22, -20], [24, -20], [24, 4]]);
      shape(WALLS, [[-19, 0], [-19, -7], [19, -7], [19, 0]]);
      shape('#c9a876', [[-21, -6], [-18, -10], [18, -10], [21, -6]]);
      shape('#d9482b', [[-30, -18], [-20, -31], [20, -31], [30, -18]]);
      shape(WALLS, [[-15, -18], [-10, -31], [-1, -31], [-2, -18]]);
      shape(WALLS, [[14, -18], [10, -31], [19, -31], [27, -18]]);
      return;
    }
    if (kind === 'fire') {
      shape('#8d8f98', [[-11, 1], [-8, -4], [8, -4], [11, 1], [6, 4], [-6, 4]]);
      shape('#6b4630', [[-8, 0], [-6, -4], [8, -1], [6, 2]]);
      shape('#d9482b', [[-6, -2], [-8, -9], [-3, -7], [0, -17], [4, -8], [8, -10], [6, -2]]);
      shape('#f2b632', [[-3, -2], [-3, -6], [0, -10], [3, -6], [3, -2]]);
      return;
    }
    if (kind === 'tractor') {
      shape('#c8432b', [[-16, -5], [-16, -13], [2, -13], [2, -5]]);
      shape('#a9553c', [[2, -4], [2, -14], [16, -14], [16, -4]]);
      shape(WALLS, [[3, -14], [4, -24], [14, -24], [15, -14]]);
      shape(INK, [[-12, -13], [-12, -21], [-10, -21], [-10, -13]]);
      for (const [dx, radius] of [[9, 8], [-11, 5]]) {
        for (const [size, color] of [[1, INK], [0.5, '#f2b632']] as const) {
          context.beginPath();
          context.arc(x + dx, y - radius + 2, radius * size, 0, Math.PI * 2);
          context.fillStyle = color;
          context.fill();
        }
      }
      return;
    }
    if (kind === 'cave') {
      shape('#8d8f98', [[-26, 2], [-24, -14], [-14, -27], [2, -31], [17, -24], [25, -10], [27, 2]]);
      shape(INK, [[-13, 2], [-12, -10], [-5, -18], [5, -18], [12, -10], [13, 2]]);
      return;
    }
    if (kind === 'wall') {
      shape('#b9a184', [[-26, 2], [-26, -9], [-18, -11], [-6, -9], [6, -12], [18, -9], [26, -10], [26, 2]]);
      const joints = new Path2D();
      trace(joints, [[x - 26, y - 4], [x + 26, y - 4]]);
      [-16, 0, 15].forEach((dx) => trace(joints, [[x + dx, y - 4], [x + dx, y + 2]]));
      [-9, 8].forEach((dx) => trace(joints, [[x + dx, y - 9], [x + dx, y - 4]]));
      context.lineWidth = 0.7;
      context.stroke(joints);
      return;
    }
    if (kind === 'fountain') {
      shape('#8d8f98', [[-11, 1], [-9, -5], [9, -5], [11, 1]]);
      shape('#c9a876', [[-4, -5], [-4, -20], [4, -20], [4, -5]]);
      shape('#7fb9c9', [[-4, -15], [-9, -13], [-9, -5], [-6, -5], [-6, -12], [-4, -12]]);
      return;
    }
    if (kind === 'home') {
      shape(WALLS, [[-13, 0], [-13, -13], [13, -13], [13, 0]]);
      shape(ROOFS[0], [[-16, -12], [-9, -23], [9, -23], [16, -12]]);
      shape(ROOFS[1], [[5, -21], [5, -29], [10, -29], [10, -19]]);
      shape('#c8432b', [[-3, 0], [-3, -9], [3, -9], [3, 0]]);
      shape('#ffe28a', [[-10, -4], [-10, -9], [-6, -9], [-6, -4]]);
      shape('#ffe28a', [[6, -4], [6, -9], [10, -9], [10, -4]]);
      return;
    }
    const isChurch = kind === 'church';
    if (isChurch) shape(WALLS, [[-18, 0], [-18, -30], [-7, -30], [-7, 0]]);
    if (isChurch) shape(ROOFS[0], [[-20, -30], [-12.5, -40], [-5, -30]]);
    const top = isChurch ? -18 : -14;
    shape(WALLS, [[-10, 0], [-10, top], [0, top - 8], [10, top], [10, 0]]);
    shape(ROOFS[1], [[-13, top + 1], [0, top - 10], [13, top + 1], [10, top + 2], [0, top - 6], [-10, top + 2]]);
    shape(INK, [[-3, 0], [-3, -8], [3, -8], [3, 0]]);
    const cross = new Path2D();
    trace(cross, [[x, y + top - 10], [x, y + top - 20]]);
    trace(cross, [[x - 3.5, y + top - 16.5], [x + 3.5, y + top - 16.5]]);
    context.lineWidth = 1.6;
    context.stroke(cross);
  };

  const drawTown = (context: CanvasRenderingContext2D, part: ReturnType<typeof nearby>) => {
    const parks = new Path2D();
    part.parks.forEach((park) => trace(parks, park, true));
    const riverbed = new Path2D();
    const streams = new Path2D();
    part.water.forEach(([isArea, points]) => trace(isArea ? riverbed : streams, points, isArea === 1));

    const roads = new Map<number, Path2D>();
    for (const [width, points] of part.roads) {
      if (!roads.has(width)) roads.set(width, new Path2D());
      trace(roads.get(width)!, points);
    }

    const walls = new Path2D();
    const ridges = new Path2D();
    const roofs = ROOFS.map(() => new Path2D());
    for (const [x, y, width, depth, angle, color] of part.houses) {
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
    for (const [x, y] of part.trees) {
      trunks.rect(x - 0.6, y - 3, 1.2, 4);
      leaves.moveTo(x + 4, y - 6);
      leaves.arc(x, y - 6, 4, 0, Math.PI * 2);
    }

    const outlined = (path: Path2D, fill: string, line: number) => {
      context.fillStyle = fill;
      context.fill(path);
      context.lineWidth = line;
      context.strokeStyle = INK;
      context.stroke(path);
    };
    context.lineCap = 'round';
    context.lineJoin = 'round';

    for (const [x, y, radius] of part.hills) {
      for (const [size, color] of [[1, '#e0c489'], [0.72, '#d8b879'], [0.42, '#cfab69']] as const) {
        const slope = new Path2D();
        slope.ellipse(x, y, radius * size, radius * size * 0.8, 0.3, 0, Math.PI * 2);
        context.fillStyle = color;
        context.fill(slope);
      }
    }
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
    part.landmarks.forEach((landmark) => drawLandmark(context, landmark));

    context.font = "700 7.5px 'Baloo 2', system-ui, sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 2.4;
    context.strokeStyle = WALLS;
    context.fillStyle = INK;
    for (const [x, y, name] of part.labels) {
      context.strokeText(name, x, y);
      context.fillText(name, x, y);
    }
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
      drawTown(brush, nearby(column * TILE, row * TILE));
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
