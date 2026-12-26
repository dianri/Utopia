import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balloonFor, earnedTitles, missionAt, missionStart } from '../src/modes/story/services/chapter';
import type { ChapterContent, OpenChapter, StepOf, TownData } from '../src/modes/story/services/chapter';
import { buildStreets, findPath, nearestNode } from '../src/modes/story/services/streets';
import { server } from './support/fakeSupabase';
import { HITS_TO_WIN, newCrumbFight, passCrumbTime } from '../src/modes/story/services/crumbFight';
import { catchCracker, CRACKERS, isSafe, MOST_HOLES, newEmberWatch, passEmberTime, putOut } from '../src/modes/story/services/embers';
import { isInMud, ME as FOX, MUD, newTailHunt, passTailTime, rivalsLeft, tailTip } from '../src/modes/story/services/foxTails';
import { drink, jetOf, jump, newHillRace, passHillTime, ROCKS, SIP, TOP } from '../src/modes/story/services/hillRace';
import { isPotatoWon, ME as HOLDING, newHotPotato, passPotatoTime, sayNumber } from '../src/modes/story/services/hotPotato';
import { isCaught, isOut, isUnderLow, newCaveRun, passCaveTime } from '../src/modes/story/services/cave';
import { isDawn, MOST_SCARES as MOST_BOOS, newHideout, passHideoutTime, stroke } from '../src/modes/story/services/hideout';
import { CAR_Y, heightOf, isHome, MOST_JOLTS, newDrive, passDriveTime } from '../src/modes/story/services/drive';
import { isOver, newSong, passSongTime, pluck } from '../src/modes/story/services/song';
import { newGrill, passGrillTime, stageOf, TO_SERVE, touchPiece } from '../src/modes/story/services/grill';
import { castPeople, faceOf, notCast } from '../src/modes/story/services/roles';
import { cover, isAllPaired, newPairs, turnUp } from '../src/modes/story/services/pairs';
import { FEW_HURTS, isBeaten, newShowdown, passShowdownTime, spotOf } from '../src/modes/story/services/showdown';
import { isVolleyOver, newVolley, passVolleyTime, POINTS } from '../src/modes/story/services/volley';
import { crossed, isCrossing, isUntangled, newTangle, passTangleTime } from '../src/modes/story/services/tangle';
import { FIELD, isAllFound, newTorchHunt, passTorchTime } from '../src/modes/story/services/torch';
import { grab, HEIGHT, newClimb, passClimbTime } from '../src/modes/story/services/wall';
import { Password } from '../src/modes/story/components/Password';
import { pauseFor, readMessage } from '../src/modes/story/services/companions';
import { takeSnapshot } from '../src/modes/story/services/snapshot';
import { Comfort } from '../src/modes/story/components/Comfort';
import { BalloonPop } from '../src/modes/story/components/BalloonPop';
import { Antenna } from '../src/modes/story/components/Antenna';
import { Ride } from '../src/modes/story/components/Ride';
import { extendStroke, INKS, isFull, readDrawing, startStroke, undoStroke } from '../src/modes/story/services/balloonArt';
import { hitWindow, landing, newWindows, passWindows } from '../src/modes/story/services/throwing';
import { isDistracted, markOf, newTug, passTime, tug, zoneOf } from '../src/modes/story/services/tug';
import { advance, click, isVisible, ME, openApp, type, waitUntil } from './support/game';

vi.mock('../src/modes/story/services/snapshot', () => ({ takeSnapshot: vi.fn() }));

// Una manzana cuadrada con una calle que la cruza
const TOWN: TownData = {
  width: 300, height: 300, parks: [], water: [], houses: [], trees: [], credit: 'Mapa de prueba',
  roads: [
    [8, [[20, 20], [280, 20], [280, 280], [20, 280], [20, 20]]],
    [6, [[20, 20], [280, 280]]],
  ],
};

const CONTENT: ChapterContent = {
  map: 'prueba',
  start: [20, 20],
  cast: { ana: { name: 'Personaje', look: {} }, bicho: { name: 'Bicho', look: { creature: '#888' } } },
  steps: [
    { type: 'talk', mission: 'Uno', lines: [{ text: 'Empieza' }, { who: 'me', text: 'Vamos' }] },
    { type: 'balloon', mission: 'Uno', title: 'Tu globo', text: 'Elige' },
    {
      type: 'visit', mission: 'Dos', goal: 'Busca', stops: [
        { id: 'a', at: [280, 20], who: 'ana', label: 'Persona A', lines: [{ who: 'ana', text: 'Hola' }], choices: [
          { text: 'Mala', reply: 'Eso no' }, { text: 'Buena', reply: 'Eso sí', ok: true },
        ] },
        { id: 'b', at: [280, 280], label: 'Sitio B', lines: [{ text: 'Has llegado' }] },
      ],
    },
    { type: 'lamps', mission: 'Dos', goal: 'Luces', start: [280, 280], lamps: [[20, 280]], patrols: [[[280, 20], [270, 20]]], caught: [[{ text: 'Te han visto' }]], fines: [{ reason: 'Motivo de prueba', price: 'Una pipa', stamp: 'Sello', pay: 'Pagar' }] },
    { type: 'stone', mission: 'Dos', name: 'piedra de prueba', color: '#888', title: 'Recuerdo de prueba', text: 'Pasó esto' },
    { type: 'chase', mission: 'Tres', goal: 'Corre', who: 'bicho', start: [20, 20], rounds: [
      { line: 'Excusa', choices: [{ text: 'Vale', reply: 'Gano yo' }, { text: 'No vale', reply: 'Vaya', ok: true }] },
    ] },
    { type: 'end', mission: 'Tres', title: 'Fin de prueba', text: 'Ya está', crowd: ['ana'] },
  ],
};

const saved = () => server.storyProgress.get('profile-seed')?.[0];
const walkTo = async (label: string, text: string) => {
  await waitUntil(`llegar a ${label}`, () => {
    if (isVisible(text)) return true;
    fireEvent.click(screen.getByRole('button', { name: label }));
    return false;
  }, 40_000);
};

beforeEach(() => {
  server.openModes = [{ mode_id: 'story', name: 'Modo de prueba', tagline: '' }];
  server.profiles.push({ id: 'profile-seed', code: 'SOL-MESA-1234', nickname: ME, avatar: 'mage', portrait: 'data:image/webp;base64,AAAA', shares_portrait: true, active_user_id: server.userId });
  server.storyMap = TOWN;
  server.chapters = [
    { chapter: 1, title: 'Capítulo de prueba', opens_at: '2026-01-01T00:00:00Z', content: CONTENT },
    { chapter: 2, title: 'Título secreto', opens_at: '2026-02-28T12:00:00Z', content: CONTENT },
  ];
});

const openStory = async () => {
  await openApp();
  await click(/Modo de prueba/);
};

