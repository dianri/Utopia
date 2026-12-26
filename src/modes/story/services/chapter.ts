import { ensureAnonymousAuth, supabase } from '../../../lib/supabase';
import type { AvatarId } from './avatars';
import type { StoryCast } from './roles';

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
  /** Cactus en mitad de la calle: pinchan el globo. */
  cacti?: Point[];
  /** Cerros: centro y radio. */
  hills?: [number, number, number][];
  labels?: [number, number, string][];
  landmarks?: [number, number, 'tower' | 'chapel' | 'church' | 'home' | 'bar' | 'camp' | 'fire' | 'fountain' | 'tractor' | 'cave' | 'wall'][];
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
  /** El monstruo está hecho de hilos enredados. */
  tangled?: boolean;
  /** El monstruo es de niebla. */
  misty?: boolean;
}

export interface CastMember {
  name: string;
  look: Look;
  balloon?: Balloon;
  /** Quien hace de este personaje, si es alguien que juega. */
  person?: { role: string; nickname: string; avatar: string; portrait: string | null };
}

export interface Line {
  /** Clave de `cast`, `me` para quien juega o nada si lo cuenta el narrador. */
  who?: string;
  text: string;
  /** Pistas de las que habla. */
  icons?: ClueIcon[];
}

export interface Choice {
  text: string;
  reply: string;
  ok?: boolean;
}

/** Pistas y objetos que se llevan encima. */
export type ClueIcon =
  | 'napkin' | 'shells' | 'footprints' | 'whistle'
  | 'blanket' | 'batteries' | 'omelette' | 'keyRing' | 'keyStem' | 'keyTeeth' | 'key';

/** Lo que de lejos, y a oscuras, parece otra cosa. */
export type ShadeKind = 'plants' | 'tractor' | 'scarecrow' | 'sheep' | 'bag' | 'sign' | 'stump';

/** Dibujos de las cartas. */
export type PictureKind = 'lamp' | 'cola' | 'blanket' | 'plants' | 'tractor' | 'guitar' | 'wall' | 'spider';

/** Premio del recuento. `from` es cómo se gana: bien en un juego, con el globo sin pinchar, con el amuleto o siempre. */
export interface Title {
  id: string;
  from: Merit | 'balloon' | 'charm' | 'always';
  name: string;
  text: string;
}

/** Juegos en los que se puede quedar especialmente bien. */
export type Merit = 'volley' | 'grill' | 'pairs' | 'showdown';

export interface Stop {
  id: string;
  at: Point;
  who?: string;
  label: string;
  /** Si es una pieza de la antena, se dibuja junto al nombre. */
  part?: AntennaPart;
  /** Si es una pista, su dibujo. */
  icon?: ClueIcon;
  /** Ya está pintado y rotulado en el mapa: no lleva cartel. */
  isPainted?: boolean;
  /** De lejos solo se ve una sombra. */
  shade?: ShadeKind;
  /** Ya se sabe qué era la sombra. */
  isKnown?: boolean;
  /** Lo que pide para dar algo a cambio, y lo que dice si aún no se lleva. */
  needs?: ClueIcon;
  early?: Line[];
  gives?: ClueIcon;
  lines: Line[];
  /** Hay que acertar con una para seguir. */
  choices?: Choice[];
}

interface StepBase {
  /** Nombre de la misión; los pasos seguidos con el mismo nombre forman una. */
  mission?: string;
  /** Punto del mapa en el que aparece quien juega al empezar el paso. */
  at?: Point;
  /** Con el mapa a oscuras. */
  night?: boolean;
  /** Mesa puesta en el mapa, con la comida o ya sin ella. */
  table?: { at: Point; isEmpty?: boolean };
}

/** Se contesta con un número. */
export interface Question {
  text: string;
  number: number;
  /** De 1, la más fácil, a 3. */
  level?: number;
}

/** Lo común a los minijuegos de reto: qué se dice al empezar, al ganar y al perder. */
interface Contest {
  title: string;
  text: string;
  won: string;
  lost: string;
}

