import React, { useEffect, useState } from 'react';
import { useBackButton } from '../../../hooks/useBackButton';
import { toAvatarId } from '../services/avatars';
import { fetchPlayers, isOpen, missionAt } from '../services/chapter';
import type { StoryData, StoryPlayer } from '../services/chapter';
import { faceOf } from '../services/roles';
import type { StoryCast } from '../services/roles';
import { Casting, CastingKey } from './Casting';
import { Character } from './Character';

/** Sin el nombre de la misión, para no contar lo que viene a quien va por detrás. */
const whereabouts = ({ chapter, step }: StoryPlayer, story: StoryData) => {
  if (chapter === null || step === null) return 'Todavía no ha empezado';
  const steps = story.chapters.filter(isOpen).find((info) => info.chapter === chapter)?.content.steps;
  // Va por delante: de ese capítulo aún no se sabe nada
  if (!steps) return `Capítulo ${chapter}`;
  if (step >= steps.length) return `Ha terminado el capítulo ${chapter}`;
  const mission = missionAt(steps, step);
  return `Capítulo ${chapter}${mission ? `, misión ${mission.number} de ${mission.total}` : ''}`;
};

interface PlayersProps {
  story: StoryData;
  cast: StoryCast;
  onCastChange: () => Promise<void>;
  onBack: () => void;
}

/** Quién juega y por dónde va cada persona. */
export const Players: React.FC<PlayersProps> = ({ story, cast, onCastChange, onBack }) => {
  const [players, setPlayers] = useState<StoryPlayer[] | null>(null);
  const [isCasting, setIsCasting] = useState(false);
  useBackButton(isCasting, () => setIsCasting(false));
  const [attempt, setAttempt] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);

  const roleOf = (player: StoryPlayer) => cast.roles.find(({ role }) => role === player.role)?.name;

  useEffect(() => {
    let cancelled = false;
    setHasFailed(false);
    fetchPlayers()
      .then((list) => !cancelled && setPlayers(list))
      .catch((err) => {
        console.warn('No se ha podido cargar quién juega:', err);
        if (!cancelled) setHasFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (isCasting && !cast.can_cast) return <CastingKey onUnlock={onCastChange} onBack={() => setIsCasting(false)} />;
  if (isCasting) return <Casting cast={cast} onChange={onCastChange} onBack={() => setIsCasting(false)} />;

  return (
    <main>
      <h1>Quién juega</h1>
      {!players && !hasFailed && <p role="status">Cargando…</p>}
      {hasFailed && (
        <>
          <p>No he podido cargar la lista. Comprueba la conexión.</p>
          <button type="button" className="story-button main" onClick={() => setAttempt(attempt + 1)}>
            Volver a intentarlo
          </button>
        </>
      )}
      {players?.map((player, i) => (
        <article key={i} className="story-card">
          <Character avatar={toAvatarId(player.avatar)} portrait={faceOf(cast.roles, player.role)} bust />
          <div>
            <h2>
              {player.nickname}
              {player.is_me && ' (tú)'}
            </h2>
            {roleOf(player) && <p>Hace de {roleOf(player)}</p>}
            <p>{whereabouts(player, story)}</p>
          </div>
        </article>
      ))}
      {cast.roles.length > 0 && (
        <button type="button" className="story-button" onClick={() => setIsCasting(true)}>
          Cambiar el reparto
        </button>
      )}
      <button type="button" className="story-button" onClick={onBack}>
        Volver
      </button>
    </main>
  );
};
