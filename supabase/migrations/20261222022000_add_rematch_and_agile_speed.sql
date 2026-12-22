-- Revancha para todo el grupo y nueva velocidad «Ágil».
--
--  * `games.player_speed` admite 'agile' (6 m/s).
--  * `games.rematch_code`: código de la sala de revancha de una partida terminada.
--  * `claim_rematch`: garantiza UNA sola sala de revancha aunque varios jugadores la pidan a la
--    vez. Con `p_new_code` nulo solo consulta. Devuelve el código de la sala vigente, o null.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_rematch_and_agile_speed_public`,
-- ANTES de publicar la web. Es compatible con la web anterior.
--
-- ROLLBACK:
--   drop function if exists staging.claim_rematch(uuid, text);
--   alter table staging.games drop column if exists rematch_code;
--   update staging.games set player_speed = 'fast' where player_speed = 'agile';
--   alter table staging.games drop constraint games_player_speed_check;
--   alter table staging.games add constraint games_player_speed_check
--     check (player_speed in ('slow', 'normal', 'fast', 'very_fast'));

alter table staging.games drop constraint if exists games_player_speed_check;
alter table staging.games add constraint games_player_speed_check
  check (player_speed in ('slow', 'normal', 'fast', 'agile', 'very_fast'));

alter table staging.games add column if not exists rematch_code text;

create or replace function staging.claim_rematch(p_game_id uuid, p_new_code text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_code text;
begin
  if not staging.is_game_member(p_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;

  -- El bloqueo pone en fila a quienes la piden a la vez: el segundo ya ve la sala del primero.
  select g.status, g.rematch_code into v_status, v_code
    from staging.games g
   where g.id = p_game_id
     for update;

  -- Solo sirve una sala a la que aún se pueda entrar; si se canceló o terminó, se puede crear otra.
  if v_code is not null and exists (
    select 1 from staging.games r
     where r.code = v_code and r.status in ('lobby', 'playing') and r.ended_at is null
  ) then
    return v_code;
  end if;

  if p_new_code is null then
    return null;
  end if;
  if v_status not in ('victory', 'defeat') then
    raise exception 'La partida no ha terminado';
  end if;
  if not exists (
    select 1 from staging.games r
     where r.code = p_new_code and r.id <> p_game_id
       and r.host_id = (select auth.uid()) and r.status = 'lobby'
  ) then
    raise exception 'La sala de revancha no es tuya o ya no está en espera';
  end if;

  update staging.games set rematch_code = p_new_code where id = p_game_id;
  return p_new_code;
end;
$$;

revoke execute on function staging.claim_rematch(uuid, text) from public, anon;
grant execute on function staging.claim_rematch(uuid, text) to authenticated;
