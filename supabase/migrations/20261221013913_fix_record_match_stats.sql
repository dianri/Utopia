-- record_match_stats: completa la fila de estadísticas del jugador en vez de insertar otra.
--
-- Las filas de match_stats las crea el trigger trg_finish_game (función finish_game) al pasar
-- la partida a victory/defeat, copiando las estadísticas de `players`. Pero el cliente nunca
-- guarda daño, reanimaciones, cajas, bajas ni cofres en `players`, así que esas filas quedaban
-- a 0 (la clasificación solo reflejaba el bonus de victoria). `score` es una columna generada.
--
-- Ahora cada jugador llama a record_match_stats al terminar: la función actualiza su fila
-- (o la crea si falta) con sus estadísticas, sin poder bajar valores ya guardados, y fija
-- `won` según el ganador de la partida (todos si ganó la escuadra; solo el ganador si hubo
-- uno con nombre). Las estadísticas siguen viniendo del cliente: el juego calcula el combate
-- en el navegador, así que el servidor solo puede validar pertenencia, estado y límites.
--
-- ROLLBACK:
--   volver a crear staging.record_match_stats con la versión de
--   20261221013744_secure_games_and_cleanup.sql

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

revoke execute on function staging.record_match_stats(uuid, integer, integer, integer, integer, integer) from public, anon;
grant execute on function staging.record_match_stats(uuid, integer, integer, integer, integer, integer) to authenticated;