export type Step = StepBase &
  (
    | { type: 'talk'; lines: Line[]; /** Hay que acertar con una para seguir. */ choices?: Choice[] }
    | { type: 'balloon'; title: string; text: string }
    | { type: 'visit'; goal: string; stops: Stop[]; /** Lo que se lleva al empezar, si hay cambios. */ bag?: ClueIcon[] }
    | {
        type: 'lamps';
        goal: string;
        start: Point;
        lamps: Point[];
        patrols: Point[][];
        /** Lo que se habla cada vez que pillan a quien juega, y la multa que le cae. */
        caught: Line[][];
        fines: Fine[];
        /** Con tantas encendidas sin que le hayan pillado, la siguiente es una encerrona. */
        ambushAt?: number;
      }
    | {
        /** Duelo de cuerda al mejor de tres. */
        type: 'tug';
        title: string;
        text: string;
        rival: string;
        /** Quiénes tiran al otro lado; si falta, solo `rival`. */
        team?: string[];
        taunts: string[];
        /** Lo que dicen al pegar un tirón fuerte, al resbalar y al pelearse entre ellos. */
        yank: string;
        slip: string;
        fight: string;
        lost: string;
      }
    | {
        type: 'chase';
        goal: string;
        who: string;
        start: Point;
        /** Una por golpe: lo que dice y cómo se le contesta. */
        rounds: { line: string; choices: Choice[] }[];
      }
    | {
        /** Montar una antena pieza a pieza y orientarla hacia cada zona. */
        type: 'antenna';
        build: AntennaBuild;
        title: string;
        text: string;
        zones: string[];
      }
    | {
        /** Colar bolas de humo por las ventanas cuando alguien se asoma. */
        type: 'throw';
        title: string;
        text: string;
        sign: string;
        team: string[];
        /** Quien también se asoma sin tener la culpa, y lo que dice si le dan. */
        bystander: string;
        oops: string;
        taunts: string[];
        won: string;
      }
    | {
        /** Un coche que se desvía: hay que ordenar la frase antes de que pare. */
        type: 'ride';
        title: string;
        text: string;
        driver: string;
        from: string;
        to: string;
        shop: string;
        detours: Detour[];
        won: string;
      }
    | (Contest & {
        /** Robar colas de zorro por la espalda, midiendo el aliento y evitando el barro, hasta quedarse con todas. */
        type: 'tails';
        rivals: string[];
        /** Lo que se oye al robar una y al perderla. */
        stole: string[];
        robbed: string[];
      })
    | (Contest & {
        /** Pasarse en corro un globo que se infla hasta reventar: se suelta acertando un número. */
        type: 'potato';
        ring: string[];
        /** Los del corro que copian: aciertan enseguida. */
        cheats: string[];
        questions: Question[];
        /** Lo que dicen al reventarle a alguien del corro y a quien juega. */
        popped: string[];
        soaked: string[];
      })
    | (Contest & {
        /** Carrera: subir un cerro midiendo las fuerzas, beber arriba y bajar saltando. */
        type: 'hill';
        rival: string;
        /** El rival sube con las dos manos ocupadas. */
        isCarefree?: boolean;
        /** Quien se queda abajo mirando, y lo que se gritan durante la carrera. */
        watcher?: string;
        shouts?: Line[];
        /** Lo que se dice al quedarse sin fuerzas, al fallar en la fuente por mucho chorro o por poco, y al tropezar. */
        exhausted: string;
        eye: string;
        dry: string;
        tripped: string;
      })
    | (Contest & {
        /** Tirar migas a los del otro lado de la mesa y esquivar las suyas. */
        type: 'crumbs';
        team: string[];
        hits: string[];
        splats: string[];
        treat: string;
        /** Al coger una morcilla. */
        healed: string;
      })
    | (Contest & {
        /** Apagar las ascuas que saltan a una mantita. */
        type: 'embers';
        thrower: string;
        /** Lo que se dice al lanzar un petardo, al apagarlo en el aire y al quemarse la mantita. */
        crackers: string[];
        caught: string;
        holes: string[];
        /** Al tocar uno de los que no se apagan. */
        big: string;
        /** Quien llora si se quema, lo que le dice cada cual y cómo acaba. */
        child: string;
        cheers: Line[];
        calm: string;
      })
    | (Contest & {
        /** Descubrir con una linterna qué son unas sombras, sin que llegue la que sí es un monstruo. */
        type: 'torch';
        shades: { kind: ShadeKind; text: string }[];
        monster: string;
        /** Al alumbrar al monstruo y al llevarse un susto. */
        repelled: string;
        scared: string[];
      })
    | {
        /** Alguien pide una palabra que solo saben unos pocos. Se puede seguir sin ella. */
        type: 'password';
        title: string;
        text: string;
        who: string;
        word: string;
        /** De qué va la palabra, siempre a la vista. */
        clue: string;
        wrong: string[];
        right: string;
        /** Texto del botón para no contestar. */
        skip: string;
      }
    | (Contest & {
        /** Tocar cada cuerda de la guitarra cuando le llega su nota. */
        type: 'song';
        band: string[];
        /** La letra, palabra a palabra. Se canta tres veces. */
        words: string[];
        /** Lo que se canta en grande al terminar, línea a línea. */
        finale: string[];
        missed: string[];
      })
    | (Contest & {
        /** Pelea contra un muro: saltar con la fuerza justa. */
        type: 'wall';
        enemy: string;
        attacks: string[];
        falls: string[];
      })
    | (Contest & {
        /** Llevar en coche a alguien dormido, esquivando baches para que no se despierte. */
        type: 'drive';
        sleeper: string;
        /** Lo que dice con cada bote. */
        jolts: string[];
        /** Al llegar sigue durmiendo: lo que se cuenta y lo que se le dice para despertarlo. */
        arrived: string;
        wake: string;
        /** Lo que suena después. */
        splash: string;
      })
    | (Contest & {
        /** Cruzar una cueva agachándose, con lo que cuelga del techo detrás. */
        type: 'cave';
        bumps: string[];
        /** Cuando se despiertan. */
        woken: string;
      })
    | (Contest & {
        /** Esconderse en un agujero con un perro: la bengala aleja al monstruo y al perro hay que calmarlo. */
        type: 'hideout';
        monster: string;
        scared: string[];
        bark: string;
        burnt: string;
      })
    | {
        /** Alguien sale de una cueva entre una nube de humo. */
        type: 'entrance';
        who: string;
        title: string;
        text: string;
      }
    | (Contest & {
        /** Deshacer los nudos de un monstruo hecho de hilos. */
        type: 'tangle';
        monster: string;
        captive: string;
        taunts: string[];
        untied: string[];
        /** Lo que se dice si se trae el amuleto de la palabra. */
        charm: string;
      })
    | (Contest & {
        /** Voleibol contra dos rivales. */
        type: 'volley';
        rivals: string[];
        /** Lo que dicen al perder un punto y al ganarlo. */
        lostPoint: string[];
        wonPoint: string[];
      })
    | (Contest & {
        /** Dar la vuelta a la carne en su punto y servirla. */
        type: 'grill';
        /** Quienes esperan junto al fuego y lo que dicen. */
        guests: string[];
        asks: string[];
        burnt: string[];
        raw: string;
      })
    | (Contest & {
        /** Juntar parejas de dibujos mientras el rival cambia cartas de sitio. */
        type: 'pairs';
        foe: string;
        pictures: { kind: PictureKind; text: string }[];
        swaps: string[];
      })
    | (Contest & {
        /** Última pelea, por rondas: coger piedras y esquivar la niebla. Cada ronda ganada enciende una luz. */
        type: 'showdown';
        foe: string;
        /** Quienes se van sumando, uno por ronda. */
        helpers: string[];
        rounds: { taunt: string; title: string; memory: string }[];
        hurts: string[];
      })
    | {
        /** Toda la gente a la mesa. Se cuenta algo línea a línea y se suelta el globo. */
        type: 'farewell';
        crowd: string[];
        lines: string[];
        release: string;
        last: string;
      }
    | { type: 'awards'; title: string; text: string; list: string; titles: Title[] }
    | { type: 'stone'; name: string; color: string; title: string; text: string }
    | { type: 'end'; title: string; text: string; crowd: string[] }
  );

