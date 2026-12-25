-- Capítulos del modo historia y progreso de cada persona.
--
--  * `story_chapters`: textos y pasos de cada capítulo, y cuándo se abre. Se guardan solo aquí porque
--    el repositorio es público. Las filas se añaden a mano, nunca en una migración.
--  * `story_maps`: mapas dibujados, que pueden compartir varios capítulos.
--  * `story_progress`: por dónde va cada perfil. Pasa de un móvil a otro con él.
--
-- Las tres tablas tienen RLS sin políticas y ningún permiso: solo se usan con las RPC. De un capítulo
-- cerrado solo se puede saber su número y su fecha.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_chapters_public`.
--
-- ROLLBACK:
--   drop function if exists staging.get_story();
--   drop function if exists staging.get_story_map(text);
--   drop function if exists staging.save_story_progress(integer, integer, jsonb);
--   drop table if exists staging.story_progress;
--   drop table if exists staging.story_chapters;
--   drop table if exists staging.story_maps;

set lock_timeout = '3s';

create table staging.story_maps (
  id text primary key,
  data jsonb not null
);

create table staging.story_chapters (
  chapter integer primary key check (chapter > 0),
  title text not null,
  opens_at timestamptz not null,
  -- Personajes y pasos; la forma está en src/modes/story/services/chapter.ts
  content jsonb not null
);

create table staging.story_progress (
  profile_id uuid not null references staging.profiles (id) on delete cascade,
  chapter integer not null references staging.story_chapters (chapter),
  -- Pasos superados
  step integer not null default 0 check (step >= 0),
  state jsonb not null default '{}'::jsonb check (pg_column_size(state) < 4000),
  updated_at timestamptz not null default now(),
  primary key (profile_id, chapter)
);
create index idx_story_progress_chapter on staging.story_progress (chapter);

alter table staging.story_maps enable row level security;
alter table staging.story_chapters enable row level security;
alter table staging.story_progress enable row level security;
revoke all on staging.story_maps, staging.story_chapters, staging.story_progress
  from public, anon, authenticated;

-- Capítulos y progreso del perfil abierto en este móvil. Null si no tiene ninguno.
create function staging.get_story()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'chapters', coalesce((
      select jsonb_agg(
        case when c.opens_at <= now()
          then jsonb_build_object('chapter', c.chapter, 'opens_at', c.opens_at, 'title', c.title, 'content', c.content)
          else jsonb_build_object('chapter', c.chapter, 'opens_at', c.opens_at)
        end order by c.chapter)
      from staging.story_chapters c
    ), '[]'::jsonb),
    'progress', coalesce((
      select jsonb_agg(jsonb_build_object('chapter', g.chapter, 'step', g.step, 'state', g.state))
      from staging.story_progress g
      where g.profile_id = p.id
    ), '[]'::jsonb)
  )
  from staging.profiles p
  where p.active_user_id = (select auth.uid());
$$;

-- Solo para quien tiene un perfil y ya hay un capítulo abierto que usa ese mapa.
create function staging.get_story_map(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select m.data
    from staging.story_maps m
   where m.id = p_id
     and exists (select 1 from staging.profiles p where p.active_user_id = (select auth.uid()))
     and exists (select 1 from staging.story_chapters c where c.content ->> 'map' = m.id and c.opens_at <= now());
$$;

-- Guarda por dónde va. Nunca retrocede: un aviso atrasado no borra lo avanzado después.
-- Devuelve false si el perfil ya no está abierto en este móvil.
create function staging.save_story_progress(p_chapter integer, p_step integer, p_state jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_steps integer;
begin
  select p.id into v_profile_id from staging.profiles p where p.active_user_id = (select auth.uid());
  if v_profile_id is null then
    return false;
  end if;

  select jsonb_array_length(c.content -> 'steps') into v_steps
    from staging.story_chapters c
   where c.chapter = p_chapter and c.opens_at <= now();
  if v_steps is null then
    raise exception 'Ese capítulo no está abierto';
  end if;
  if p_step is null or p_step < 0 or p_step > v_steps then
    raise exception 'Ese paso no existe';
  end if;

  insert into staging.story_progress as g (profile_id, chapter, step, state)
  values (v_profile_id, p_chapter, p_step, coalesce(p_state, '{}'::jsonb))
  on conflict (profile_id, chapter) do update
     set step = excluded.step, state = excluded.state, updated_at = now()
   where excluded.step >= g.step;
  return true;
end;
$$;

revoke execute on function
  staging.get_story(),
  staging.get_story_map(text),
  staging.save_story_progress(integer, integer, jsonb)
from public, anon, authenticated;
grant execute on function
  staging.get_story(),
  staging.get_story_map(text),
  staging.save_story_progress(integer, integer, jsonb)
to authenticated;
