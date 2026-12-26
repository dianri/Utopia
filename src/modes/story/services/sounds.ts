import { soundEffects } from '../../../services/soundEffects';
import { between } from './chance';

type Options<T extends 'playSweep' | 'playNoise'> = Parameters<(typeof soundEffects)[T]>[0];
const playSweep = (options: Options<'playSweep'>) => soundEffects.playSweep(options);
const playNoise = (options: Options<'playNoise'>) => soundEffects.playNoise(options);

/** Cada personaje habla siempre en el mismo tono. */
const pitchOf = (who: string) => 210 + ([...who].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) % 9) * 32;

/** Sonidos del modo. Todos son cortos y se hacen en el momento: no hay archivos ni nada que quede sonando. */
export const sounds = {
  /** Murmullo de tebeo, más largo cuanto más larga es la frase. */
  voice(who: string, text: string) {
    const pitch = pitchOf(who);
    const syllables = Math.min(10, Math.ceil(text.length / 8));
    for (let i = 0; i < syllables; i++) {
      const from = pitch * between(0.88, 1.18);
      playSweep({ from, to: from * between(0.85, 1.15), seconds: 0.06, type: 'triangle', volume: 0.13, delay: i * 0.075 });
    }
  },
  page: () => playNoise({ from: 3200, to: 1400, seconds: 0.09, volume: 0.16 }),
  tap: () => playSweep({ from: 620, to: 420, seconds: 0.04, type: 'triangle', volume: 0.1 }),
  right() {
    playSweep({ from: 660, seconds: 0.1, volume: 0.16 });
    playSweep({ from: 990, seconds: 0.16, volume: 0.16, delay: 0.09 });
  },
  wrong: () => playSweep({ from: 260, to: 150, seconds: 0.22, type: 'square', volume: 0.09 }),
  mission() {
    [392, 523, 659, 784].forEach((from, i) => playSweep({ from, seconds: i === 3 ? 0.35 : 0.12, type: 'triangle', volume: 0.16, delay: i * 0.1 }));
  },
  step: () => playNoise({ from: between(800, 1100), to: 350, seconds: 0.05, volume: 0.24 }),
  cricket() {
    for (let i = 0; i < 4; i++) playSweep({ from: 4300, seconds: 0.03, volume: 0.02, delay: i * 0.055 });
  },
  siren() {
    for (let i = 0; i < 4; i++) playSweep({ from: i % 2 ? 620 : 830, seconds: 0.24, type: 'triangle', volume: 0.16, delay: i * 0.24 });
  },
  plug() {
    playNoise({ from: 2600, to: 900, seconds: 0.04, volume: 0.18 });
    playSweep({ from: 520, to: 780, seconds: 0.09, type: 'triangle', volume: 0.16, delay: 0.03 });
  },
  spark() {
    for (const delay of [0, 0.06, 0.15]) playNoise({ from: 6000, to: 2500, seconds: 0.05, volume: 0.28, delay });
    playSweep({ from: 120, to: 60, seconds: 0.25, type: 'sawtooth', volume: 0.12 });
  },
  lampOn() {
    playSweep({ from: 90, to: 360, seconds: 0.4, type: 'sawtooth', volume: 0.07 });
    [784, 1175].forEach((from, i) => playSweep({ from, seconds: 0.45, volume: 0.15, delay: 0.35 + i * 0.1 }));
  },
  thunk() {
    playSweep({ from: 170, to: 60, seconds: 0.14, volume: 0.4 });
    playNoise({ from: 1500, to: 500, seconds: 0.07, volume: 0.45 });
  },
  /** Interferencia de radio: menos ruido cuanta más señal, de 0 a 1. */
  radio: (signal: number) => playNoise({ from: between(1500, 4500), seconds: 0.08, volume: 0.05 + 0.17 * (1 - signal) }),
  signal: (level: number) => playSweep({ from: 440 + level * 110, seconds: 0.08, volume: 0.12 }),
  toss: () => playNoise({ from: 700, to: 2600, seconds: 0.22, volume: 0.4 }),
  clank() {
    for (const from of [1240, 1770, 2310]) playSweep({ from, to: from * 0.97, seconds: 0.18, type: 'square', volume: 0.035 });
  },
  puff: () => playNoise({ from: 1400, to: 250, seconds: 0.4, volume: 0.5 }),
  cough(who: number) {
    const from = 240 + who * 60;
    for (const delay of [0.12, 0.34, 0.5]) {
      playSweep({ from, to: from * 0.55, seconds: 0.11, type: 'sawtooth', volume: 0.09, delay });
      playNoise({ from: 1300, to: 600, seconds: 0.1, volume: 0.3, delay });
    }
  },
  pop() {
    playNoise({ from: 3500, to: 600, seconds: 0.09, volume: 0.6 });
    playSweep({ from: 420, to: 90, seconds: 0.12, type: 'square', volume: 0.12 });
  },
  boom() {
    playSweep({ from: 260, to: 70, seconds: 0.3, type: 'square', volume: 0.2 });
    playNoise({ from: 2400, to: 250, seconds: 0.45, volume: 0.6 });
  },
  fizz: () => playNoise({ from: 5200, to: 2200, seconds: 0.25, volume: 0.25 }),
  /** Un susto. */
  boo() {
    playSweep({ from: 190, to: 90, seconds: 0.5, type: 'sawtooth', volume: 0.16 });
    playSweep({ from: 870, to: 1240, seconds: 0.28, type: 'square', volume: 0.06, delay: 0.04 });
  },
  /** Una cuerda de guitarra, a tantos semitonos de la más grave. */
  guitar(pitch: number) {
    const from = 262 * 2 ** (pitch / 12);
    playSweep({ from, seconds: 0.55, type: 'triangle', volume: 0.24 });
    playSweep({ from: from * 2, seconds: 0.3, type: 'triangle', volume: 0.08 });
    playNoise({ from: 3000, to: 900, seconds: 0.03, volume: 0.08 });
  },
  badString: () => playSweep({ from: 148, to: 136, seconds: 0.2, type: 'sawtooth', volume: 0.09 }),
  gag() {
    for (const delay of [0, 0.28]) {
      playSweep({ from: 210, to: 95, seconds: 0.24, type: 'sawtooth', volume: 0.14, delay });
      playNoise({ from: 700, to: 300, seconds: 0.2, volume: 0.25, delay });
    }
  },
  bark() {
    for (const delay of [0, 0.2]) {
      playSweep({ from: 520, to: 210, seconds: 0.13, type: 'sawtooth', volume: 0.16, delay });
      playNoise({ from: 1500, to: 600, seconds: 0.08, volume: 0.25, delay });
    }
  },
  whistle() {
    for (const delay of [0, 0.16]) playSweep({ from: 2350, to: 2450, seconds: delay ? 0.3 : 0.1, volume: 0.09, delay });
  },
  sizzle: () => playNoise({ from: between(4200, 5600), to: 3000, seconds: 0.35, volume: 0.07 }),
  card: () => playNoise({ from: 2600, to: 3800, seconds: 0.06, volume: 0.2 }),
  /** Un acorde suave y distinto para cada línea. */
  chord(count: number) {
    [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]][count % 4].forEach((from, i) =>
      playSweep({ from: from * 2, seconds: 1.4, type: 'triangle', volume: 0.09, delay: i * 0.14 })
    );
  },
  rip: () => playNoise({ from: 900, to: 4200, seconds: 0.26, volume: 0.4 }),
  gulp() {
    for (const delay of [0, 0.17, 0.34]) playSweep({ from: 300, to: 520, seconds: 0.09, volume: 0.22, delay });
  },
  heave: () => playNoise({ from: 900, to: 350, seconds: 0.14, volume: 0.5 }),
  punches() {
    for (let i = 0; i < 6; i++) playSweep({ from: between(260, 420), to: 110, seconds: 0.09, volume: 0.28, delay: i * 0.13 });
  },
  slip: () => playSweep({ from: 1300, to: 280, seconds: 0.45, volume: 0.13 }),
  /** Con armónicos: los altavoces de un móvil no dan los graves. */
  engine: () => playSweep({ from: between(115, 135), to: 85, seconds: 0.11, type: 'sawtooth', volume: 0.09 }),
  brakes: () => playSweep({ from: 1500, to: 900, seconds: 0.4, type: 'sawtooth', volume: 0.07 }),
  till() {
    playNoise({ from: 5000, seconds: 0.04, volume: 0.14 });
    [1568, 2093].forEach((from, i) => playSweep({ from, seconds: 0.4, volume: 0.1, delay: 0.05 + i * 0.07 }));
  },
  stamp() {
    playSweep({ from: 130, to: 45, seconds: 0.18, volume: 0.5, delay: 0.45 });
    playNoise({ from: 1200, to: 400, seconds: 0.1, volume: 0.5, delay: 0.45 });
  },
  sparkle() {
    [1047, 1319, 1568, 2093, 2637].forEach((from, i) => playSweep({ from, seconds: 0.4, volume: 0.1, delay: i * 0.09 }));
  },
  cheer() {
    for (let i = 0; i < 5; i++) playNoise({ from: between(900, 1500), to: between(1200, 2200), seconds: 0.5, volume: 0.22, delay: i * 0.16 });
  },
  shutter() {
    playNoise({ from: 4000, to: 1500, seconds: 0.04, volume: 0.2 });
    playNoise({ from: 2500, to: 900, seconds: 0.06, volume: 0.16, delay: 0.09 });
  },
};
