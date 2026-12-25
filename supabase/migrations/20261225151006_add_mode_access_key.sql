-- Clave para entrar en un modo.
--
--  * `mode_releases.access_key`: la clave, o null si el modo no pide ninguna. Se pone a mano y se
--    guarda solo aquí, porque el repositorio es público.
--  * `mode_unlocks`: quién la ha acertado ya. No se le vuelve a pedir en ese móvil.
--  * `mode_key_failures`: claves falladas. Con 5 en 15 minutos una persona tiene que esperar, y con
--    100 entre todas, todo el mundo: una clave corta no puede probarse a lo bruto.
--
-- La clave se comprueba en el servidor: sin ella, las RPC de la historia no devuelven nada.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_mode_access_key_public`.
-- Es compatible con la web anterior mientras ningún modo tenga clave.
--
-- ROLLBACK:
--   volver a crear get_story, get_story_map, save_story_progress y list_story_players como en
--   `add_story_chapters` y `add_story_players`, y list_open_modes como en
--   `add_profiles_and_mode_releases`;
--   drop function if exists staging.unlock_mode(text, text);
--   drop function if exists staging.has_mode_access(text);
--   drop table if exists staging.mode_key_failures;
--   drop table if exists staging.mode_unlocks;
--   alter table staging.mode_releases drop column if exists access_key;

set lock_timeout = '3s';

alter table staging.mode_releases add column access_key text check (char_length(access_key) between 4 and 40);

create table staging.mode_unlocks (
  mode_id text not null references staging.mode_releases (mode_id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (mode_id, user_id)
);
create index idx_mode_unlocks_user on staging.mode_unlocks (user_id);

create table staging.mode_key_failures (
  mode_id text not null,
  user_id uuid not null,
  failed_at timestamptz not null default now()
);
create index idx_mode_key_failures_mode on staging.mode_key_failures (mode_id, failed_at);

alter table staging.mode_unlocks enable row level security;
alter table staging.mode_key_failures enable row level security;
revoke all on staging.mode_unlocks, staging.mode_key_failures from public, anon, authenticated;

-- Abierto, y sin clave o con la clave ya acertada por quien pregunta.
create function staging.has_mode_access(p_mode text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from staging.mode_releases r
     where r.mode_id = p_mode
       and r.opens_at <= now()
       and (
         r.access_key is null
         or exists (select 1 from staging.mode_unlocks u where u.mode_id = r.mode_id and u.user_id = (select auth.uid()))
       )
  );
$$;

-- Devuelve 'ok', 'wrong' o 'wait'. No lanza un error si falla, porque desharía la anotación del intento.
create function staging.unlock_mode(p_mode text, p_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
begin
  if v_uid is null then
    raise exception 'Hace falta una sesión';
  end if;
  select r.access_key into v_key from staging.mode_releases r where r.mode_id = p_mode and r.opens_at <= now();
  if not found then
    raise exception 'Ese modo no está abierto';
  end if;
  if staging.has_mode_access(p_mode) then
    return 'ok';
  end if;

  -- De uno en uno, para que no se salten el tope con peticiones simultáneas
  perform pg_advisory_xact_lock(hashtextextended('mode_key:' || p_mode, 0));
  delete from staging.mode_key_failures where failed_at < now() - interval '1 day';
  if (select count(*) filter (where f.user_id = v_uid) >= 5 or count(*) >= 100
        from staging.mode_key_failures f
       where f.mode_id = p_mode and f.failed_at > now() - interval '15 minutes') then
    return 'wait';
  end if;
  if trim(coalesce(p_key, '')) <> v_key then
    insert into staging.mode_key_failures (mode_id, user_id) values (p_mode, v_uid);
    return 'wrong';
  end if;
  insert into staging.mode_unlocks (mode_id, user_id) values (p_mode, v_uid) on conflict do nothing;
  return 'ok';
end;
$$;

-- Cambia lo que devuelve, así que hay que volver a crearla.
drop function staging.list_open_modes();
create function staging.list_open_modes()
returns table (mode_id text, name text, tagline text, is_locked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.mode_id, r.name, r.tagline, not staging.has_mode_access(r.mode_id)
    from staging.mode_releases r
   where r.opens_at <= now()
   order by r.opens_at;
$$;

-- ---------------------------------------------------------------------------
-- La historia, solo con acceso al modo
-- ---------------------------------------------------------------------------
create or replace function staging.get_story()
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
  where p.active_user_id = (select auth.uid())
    and staging.has_mode_access('story');
$$;

create or replace function staging.get_story_map(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select m.data
    from staging.story_maps m
   where m.id = p_id
     and staging.has_mode_access('story')
     and exists (select 1 from staging.profiles p where p.active_user_id = (select auth.uid()))
     and exists (select 1 from staging.story_chapters c where c.content ->> 'map' = m.id and c.opens_at <= now());
$$;

create or replace function staging.save_story_progress(p_chapter integer, p_step integer, p_state jsonb)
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
  if v_profile_id is null or not staging.has_mode_access('story') then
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

create or replace function staging.list_story_players()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('nickname', q.nickname, 'avatar', q.avatar, 'is_me', q.is_me, 'chapter', q.chapter, 'step', q.step)
    order by q.chapter desc nulls last, q.step desc, q.updated_at, q.created_at
  ), '[]'::jsonb)
  from (
    select p.nickname, p.avatar, p.created_at, g.chapter, g.step, g.updated_at,
           coalesce(p.active_user_id = (select auth.uid()), false) as is_me
      from staging.profiles p
      -- El último capítulo que ha empezado
      left join lateral (
        select s.chapter, s.step, s.updated_at
          from staging.story_progress s
         where s.profile_id = p.id and s.step > 0
         order by s.chapter desc
         limit 1
      ) g on true
     where staging.has_mode_access('story')
       and exists (select 1 from staging.profiles me where me.active_user_id = (select auth.uid()))
     order by g.chapter desc nulls last, g.step desc, g.updated_at, p.created_at
     limit 100
  ) q;
$$;

revoke execute on function
  staging.has_mode_access(text),
  staging.unlock_mode(text, text),
  staging.list_open_modes()
from public, anon, authenticated;
grant execute on function staging.unlock_mode(text, text) to authenticated;
-- La pantalla para elegir modo se pinta antes de tener sesión
grant execute on function staging.list_open_modes() to anon, authenticated;