export type AntennaPart = 'mast' | 'dish' | 'cable' | 'router';

export interface AntennaBuild {
  title: string;
  text: string;
  parts: {
    part: AntennaPart;
    name: string;
    /** Lo que tiene que estar puesto antes, y lo que se dice si aún no lo está. */
    needs?: AntennaPart[];
    early?: string;
    placed: string;
  }[];
  /** Lo que se dice al ponerlas donde no van. */
  misfits: string[];
}

export interface Fine {
  reason: string;
  price: string;
  stamp: string;
  /** Texto del botón. */
  pay: string;
}

export type Purchase = 'cola' | 'snacks' | 'umbrella' | 'ice' | 'torch' | 'plant' | 'mop' | 'melon';

export interface Detour {
  line: string;
  pieces: string[];
  shout: string;
  /** Lo que dice quien conduce mientras compra, frase a frase. */
  calm: string[];
  items: Purchase[];
  bought: string;
  /** Para igualmente, aunque se le diga la frase. */
  stopsAnyway?: boolean;
}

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
  /** Lo pintado a mano encima, en el formato de `balloonArt.ts`. */
  drawing?: string;
  /** Tiritas de cuando se ha pinchado. */
  patches?: number;
}

export interface ChapterState {
  balloon?: Balloon;
  /** Lo ya hecho dentro del paso actual. */
  done?: string[];
  at?: Point;
  /** La patrulla ya le ha pillado alguna vez. */
  fined?: boolean;
  /** Ya ha usado su escapatoria. */
  escaped?: boolean;
  /** Acertó la palabra y lleva un amuleto. */
  hasCharm?: boolean;
  /** Juegos en los que ha quedado especialmente bien. */
  merits?: Merit[];
  /** Título elegido en el recuento. */
  title?: string;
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
  /** Ya se puede jugar, pero falta terminar el anterior. */
  is_waiting?: boolean;
  title?: string;
  content?: ChapterContent;
}

