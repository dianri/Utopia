-- Solo gana la partida quien la ganó.
--
-- Al terminar una partida, `finish_game` guardaba la victoria para TODOS los jugadores y cada móvil
-- la corregía después con `record_match_stats`. Quien salía antes se quedaba como ganador en el
-- Salón de la Fama. Ahora el resultado queda bien desde el principio:
--
--  * Gana el jugador de `games.winner`. Si la partida termina sin ganador apuntado, el servidor lo
--    elige con el mismo criterio que la app (`rankPlayers`): cofres, monstruos y daño.
--  * También se guardan los cofres de cada jugador, que antes solo llegaban desde su móvil.
--  * Corrige las victorias de más ya guardadas. Las partidas antiguas sin ganador apuntado se
--    quedan como están: no hay datos para saber quién ganó.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `fix_match_winner_public`.
-- Es compatible con la web anterior.
--
-- ROLLBACK: volver a crear `finish_game` como en 20261221002221_create_staging_schema.sql.
--   Las victorias corregidas no se recuperan, porque eran erróneas.

create or replace function staging.finish_game()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('victory', 'defeat') and old.status is distinct from new.status then
    if new.status = 'victory' and coalesce(new.winner, 'Escuadra') = 'Escuadra' then
      new.winner := coalesce(
        (select p.nickname
           from staging.players p
          where p.game_id = new.id
          order by coalesce(p.chests_opened, 0) desc,
                   coalesce(p.monster_kills, 0) desc,
                   coalesce(p.damage_dealt, 0) desc,
                   p.joined_at
          limit 1),
        new.winner
      );
    end if;

    insert into staging.match_stats
      (game_id, nickname, role, damage_dealt, revives_done, crates_opened, monster_kills, chests_opened, won)
    select new.id, p.nickname, p.role, p.damage_dealt, p.revives_done, p.crates_opened, p.monster_kills,
           coalesce(p.chests_opened, 0),
           new.status = 'victory' and p.nickname is not distinct from new.winner
      from staging.players p
     where p.game_id = new.id;

    new.ended_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function staging.finish_game() from public, anon, authenticated;

update staging.match_stats ms
   set won = false
  from staging.games g
 where g.id = ms.game_id
   and ms.won
   and ms.nickname <> g.winner
   and exists (select 1 from staging.players p where p.game_id = g.id and p.nickname = g.winner);
