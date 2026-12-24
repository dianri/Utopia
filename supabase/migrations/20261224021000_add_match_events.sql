-- Eventos durante la partida: cofre dorado, monstruo suelto y niebla.
--
--  * `games.events_enabled`: interruptor elegido al crear la partida. Es una columna y no un valor
--    de `settings` porque el latido del anfitrión reescribe `settings` entero.
--  * `games.golden_claims`: quién abrió cada cofre dorado, {"<nº de evento>": {"id", "nickname"}}.
--    Sin permiso de UPDATE para `authenticated`: solo la escribe `claim_golden_chest`.
--  * `get_match_clock`: inicio de la partida y hora del servidor. Cada móvil calcula con ellos el
--    mismo calendario de eventos aunque su reloj vaya mal o cambie el anfitrión.
--  * `claim_golden_chest`: el primero que llega se queda el cofre dorado y suma 2 cofres.
--  * `record_match_stats`: el tope de cofres por jugador sube de 3 a 99 (los dorados suman).
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_match_events_public`,
-- ANTES de publicar la web. Es compatible con la web anterior.
--
-- ROLLBACK:
--   drop function if exists staging.claim_golden_chest(uuid, integer);
--   drop function if exists staging.get_match_clock(uuid);
--   alter table staging.games drop column if exists golden_claims;
--   alter table staging.games drop column if exists events_enabled;
--   volver a crear staging.record_match_stats con la versión de 20261221013913_fix_record_match_stats.sql

alter table staging.games add column if not exists events_enabled boolean not null default true;
alter table staging.games add column if not exists golden_claims jsonb not null default '{}'::jsonb;

create or replace function staging.get_match_clock(p_game_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;
  return (
    select jsonb_build_object('now', clock_timestamp(), 'started_at', g.started_at)
      from staging.games g where g.id = p_game_id
  );
end;
$$;

-- Devuelve quién se ha quedado el cofre: quien llama, o el jugador que llegó antes.
create or replace function staging.claim_golden_chest(p_game_id uuid, p_event_index integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game staging.games%rowtype;
  v_player staging.players%rowtype;
  v_key text := p_event_index::text;
  v_claim jsonb;
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;

  -- El bloqueo pone en fila a quienes llegan a la vez: el segundo ya ve al primero.
  select * into v_game from staging.games where id = p_game_id for update;

  v_claim := v_game.golden_claims -> v_key;
  if v_claim is not null then
    return v_claim;
  end if;

  if v_game.status <> 'playing' then
    raise exception 'La partida no está en curso';
  end if;
  if not v_game.events_enabled then
    raise exception 'Esta partida no tiene eventos';
  end if;
  -- El evento n nunca empieza antes de n * 2 minutos (gameEvents.ts)
  if p_event_index is null or p_event_index < 1
     or v_game.started_at is null
     or clock_timestamp() < v_game.started_at + make_interval(secs => p_event_index * 120.0 - 5) then
    raise exception 'Ese evento aún no ha empezado';
  end if;

  select * into v_player from staging.players
   where game_id = p_game_id and user_id = (select auth.uid());
  if v_player.status = 'critically_wounded' then
    raise exception 'Estás herido';
  end if;

  v_claim := jsonb_build_object('id', v_player.id, 'nickname', v_player.nickname);
  update staging.games
     set golden_claims = golden_claims || jsonb_build_object(v_key, v_claim)
   where id = p_game_id;
  update staging.players
     set chests_opened = coalesce(chests_opened, 0) + 2
   where id = v_player.id;
  return v_claim;
end;
$$;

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
  v_damage integer := least(greatest(coalesce(p_damage_dealt, 0), 0), 1000000);
  v_revives integer := least(greatest(coalesce(p_revives_done, 0), 0), 1000);
  v_crates integer := least(greatest(coalesce(p_crates_opened, 0), 0), 1000);
  v_kills integer := least(greatest(coalesce(p_monster_kills, 0), 0), 1000);
  v_chests integer := least(greatest(coalesce(p_chests_opened, 0), 0), 99);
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

  v_won := v_game.status = 'victory'
           and (v_game.winner is null or v_game.winner = 'Escuadra' or v_game.winner = v_player.nickname);

  update staging.match_stats ms
     set damage_dealt = greatest(ms.damage_dealt, v_damage),
         revives_done = greatest(ms.revives_done, v_revives),
         crates_opened = greatest(ms.crates_opened, v_crates),
         monster_kills = greatest(ms.monster_kills, v_kills),
         chests_opened = greatest(ms.chests_opened, v_chests),
         won = v_won
   where ms.game_id = p_game_id and ms.nickname = v_player.nickname;

  if not found then
    insert into staging.match_stats
      (game_id, nickname, role, damage_dealt, revives_done, crates_opened, monster_kills, chests_opened, won)
    values
      (p_game_id, v_player.nickname, v_player.role, v_damage, v_revives, v_crates, v_kills, v_chests, v_won);
  end if;
end;
$$;

revoke execute on function staging.get_match_clock(uuid) from public, anon;
revoke execute on function staging.claim_golden_chest(uuid, integer) from public, anon;
revoke execute on function staging.record_match_stats(uuid, integer, integer, integer, integer, integer) from public, anon;
grant execute on function staging.get_match_clock(uuid) to authenticated;
grant execute on function staging.claim_golden_chest(uuid, integer) to authenticated;
grant execute on function staging.record_match_stats(uuid, integer, integer, integer, integer, integer) to authenticated;
