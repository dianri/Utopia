-- Esquema `staging`: copia del esquema `public` (producción) para desarrollo y pruebas.
-- Entornos: rama `develop` / previews de Vercel -> `staging`; rama `main` -> `public`.
-- Los usuarios de auth.users son compartidos entre ambos esquemas.
--
-- ROLLBACK:
--   alter publication supabase_realtime drop table staging.games, staging.players;
--   drop schema staging cascade;

create schema if not exists staging;

grant usage on schema staging to anon, authenticated, service_role;
alter default privileges in schema staging grant all on tables to anon, authenticated, service_role;
alter default privileges in schema staging grant all on functions to anon, authenticated, service_role;
alter default privileges in schema staging grant all on sequences to anon, authenticated, service_role;

-- Tablas (columnas, defaults, CHECK, columnas generadas e índices)
create table staging.games (like public.games including all);
create table staging.players (like public.players including all);
create table staging.match_stats (like public.match_stats including all);

-- Claves foráneas (LIKE no las copia)
alter table staging.games
  add constraint games_host_id_fkey foreign key (host_id) references auth.users(id) on delete cascade;
alter table staging.players
  add constraint players_game_id_fkey foreign key (game_id) references staging.games(id) on delete cascade,
  add constraint players_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table staging.match_stats
  add constraint match_stats_game_id_fkey foreign key (game_id) references staging.games(id) on delete cascade;

-- Funciones
create or replace function staging.generate_room_code()
 returns text
 language plpgsql
 set search_path to 'staging'
as $function$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
begin
  loop
    candidate := '';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from staging.games g where g.code = candidate);
  end loop;
  return candidate;
end;
$function$;

alter table staging.games alter column code set default staging.generate_room_code();

create or replace function staging.finish_game()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'staging'
as $function$
begin
  if new.status in ('victory','defeat') and old.status is distinct from new.status then
    insert into staging.match_stats (game_id, nickname, role, damage_dealt, revives_done, crates_opened, monster_kills, won)
    select new.id, p.nickname, p.role, p.damage_dealt, p.revives_done, p.crates_opened, p.monster_kills, new.status = 'victory'
    from staging.players p where p.game_id = new.id;
    new.ended_at := now();
  end if;
  return new;
end;
$function$;

create trigger trg_finish_game before update of status on staging.games
  for each row execute function staging.finish_game();

create or replace function staging.finish_game_victory(p_game_id uuid, p_winner_nickname text default 'Escuadra'::text)
 returns void
 language plpgsql
 security definer
 set search_path to 'staging'
as $function$
begin
  update staging.games
  set
    status = 'victory',
    ended_at = coalesce(ended_at, now()),
    winner = coalesce(p_winner_nickname, 'Escuadra'),
    chest_opened = true,
    chest_unlocked_steps = 6,
    chest_current_phase = 3,
    chest_progress_pct = 100
  where id = p_game_id and status in ('playing', 'lobby');
end;
$function$;

create or replace function staging.set_game_status(p_game_id uuid, p_status text)
 returns void
 language plpgsql
 security definer
 set search_path to 'staging'
as $function$
begin
  if p_status not in ('playing', 'victory', 'defeat', 'cancelled') then
    raise exception 'Estado no válido: %', p_status;
  end if;

  if not exists (
    select 1 from staging.players p
    where p.game_id = p_game_id and p.user_id = auth.uid()
  ) then
    raise exception 'No perteneces a esta partida';
  end if;

  if p_status = 'cancelled' then
    if not exists (
      select 1 from staging.games g
      where g.id = p_game_id and g.host_id = auth.uid()
    ) then
      raise exception 'Solo el host puede cancelar la partida';
    end if;

    update staging.games
       set status = 'cancelled',
           ended_at = now()
     where id = p_game_id;
    return;
  end if;

  if p_status = 'playing' then
    if not exists (
      select 1 from staging.games g
      where g.id = p_game_id and g.host_id = auth.uid()
    ) then
      raise exception 'Solo el host puede iniciar la partida';
    end if;

    update staging.games
       set status = 'playing',
           started_at = coalesce(started_at, now())
     where id = p_game_id and status = 'lobby';
    return;
  end if;

  update staging.games
     set status = p_status,
         ended_at = coalesce(ended_at, now())
   where id = p_game_id and status = 'playing';
end;
$function$;

create or replace function staging.transition_to_next_chest(p_game_id uuid, p_chest_index integer, p_treasure_lat double precision, p_treasure_lng double precision)
 returns void
 language plpgsql
 security definer
 set search_path to 'staging'
as $function$
begin
  update staging.games
  set
    current_chest_index = p_chest_index,
    treasure_lat = p_treasure_lat,
    treasure_lng = p_treasure_lng,
    chest_unlocked_steps = 0,
    chest_current_phase = 1,
    chest_progress_pct = 0,
    settings = jsonb_set(
      jsonb_set(
        jsonb_set(coalesce(settings, '{}'::jsonb), '{current_chest_index}', to_jsonb(p_chest_index)),
        '{treasure_lat}', to_jsonb(p_treasure_lat)
      ),
      '{treasure_lng}', to_jsonb(p_treasure_lng)
    )
  where id = p_game_id and status = 'playing';
end;
$function$;

create or replace function staging.update_chest_progress(p_game_id uuid, p_unlocked_steps integer, p_current_phase integer, p_progress_pct integer)
 returns void
 language plpgsql
 security definer
 set search_path to 'staging'
as $function$
begin
  update staging.games
  set
    chest_unlocked_steps = p_unlocked_steps,
    chest_current_phase = p_current_phase,
    chest_progress_pct = p_progress_pct
  where id = p_game_id and status = 'playing';
end;
$function$;

-- RLS y políticas (idénticas a public)
alter table staging.games enable row level security;
alter table staging.players enable row level security;
alter table staging.match_stats enable row level security;

create policy games_insert_host on staging.games for insert to authenticated with check (auth.uid() = host_id);
create policy games_select_public on staging.games for select to public using (true);
create policy games_update_host on staging.games for update to authenticated using (auth.uid() = host_id) with check (auth.uid() = host_id);
create policy games_update_participants on staging.games for update to public
  using ((auth.uid() = host_id) or exists (select 1 from staging.players p where p.game_id = games.id and p.user_id = auth.uid()))
  with check ((auth.uid() = host_id) or exists (select 1 from staging.players p where p.game_id = games.id and p.user_id = auth.uid()));

create policy "Permitir insercion a estadisticas" on staging.match_stats for insert to public with check (true);
create policy match_stats_select_public on staging.match_stats for select to public using (true);

create policy players_delete_self on staging.players for delete to authenticated using (auth.uid() = user_id);
create policy players_insert_self on staging.players for insert to authenticated with check (auth.uid() = user_id);
create policy players_select_public on staging.players for select to public using (true);
create policy players_update_self on staging.players for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Permisos (los mismos que en public)
grant all on all tables in schema staging to anon, authenticated, service_role;
grant execute on all functions in schema staging to anon, authenticated, service_role;

-- Realtime (postgres_changes)
alter publication supabase_realtime add table staging.games, staging.players;
