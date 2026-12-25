/** Filtros del dibujo: cálculo puro sobre píxeles RGBA, sin tocar la pantalla. */

export type Rgb = [number, number, number];

/** Tinta de los contornos. */
export const INK: Rgb = [43, 27, 47];

export const clamp = (value: number, min = 0, max = 255) => (value < min ? min : value > max ? max : value);
const luminance = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;

/** Filtro de Kuwahara: aplana la piel y conserva los bordes. */
export function flatten(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  // Sumas acumuladas de R, G, B y luminancia², para medir cada zona en tiempo constante
  const stride = w + 1;
  const sums = [0, 1, 2, 3].map(() => new Float64Array(stride * (h + 1)));
  for (let y = 0; y < h; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = luminance(src[i], src[i + 1], src[i + 2]);
      row[0] += src[i];
      row[1] += src[i + 1];
      row[2] += src[i + 2];
      row[3] += l * l;
      for (let k = 0; k < 4; k++) sums[k][(y + 1) * stride + x + 1] = sums[k][y * stride + x + 1] + row[k];
    }
  }

  const out = new Uint8ClampedArray(src.length);
  const corners = [[-r, -r], [0, -r], [-r, 0], [0, 0]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let best = Infinity;
      for (const [dx, dy] of corners) {
        const x0 = clamp(x + dx, 0, w - 1);
        const x1 = clamp(x + dx + r, 0, w - 1) + 1;
        const y0 = clamp(y + dy, 0, h - 1);
        const y1 = clamp(y + dy + r, 0, h - 1) + 1;
        const area = (x1 - x0) * (y1 - y0);
        const mean = (k: number) =>
          (sums[k][y1 * stride + x1] - sums[k][y0 * stride + x1] - sums[k][y1 * stride + x0] + sums[k][y0 * stride + x0]) / area;
        const red = mean(0);
        const green = mean(1);
        const blue = mean(2);
        const variance = mean(3) - luminance(red, green, blue) ** 2;
        if (variance < best) {
          best = variance;
          out[i] = red;
          out[i + 1] = green;
          out[i + 2] = blue;
        }
      }
      out[i + 3] = 255;
    }
  }
  return out;
}

function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 2.5);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((a, b) => a + b);
  const across = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[y * w + clamp(x + k, 0, w - 1)] * kernel[k + r];
      across[y * w + x] = sum / total;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += across[clamp(y + k, 0, h - 1) * w + x] * kernel[k + r];
      out[y * w + x] = sum / total;
    }
  }
  return out;
}

function nearest(r: number, g: number, b: number, colors: Rgb[]): number {
  let best = Infinity;
  let index = 0;
  for (let i = 0; i < colors.length; i++) {
    const d = 2 * (r - colors[i][0]) ** 2 + 4 * (g - colors[i][1]) ** 2 + 3 * (b - colors[i][2]) ** 2;
    if (d < best) {
      best = d;
      index = i;
    }
  }
  return index;
}

/** Los `count` colores que mejor resumen la zona visible (k-medias). */
function pickPalette(pixels: Uint8ClampedArray, mask: Float32Array, count: number): Rgb[] {
  const samples: Rgb[] = [];
  for (let i = 0; i < mask.length; i += 7) {
    if (mask[i] > 0.5) samples.push([pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]);
  }
  if (samples.length === 0) return [[200, 160, 130]];
  samples.sort((a, b) => luminance(...a) - luminance(...b));
  let colors = Array.from({ length: count }, (_, i) => samples[Math.floor(((i + 0.5) / count) * samples.length)]);
  for (let round = 0; round < 10; round++) {
    const groups = colors.map(() => [0, 0, 0, 0]);
    for (const [r, g, b] of samples) {
      const group = groups[nearest(r, g, b, colors)];
      group[0] += r;
      group[1] += g;
      group[2] += b;
      group[3]++;
    }
    colors = colors.map((color, i) =>
      groups[i][3] ? (groups[i].slice(0, 3).map((sum) => sum / groups[i][3]) as Rgb) : color
    );
  }
  return colors;
}

const vivid = (color: Rgb): Rgb => {
  const l = luminance(...color);
  return color.map((v) => clamp((l + (v - l) * 1.28) * 1.04 + 4)) as Rgb;
};

/** Convierte una foto en dibujo de cómic: pocos colores planos y líneas de tinta. `mask` va de 0 a 1. */
export function drawAsComic(pixels: Uint8ClampedArray, mask: Float32Array, w: number, h: number): Uint8ClampedArray {
  const flat = flatten(flatten(pixels, w, h, 5), w, h, 3);
  const light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) light[i] = luminance(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);
  // Donde lo desenfocado es más claro que el detalle hay una línea oscura
  const fine = blur(light, w, h, 1.1);
  const coarse = blur(light, w, h, 2.4);
  const palette = pickPalette(flat, mask, 12);
  const inks = palette.map(vivid);

  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const color = inks[nearest(flat[i * 4], flat[i * 4 + 1], flat[i * 4 + 2], palette)];
    const line = clamp((coarse[i] - fine[i] - 3.75) / 3.5, 0, 1);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = color[k] + (INK[k] - color[k]) * line;
    out[i * 4 + 3] = clamp((mask[i] - 0.35) / 0.3, 0, 1) * 255;
  }
  return out;
}
