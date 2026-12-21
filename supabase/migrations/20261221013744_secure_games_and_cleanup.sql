-- Seguridad de partidas, privacidad de ubicaciones, clasificación fiable y limpieza de partidas antiguas.
--
-- Esta migración se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `secure_games_and_cleanup_public`.
-- Sustituye a 20261026040000_cleanup_stale_games.sql, que nunca llegó a aplicarse:
-- esa versión borraba partidas terminadas y, por el ON DELETE CASCADE de match_stats,
-- también la clasificación. Esta versión no borra partidas terminadas.
--
-- Cambios:
--  1. Funciones RPC: solo usuarios con sesión (`authenticated`) y solo miembros de la partida.
--  2. Lectura de `games` y `players`: solo el anfitrión y los jugadores de esa partida
--     (la ubicación GPS de los jugadores y el tesoro dejan de ser públicos).
--     El explorador y la unión por código usan `list_open_games` y `find_game_by_code`,
--     que devuelven solo datos no sensibles.
--  3. `match_stats`: ya no se puede insertar directamente; se usa `record_match_stats`,
--     una fila por jugador y partida, con la puntuación calculada en el servidor.
--     La vista `leaderboard` pasa a `security_invoker`.
--  4. `games`: los jugadores solo pueden actualizar columnas de sincronización
--     (entidades del mapa, settings, host_id hacia sí mismos y updated_at). Estado, ganador,
--     cofre y tesoro cambian solo mediante RPC.
--  5. Limpieza: columna `updated_at` con trigger, y `cleanup_stale_games()`.
--
-- ROLLBACK (ejecutar en este orden):
--   drop function if exists staging.cleanup_stale_games();
--   drop function if exists staging.record_match_stats(uuid, integer, integer, integer, integer, integer);
--   drop function if exists staging.list_open_games();
--   drop function if exists staging.find_game_by_code(text);
--   drop trigger if exists tr_games_guard_host_change on staging.games;
--   drop function if exists staging.guard_host_change();
--   drop trigger if exists tr_games_updated_at on staging.games;
--   drop function if exists staging.update_games_updated_at();
--   drop policy if exists games_select_members on staging.games;
--   drop policy if exists games_update_members on staging.games;
--   drop policy if exists players_select_members on staging.players;
--   drop policy if exists players_insert_self on staging.players;
--   drop policy if exists players_update_self on staging.players;
--   drop policy if exists players_delete_self on staging.players;
--   -- y recrear las políticas anteriores (ver 20261221002221_create_staging_schema.sql):
--   --   games_select_public, games_update_host, games_update_participants,
--   --   players_select_public, players_insert_self, players_update_self, players_delete_self,
--   --   "Permitir insercion a estadisticas"
--   grant update on staging.games to anon, authenticated;
--   grant insert on staging.match_stats to anon, authenticated;
--   grant execute on all functions in schema staging to anon, authenticated;
--   drop function if exists staging.is_game_member(uuid);
--   drop function if exists staging.is_game_joinable(uuid);
--   -- (la columna updated_at y el índice pueden quedarse; son inocuos)

-- ---------------------------------------------------------------------------
-- 5a. updated_at (antes del trigger, para rellenar con la última actividad real)
-- ---------------------------------------------------------------------------
alter table staging.games add column if not exists updated_at timestamptz;
update staging.games
   set updated_at = coalesce(ended_at, started_at, created_at, now())
 where updated_at is null;
alter table staging.games alter column updated_at set default now();
alter table staging.games alter column updated_at set not null;

create or replace function staging.update_games_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists tr_games_updated_at on staging.games;
create trigger tr_games_updated_at
before update on staging.games
for each row execute function staging.update_games_updated_at();

create index if not exists idx_games_status_updated_at on staging.games (status, updated_at);
create index if not exists idx_games_host_id on staging.games (host_id);
create index if not exists idx_match_stats_game_id on staging.match_stats (game_id);

-- ---------------------------------------------------------------------------
-- Funciones auxiliares para las políticas (SECURITY DEFINER evita recursión en RLS)
-- ---------------------------------------------------------------------------
create or replace function staging.is_game_member(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from staging.players p
    where p.game_id = p_game_id and p.user_id = (select auth.uid())
  );
$$;

