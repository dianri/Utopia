import { ensureAnonymousAuth, supabase } from '../../../lib/supabase';
import type { AvatarId } from './avatars';

/**
 * Forma de un capítulo. Los textos no están en el código: vienen de `story_chapters`.
 * Un capítulo es una lista de pasos que `Chapter.tsx` va enseñando.
 */
export type Point = [x: number, y: number];

export interface TownData {
  /** En metros, como todas las posiciones. */
  width: number;
  height: number;
  /** Ancho y puntos de cada calle. */
  roads: [number, Point[]][];
  parks: Point[][];
  /** 1 si es una superficie, 0 si es una línea. */
  water: [0 | 1, Point[]][];
  /** Centro, fachada, fondo, giro y color. */
  houses: [number, number, number, number, number, number][];
  trees: Point[];
  credit: string;
}

/** Aspecto de un personaje. Lo que falta sale del disfraz `base`. */
export interface Look {
  base?: AvatarId;
  cape?: string;
  tunic?: string;
  gloves?: string;
  scarf?: string;
  hair?: string;
  skin?: string;
  /** Sombrero de ese disfraz; sin él, a pelo. */
  hat?: AvatarId;
  longHair?: boolean;
  mean?: boolean;
  /** No es una persona: monstruo de este color. */
  creature?: string;
}

export interface CastMember {
  name: string;
  look: Look;
}

export interface Line {
  /** Clave de `cast`, `me` para quien juega o nada si lo cuenta el narrador. */
  who?: string;
  text: string;
}

export interface Choice {
  text: string;
  reply: string;
  ok?: boolean;
}

export interface Stop {
  id: string;
  at: Point;
  who?: string;
  label: string;
  lines: Line[];
  /** Hay que acertar con una para seguir. */
  choices?: Choice[];
}

interface StepBase {
  /** Nombre de la misión; los pasos seguidos con el mismo nombre forman una. */
  mission?: string;
}

export type Step = StepBase &
  (
    | { type: 'talk'; lines: Line[] }
    | { type: 'balloon'; title: string; text: string }
    | { type: 'visit'; goal: string; stops: Stop[] }
    | { type: 'lamps'; goal: string; start: Point; lamps: Point[]; patrol: Point[]; caught: Line[][] }
    | { type: 'tug'; title: string; text: string; rival: string; taunts: string[]; lost: string }
    | {
        type: 'chase';
        goal: string;
        who: string;
        start: Point;
        /** Una por golpe: lo que dice y cómo se le contesta. */
        rounds: { line: string; choices: Choice[] }[];
      }
    | { type: 'stone'; name: string; color: string; title: string; text: string }
    | { type: 'end'; title: string; text: string; crowd: string[] }
  );

export type StepOf<T extends Step['type']> = Extract<Step, { type: T }>;

export interface ChapterContent {
  /** Clave de `story_maps`. */
  map: string;
  start: Point;
  cast: Record<string, CastMember>;
  steps: Step[];
}

export interface Balloon {
  color: string;
  pattern: string;
}

export interface ChapterState {
  balloon?: Balloon;
  /** Lo ya hecho dentro del paso actual. */
  done?: string[];
  at?: Point;
}

export interface Progress {
  chapter: number;
  step: number;
  state: ChapterState;
}

/** `title` y `content` solo llegan cuando está abierto. */
export interface ChapterInfo {
  chapter: number;
  opens_at: string;
  title?: string;
  content?: ChapterContent;
}

export interface StoryData {
  chapters: ChapterInfo[];
  progress: Progress[];
}

export interface OpenChapter extends ChapterInfo {
  title: string;
  content: ChapterContent;
}

export const isOpen = (info: ChapterInfo): info is OpenChapter => info.content !== undefined;

export const progressOf = (story: StoryData, chapter: number): Progress =>
  story.progress.find((entry) => entry.chapter === chapter) ?? { chapter, step: 0, state: {} };

/** Piedras ganadas, con su recuerdo: son los pasos `stone` ya superados. */
export const wonStones = (story: StoryData) =>
  story.chapters
    .filter(isOpen)
    .flatMap(({ chapter, content }) => content.steps.slice(0, progressOf(story, chapter).step))
    .filter((step): step is StepOf<'stone'> => step.type === 'stone');

/** Misión del paso actual y cuántas hay. Null si el paso no es de ninguna. */
export function missionAt(steps: Step[], index: number) {
  const names = [...new Set(steps.flatMap(({ mission }) => mission ?? []))];
  const name = steps[index]?.mission;
  return name ? { name, number: names.indexOf(name) + 1, total: names.length } : null;
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  await ensureAnonymousAuth();
  const { data, error } = await (supabase.rpc as any)(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const fetchStory = () => call<StoryData | null>('get_story');
export const fetchTown = (id: string) => call<TownData | null>('get_story_map', { p_id: id });

/** Falso si el perfil se ha abierto en otro móvil. */
export const saveProgress = ({ chapter, step, state }: Progress) =>
  call<boolean>('save_story_progress', { p_chapter: chapter, p_step: step, p_state: state });