describe('capítulos', () => {
  it('un capítulo cerrado solo enseña su fecha', async () => {
    await openStory();
    expect(isVisible(/Capítulo 2: se abre el 28 de febrero/)).toBe(true);
    expect(isVisible(/Título secreto/)).toBe(false);
  });

  it('un capítulo se abre al terminar el anterior, salvo que ya estuviera empezado', async () => {
    server.chapters = [1, 2, 3].map((chapter) => ({ chapter, title: `Título ${chapter}`, opens_at: '2026-01-01T00:00:00Z', content: CONTENT }));
    server.storyProgress.set('profile-seed', [
      { chapter: 1, step: CONTENT.steps.length - 1, state: {} },
    ]);
    await openStory();
    expect(isVisible('Capítulo 2: se abre al terminar el 1')).toBe(true);
    expect(isVisible('Título 2')).toBe(false);
    await click('Seguir');
    await click('Terminar');
    await waitUntil('abrir el segundo', () => isVisible('Título 2'));
    expect(isVisible('Capítulo 3: se abre al terminar el 2')).toBe(true);
  });

  it('quien ya había empezado un capítulo lo sigue aunque no terminara el anterior', async () => {
    server.chapters = [1, 2].map((chapter) => ({ chapter, title: `Título ${chapter}`, opens_at: '2026-01-01T00:00:00Z', content: CONTENT }));
    server.storyProgress.set('profile-seed', [{ chapter: 2, step: 3, state: {} }]);
    await openStory();
    expect(isVisible('Título 2')).toBe(true);
  });

  it('se juega de principio a fin, guarda cada paso y deja el recuerdo en el álbum', async () => {
    await openStory();
    await click('Empezar');
    expect(isVisible('Misión 1 de 3')).toBe(true);
    await click('Seguir');
    await click('Seguir');
    expect(screen.getByRole('button', { name: 'Pintar' }).getAttribute('aria-pressed')).toBe('true');
    await click('Globo');
    await click('Verde');
    await click('Lunares');
    const canvas = screen.getByRole('img', { name: /Tu globo/ });
    canvas.setPointerCapture = () => {}; // Aquí no hay un dedo de verdad que capturar
    fireEvent.pointerDown(canvas, { pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await click('Deshacer');
    fireEvent.pointerDown(canvas, { pointerId: 2 });
    await click('Este es mi globo');
    expect(saved()).toMatchObject({ step: 2, state: { balloon: { color: '#4f9a4a', pattern: 'dots', drawing: expect.stringMatching(/^\S{4}$/) } } });

    await click('Pintar mi globo');
    await click('Borrar todo');
    await click('Este es mi globo');
    expect(saved()!.state.balloon).toEqual({ color: '#4f9a4a', pattern: 'dots', drawing: undefined });

    await walkTo('Persona A', 'Hola');
    await click('Mala');
    expect(isVisible('Eso no')).toBe(true);
    await click('Seguir');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mala' }).disabled).toBe(true);
    await click('Buena');
    await click('Seguir');
    expect(saved()).toMatchObject({ step: 2, state: { done: ['a'] } });

    await walkTo('Sitio B', 'Has llegado');
    await click('Seguir');
    await walkTo('Farola apagada', 'Une cada cable con el de su color');
    await joinCables();
    await click('Guardar el recuerdo');

    await walkTo('Bicho', 'Excusa');
    await click('Vale');
    await click('Seguir');
    expect(isVisible('Excusa')).toBe(false);
    await walkTo('Bicho', 'Excusa');
    await click('No vale');
    await click('Seguir');
    await click('Terminar');

    expect(saved()).toMatchObject({ step: 7 });
    expect(isVisible('Volver a jugar')).toBe(true);
    await click('Tus recuerdos (1)');
    expect(isVisible('Pasó esto')).toBe(true);
  });

  it('el sonido se apaga en el inicio y se queda apagado', async () => {
    await openStory();
    await click('Sonido: encendido');
    expect(isVisible('Sonido: apagado')).toBe(true);
    await click('Cambiar de modo');
    await click(/Modo de prueba/);
    await click('Sonido: apagado');
    expect(isVisible('Sonido: encendido')).toBe(true);
  });

  it('enseña quién juega y por dónde va, sin nombrar la misión', async () => {
    const friend = (id: string, nickname: string) => ({ id, code: id, nickname, avatar: 'jester', portrait: null, active_user_id: null });
    server.profiles.push(friend('p2', 'Va a medias'), friend('p3', 'Ha acabado'), friend('p4', 'Ni caso'));
    server.storyProgress.set('p2', [{ chapter: 1, step: 3, state: {} }]);
    server.storyProgress.set('p3', [{ chapter: 1, step: CONTENT.steps.length, state: {} }]);
    await openStory();
    await click('Quién juega');
    const cards = screen.getAllByRole('article').map((card) => card.textContent);
    expect(cards).toEqual([
      `${ME} (tú)Todavía no ha empezado`,
      'Va a mediasCapítulo 1, misión 2 de 3',
      'Ha acabadoHa terminado el capítulo 1',
      'Ni casoTodavía no ha empezado',
    ]);
  });

  it('cada persona recibe un personaje libre y las demás la ven en él', async () => {
    server.storyRoles = [
      { role: 'jefa', name: 'Quien dirige', is_director: true, profile_id: null },
      { role: 'ana', name: 'Personaje', profile_id: 'p2' },
      { role: 'luis', name: 'Otro', profile_id: null },
    ];
    server.profiles.push({ id: 'p2', nickname: 'Otra persona', avatar: 'bandit' });
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 2, state: { at: [270, 20] } }]);
    await openStory();
    await click('Quién juega');
    await waitUntil('tener personaje', () => isVisible('Hace de Otro'));
    await click('Volver');
    await click('Seguir');
    await waitUntil('verla en el mapa', () => screen.queryAllByRole('img', { name: 'Personaje, Otra persona' }).length > 0);
  });

  it('con la clave se dan y se quitan personajes, y a quien se lo quita no se le da otro al entrar', async () => {
    server.storyRoles = [
      { role: 'jefa', name: 'Quien dirige', is_director: true, profile_id: 'profile-seed' },
      { role: 'ana', name: 'Personaje', profile_id: 'p2' },
      { role: 'luis', name: 'Otro', profile_id: 'p3' },
    ];
    server.profiles.push({ id: 'p2', nickname: 'Marta', avatar: 'bandit' }, { id: 'p3', nickname: 'Pablo', avatar: 'mage' });
    server.castingKey = 'clave-buena';
    const holders = () => server.storyRoles.map(({ profile_id }) => profile_id);
    await openStory();
    await click('Quién juega');
    await click('Cambiar el reparto');
    const enter = async (key: string) => {
      fireEvent.change(screen.getByLabelText('Escribe la clave para cambiarlo'), { target: { value: key } });
      await click('Entrar');
    };
    await enter('clave-mala');
    expect(isVisible('Esa no es la clave.')).toBe(true);
    await enter('clave-buena');
    await waitUntil('entrar', () => isVisible(/Toca uno para cambiar/));
    await click(/Personaje/);
    await click(/Pablo/);
    await waitUntil('cambiarlos', () => isVisible('Pablo hace de Personaje. Marta pasa a ser Otro.'));
    expect(holders()).toEqual(['profile-seed', 'p3', 'p2']);

    await click(/Personaje/);
    await click('Dejar a Pablo sin personaje');
    await waitUntil('quitárselo', () => isVisible('Sin personaje: Pablo'));
    expect(holders()).toEqual(['profile-seed', null, 'p2']);
    expect(server.storyUncast.has('p3')).toBe(true);
  });

  it('el botón de atrás cierra lo último que se abrió, y al final sale del modo', async () => {
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 2, state: { balloon: { color: '#4f9a4a', pattern: 'dots' } } }]);
    const back = async (what: string, condition: () => boolean) => {
      await advance();
      window.history.back();
      await waitUntil(what, condition);
    };
    const canPaint = () => screen.queryByRole('button', { name: 'Pintar mi globo' }) !== null;
    await openStory();
    await click('Seguir');
    await click('Pintar mi globo');
    await back('volver al mapa', () => canPaint() && !isVisible('Tu globo'));
    await click('Pintar mi globo');
    await click('Globo');
    await click('Verde');
    await back('avisar de que se pierde', () => isVisible(/sin guardar el globo/));
    await click('Salir sin guardar');
    expect(canPaint()).toBe(true);
    await back('la pregunta', () => isVisible('¿Salir del capítulo?'));
    await back('quedarse', () => !isVisible('¿Salir del capítulo?') && canPaint());
    await back('la pregunta', () => isVisible('¿Salir del capítulo?'));
    await click('Salir');
    expect(isVisible(/Hola/)).toBe(true);
    await click('Ver mi código');
    await click('Listo');
    await click('Cambiar mi personaje');
    await back('volver al inicio', () => isVisible(/Hola/));
    await click('Cambiar mi personaje');
    await type('Como te conocen todos', 'Otro nombre');
    await back('avisar de que se pierde', () => isVisible('¿Salir sin guardar?'));
    await click('Quedarme');
    expect(screen.getByDisplayValue('Otro nombre')).toBeTruthy();
    await click('Volver');
    await click('Salir sin guardar');
    await back('volver a elegir modo', () => isVisible(/Modo de prueba/) && !isVisible(/Hola/));
  });

  it('sigue donde lo dejó, y repetir un capítulo terminado no borra lo guardado', async () => {
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 4, state: {} }]);
    await openStory();
    await click('Seguir');
    expect(isVisible('Recuerdo de prueba')).toBe(true);
    await click('Guardar el recuerdo');
    await click('Salir del capítulo');
    await click('Salir');

    saved()!.step = 7;
    await click('Cambiar de modo');
    await click(/Modo de prueba/);
    await click('Volver a jugar');
    await click('Jugar el capítulo entero');
    await click('Seguir');
    await click('Seguir');
    expect(isVisible('Tu globo')).toBe(true);
    expect(saved()!.step).toBe(7);
  });

  it('con el capítulo terminado se elige misión, y al acabarla se vuelve a la lista', async () => {
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 7, state: {} }]);
    await openStory();
    await click('Volver a jugar');
    await click('Tres');
    expect(isVisible('Misión 3 de 3')).toBe(true);
    await walkTo('Bicho', 'Excusa');
    await click('No vale');
    await click('Seguir');
    await click('Terminar');
    expect(isVisible('¿Qué misión quieres hacer?')).toBe(true);

    // Una del medio no sigue con la siguiente
    await click('Uno');
    await click('Seguir');
    await click('Seguir');
    await click('Este es mi globo');
    expect(isVisible('¿Qué misión quieres hacer?')).toBe(true);
    await click('Volver');
    expect(isVisible('Volver a jugar')).toBe(true);
    expect(saved()).toEqual({ chapter: 1, step: 7, state: {} });
  });

  it('una misión suelta empieza donde acaba la anterior', () => {
    expect(missionStart(CONTENT, 'Uno')).toEqual({ step: 0, at: [20, 20] });
    expect(missionStart(CONTENT, 'Dos')).toEqual({ step: 2, at: [20, 20] });
    expect(missionStart(CONTENT, 'Tres')).toEqual({ step: 5, at: [280, 280] });
  });

  it('tocar la flecha acerca hasta ver el objetivo, pero el último tramo es de quien juega', async () => {
    server.chapters = [{ chapter: 1, title: 'Capítulo de prueba', opens_at: '2026-01-01T00:00:00Z', content: { ...CONTENT, steps: [CONTENT.steps[2]] } }];
    await openStory();
    await click('Empezar');
    const arrow = () => document.querySelector<HTMLElement>('.story-arrow')!;
    const approach = async (text: string) => {
      await waitUntil('la flecha', () => !arrow().hidden);
      fireEvent.click(arrow());
      await waitUntil('el objetivo a la vista', () => arrow().hidden, 60_000);
      await advance(8_000);
      expect(isVisible(text)).toBe(false);
    };
    const finish = async (text: string) => {
      fireEvent.click(document.querySelector('button.story-actor')!);
      await waitUntil(text, () => isVisible(text), 20_000);
    };
    await approach('Hola');
    await finish('Hola');
    await click('Buena');
    await click('Seguir');
    await approach('Has llegado');
    await finish('Has llegado');
  });

  it('una conversación puede acabar en una pregunta que hay que acertar', async () => {
    const talk = {
      type: 'talk' as const, mission: 'Uno', night: true, lines: [{ who: 'ana', text: '¿Quién ha sido?' }],
      choices: [{ text: 'Nadie', reply: 'Piénsalo mejor' }, { text: 'El bicho', reply: 'Eso es', ok: true }],
    };
    server.chapters = [{ chapter: 1, title: 'Capítulo de prueba', opens_at: '2026-01-01T00:00:00Z', content: { ...CONTENT, steps: [talk, ...CONTENT.steps] } }];
    await openStory();
    await click('Empezar');
    await click('Nadie');
    await click('Seguir');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Nadie' }).disabled).toBe(true);
    await click('El bicho');
    await click('Seguir');
    expect(isVisible('Empieza')).toBe(true);
  });

  it('el globo de un capítulo sigue en los siguientes', () => {
    const balloon = { color: '#4f9a4a', pattern: 'dots' };
    const chapter = (number: number, steps: ChapterContent['steps']): OpenChapter => ({
      chapter: number, title: '', opens_at: '', content: { ...CONTENT, steps },
    });
    const first = chapter(1, CONTENT.steps);
    const second = chapter(2, CONTENT.steps.slice(4));
    const story = { chapters: [first, second], progress: [{ chapter: 1, step: 7, state: { balloon } }] };
    expect(balloonFor(story, second)).toEqual(balloon);
    expect(balloonFor({ ...story, progress: [{ chapter: 2, step: 0, state: { balloon } }] }, first)).toBeUndefined();
  });

  const joinCables = async () => {
    for (const cable of screen.getAllByRole('button', { name: /^Cable / })) {
      const color = cable.getAttribute('aria-label')!.replace('Cable ', '');
      await click(`Cable ${color}`);
      await click(`Enganche ${color}`);
    }
  };

  /** Empieza parado junto a una farola, con la patrulla quieta en un punto. */
  const playLamps = async (patrol: [number, number], ambushAt?: number) => {
    const lamps = CONTENT.steps[3] as Extract<ChapterContent['steps'][number], { type: 'lamps' }>;
    const steps = [{ ...lamps, lamps: [[20, 280], [280, 20]] as [number, number][], patrols: [[patrol]], ambushAt }, ...CONTENT.steps.slice(4)];
    server.chapters = [{ chapter: 1, title: 'Capítulo de prueba', opens_at: '2026-01-01T00:00:00Z', content: { ...CONTENT, steps } }];
    // La farola 7 ya no existe: no puede contar como encendida
    server.storyProgress.set('profile-seed', [{ chapter: 1, step: 0, state: { at: [20, 280], done: ['7'] } }]);
    await openStory();
    await click('Empezar');
    expect(isVisible(/\(0 de 2\)/)).toBe(true);
  };

  let elapsedTaps = 0;
  it('la patrulla pilla a quien está tocando una farola', async () => {
    await playLamps([20, 280]);
    await waitUntil('la patrulla', () => isVisible('Te han visto'));
    await click('Seguir');
    expect(isVisible('Motivo de prueba')).toBe(true);
    await click('Pagar');
    expect(isVisible('Motivo de prueba')).toBe(false);
    expect(saved()!.state).toMatchObject({ fined: true, at: [280, 280] });
  });

  it('en la encerrona la patrulla llega aunque esté lejos, y solo pasa una vez', async () => {
    await playLamps([280, 280], 0);
    await waitUntil('la patrulla', () => isVisible('Te han visto'), 20_000);
    expect(isVisible(/\(0 de 2\)/)).toBe(true);
    await click('Seguir');
    await click('Pagar');
    await waitUntil('la farola', () => {
      if (isVisible(/\(1 de 2\)/)) return true;
      if (isVisible('Te han visto')) throw new Error('Le han vuelto a pillar');
      if (screen.queryByRole('dialog', { name: 'Caja de la farola' })) return true;
      const [lamp] = screen.getAllByRole('button', { name: 'Farola apagada' });
      if (elapsedTaps++ === 0) fireEvent.click(lamp);
      return false;
    }, 40_000);
    await joinCables();
    expect(isVisible(/\(1 de 2\)/)).toBe(true);
  });

  it('la patrulla no pilla a quien solo pasa a su lado', async () => {
    await playLamps([280, 280]);
    await waitUntil('la caja', () => isVisible('Une cada cable con el de su color'));
    await joinCables();
    expect(isVisible(/\(1 de 2\)/)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Patrulla' }));
    await advance(12_000);
    expect(isVisible('Te han visto')).toBe(false);
  });

  it('se puede cerrar la caja para disimular y seguir luego donde se dejó', async () => {
    await playLamps([280, 280]);
    await waitUntil('la caja', () => isVisible('Une cada cable con el de su color'));
    await click('Cable rojo');
    await click('Enganche azul');
    expect(isVisible(/¡Chispazo!/)).toBe(true);
    await click('Cable rojo');
    await click('Enganche rojo');
    await click('Cerrar y disimular');
    await advance(2_000);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Farola apagada' })[0]);
    await waitUntil('la caja otra vez', () => screen.queryByRole('dialog') !== null);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Cable rojo' }).disabled).toBe(true);
  });

  it('reintenta guardar cuando vuelve la conexión', async () => {
    await openStory();
    await click('Empezar');
    const rpc = server.client.rpc;
    server.client.rpc = (() => Promise.resolve({ data: null, error: { message: 'sin red' } })) as any;
    await click('Seguir');
    await click('Seguir');
    expect(saved()).toBeUndefined();
    server.client.rpc = rpc;
    await advance(6000);
    expect(saved()).toMatchObject({ step: 1 });
  });

  it('avanzar mientras se está guardando no deja nada atrás', async () => {
    await openStory();
    await click('Empezar');
    const rpc = server.client.rpc;
    server.client.rpc = ((name: string, args: any) =>
      new Promise((resolve) => setTimeout(resolve, 300)).then(() => rpc(name, args))) as any;
    await click('Seguir');
    await click('Seguir');
    await click('Este es mi globo');
    await advance(1000);
    server.client.rpc = rpc;
    expect(saved()).toMatchObject({ step: 2 });
  });
});