export interface StoryData {
  chapters: ChapterInfo[];
  progress: Progress[];
}

/** Alguien que juega y el último capítulo que ha empezado, si ha empezado alguno. */
export interface StoryPlayer {
  nickname: string;
  avatar: string;
  is_me: boolean;
  chapter: number | null;
  step: number | null;
  /** El título que eligió en el recuento, si ya ha llegado. */
  title?: string | null;
  /** Su personaje en el reparto, si tiene. */
  role?: string | null;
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

/** Los premios que ha ganado quien juega. */
export const earnedTitles = ({ titles }: StepOf<'awards'>, { merits = [], balloon }: ChapterState, hasCharm: boolean) =>
  titles.filter(({ from }) => {
    if (from === 'always') return true;
    if (from === 'charm') return hasCharm;
    if (from === 'balloon') return balloon !== undefined && !balloon.patches;
    return merits.includes(from);
  });

/** El globo de quien juega: el de este capítulo o, si aquí no se hace ninguno, el último que hizo en otro. */
export function balloonFor(story: StoryData, { chapter, content }: OpenChapter): Balloon | undefined {
  const own = progressOf(story, chapter).state.balloon;
  if (own || content.steps.some(({ type }) => type === 'balloon')) return own;
  return [...story.progress].sort((a, b) => b.chapter - a.chapter).find(({ state }) => state.balloon)?.state.balloon;
}

/** Lo que se lleva encima en un paso con cambios, según con quién se ha cambiado ya. */
export function bagOf({ bag = [], stops }: StepOf<'visit'>, done: string[]): ClueIcon[] {
  return done.reduce((items, id) => {
    const stop = stops.find((candidate) => candidate.id === id);
    if (!stop) return items;
    return [...items.filter((item) => item !== stop.needs), ...(stop.gives ? [stop.gives] : [])];
  }, bag);
}

export const missionNames = (steps: Step[]) => [...new Set(steps.flatMap(({ mission }) => mission ?? []))];

/** Por dónde se empieza al jugar una misión suelta: su primer paso y dónde habría acabado la anterior. */
export function missionStart({ steps, start }: ChapterContent, mission: string): { step: number; at: Point } {
  const first = steps.findIndex((step) => step.mission === mission);
  const at = steps.slice(0, first).reduce<Point>((last, step) => {
    if (step.type === 'visit') return step.stops[step.stops.length - 1].at;
    return ('start' in step ? step.start : step.at) ?? last;
  }, start);
  return { step: first, at: steps[first].at ?? at };
}

/** Misión del paso actual y cuántas hay. Null si el paso no es de ninguna. */
export function missionAt(steps: Step[], index: number) {
  const names = missionNames(steps);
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
/** Reparto de la historia. A quien no tiene personaje se le da uno. */
export const joinCast = () => call<StoryCast | null>('join_story_cast');
export const unlockCasting = (key: string) => call<'ok' | 'wrong' | 'wait'>('unlock_story_casting', { p_key: key });
/** Falso si no se ha acertado antes la clave. */
export const assignRole = (player: string, role: string | null) =>
  call<boolean>('assign_story_role', { p_player: player, p_role: role });
export const fetchPlayers = () => call<StoryPlayer[]>('list_story_players');

/** Falso si el perfil se ha abierto en otro móvil. */
export const saveProgress = ({ chapter, step, state }: Progress) =>
  call<boolean>('save_story_progress', { p_chapter: chapter, p_step: step, p_state: state });
