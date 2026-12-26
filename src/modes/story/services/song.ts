/** Canción de guitarra: tres cuerdas y notas que caen. Tiempos en segundos. */
export const STRINGS = 3;
/** Lo que tarda una nota en bajar hasta la raya. */
export const FALL = 1.9;
/** Lo que se perdona al tocar antes o después. */
export const GRACE = 0.21;
export const MOST_MISSES = 9;
/** Lo que se sigue viendo una nota después de su momento. */
const GONE = 0.35;
/** Entre notas, una estrofa más rápida que otra, y el descanso entre ellas. */
const BEATS = [0.66, 0.56, 0.48];
const REST = 1.1;
/** Semitonos de cada estrofa; un silencio es null. */
const TUNE = [
  [0, 4, 7, 4, null, 0, 4, 7, 9, 7],
  [9, 7, 4, 7, null, 5, 4, 2, 5, 4, 0],
  [0, 4, 7, 12, 9, null, 7, 9, 7, 4, 2, 4, 0],
];

export interface Note {
  id: number;
  verse: number;
  string: number;
  /** Semitonos sobre la nota más grave. */
  pitch: number;
  at: number;
  result?: 'hit' | 'missed';
}

export interface Song {
  clock: number;
  notes: Note[];
  /** Notas que se han pasado o se han tocado a destiempo. */
  misses: number;
}

const stringOf = (pitch: number) => (pitch < 4 ? 0 : pitch < 7 ? 1 : 2);

export function newSong(): Song {
  const notes: Note[] = [];
  let at = FALL + 0.4;
  TUNE.forEach((verse, i) => {
    for (const pitch of verse) {
      if (pitch !== null) notes.push({ id: notes.length, verse: i, string: stringOf(pitch), pitch, at });
      at += BEATS[i];
    }
    at += REST;
  });
  return { clock: 0, notes, misses: 0 };
}

/** Las que se ven, y por dónde van: 1 es la raya. */
export const fallOf = (song: Song, note: Note) => 1 - (note.at - song.clock) / FALL;
export const visibleNotes = (song: Song) =>
  song.notes.filter((note) => note.result !== 'hit' && note.at - song.clock < FALL && song.clock - note.at < GONE);
export const verseOf = (song: Song) => (song.notes.find((note) => note.at + GONE > song.clock) ?? song.notes[song.notes.length - 1]).verse;
export const isOver = (song: Song) => song.clock > song.notes[song.notes.length - 1].at + GONE;

/** Pasa el tiempo. Devuelve cuántas notas se han escapado. */
export function passSongTime(song: Song, seconds: number): number {
  song.clock += seconds;
  const late = song.notes.filter((note) => !note.result && song.clock - note.at > GRACE);
  late.forEach((note) => (note.result = 'missed'));
  song.misses += late.length;
  return late.length;
}

/** Toca una cuerda. Devuelve la nota acertada, o null si no tocaba. */
export function pluck(song: Song, string: number): Note | null {
  const [note] = song.notes
    .filter((candidate) => !candidate.result && candidate.string === string && Math.abs(candidate.at - song.clock) <= GRACE)
    .sort((a, b) => Math.abs(a.at - song.clock) - Math.abs(b.at - song.clock));
  if (!note) {
    song.misses += 1;
    return null;
  }
  note.result = 'hit';
  return note;
}
