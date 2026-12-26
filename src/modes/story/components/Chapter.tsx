import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BACK_LEVEL, useBackButton } from '../../../hooks/useBackButton';
import type { Profile } from '../../../services/profile';
import { soundEffects } from '../../../services/soundEffects';
import { useCompanions } from '../hooks/useCompanions';
import { FrozenContext } from '../hooks/useFrames';
import { AvatarContext } from '../hooks/usePower';
import { toAvatarId } from '../services/avatars';
import type { Companion } from '../services/companions';
import { bagOf, earnedTitles, missionAt } from '../services/chapter';
import type { ChapterState, Choice, Fine, Line, Merit, OpenChapter, Point, Progress, StepOf, TownData } from '../services/chapter';
import { castPeople, faceOf } from '../services/roles';
import type { StoryCast } from '../services/roles';
import { sounds } from '../services/sounds';
import { Antenna } from './Antenna';
import { PartIcon } from './AntennaParts';
import { Awards } from './Awards';
import { BalloonMaker } from './BalloonMaker';
import { BalloonPop } from './BalloonPop';
import { BalloonShape } from './BalloonShape';
import { Barbecue } from './Barbecue';
import { Cactus } from './Cactus';
import { CaveEscape } from './CaveEscape';
import { Clue } from './Clue';
import { CastFigure, Character } from './Character';
import { Confetti } from './Confetti';
import { CrumbFight } from './CrumbFight';
import { Dialogue } from './Dialogue';
import { Emergence } from './Emergence';
import { EmberWatch } from './EmberWatch';
import { Farewell } from './Farewell';
import { FeastTable } from './Feast';
import { FineTicket } from './FineTicket';
import { FoxTails } from './FoxTails';
import { Greeting } from './Greeting';
import { Hideout } from './Hideout';
import { HillClimb } from './HillClimb';
import { HotPotato } from './HotPotato';
import { Lamp } from './Lamp';
import { LastStand } from './LastStand';
import { LeavePrompt } from './LeavePrompt';
import { NightDrive } from './NightDrive';
import { PairCards } from './PairCards';
import { Password } from './Password';
import { PatrolCar } from './PatrolCar';
import { Ride } from './Ride';
import { Serenade } from './Serenade';
import { Shade } from './Shade';
import { SmokeThrow } from './SmokeThrow';
import { Stone } from './Stone';
import { TorchHunt } from './TorchHunt';
import { TownMap } from './TownMap';
import type { Actor } from './TownMap';
import { TugOfWar } from './TugOfWar';
import { Volleyball } from './Volleyball';
import { WallDuel } from './WallDuel';
import { MOST_CABLES, Wiring } from './Wiring';
import { YarnKnots } from './YarnKnots';

/** En metros. Lo justo para quedarse al lado sin taparse. */
const STOP_REACH = 20;
const LAMP_REACH = 9;
/** Cables de la primera farola; cada dos encendidas, uno más. */
const FEWEST_CABLES = 4;
const CHASE_REACH = 20;
const PATROL_REACH = 34;
const CACTUS_REACH = 7;
const CACTUS = 'cactus-';

interface ChapterProps {
  chapter: OpenChapter;
  town: TownData;
  profile: Profile;
  /** Quién hace de cada personaje. */
  casting: StoryCast;
  saved: Progress;
  isReplay: boolean;
  /** Lo conseguido en toda la historia. */
  past: { stones: number; hasCharm: boolean };
  /** Si solo se juega una misión, al terminarla se sale. */
  only?: string;
  onProgress: (progress: Progress) => void;
  onExit: () => void;
}

interface Talk {
  lines: Line[];
  choices?: Choice[];
  canRetry?: boolean;
  onDone: (ok: boolean) => void;
}