create or replace function staging.is_game_joinable(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from staging.games g
    where g.id = p_game_id and g.status in ('lobby', 'playing') and g.ended_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- 2 y 4. Políticas de games
-- ---------------------------------------------------------------------------
drop policy if exists games_select_public on staging.games;
drop policy if exists games_update_host on staging.games;
drop policy if exists games_update_participants on staging.games;
drop policy if exists games_select_members on staging.games;
drop policy if exists games_update_members on staging.games;
drop policy if exists games_insert_host on staging.games;

create policy games_select_members on staging.games
  for select to authenticated
  using ((select auth.uid()) = host_id or staging.is_game_member(id));

create policy games_insert_host on staging.games
  for insert to authenticated
  with check ((select auth.uid()) = host_id);

create policy games_update_members on staging.games
  for update to authenticated
  using ((select auth.uid()) = host_id or staging.is_game_member(id))
  with check ((select auth.uid()) = host_id or staging.is_game_member(id));

-- Solo columnas de sincronización; el resto se cambia mediante RPC.
revoke update on staging.games from anon, authenticated;
grant update (settings, active_crates, active_wild_pets, active_dropped_items, active_loot, host_id, updated_at)
  on staging.games to authenticated;

-- Un jugador solo puede nombrarse anfitrión a sí mismo (elección de host).
create or replace function staging.guard_host_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.host_id is distinct from old.host_id
     and (select auth.uid()) is not null
     and new.host_id is distinct from (select auth.uid()) then
    raise exception 'Solo puedes reclamar el rol de anfitrión para ti mismo';
  end if;
  return new;
end;
$$;

drop trigger if exists tr_games_guard_host_change on staging.games;
create trigger tr_games_guard_host_change
before update of host_id on staging.games
for each row execute function staging.guard_host_change();

-- ---------------------------------------------------------------------------
-- 2. Políticas de players
-- ---------------------------------------------------------------------------
drop policy if exists players_select_public on staging.players;
drop policy if exists players_select_members on staging.players;
drop policy if exists players_insert_self on staging.players;
drop policy if exists players_update_self on staging.players;
drop policy if exists players_delete_self on staging.players;

create policy players_select_members on staging.players
  for select to authenticated
  using ((select auth.uid()) = user_id or staging.is_game_member(game_id));

create policy players_insert_self on staging.players
  for insert to authenticated
  with check ((select auth.uid()) = user_id and staging.is_game_joinable(game_id));

create policy players_update_self on staging.players
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy players_delete_self on staging.players
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 3. match_stats y leaderboard
-- ---------------------------------------------------------------------------
drop policy if exists "Permitir insercion a estadisticas" on staging.match_stats;
revoke insert, update, delete on staging.match_stats from anon, authenticated;

create or replace view staging.leaderboard
with (security_invoker = true) as
select id, nickname, role, damage_dealt, revives_done, crates_opened, monster_kills, won, score, created_at
from staging.match_stats ms
order by score desc, created_at desc
limit 100;
grant select on staging.leaderboard to anon, authenticated;

create or replace function staging.record_match_stats(
  p_game_id uuid,
  p_damage_dealt integer,
  p_revives_done integer,
  p_crates_opened integer,
  p_monster_kills integer,
  p_chests_opened integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player staging.players%rowtype;
  v_game staging.games%rowtype;
  v_damage integer := greatest(coalesce(p_damage_dealt, 0), 0);
  v_revives integer := greatest(coalesce(p_revives_done, 0), 0);
  v_crates integer := greatest(coalesce(p_crates_opened, 0), 0);
  v_kills integer := greatest(coalesce(p_monster_kills, 0), 0);
  v_chests integer := least(greatest(coalesce(p_chests_opened, 0), 0), 3);
  v_won boolean;
begin
  select * into v_game from staging.games where id = p_game_id;
  if not found then
    raise exception 'Partida no encontrada';
  end if;
  if v_game.status not in ('victory', 'defeat') then
    raise exception 'La partida no ha terminado';
  end if;

  select * into v_player from staging.players
   where game_id = p_game_id and user_id = (select auth.uid());
  if not found then
    raise exception 'No perteneces a esta partida';
  end if;

  if exists (select 1 from staging.match_stats where game_id = p_game_id and nickname = v_player.nickname) then
    return; -- ya registrado
  end if;

  v_won := v_game.status = 'victory'
           and (v_game.winner is null or v_game.winner = 'Escuadra' or v_game.winner = v_player.nickname);

  insert into staging.match_stats
    (game_id, nickname, role, damage_dealt, revives_done, crates_opened, monster_kills, chests_opened, won, score)
  values
    (p_game_id, v_player.nickname, v_player.role, v_damage, v_revives, v_crates, v_kills, v_chests, v_won,
     v_chests * 1000 + v_damage + v_revives * 100);
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. RPC existentes: solo miembros de la partida
-- ---------------------------------------------------------------------------
create or replace function staging.finish_game_victory(p_game_id uuid, p_winner_nickname text default 'Escuadra')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;

  update staging.games
     set status = 'victory',
         ended_at = coalesce(ended_at, now()),
         winner = coalesce(nullif(left(p_winner_nickname, 24), ''), 'Escuadra'),
         chest_opened = true,
         chest_unlocked_steps = 6,
         chest_current_phase = 3,
         chest_progress_pct = 100
   where id = p_game_id and status = 'playing';
end;
$$;

create or replace function staging.update_chest_progress(
  p_game_id uuid,
  p_unlocked_steps integer,
  p_current_phase integer,
  p_progress_pct integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;

  update staging.games
     set chest_unlocked_steps = least(greatest(coalesce(p_unlocked_steps, 0), 0), 6),
         chest_current_phase = least(greatest(coalesce(p_current_phase, 1), 1), 3),
         chest_progress_pct = least(greatest(coalesce(p_progress_pct, 0), 0), 100)
   where id = p_game_id and status = 'playing';
end;
$$;

create or replace function staging.transition_to_next_chest(
  p_game_id uuid,
  p_chest_index integer,
  p_treasure_lat double precision,
  p_treasure_lng double precision
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current integer;
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;
  if p_chest_index is null or p_chest_index < 1 or p_chest_index > 3 then
    raise exception 'Índice de cofre no válido: %', p_chest_index;
  end if;
  if p_treasure_lat is null or p_treasure_lat not between -90 and 90
     or p_treasure_lng is null or p_treasure_lng not between -180 and 180 then
    raise exception 'Coordenadas del cofre no válidas';
  end if;

  select coalesce(g.current_chest_index, (g.settings ->> 'current_chest_index')::integer, 1)
    into v_current
    from staging.games g
   where g.id = p_game_id;

  -- Idempotente: si otro jugador ya hizo la transición, no se repite ni se retrocede.
  if v_current is not null and p_chest_index <= v_current then
    return;
  end if;

  update staging.games
     set current_chest_index = p_chest_index,
         treasure_lat = p_treasure_lat,
         treasure_lng = p_treasure_lng,
         chest_unlocked_steps = 0,
         chest_current_phase = 1,
         chest_progress_pct = 0,
         settings = coalesce(settings, '{}'::jsonb)
                    || jsonb_build_object(
                         'current_chest_index', p_chest_index,
                         'treasure_lat', p_treasure_lat,
                         'treasure_lng', p_treasure_lng,
                         'chest_locks', '[false,false,false,false,false,false]'::jsonb
                       )
   where id = p_game_id and status = 'playing';
end;
$$;

alter function staging.set_game_status(uuid, text) set search_path = staging;
alter function staging.generate_room_code() set search_path = staging;

-- ---------------------------------------------------------------------------
-- 2. Datos públicos para el explorador y para unirse por código
-- ---------------------------------------------------------------------------
create or replace function staging.list_open_games()
returns table (
  id uuid,
  code text,
  name text,
  is_public boolean,
  status text,
  movement_mode text,
  play_area_radius integer,
  created_at timestamptz,
  updated_at timestamptz,
  ended_at timestamptz,
  players jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.code, g.name, g.is_public, g.status, g.movement_mode, g.play_area_radius,
         g.created_at, g.updated_at, g.ended_at,
         coalesce(
           (select jsonb_agg(jsonb_build_object('id', p.id, 'is_alive', p.is_alive))
              from staging.players p where p.game_id = g.id),
           '[]'::jsonb
         ) as players
    from staging.games g
   where g.status in ('lobby', 'playing')
     and g.ended_at is null
     and g.updated_at > now() - interval '45 minutes'
     and (g.is_public is not false or g.host_id = (select auth.uid()) or staging.is_game_member(g.id))
   order by g.created_at desc
   limit 100;
$$;

create or replace function staging.find_game_by_code(p_code text)
returns table (
  id uuid,
  code text,
  name text,
  host_id uuid,
  status text,
  ended_at timestamptz,
  is_public boolean,
  movement_mode text,
  play_area_radius integer,
  center_lat double precision,
  center_lng double precision,
  player_speed text,
  nicknames text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.code, g.name, g.host_id, g.status, g.ended_at, g.is_public, g.movement_mode,
         g.play_area_radius, g.center_lat, g.center_lng, g.player_speed,
         coalesce(
           (select array_agg(p.nickname) from staging.players p where p.game_id = g.id),
           '{}'::text[]
         ) as nicknames
    from staging.games g
   where g.code = upper(trim(p_code))
   limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 5b. Limpieza de partidas abandonadas (no borra partidas terminadas ni estadísticas)
-- ---------------------------------------------------------------------------
create or replace function staging.cleanup_stale_games()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Salas en espera sin actividad durante 1 hora: se borran (no tienen estadísticas).
  delete from staging.games
   where status = 'lobby'
     and updated_at < now() - interval '1 hour';

  -- Partidas en curso sin actividad durante 3 horas: se cancelan (se conservan).
  update staging.games
     set status = 'cancelled',
         ended_at = coalesce(ended_at, now())
   where status = 'playing'
     and updated_at < now() - interval '3 hours';
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos de ejecución: nada para anon salvo la limpieza; nada para PUBLIC.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema staging from public, anon;
grant execute on function
  staging.is_game_member(uuid),
  staging.is_game_joinable(uuid),
  staging.finish_game_victory(uuid, text),
  staging.update_chest_progress(uuid, integer, integer, integer),
  staging.transition_to_next_chest(uuid, integer, double precision, double precision),
  staging.set_game_status(uuid, text),
  staging.generate_room_code(),
  staging.list_open_games(),
  staging.find_game_by_code(text),
  staging.record_match_stats(uuid, integer, integer, integer, integer, integer),
  staging.cleanup_stale_games()
to authenticated;
grant execute on function staging.cleanup_stale_games() to anon;
revoke execute on function staging.finish_game() from authenticated;
