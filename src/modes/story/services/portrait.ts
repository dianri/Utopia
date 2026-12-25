import { INK, clamp, drawAsComic } from './cartoon';
import { loadFaceModels } from './faceModels';

/** Lado, en píxeles, del recorte que se dibuja y del que se guarda. */
const WORK = 360;
const SAVED = 256;
/** Grosor del contorno de tinta alrededor de la cabeza. */
const OUTLINE = 5;

export class NoFaceError extends Error {}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Mask {
  w: number;
  h: number;
  data: Float32Array;
}

function createCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Este navegador no permite dibujar');
  return { canvas, context };
}

/** Foto elegida de la galería, reducida para no agotar la memoria del móvil. */
export async function readPhoto(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const { canvas, context } = createCanvas(
      Math.round(image.naturalWidth * scale),
      Math.round(image.naturalHeight * scale)
    );
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Fotograma de la cámara, en espejo como se veía en la vista previa. */
export function captureVideo(video: HTMLVideoElement): HTMLCanvasElement {
  const { canvas, context } = createCanvas(video.videoWidth, video.videoHeight);
  context.translate(canvas.width, 0);
  context.scale(-1, 1);
  context.drawImage(video, 0, 0);
  return canvas;
}

/** Valor de la máscara en un punto (u, v de 0 a 1), interpolado. */
function sampleMask(mask: Mask, u: number, v: number): number {
  const x = clamp(u * mask.w - 0.5, 0, mask.w - 1.001);
  const y = clamp(v * mask.h - 0.5, 0, mask.h - 1.001);
  const col = Math.floor(x);
  const row = Math.floor(y);
  const a = x - col;
  const b = y - row;
  const at = (dx: number, dy: number) => mask.data[(row + dy) * mask.w + col + dx];
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}

/** Recorta la cabeza: la persona, sin fondo ni hombros. */
function cutHead(photo: HTMLCanvasElement, face: Box, person: Mask) {
  const side = face.w * 2.35;
  const left = face.x + face.w / 2 - side / 2;
  const top = face.y + face.h / 2 - face.h * 0.16 - side / 2;
  const scale = WORK / side;
  const { context } = createCanvas(WORK, WORK);
  context.fillStyle = '#888';
  context.fillRect(0, 0, WORK, WORK);
  context.imageSmoothingQuality = 'high';
  context.drawImage(photo, -left * scale, -top * scale, photo.width * scale, photo.height * scale);
  const pixels = context.getImageData(0, 0, WORK, WORK).data;

  const mask = new Float32Array(WORK * WORK);
  const faceX = WORK / 2;
  const faceY = (face.y + face.h / 2 - top) * scale;
  const faceW = face.w * scale;
  const faceH = face.h * scale;
  for (let y = 0; y < WORK; y++) {
    for (let x = 0; x < WORK; x++) {
      const u = (x / scale + left) / photo.width;
      const v = (y / scale + top) / photo.height;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      // Óvalo alto por arriba (pelo) y que se estrecha hacia la barbilla (quita ropa y hombros)
      const dy = y - faceY;
      const narrowing = 0.42 * clamp(dy / (faceH * 0.5), 0, 1);
      const distance =
        ((x - faceX) / (faceW * (1.08 - narrowing))) ** 2 + (dy / (faceH * (dy > 0 ? 0.6 : 1.5))) ** 2;
      mask[y * WORK + x] = sampleMask(person, u, v) * clamp((1.02 - distance) * 18, 0, 1);
    }
  }

  // Niveles automáticos, para las fotos oscuras o quemadas
  const lights: number[] = [];
  for (let i = 0; i < mask.length; i += 5) {
    if (mask[i] > 0.6) lights.push(0.3 * pixels[i * 4] + 0.59 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2]);
  }
  if (lights.length === 0) throw new NoFaceError();
  lights.sort((a, b) => a - b);
  const low = lights[Math.floor(lights.length * 0.02)];
  const high = lights[Math.floor(lights.length * 0.98)];
  const gain = clamp(212 / Math.max(high - low, 60), 0.8, 1.7);
  for (let i = 0; i < pixels.length; i++) if (i % 4 !== 3) pixels[i] = (pixels[i] - low) * gain + 12;
  return { pixels, mask };
}

/** Ajusta el lienzo a la cabeza, le pone contorno y la guarda pequeña. */
function finish(pixels: Uint8ClampedArray, mask: Float32Array): string {
  let x0 = WORK, y0 = WORK, x1 = 0, y1 = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 0.5) continue;
    const x = i % WORK;
    const y = Math.floor(i / WORK);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const head = createCanvas(WORK, WORK);
  const image = head.context.createImageData(WORK, WORK);
  image.data.set(pixels);
  head.context.putImageData(image, 0, 0);

  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const scale = (SAVED - 2 * OUTLINE) / Math.max(w, h);
  const { canvas, context } = createCanvas(Math.round(w * scale) + 2 * OUTLINE, Math.round(h * scale) + 2 * OUTLINE);
  const stamp = (dx: number, dy: number) =>
    context.drawImage(head.canvas, x0, y0, w, h, OUTLINE + dx, OUTLINE + dy, w * scale, h * scale);
  for (let i = 0; i < 24; i++) {
    stamp(OUTLINE * 0.9 * Math.cos((i * Math.PI) / 12), OUTLINE * 0.9 * Math.sin((i * Math.PI) / 12));
  }
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = `rgb(${INK})`;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = 'source-over';
  stamp(0, 0);
  // Safari no sabe guardar WebP y devuelve un PNG: también vale
  return canvas.toDataURL('image/webp', 0.9);
}

/** Convierte una foto en la cara del personaje. Todo ocurre en el móvil: la foto no se envía. */
export async function drawPortrait(photo: HTMLCanvasElement): Promise<string> {
  const { detector, segmenter } = await loadFaceModels();
  const [detection] = detector
    .detect(photo)
    .detections.sort((a, b) => (b.boundingBox?.width ?? 0) - (a.boundingBox?.width ?? 0));
  const box = detection?.boundingBox;
  if (!box) throw new NoFaceError();

  const result = segmenter.segment(photo);
  const confidence = result.confidenceMasks![0];
  const person = { w: confidence.width, h: confidence.height, data: confidence.getAsFloat32Array().slice() };
  result.close();

  const { pixels, mask } = cutHead(photo, { x: box.originX, y: box.originY, w: box.width, h: box.height }, person);
  return finish(drawAsComic(pixels, mask, WORK, WORK), mask);
}