/** Recorre los pasos de un capítulo: el mapa siempre está debajo y cada paso pone lo suyo encima. */
export const Chapter: React.FC<ChapterProps> = ({ chapter, town, profile, casting, saved, isReplay, past, only, onProgress, onExit }) => {
  const { steps, start } = chapter.content;
  const cast = useMemo(() => castPeople(chapter.content.cast, casting.roles), [chapter, casting.roles]);
  const [index, setIndex] = useState(saved.step);
  const [state, setState] = useState<ChapterState>(saved.state);
  const [talk, setTalk] = useState<Talk | null>(null);
  const [fine, setFine] = useState<Fine | null>(null);
  const [isPainting, setIsPainting] = useState(false);
  const [hasPopped, setHasPopped] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const avatar = toAvatarId(profile.avatar);
  const { company, greeting, dismiss } = useCompanions(chapter.chapter, {
    name: profile.nickname, avatar, balloon: state.balloon, role: casting.roles.find(({ is_me }) => is_me)?.role,
  });
  const isFrozen = useContext(FrozenContext) || isLeaving;
  useBackButton(true, () => setIsLeaving(true), BACK_LEVEL.screen);
  /** Farola que se está arreglando y si su caja está abierta. */
  const [wiring, setWiring] = useState<{ id: string; isOpen: boolean } | null>(null);
  const [timesCaught, setTimesCaught] = useState(0);
  /** Con quién se ha hablado ya sin llevarle lo que pide. */
  const [asked, setAsked] = useState<string[]>([]);
  const [warp, setWarp] = useState<{ to: Point }>();

  const step = steps[index];
  const mission = missionAt(steps, index);
  // Si se han quitado farolas con el paso a medias, las que ya no existen no cuentan
  const done = (state.done ?? []).filter((id) => step?.type !== 'lamps' || Number(id) < step.lamps.length);

  const bag = step?.type === 'visit' ? bagOf(step, done) : [];

  const missionName = mission?.name;
  useEffect(() => {
    if (missionName) sounds.mission();
  }, [missionName]);
  useEffect(() => {
    if (step?.type === 'stone') sounds.sparkle();
    if (step?.type === 'end') sounds.cheer();
  }, [step]);

  const update = (step: number, next: ChapterState) => {
    setIndex(step);
    setState(next);
    onProgress({ chapter: chapter.chapter, step, state: next });
  };
  const nextStep = (changes: ChapterState = {}) => {
    if (only && steps[index + 1]?.mission !== only) return onExit();
    const jump = steps[index + 1]?.at;
    if (jump) setWarp({ to: jump });
    update(index + 1, { ...state, done: undefined, ...changes, ...(jump && { at: jump }) });
  };

  /** Gana un juego; si ha quedado especialmente bien, cuenta para los títulos. */
  const win = (merit: Merit) => (isGreat: boolean) =>
    nextStep(isGreat ? { merits: [...new Set([...(state.merits ?? []), merit])] } : {});

  /** Apunta algo hecho dentro del paso; con lo último se pasa al siguiente. */
  const complete = (id: string, total: number, at?: Point) => {
    const all = [...done, id];
    if (all.length >= total) nextStep({ at });
    else update(index, { ...state, done: all, at });
  };

  // La primera vez que le pillan está preparada
  const isAmbush = step?.type === 'lamps' && !state.fined && step.ambushAt !== undefined && done.length >= step.ambushAt;

  /** Rivales o compañeros del minijuego. */
  const team = useMemo(() => {
    const names =
      step?.type === 'throw' || step?.type === 'crumbs' ? step.team
      : step?.type === 'tug' ? (step.team ?? [step.rival])
      : step?.type === 'tails' ? step.rivals
      : step?.type === 'potato' ? step.ring
      : step?.type === 'song' ? step.band
      : step?.type === 'volley' ? step.rivals
      : step?.type === 'grill' ? step.guests
      : step?.type === 'showdown' ? step.helpers
      : step?.type === 'farewell' ? step.crowd
      : [];
    return names.map((who) => cast[who]);
  }, [step, cast]);

  const actors = useMemo<Actor[]>(() => {
    const id = (name: string | number) => `${index}:${name}`;
    const done = state.done ?? [];
    const scenery: Actor[] = step?.table
      ? [{
          id: id('table'), at: step.table.at, reach: 0, isScenery: true, quiet: true,
          label: 'Mesa', figure: <FeastTable isEmpty={step.table.isEmpty} />,
        }]
      : [];
    if (step?.type === 'visit') {
      // Sin globo no pinchan nada
      const cacti = state.balloon ? (town.cacti ?? []) : [];
      const hazards = cacti.map((at, i): Actor => ({
        id: id(`${CACTUS}${i}`), at, reach: CACTUS_REACH, isUntouchable: true, quiet: true, label: 'Cactus', figure: <Cactus />,
      }));
      const stops = step.stops
        .filter((stop) => !done.includes(stop.id))
        .map((stop) => ({
          id: id(stop.id),
          at: stop.at,
          label: stop.label,
          reach: STOP_REACH,
          name: stop.who && !stop.shade ? cast[stop.who].person?.nickname : undefined,
          figure: stop.shade ? (
            <Shade kind={stop.shade} isKnown={stop.isKnown} />
          ) : stop.who ? (
            <>
              {stop.needs && (avatar === 'merchant' || asked.includes(stop.id)) && (
                <span className="story-want">
                  <Clue icon={stop.needs} />
                </span>
              )}
              <CastFigure member={cast[stop.who]} />
            </>
          ) : stop.isPainted ? (
            <span className="story-spot" />
          ) : (
            <span className="story-flag">
              {stop.part && <PartIcon part={stop.part} />}
              {stop.icon && <Clue icon={stop.icon} />}
              {stop.label}
            </span>
          ),
        }));
      return [...scenery, ...hazards, ...stops];
    }
    if (step?.type === 'lamps') {
      return [
        ...step.lamps.map((at, i) => {
          const isLit = done.includes(String(i));
          return {
            id: id(i), at, reach: isLit ? -1 : LAMP_REACH, quiet: isLit,
            onlyWhenStopped: true,
            label: isLit ? 'Farola encendida' : 'Farola apagada',
            figure: <Lamp isLit={isLit} />,
          };
        }),
        ...step.patrols.map((route, i): Actor => ({
          id: id(`patrol-${i}`), at: route[0], route, moves: 'patrol', reach: PATROL_REACH, showReach: true, onlyWhileBusy: true,
          ambush: isAmbush,
          quiet: true, label: 'Patrulla', figure: <PatrolCar />,
        })),
      ];
    }
    if (step?.type === 'chase') {
      return [{
        id: id('rival'), at: step.start, moves: 'flee', reach: CHASE_REACH, label: cast[step.who].name,
        name: cast[step.who].person?.nickname,
        figure: <CastFigure member={cast[step.who]} />,
      }];
    }
    return scenery;
  }, [step, index, state.done, state.balloon, isAmbush, cast, town.cacti, avatar, asked]);

  const handleReach = (actorId: string, at: Point) => {
    const id = actorId.slice(actorId.indexOf(':') + 1);
    if (id.startsWith(CACTUS)) {
      setHasPopped(true);
    } else if (step.type === 'visit') {
      const stop = step.stops.find((candidate) => candidate.id === id)!;
      soundEffects.playTone(660, 0.12, 'triangle');
      if (stop.needs && !bag.includes(stop.needs)) {
        setAsked([...asked, id]);
        setTalk({ lines: stop.early ?? stop.lines, onDone: () => setTalk(null) });
        return;
      }
      setTalk({
        lines: stop.lines,
        choices: stop.choices,
        canRetry: true,
        onDone: () => {
          setTalk(null);
          if (stop.gives) sounds.sparkle();
          complete(id, step.stops.length, at);
        },
      });
    } else if (step.type === 'lamps' && id.startsWith('patrol')) {
      soundEffects.playAlarm();
      setWiring(null);
      if (avatar === 'captive' && !state.escaped) {
        update(index, { ...state, escaped: true, at });
        setTalk({
          lines: [{ who: 'me', text: 'De cuerdas y nudos sé un rato. ¡Hasta luego!' }, { text: 'Te escurres antes de que saquen la libreta. Eso solo funciona una vez.' }],
          onDone: () => setTalk(null),
        });
        return;
      }
      setTimesCaught(timesCaught + 1);
      setTalk({
        lines: step.caught[timesCaught % step.caught.length],
        onDone: () => {
          setTalk(null);
          setFine(step.fines[timesCaught % step.fines.length]);
          setWarp({ to: step.start });
          update(index, { ...state, fined: true, at: step.start });
        },
      });
    } else if (step.type === 'lamps') {
      setWiring({ id, isOpen: true });
    } else if (step.type === 'chase') {
      const round = step.rounds[done.length];
      setTalk({
        lines: [{ who: step.who, text: round.line }],
        choices: round.choices,
        onDone: (ok) => {
          setTalk(null);
          if (!ok) return;
          soundEffects.playCrateLoot();
          complete(String(done.length), step.rounds.length, at);
        },
      });
    }
  };

  const faceOfCompanion = ({ role, name, avatar }: Companion) => faceOf(casting, { role, nickname: name, avatar });

  /** Ya ha soltado el globo. Lo conserva para los demás capítulos. */
  const hasLetGo = steps.slice(0, index).some(({ type }) => type === 'farewell');
  const figure = useCallback(
    (bust = false) => <Character avatar={avatar} portrait={profile.portrait} balloon={hasLetGo ? undefined : state.balloon} bust={bust} />,
    [avatar, profile.portrait, state.balloon, hasLetGo]
  );
  const isOnMap = step?.type === 'visit' || step?.type === 'lamps' || step?.type === 'chase';
  const total = step?.type === 'visit' ? step.stops.length : step?.type === 'lamps' ? step.lamps.length : step?.type === 'chase' ? step.rounds.length : 0;

  const renderPanel = () => {
    if (talk || step.type === 'talk') {
      const { lines, choices, canRetry, onDone } = talk ?? { ...(step as StepOf<'talk'>), canRetry: true, onDone: () => nextStep() };
      return (
        <Dialogue
          key={`${index}-${done.length}-${timesCaught}`}
          {...{ lines, choices, canRetry, onDone, cast }}
          me={{ name: profile.nickname, bust: figure(true) }}
        />
      );
    }
    switch (step.type) {
      case 'balloon':
        return <BalloonMaker title={step.title} text={step.text} onDone={(balloon) => nextStep({ balloon })} />;
      case 'tug':
        return <TugOfWar key={index} step={step} name={cast[step.rival].name} team={team} me={figure()} onWin={() => nextStep()} />;
      case 'antenna':
        return <Antenna key={index} step={step} onWin={() => nextStep()} />;
      case 'throw':
        return <SmokeThrow key={index} step={step} team={team} bystander={cast[step.bystander]} me={figure()} onWin={() => nextStep()} />;
      case 'ride':
        return <Ride key={index} step={step} driver={cast[step.driver]} me={figure(true)} onWin={() => nextStep()} />;
      case 'tails':
        return <FoxTails key={index} step={step} rivals={team} me={figure()} onWin={() => nextStep()} />;
      case 'potato':
        return <HotPotato key={index} step={step} ring={team} me={figure()} onWin={() => nextStep()} />;
      case 'hill':
        return <HillClimb key={index} step={step} rival={cast[step.rival]} watcher={step.watcher ? cast[step.watcher] : undefined} me={figure()} onWin={() => nextStep()} />;
      case 'crumbs':
        return <CrumbFight key={index} step={step} team={team} me={figure()} onWin={() => nextStep()} />;
      case 'embers':
        return <EmberWatch key={index} step={step} cast={cast} me={figure()} onWin={() => nextStep()} />;
      case 'torch':
        return <TorchHunt key={index} step={step} monster={cast[step.monster]} me={figure()} onWin={() => nextStep()} />;
      case 'password':
        return <Password key={index} step={step} asker={cast[step.who]} onDone={(hasCharm) => nextStep({ hasCharm })} />;
      case 'song':
        return <Serenade key={index} step={step} band={team} onWin={() => nextStep()} />;
      case 'wall':
        return <WallDuel key={index} step={step} me={figure()} onWin={() => nextStep()} />;
      case 'drive':
        return <NightDrive key={index} step={step} sleeper={cast[step.sleeper]} me={figure(true)} onWin={() => nextStep()} />;
      case 'cave':
        return <CaveEscape key={index} step={step} me={figure()} onWin={() => nextStep()} />;
      case 'hideout':
        return <Hideout key={index} step={step} monster={cast[step.monster]} me={figure()} onWin={() => nextStep()} />;
      case 'entrance':
        return <Emergence key={index} step={step} member={cast[step.who]} onDone={() => nextStep()} />;
      case 'tangle':
        return (
          <YarnKnots
            key={index}
            step={step}
            monster={cast[step.monster]}
            captive={cast[step.captive]}
            hasCharm={state.hasCharm === true}
            me={figure()}
            onWin={() => nextStep()}
          />
        );
      case 'volley':
        return <Volleyball key={index} step={step} rivals={team} me={figure()} onWin={win('volley')} />;
      case 'grill':
        return <Barbecue key={index} step={step} guests={team} onWin={win('grill')} />;
      case 'pairs':
        return <PairCards key={index} step={step} foe={cast[step.foe]} onWin={win('pairs')} />;
      case 'showdown':
        return <LastStand key={index} step={step} foe={cast[step.foe]} helpers={team} stones={past.stones} me={figure()} onWin={win('showdown')} />;
      case 'farewell':
        return <Farewell key={index} step={step} crowd={team} casting={casting} me={figure(true)} balloon={state.balloon} onDone={() => nextStep()} />;
      case 'awards':
        return <Awards key={index} step={step} earned={earnedTitles(step, state, past.hasCharm)} me={figure()} onDone={(title) => nextStep({ title })} />;
      case 'stone':
        return (
          <main className="story-panel">
            <Confetti />
            <p>Has ganado la {step.name}</p>
            <Stone color={step.color} className="story-stone" />
            <h1>{step.title}</h1>
            <p className="story-memory">{step.text}</p>
            <button type="button" className="story-button main" onClick={() => nextStep()}>
              Guardar el recuerdo
            </button>
          </main>
        );
      case 'end':
        return (
          <main className="story-panel">
            <Confetti />
            <h1>{step.title}</h1>
            <div className="story-crowd">
              {step.crowd.map((who) => (
                <CastFigure key={who} member={cast[who]} />
              ))}
              {figure()}
            </div>
            <p>{step.text}</p>
            <button
              type="button"
              className="story-button main"
              onClick={() => {
                nextStep();
                onExit();
              }}
            >
              Terminar
            </button>
          </main>
        );
      default:
        return null;
    }
  };

  if (!step) return null;
  return (
    <FrozenContext.Provider value={isFrozen}>
      <div className="story-stage">
        <TownMap
          town={town}
          start={state.at ?? start}
          me={figure()}
          actors={actors}
          night={step.type === 'lamps' || step.night}
          isBusy={wiring?.isOpen}
          paused={!isOnMap || talk !== null || fine !== null || isPainting || hasPopped}
          onReach={handleReach}
          warp={warp}
          company={company}
          faceOf={faceOfCompanion}
          hasLongSight={avatar === 'detective'}
        />
        {greeting && company.people.some(({ id }) => id === greeting.from.id) && isOnMap && !talk && !wiring?.isOpen && !isPainting && !hasPopped && !fine && (
          <Greeting hello={greeting} portrait={faceOfCompanion(greeting.from)} onReply={() => company.greet(greeting.from.id, true)} onClose={dismiss} />
        )}
        {(isOnMap || step.type === 'talk') && (
          <header className="story-hud">
            <button type="button" className="story-close" aria-label="Salir del capítulo" onClick={() => setIsLeaving(true)}>
              ✕
            </button>
            {mission && (
              <div key={mission.name}>
                <small>
                  Misión {mission.number} de {mission.total}
                </small>
                <strong>{mission.name}</strong>
                {'goal' in step && (
                  <span>
                    {step.goal}
                    {total > 1 && bag.length === 0 && <b>{` (${done.length} de ${total})`}</b>}
                  </span>
                )}
                {bag.length > 0 && (
                  <span className="story-bag">
                    Llevas
                    {bag.map((item) => (
                      <Clue key={item} icon={item} />
                    ))}
                  </span>
                )}
              </div>
            )}
            {isOnMap && !talk && !wiring?.isOpen && state.balloon && (
              <button type="button" className="story-close story-repaint" aria-label="Pintar mi globo" onClick={() => setIsPainting(true)}>
                <svg viewBox="-16 -16 112 156" stroke="#2b1b2f" strokeWidth="7" strokeLinejoin="round" aria-hidden="true">
                  <BalloonShape {...state.balloon} />
                </svg>
              </button>
            )}
          </header>
        )}
        <AvatarContext.Provider value={avatar}>{renderPanel()}</AvatarContext.Provider>
        {step.type === 'lamps' && wiring && (
          <Wiring
            key={wiring.id}
            cables={Math.min(MOST_CABLES, FEWEST_CABLES + Math.floor(done.length / 2))}
            isOpen={wiring.isOpen}
            isTooLate={isAmbush}
            onClose={() => setWiring({ ...wiring, isOpen: false })}
            onDone={() => {
              // En la encerrona no da tiempo: la patrulla está llegando
              if (isAmbush) return;
              sounds.lampOn();
              setWiring(null);
              complete(wiring.id, step.lamps.length, step.lamps[Number(wiring.id)]);
            }}
          />
        )}
        {fine && <FineTicket fine={fine} name={profile.nickname} onPay={() => setFine(null)} />}
        {hasPopped && state.balloon && (
          <BalloonPop
            balloon={state.balloon}
            onDone={(balloon) => {
              setHasPopped(false);
              update(index, { ...state, balloon });
            }}
          />
        )}
        {isPainting && (
          <BalloonMaker
            title="Tu globo"
            initial={state.balloon}
            onCancel={() => setIsPainting(false)}
            onDone={(balloon) => {
              setIsPainting(false);
              update(index, { ...state, balloon });
            }}
          />
        )}
        {isLeaving && (
          <LeavePrompt
            title="¿Salir del capítulo?"
            text={
              isReplay
                ? 'Lo estás repitiendo, así que no se guarda por dónde vas.'
                : 'Se guarda por qué misión vas. Si estás en mitad de un juego, ese juego empezará de nuevo.'
            }
            stay="Quedarme"
            leave="Salir"
            onStay={() => setIsLeaving(false)}
            onLeave={onExit}
          />
        )}
      </div>
    </FrozenContext.Provider>
  );
};