describe('compartir una captura', () => {
  const file = new File(['x'], 'captura.png', { type: 'image/png' });
  const share = vi.fn(async () => {});

  beforeEach(() => {
    vi.mocked(takeSnapshot).mockReset().mockResolvedValue(file);
    share.mockClear();
    Object.assign(navigator, { share, canShare: () => true });
    Object.assign(URL, { createObjectURL: () => 'blob:captura', revokeObjectURL: () => {} });
  });
  afterEach(() => {
    delete (navigator as any).share;
    delete (navigator as any).canShare;
  });

  it('enseña la imagen y la comparte con otro toque', async () => {
    await openStory();
    await click('Compartir una captura');
    expect(screen.getByRole('img', { name: 'Captura de la pantalla' })).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
    await click('Compartir');
    expect(share).toHaveBeenCalledWith({ files: [file], text: `¡Ven a jugar! ${window.location.origin}/` });
    expect(screen.queryByRole('dialog')).toBeNull();

    vi.mocked(takeSnapshot).mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'Compartir una captura' }));
    expect(screen.queryByRole('img', { name: 'Captura de la pantalla' })).toBeNull();
  });

  it('si el móvil no deja compartir, se puede guardar', async () => {
    Object.assign(navigator, { canShare: () => false });
    await openStory();
    await click('Compartir una captura');
    expect(screen.queryByRole('button', { name: 'Compartir' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Guardar' }).getAttribute('download')).toBe('captura.png');

    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    await click('Copiar el enlace al juego');
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/`);
    expect(isVisible('Enlace copiado')).toBe(true);
  });

  it('no está donde se ve el código personal', async () => {
    await openStory();
    await click('Ver mi código');
    expect(screen.queryByRole('button', { name: 'Compartir una captura' })).toBeNull();
  });
});

describe('dibujo del globo', () => {
  it('se recupera con su color, su grosor y su forma, y se deshace por trazos', () => {
    let drawing = startStroke('', 2, 1, [10, 10]);
    drawing = extendStroke(drawing, [10.5, 10]);
    drawing = extendStroke(drawing, [40, 60]);
    drawing = startStroke(drawing, 0, 2, [70, 20]);
    const strokes = readDrawing(drawing);
    expect(strokes).toMatchObject([{ color: INKS[2].color, width: 7 }, { color: INKS[0].color, width: 15 }]);
    const [x, y, endX, endY] = strokes[0].path.match(/-?[\d.]+/g)!.map(Number);
    expect(Math.hypot(x - 10, y - 10)).toBeLessThan(1.5);
    expect(Math.hypot(endX - 40, endY - 60)).toBeLessThan(1.5);
    expect(readDrawing(undoStroke(drawing))).toHaveLength(1);
  });

  it('por mucho que se pinte, cabe en lo que admite el progreso', () => {
    let drawing = '';
    for (let i = 0; i < 9000; i += 1) {
      const at: [number, number] = [Math.random() * 90, Math.random() * 110];
      drawing = i % 30 === 0 ? startStroke(drawing, i % 7, i % 3, at) : extendStroke(drawing, at);
    }
    expect(isFull(drawing)).toBe(true);
    expect(JSON.stringify({ balloon: { color: '#d9482b', pattern: 'plain', drawing } }).length).toBeLessThan(3400);
  });
});

describe('minijuegos', () => {
  it('la bola solo acierta con la ventana abierta y alguien del equipo asomado', () => {
    const window = { age: 1, life: 2, guest: 0, isHit: false } as const;
    expect(landing(window)).toBe('hit');
    expect(landing({ ...window, age: -1 })).toBe('closed');
    expect(landing({ ...window, age: 1.98 })).toBe('closed');
    expect(landing({ ...window, age: 0.2 })).toBe('empty');
    expect(landing({ ...window, guest: null })).toBe('empty');
    expect(landing({ ...window, guest: 'bystander' })).toBe('bystander');
    expect(landing(hitWindow(window))).toBe('empty');
  });

  it('las ventanas se abren y se cierran, y nunca hay que esperar mucho a que alguien se asome', () => {
    let windows = newWindows(3);
    let waiting = 0;
    for (let i = 0; i < 60 * 60; i += 1) {
      windows = passWindows(windows, 3, 1 / 60);
      waiting = windows.some((window) => landing(window) === 'hit') ? 0 : waiting + 1 / 60;
      expect(waiting).toBeLessThan(4.5);
      const guests = windows.flatMap(({ guest }) => guest ?? []);
      expect(new Set(guests).size).toBe(guests.length);
    }
  });

  it('en la cuerda se gana tirando a ritmo y se pierde si nadie aguanta el tirón', () => {
    const player = newTug(0);
    while (Math.abs(player.pull) < 100 && player.clock < 60) {
      passTime(player, 1 / 60);
      const [from, to] = zoneOf(player);
      player.isBracing = player.moment === 'warning' || player.moment === 'yank';
      const mark = markOf(player);
      if (isDistracted(player.moment) || (mark > from && mark < to)) tug(player, 0.5);
    }
    expect(player.pull).toBeGreaterThanOrEqual(100);

    const idle = newTug(0);
    while (idle.pull > -100) passTime(idle, 1 / 60);
    expect(idle.clock).toBeLessThan(20);
  });

  it('en las dos primeras rondas el rival se resbala y se pelea', () => {
    const momentsOf = (round: number) => {
      const state = newTug(round);
      const seen = new Set<string>();
      while (state.clock < 12) {
        passTime(state, 1 / 60);
        seen.add(state.moment);
      }
      return seen;
    };
    expect(momentsOf(0).has('slipping')).toBe(true);
    expect(momentsOf(1).has('fighting')).toBe(true);
  });

  it('aporrear la pantalla no gana la cuerda', () => {
    const state = newTug(0);
    while (Math.abs(state.pull) < 100 && state.clock < 60) {
      passTime(state, 1 / 60);
      tug(state);
    }
    expect(state.pull).toBeLessThanOrEqual(-100);
  });

  it('la antena se monta con cada pieza en su hueco y en orden', async () => {
    const parts = [
      { part: 'dish', name: 'Plato', needs: ['mast'], early: 'Falta el palo', placed: 'Plato puesto' },
      { part: 'mast', name: 'Palo', placed: 'Palo puesto' },
    ] as const;
    const step = {
      type: 'antenna' as const, title: 'Oriéntala', text: 'Gira', zones: ['Norte'],
      build: { title: 'Móntala', text: 'Arrastra', misfits: ['Ahí no'], parts: parts.map((part) => ({ ...part, needs: 'needs' in part ? [...part.needs] : undefined })) },
    };
    render(<Antenna step={step} onWin={() => {}} />);
    await click('Plato');
    await click('Hueco 2');
    expect(isVisible('Falta el palo')).toBe(true);
    await click('Hueco 1');
    expect(isVisible('Ahí no')).toBe(true);
    await click('Palo');
    await click('Hueco 1');
    expect(isVisible('Palo puesto')).toBe(true);
    await click('Plato');
    await click('Hueco 1');
    await click('Seguir');
    expect(isVisible('Oriéntala')).toBe(true);
  });

  it('el coche solo sigue si se dice la frase entera en orden y a tiempo', async () => {
    const onWin = vi.fn();
    const step = {
      type: 'ride' as const, title: 'Viaje', text: 'Di la frase', driver: 'ana', from: 'A', to: 'B', won: 'Has llegado', shop: 'Tienda',
      detours: [
        { line: 'Me paro', pieces: ['uno', 'dos', 'uno'], shout: '¡Uno dos uno!', calm: ['Tranquilidad', 'Ya voy'], items: ['cola' as const, 'ice' as const], bought: 'Ha comprado algo', stopsAnyway: true },
        { line: 'Otra vez', pieces: ['tres'], shout: '¡Tres!', calm: ['Ya'], items: [], bought: 'Nada' },
      ],
    };
    const { container } = render(<Ride step={step} driver={CONTENT.cast.ana} me={null} onWin={onWin} />);
    const loaded = () => container.querySelectorAll('.story-purchase').length;
    await click('Empezar');
    await waitUntil('la pregunta', () => isVisible('Me paro'));
    await waitUntil('que se acabe el tiempo', () => isVisible('Ha comprado algo'), 20_000);
    expect(loaded()).toBe(2);
    await click('En marcha');
    await waitUntil('la pregunta', () => isVisible('Me paro'));
    const tap = (text: string) =>
      fireEvent.click(screen.getAllByRole<HTMLButtonElement>('button', { name: text }).find((button) => !button.disabled)!);
    const next = () => screen.getAllByRole('button').filter((button) => button.className === 'is-next').map((button) => button.textContent);
    expect(next()).toEqual(['uno', 'uno']);
    tap('dos');
    ['uno', 'dos', 'uno'].forEach(tap);
    // Ni caso: compra igual, pero esa parada ya no se repite
    await waitUntil('la respuesta', () => isVisible('Tranquilidad'));
    await waitUntil('la compra', () => isVisible('Ha comprado algo'));
    expect(loaded()).toBe(4);
    await click('En marcha');
    await waitUntil('la segunda pregunta', () => isVisible('Otra vez'));
    tap('tres');
    await waitUntil('la llegada', () => isVisible('Has llegado'));
    await click('Seguir');
    expect(onWin).toHaveBeenCalled();
  });
});

describe('retos', () => {
  const SECOND = 1 / 60;

  /** Rivales quietos y sin tregua, lejos de quien juega y del barro. */
  const newDuel = (rivals: number) => {
    const hunt = newTailHunt(rivals);
    hunt.runners.forEach((runner, i) =>
      Object.assign(runner, { at: [60 + i * 110, 60 + i * 110], heading: -Math.PI / 2, truce: 0, isAlert: false, untilMood: 99 })
    );
    return hunt;
  };

  it('las colas se roban por la espalda y de una en una, aunque vaya sin aliento', () => {
    const hunt = newDuel(2);
    const [me, rival] = hunt.runners;
    Object.assign(rival, { tails: 2, isTired: true, stamina: 0 });
    expect(passTailTime(hunt, null, 0)).toBeNull();
    me.at = tailTip(rival);
    expect(passTailTime(hunt, null, 0)).toEqual({ thief: FOX, victim: 1, isOut: false });
    expect([me.tails, rival.tails]).toEqual([2, 1]);
    expect(passTailTime(hunt, null, 0)).toBeNull();
    rival.truce = me.pause = 0;
    expect(passTailTime(hunt, null, 0)).toMatchObject({ victim: 1, isOut: true });
    expect(rivalsLeft(hunt)).toBe(1);
  });

  it('a por quien juega va como mucho un rival a la vez', () => {
    const hunt = newTailHunt(7);
    let most = 0;
    for (let i = 0; i < 60 * 30; i += 1) {
      passTailTime(hunt, null, SECOND);
      hunt.runners.forEach((runner) => (runner.tails = 3));
      most = Math.max(most, hunt.runners.filter(({ victim }) => victim === FOX).length);
    }
    expect(most).toBe(1);
  });

  it('el barro frena a todo el mundo', () => {
    const stepFrom = (at: [number, number]) => {
      const hunt = newDuel(0);
      hunt.runners[FOX].at = at;
      passTailTime(hunt, [at[0] + 100, at[1]], SECOND);
      return hunt.runners[FOX].at[0] - at[0];
    };
    const [{ at }] = MUD;
    expect(isInMud(at)).toBe(true);
    expect(stepFrom(at)).toBeLessThan(stepFrom([180, 400]) / 2);
  });

  it('los rivales también se roban entre ellos, y quien juega pierde con su última cola', () => {
    const hunt = newDuel(2);
    const [me, one, two] = hunt.runners;
    Object.assign(one, { at: tailTip(two), isAlert: true });
    expect(passTailTime(hunt, null, 0)).toMatchObject({ thief: 1, victim: 2, isOut: true });
    Object.assign(one, { at: tailTip(me), pause: 0 });
    expect(passTailTime(hunt, null, 0)).toMatchObject({ thief: 1, victim: FOX, isOut: true });
  });

  it('correr gasta el aliento: sin él se va lento, y parando se recupera', () => {
    const hunt = newDuel(0);
    const [me] = hunt.runners;
    const run = (seconds: number) => {
      const from = me.at[0];
      for (let i = 0; i < 60 * seconds; i += 1) passTailTime(hunt, [330, me.at[1]], SECOND);
      return me.at[0] - from;
    };
    me.at = [30, 200];
    const fast = run(0.5);
    me.stamina = 0.001;
    me.at = [30, 200];
    expect(run(0.5)).toBeLessThan(fast / 2);
    expect(me.isTired).toBe(true);
    for (let i = 0; i < 60 * 3; i += 1) passTailTime(hunt, null, SECOND);
    expect(me).toMatchObject({ isTired: false, stamina: 1 });
  });

  it('el globo se suelta acertando el número, con «más» y «menos» como pistas', () => {
    const questions = [{ text: '¿Colón?', number: 1492 }, { text: '¿Dedos?', number: 20 }];
    const game = newHotPotato([false, true, false], questions);
    expect(sayNumber(game, 5)).toBeNull();
    Object.assign(game, { holder: HOLDING, flight: 0, question: questions[0], guess: null, low: null, high: null });
    expect(sayNumber(game, 1000)).toBe('more');
    expect(sayNumber(game, 2000)).toBe('less');
    expect(sayNumber(game, 500)).toBe('more');
    expect([game.low, game.high]).toEqual([1000, 2000]);
    expect(sayNumber(game, 1492)).toBe('right');
    expect(game.holder).not.toBe(HOLDING);
    expect([game.guess, game.low, game.high]).toEqual([null, null, null]);
  });

  it('quien contesta rápido gana, y el corro nunca dice un número que ya sabe que no es', () => {
    const game = newHotPotato([false, true, false, true, false], [{ text: '¿Colón?', number: 1492 }, { text: '¿Patas?', number: 4 }]);
    for (let i = 0; i < 60 * 600 && !isPotatoWon(game); i += 1) {
      const { low, high } = game;
      const event = passPotatoTime(game, SECOND);
      if (event?.type === 'guess') {
        expect(game.guess).toBeGreaterThan(low ?? 0);
        expect(game.guess).toBeLessThan(high ?? Infinity);
      }
      sayNumber(game, game.question.number);
    }
    expect(isPotatoWon(game)).toBe(true);
    expect(game.lives).toBe(3);
  });

  it('las preguntas empiezan fáciles y suben con cada persona eliminada', () => {
    const questions = [1, 2, 3].map((level) => ({ text: `Nivel ${level}`, number: 5, level }));
    const game = newHotPotato([false, false, false, false, false], questions);
    expect(game.question.level).toBe(1);
    game.friends[0].isOut = true;
    Object.assign(game, { holder: HOLDING, flight: 0 });
    expect(sayNumber(game, 5)).toBe('right');
    expect(game.question.level).toBe(2);
  });

  it('a quien juega siempre le queda tiempo para contestar cuando le llega el globo', () => {
    for (let round = 0; round < 20; round += 1) {
      const game = newHotPotato([false, false, false, false, false], [{ text: '¿Colón?', number: 1492 }]);
      while (game.holder !== HOLDING && !isPotatoWon(game)) passPotatoTime(game, SECOND);
      if (isPotatoWon(game)) continue;
      const before = game.lives;
      for (let i = 0; i < 60 * 23; i += 1) passPotatoTime(game, SECOND);
      expect(game.lives).toBe(before);
    }
  });

  it('a quien se queda el globo le acaba reventando', () => {
    const game = newHotPotato([false, false, false], [{ text: '¿Colón?', number: 1492 }]);
    Object.assign(game, { holder: HOLDING, flight: 0, air: 0, limit: 0.1 });
    let event: ReturnType<typeof passPotatoTime> = null;
    for (let i = 0; i < 60 * 90 && !event; i += 1) event = passPotatoTime(game, SECOND);
    expect(event).toEqual({ type: 'burst', who: HOLDING });
    expect(game.lives).toBe(2);
  });

  it('en el cerro se gana midiendo las fuerzas, y correr sin parar deja sin aliento', () => {
    const wild = { ...newHillRace(), isRunning: true };
    let event = null;
    while (!event) event = passHillTime(wild, SECOND);
    expect(event).toBe('exhausted');

    const race = newHillRace();
    while (race.phase !== 'won' && race.phase !== 'lost') {
      if (race.strength < 0.15) race.isRunning = false;
      if (race.strength > 0.8) race.isRunning = true;
      if (race.phase === 'drink' && jetOf(race) > SIP[0] && jetOf(race) < SIP[1]) expect(drink(race)).toBe('sip');
      if (race.phase === 'down' && ROCKS[race.passed] - race.x < 4) jump(race);
      expect(passHillTime(race, SECOND)).not.toBe('tripped');
    }
    expect(race.phase).toBe('won');
  });

  it('en la fuente, beber a destiempo da en el ojo o no llega; y sin saltar se tropieza', () => {
    const race = { ...newHillRace(), phase: 'drink' as const, x: TOP };
    while (jetOf(race) < 0.9) race.clock += SECOND;
    expect(drink(race)).toBe('eye');
    expect(drink(race)).toBeNull();
    race.stun = 0;
    while (jetOf(race) > 0.1) race.clock += SECOND;
    expect(drink(race)).toBe('dry');

    const down = { ...newHillRace(), phase: 'down' as const, x: ROCKS[0] - 1 };
    let event = null;
    for (let i = 0; i < 30 && !event; i += 1) event = passHillTime(down, SECOND);
    expect(event).toBe('tripped');
  });

  it('las migas aciertan a quien está de pie, y el chorizo las multiplica', () => {
    const fight = newCrumbFight(1);
    Object.assign(fight.foes[0], { x: 180, speed: 0, untilMove: 99 });
    fight.untilTheirs = 99;
    const events = [];
    for (let i = 0; i < 60 && fight.hits === 0; i += 1) events.push(...passCrumbTime(fight, 180, SECOND));
    expect(events).toContainEqual({ type: 'hit', foe: 0 });
    expect(fight.foes[0].isDown).toBe(true);
    expect(fight.hits).toBeLessThan(HITS_TO_WIN);

    Object.assign(fight, { treat: { kind: 'chorizo', x: 180, y: 345 }, mine: [], untilThrow: 1 });
    expect(passCrumbTime(fight, 180, SECOND)).toEqual([{ type: 'chorizo' }]);
    fight.untilThrow = 0;
    passCrumbTime(fight, 180, SECOND);
    expect(fight.mine).toHaveLength(3);
  });

  it('la morcilla quita un golpe', () => {
    const fight = newCrumbFight(1);
    Object.assign(fight, { untilTheirs: 99, splats: 2, treat: { kind: 'morcilla', x: 180, y: 345 } });
    passCrumbTime(fight, 180, SECOND);
    expect(fight.splats).toBe(1);
  });

  it('un ascua sin apagar agujerea la mantita; apagándolas todas se salva', () => {
    const careless = newEmberWatch();
    while (!isSafe(careless)) passEmberTime(careless, SECOND);
    expect(careless.thrown).toBe(CRACKERS);
    expect(careless.holes.length).toBeGreaterThan(MOST_HOLES);

    const careful = newEmberWatch();
    while (!isSafe(careful)) {
      passEmberTime(careful, SECOND);
      careful.embers.forEach(({ id }) => putOut(careful, id));
    }
    expect(careful.holes).toEqual([]);
  });

  it('los petardos llegan varios a la vez, y siempre explota alguno aunque se apaguen los demás', () => {
    const watch = newEmberWatch();
    let booms = 0;
    let most = 0;
    while (!isSafe(watch)) {
      booms += passEmberTime(watch, SECOND).filter((event) => event === 'boom').length;
      most = Math.max(most, watch.crackers.length);
      watch.crackers.forEach(({ id, isBig }) => expect(catchCracker(watch, id)).toBe(isBig ? 'big' : 'caught'));
    }
    expect(most).toBe(4);
    expect(booms).toBe(5);
  });

  it('si se quema la mantita hay que animar a quien llora antes de repetir', () => {
    const member = { name: 'Alguien', look: {} };
    const onDone = vi.fn();
    const step = { cheers: [{ who: 'ana', text: '¡Ánimo!' }, { who: 'me', text: '¡Venga!' }], child: 'ana', calm: 'Ya está', lost: 'Quemada' };
    render(<Comfort step={step as StepOf<'embers'>} cast={{ ana: member }} me={null} onDone={onDone} />);
    expect(screen.queryByRole('button', { name: 'Otra vez' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '¡Animar!' }));
    expect(screen.getByRole('status').textContent).toBe('¡Ánimo!');
    fireEvent.click(screen.getByRole('button', { name: '¡Animar!' }));
    fireEvent.click(screen.getByRole('button', { name: 'Otra vez' }));
    expect(onDone).toHaveBeenCalled();
  });
});

describe('juegos de noche', () => {
  const SECOND = 1 / 60;

  it('una sombra se descubre dejándole la luz encima, y el monstruo se va si se le alumbra', () => {
    const hunt = newTorchHunt(3);
    hunt.shades.forEach((shade) => (shade.at = [60, 380]));
    for (let i = 0; i < 120; i++) passTorchTime(hunt, [60, 380], SECOND);
    expect(isAllFound(hunt)).toBe(true);
    hunt.monster = [180, 250];
    expect(passTorchTime(hunt, [180, 250], SECOND)).toEqual({ type: 'repelled' });
    expect(hunt.monster[1]).toBeLessThan(250);
  });

  it('si llega el monstruo hay susto y se vuelve a dudar de una sombra', () => {
    const hunt = newTorchHunt(2);
    hunt.shades.forEach((shade) => (shade.seen = 1));
    hunt.monster = [180, FIELD.height - 40];
    expect(passTorchTime(hunt, null, SECOND)).toEqual({ type: 'scare' });
    expect(isAllFound(hunt)).toBe(false);
  });

  it('las notas se aciertan en su momento; tocar por tocar deja muda esa cuerda', () => {
    const song = newSong(6);
    expect(song.notes.map(({ word }) => word).slice(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 0]);
    song.clock = song.notes[0].at - 1;
    expect(pluck(song, song.notes[0].string)).toBeNull();
    song.clock = song.notes[0].at - 0.7;
    expect(pluck(song, song.notes[0].string)).toBeNull();
    song.clock = 0;
    song.muted.fill(0);
    const early = newSong(6);
    early.clock = early.notes[0].at - 0.7;
    expect(pluck(early, early.notes[0].string)).toBe(early.notes[0]);
    while (!isOver(song)) {
      passSongTime(song, SECOND);
      song.notes.filter((note) => !note.result && note.at <= song.clock).forEach(({ string }) => expect(pluck(song, string)).not.toBeNull());
    }
    expect(song.misses).toBe(0);
  });

  it('el muro se sube por la piedra firme; soltarse o cansarse rompe el pantalón', () => {
    const climb = newClimb();
    expect(grab(climb, (climb.firm + 1) % 3)).toBe('loose');
    expect(climb).toMatchObject({ height: 0, rips: 1 });
    for (let row = 1; row <= HEIGHT; row++) {
      expect(grab(climb, climb.firm)).toBe('up');
      expect(climb.height).toBe(row);
    }

    const tired = newClimb();
    grab(tired, tired.firm);
    while (passClimbTime(tired, SECOND) !== 'slip');
    expect(tired).toMatchObject({ height: 0, rips: 1, grip: 1 });
  });

  it('en el muro, quien ya iba a por la piedra que acaba de cambiar llega a tiempo', () => {
    const climb = newClimb();
    while (climb.height < 5) grab(climb, climb.firm);
    const { firm } = climb;
    while (passClimbTime(climb, SECOND) !== 'turn');
    expect(climb.firm).not.toBe(firm);
    expect(grab(climb, firm)).toBe('up');
  });

  it('siempre hay hueco para llegar a la casa sin un bote, y seguir recto despierta a quien duerme', () => {
    for (let i = 0; i < 20; i++) {
      const drive = newDrive();
      while (!isHome(drive)) {
        const next = drive.hazards.filter((hazard) => heightOf(drive, hazard) < CAR_Y + 45 && heightOf(drive, hazard) > CAR_Y - 190);
        const reach = (x: number) => Math.min(...next.map((hazard) => Math.abs(hazard.x + hazard.drift * 24 - x)), 99) - Math.abs(x - drive.x) / 20;
        const goal = [80, 100, 140, 180, 220, 260, 280].reduce((best, x) => (reach(x) > reach(best) ? x : best));
        passDriveTime(drive, goal, SECOND);
      }
      expect(drive.jolts).toBeLessThan(MOST_JOLTS);
    }
    let asleep = 0;
    for (let i = 0; i < 20; i++) {
      const drive = newDrive();
      while (!isHome(drive)) passDriveTime(drive, null, SECOND);
      if (drive.jolts < MOST_JOLTS) asleep++;
    }
    expect(asleep).toBeLessThan(5);
  });

  it('en la cueva se sale agachándose donde baja el techo; a gatas todo el rato, te alcanzan', () => {
    const play = (isHolding: (run: ReturnType<typeof newCaveRun>) => boolean) => {
      const run = newCaveRun();
      while (!isOut(run) && !isCaught(run)) passCaveTime(run, isHolding(run), SECOND);
      return run;
    };
    const good = play((run) => isUnderLow({ ...run, x: run.x + 20 }) || isUnderLow(run));
    expect(isOut(good)).toBe(true);
    expect(good.bumps).toBe(0);
    expect(isCaught(play(() => true))).toBe(true);
    expect(play(() => false).bumps).toBeGreaterThan(2);
  });

  it('la bengala aleja al monstruo pero se gasta, y el perro ladra si no se le calma', () => {
    const hide = newHideout();
    let isLit = false;
    while (!isDawn(hide)) {
      isLit = hide.gap < 0.35 || (isLit && hide.gap < 0.9);
      if (hide.nerves > 0.6) stroke(hide);
      expect(passHideoutTime(hide, isLit, SECOND)).not.toBe('bark');
    }
    expect(hide.scares).toBe(0);
    expect(hide.fuel).toBeLessThan(0.7);

    const careless = newHideout();
    const events = new Set<string | null>();
    while (careless.scares < MOST_BOOS) events.add(passHideoutTime(careless, false, SECOND));
    expect(events).toContain('bark');
  });

  it('los nudos empiezan cruzados, siempre tienen solución y el monstruo vuelve a enredar', () => {
    expect(isCrossing([[0, 0], [10, 10], [0, 10], [10, 0]], [0, 1], [2, 3])).toBe(true);
    expect(isCrossing([[0, 0], [10, 10], [0, 10]], [0, 1], [1, 2])).toBe(false);
    for (const round of [0, 1, 2]) {
      const tangle = newTangle(round);
      expect(crossed(tangle)).toContain(true);
      expect(isUntangled(tangle)).toBe(false);
    }
    const tangle = newTangle(1);
    const before = tangle.knots.map(String);
    let hasMeddled = false;
    while (!hasMeddled) hasMeddled = passTangleTime(tangle, 0, SECOND);
    const after = tangle.knots.map(String);
    expect(after[0]).toBe(before[0]);
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
  });

  it('la palabra vale con o sin acentos y mayúsculas, y se puede seguir sin saberla', () => {
    const onDone = vi.fn();
    const step = { title: 'Puerta', text: '¿Palabra?', word: 'árbol', clue: 'da sombra', wrong: ['No es esa'], right: 'Pasa', skip: 'No la sé' };
    render(<Password step={step as StepOf<'password'>} asker={{ name: 'Alguien', look: {} }} onDone={onDone} />);
    const say = (word: string) => {
      fireEvent.change(screen.getByLabelText('La palabra'), { target: { value: word } });
      fireEvent.click(screen.getByRole('button', { name: 'Decir la palabra' }));
    };
    expect(isVisible('Pista: da sombra')).toBe(true);
    say('mesa');
    expect(isVisible('No es esa')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'No la sé' }));
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Seguir intentándolo' }));
    fireEvent.click(screen.getByRole('button', { name: 'No la sé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir sin decirla' }));
    expect(onDone).toHaveBeenLastCalledWith(false);
    say(' ARBOL ');
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onDone).toHaveBeenLastCalledWith(true);
  });

  it('en los cambios nadie da nada hasta que se le lleva lo que pide', async () => {
    const swap: ChapterContent = {
      ...CONTENT,
      steps: [
        { type: 'visit', goal: 'Cambia', bag: ['whistle'], stops: [
          { id: 'b', at: [280, 280], who: 'ana', label: 'Quiere manta', needs: 'blanket', gives: 'keyStem', early: [{ text: 'Tengo frío' }], lines: [{ text: 'Gracias por la manta' }] },
          { id: 'a', at: [280, 20], who: 'bicho', label: 'Quiere silbato', needs: 'whistle', gives: 'blanket', lines: [{ text: 'Toma la manta' }] },
        ] },
        { type: 'end', title: 'Fin de prueba', text: 'Ya está', crowd: ['ana'] },
      ],
    };
    server.chapters = [{ chapter: 1, title: 'Cambios', opens_at: '2026-01-01T00:00:00Z', content: swap }];
    await openStory();
    await click('Empezar');
    await walkTo('Quiere manta', 'Tengo frío');
    await click('Seguir');
    expect(saved()).toBeUndefined();
    await walkTo('Quiere silbato', 'Toma la manta');
    await click('Seguir');
    await walkTo('Quiere manta', 'Gracias por la manta');
    await click('Seguir');
    expect(isVisible('Fin de prueba')).toBe(true);
  });
});

describe('reparto', () => {
  it('no cambia el personaje de quien juega, ni los monstruos, ni los que están libres', () => {
    const role = { name: '', nickname: 'Alguien', avatar: 'mage', portrait: null, is_me: false };
    const cast = castPeople(CONTENT.cast, [{ ...role, role: 'ana' }, { ...role, role: 'bicho' }]);
    expect(cast.ana.person).toEqual({ role: 'ana', nickname: 'Alguien', avatar: 'mage', portrait: null });
    expect(cast.bicho.person).toBeUndefined();
    expect(castPeople(CONTENT.cast, [{ ...role, role: 'ana', is_me: true }]).ana.person).toBeUndefined();
    expect(castPeople(CONTENT.cast, [{ ...role, role: 'ana', nickname: null, avatar: null }]).ana.person).toBeUndefined();
    expect(notCast([{ role: 'ana' }, { role: 'luis' }, { role: null }], [cast.ana])).toEqual([{ role: 'luis' }, { role: null }]);
    const face = { ...role, role: 'ana', portrait: 'cara' };
    const other = { nickname: 'Alguien', avatar: 'jester', portrait: 'otra' };
    const casting = { can_cast: false, players: [], roles: [{ ...role, role: 'luis' }, face], others: [other] };
    expect(faceOf(casting, { ...role, role: 'ana' })).toBe('cara');
    expect(faceOf(casting, { ...role, role: 'luis' })).toBeNull();
    // Sin personaje, por el apodo y el disfraz
    expect(faceOf(casting, { nickname: 'Alguien', avatar: 'jester' })).toBe('otra');
    expect(faceOf(casting, { nickname: 'Alguien', avatar: 'mage', role: null })).toBeNull();
  });
});

describe('juegos del último capítulo', () => {
  const SECOND = 1 / 60;

  it('en el voleibol se gana llegando a la pelota y se pierde sin moverse', () => {
    const play = (follow: boolean) => {
      const game = newVolley();
      while (!isVolleyOver(game)) passVolleyTime(game, follow && game.ball.isMine ? game.ball.to : null, SECOND);
      return game;
    };
    expect(play(true).mine).toBe(POINTS);
    expect(play(false).theirs).toBe(POINTS);
  });

  it('la carne se sirve tras hacerse por los dos lados, y sin tocarla se quema', () => {
    const grill = newGrill();
    passGrillTime(grill, 0.3);
    const slot = grill.slots.findIndex(Boolean);
    expect(touchPiece(grill, slot)).toBe('raw');
    grill.slots[slot]!.heat = 0.6;
    expect(touchPiece(grill, slot)).toBe('turned');
    grill.slots[slot]!.heat = 0.9;
    expect(stageOf(grill.slots[slot]!)).toBe('smoking');
    expect(touchPiece(grill, slot)).toBe('served');

    const forgotten = newGrill();
    for (let i = 0; i < 60 * 30; i++) passGrillTime(forgotten, SECOND);
    expect(forgotten.burnt).toBeGreaterThan(5);

    const good = newGrill();
    while (good.served < TO_SERVE) {
      passGrillTime(good, SECOND);
      good.slots.forEach((piece, i) => piece && stageOf(piece) === 'done' && touchPiece(good, i));
    }
    expect(good.burnt).toBe(0);
  });

  it('cada tres fallos cambian dos cartas de sitio, y nunca se pierde ninguna', () => {
    let pairs = newPairs(8);
    const other = () => pairs.cards.find(({ picture }) => picture !== pairs.cards[0].picture)!.id;
    for (let i = 0; i < 3; i++) {
      const before = pairs.cards.map(({ id }) => id);
      [pairs] = turnUp(pairs, before[0]);
      expect(turnUp(pairs, before[0])[1]).toBeNull();
      const [next, result] = turnUp(pairs, other());
      expect(result).toBe('miss');
      pairs = cover(next);
      const after = pairs.cards.map(({ id }) => id);
      expect(after.filter((id, place) => id !== before[place])).toHaveLength(i === 2 ? 2 : 0);
      expect([...after].sort()).toEqual([...before].sort());
    }
    for (let picture = 0; picture < 8; picture++) {
      const [a, b] = pairs.cards.filter((card) => card.picture === picture);
      [pairs] = turnUp(pairs, a.id);
      [pairs] = turnUp(pairs, b.id);
    }
    expect(isAllPaired(pairs)).toBe(true);
  });

  it('en la última pelea se gana cogiendo piedras, y con más piedras hacen falta menos golpes', () => {
    expect(newShowdown(5, 13).hitsPerRound).toBeLessThan(newShowdown(5, 0).hitsPerRound);
    const fight = newShowdown(5, 13);
    let rounds = 0;
    while (!isBeaten(fight)) {
      // Solo caen piedras: se va a por la más cercana
      fight.drops.forEach((drop) => (drop.isFog = false));
      const next = fight.drops.reduce<(typeof fight.drops)[0] | null>((low, drop) => (!low || drop.fallen > low.fallen ? drop : low), null);
      const events = passShowdownTime(fight, next && spotOf(next)[0], SECOND, { helpers: 3 });
      rounds += events.filter(({ type }) => type === 'round').length;
    }
    expect(rounds).toBe(5);
    expect(fight.hurts).toBeLessThan(FEW_HURTS);
  });

  it('se ganan los títulos de lo que ha salido bien, y siempre hay al menos uno', () => {
    const titles = (['balloon', 'volley', 'charm', 'always'] as const).map((from) => ({ id: from, from, name: from, text: '' }));
    const step = { titles } as unknown as StepOf<'awards'>;
    const earned = (...args: [Parameters<typeof earnedTitles>[1], boolean]) => earnedTitles(step, ...args).map(({ id }) => id);
    expect(earned({}, false)).toEqual(['always']);
    expect(earned({ balloon: { color: '#fff', pattern: 'plain', patches: 1 }, merits: ['volley'] }, true)).toEqual(['volley', 'charm', 'always']);
    expect(earned({ balloon: { color: '#fff', pattern: 'plain' } }, false)).toEqual(['balloon', 'always']);
  });
});

describe('poderes de los disfraces', () => {
  it('el bandolero empieza con dos colas y el monstruo da miedo de lejos', () => {
    expect(newTailHunt(3, { tails: 2 }).runners.map(({ tails }) => tails)).toEqual([2, 1, 1, 1]);
    const chasers = (isScary: boolean) => {
      const hunt = newTailHunt(1, { isScary });
      const [me, rival] = hunt.runners;
      Object.assign(me, { at: [180, 200], truce: 0, heading: 0 });
      Object.assign(rival, { at: [180, 260], truce: 0, isAlert: true, untilMood: 99, heading: 0 });
      passTailTime(hunt, null, 1 / 60);
      return rival.victim;
    };
    expect(chasers(false)).toBe(FOX);
    expect(chasers(true)).toBeNull();
  });

  it('el mago sabe entre qué números está la respuesta y el juglar tiene una vida más', () => {
    const game = newHotPotato([false, false, false, false], [{ text: '¿Colón?', number: 1492 }], { lives: 4, hasHints: true });
    expect(game.lives).toBe(4);
    while (game.holder !== HOLDING && !isPotatoWon(game)) passPotatoTime(game, 1 / 60);
    if (isPotatoWon(game)) return;
    expect(game.low).toBeLessThan(1492);
    expect(game.high).toBeGreaterThan(1492);
    expect(game.high! - game.low!).toBeLessThan(260);
  });

  it('el asesino empieza tirando de tres en tres', () => {
    const fight = newCrumbFight(1, 10);
    fight.untilThrow = 0;
    passCrumbTime(fight, 180, 1 / 60);
    expect(fight.mine).toHaveLength(3);
  });
});

describe('compañía en el mapa', () => {
  const from = { id: 'b', name: 'Ana', avatar: 'mage' };

  it('solo deja pasar mensajes con la forma esperada', () => {
    expect(readMessage({ type: 'here', from, at: [1, 2] })).toMatchObject({ type: 'here', from, at: [1, 2] });
    expect(readMessage({ type: 'here', from: { ...from, name: 'x'.repeat(500), avatar: 'otro' }, at: [1, 2] })).toMatchObject({
      from: { name: 'x'.repeat(20), avatar: 'merchant' },
    });
    for (const bad of [null, {}, { type: 'here', from }, { type: 'here', from, at: ['1', 2] }, { type: 'hello', from: {}, to: 'a' }]) {
      expect(readMessage(bad)).toBeNull();
    }
  });

  it('con mucha gente avisa menos, sin pasar de los mensajes que admite el plan', () => {
    for (const people of [2, 10, 17, 40, 200]) {
      expect(pauseFor(people)).toBeGreaterThanOrEqual(3);
      expect(people ** 2 / pauseFor(people)).toBeLessThanOrEqual(100);
    }
  });
});

describe('calles', () => {
  it('un globo pinchado se arregla llevando la tirita al agujero y soplando, sin perder el dibujo', () => {
    const onDone = vi.fn();
    render(<BalloonPop balloon={{ color: '#fff', pattern: 'dots', drawing: 'x' }} onDone={onDone} />);
    const drag = (clientX: number, clientY: number) => {
      const art = screen.getByRole('img');
      art.setPointerCapture = () => {};
      fireEvent.pointerDown(art, { clientX: 90, clientY: 204 });
      fireEvent.pointerUp(art, { clientX, clientY });
    };
    drag(20, 20);
    expect(screen.queryByRole('button')).toBeNull();
    // El agujero de la primera tirita
    drag(90 - 44 + 58 * 1.1, 100 - 76 + 66 * 1.1);
    for (let i = 0; i < 5; i += 1) fireEvent.click(screen.getByRole('button', { name: '¡Sopla!' }));
    fireEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onDone).toHaveBeenCalledWith({ color: '#fff', pattern: 'dots', drawing: 'x', patches: 1 });
  });

  it('va por el camino más corto y solo por las calles', () => {
    const streets = buildStreets(TOWN.roads);
    const path = findPath(streets, nearestNode(streets, [20, 20]), nearestNode(streets, [280, 280]));
    expect(path.at(-1)).toEqual([280, 280]);
    expect(path.every(([x, y]) => Math.abs(x - y) < 0.01)).toBe(true);
  });

  it('cuenta las misiones por su nombre', () => {
    expect(missionAt(CONTENT.steps, 3)).toEqual({ name: 'Dos', number: 2, total: 3 });
  });
});
