/** Canción de guitarra: tres cuerdas y notas que caen, una o dos por palabra. Tiempos en segundos. */
export const STRINGS = 3;
/** Lo que tarda una nota en bajar hasta su botón. */
export const FALL = 2.3;
/** La nota vale mientras toque el círculo de su botón, aunque sea por el borde: segundos antes y después de estar centrada. */
export const EARLY = 0.75;
export const LATE = 0.6;
export const MOST_MISSES = 9;
/** Lo que se sigue viendo una nota después de su momento. */
const GONE = 0.8;
/** Veces que se canta: segundos entre notas y notas por palabra. */
const ROUNDS = [
  { beat: 1, perWord: 1 },
  { beat: 0.85, perWord: 1 },
  { beat: 0.7, perWord: 2 },
];
const REST = 1.2;
/** Una cuerda tocada a destiempo se queda muda un momento: aporrear no sirve. */
const MUTE = 0.4;
/** Semitonos sobre la nota más grave. */
const TUNE = [0, 4, 7, 9, 7, 4, 5, 9, 7, 5, 4, 0];

export interface Note {
  id: number;
  /** Palabra de la letra que se canta con ella. */
  word: number;
  string: number;
  pitch: number;
  at: number;
  result?: 'hit' | 'missed';
}

export interface Song {
  clock: number;
  notes: Note[];
  misses: number;
  /** Hasta cuándo está muda cada cuerda. */
  muted: number[];
}

const stringOf = (pitch: number) => (pitch < 4 ? 0 : pitch < 7 ? 1 : 2);

export function newSong(words: number): Song {
  const notes: Note[] = [];
  let at = FALL + 0.4;
  for (const { beat, perWord } of ROUNDS) {
    for (let i = 0; i < words * perWord; i++) {
      const pitch = TUNE[(i * (perWord === 1 ? 2 : 1) + (i % 2)) % TUNE.length];
      notes.push({ id: notes.length, word: Math.floor(i / perWord), string: stringOf(pitch), pitch, at });
      at += beat;
    }
    at += REST;
  }
  return { clock: 0, notes, misses: 0, muted: [0, 0, 0] };
}

/** Por dónde va una nota: 1 es su botón. */
export const fallOf = (song: Song, note: Note) => 1 - (note.at - song.clock) / FALL;
export const visibleNotes = (song: Song) =>
  song.notes.filter((note) => note.result !== 'hit' && note.at - song.clock < FALL && song.clock - note.at < GONE);
/** La palabra que se está cantando: la de la última nota que ha llegado, o -1 antes de empezar y entre una vez y otra. */
export function wordOf(song: Song) {
  const note = song.notes.findLast(({ at }) => at - 0.12 <= song.clock);
  return note && song.clock - note.at < 1.2 ? note.word : -1;
}
export const isOver = (song: Song) => song.clock > song.notes[song.notes.length - 1].at + GONE;

/** Pasa el tiempo. Devuelve cuántas notas se han escapado. */
export function passSongTime(song: Song, seconds: number): number {
  song.clock += seconds;
  const late = song.notes.filter((note) => !note.result && song.clock - note.at > LATE);
  late.forEach((note) => (note.result = 'missed'));
  song.misses += late.length;
  return late.length;
}

/** Toca una cuerda. Devuelve la nota acertada, o null si no tocaba. */
export function pluck(song: Song, string: number): Note | null {
  if (song.clock < song.muted[string]) return null;
  const note = song.notes.find((candidate) => !candidate.result && candidate.string === string && candidate.at - song.clock <= EARLY);
  if (!note) {
    song.muted[string] = song.clock + MUTE;
    return null;
  }
  note.result = 'hit';
  return note;
}
