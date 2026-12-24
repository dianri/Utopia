-- Salón de la Fama por jugador.
--
-- La tabla enseñaba partidas sueltas ordenadas por daño: el mismo nombre salía muchas veces y podía
-- ir primero alguien que perdió. La vista `hall_of_fame` da una fila por jugador:
--
--  * Solo cuentan las partidas con dos o más jugadores: ganar a solas no es ganar a nadie.
--  * No cuentan las partidas en las que no se guardó ningún dato (las de octubre, anteriores a que
--    `record_match_stats` funcionara, y las abandonadas al empezar). No se borra nada.
--  * Agrupa por nombre sin distinguir mayúsculas; se enseña la forma más reciente.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_hall_of_fame_public`,
-- ANTES de publicar la web. Es compatible con la web anterior.
--
-- ROLLBACK: drop view if exists staging.hall_of_fame;

create or replace view staging.hall_of_fame
with (security_invoker = true)
as
with matches as (
  select game_id
    from staging.match_stats
   group by game_id
  having count(*) > 1
     and sum(damage_dealt + chests_opened + monster_kills + crates_opened + revives_done) > 0
)
select lower(trim(ms.nickname)) as player_key,
       (array_agg(trim(ms.nickname) order by ms.created_at desc))[1] as nickname,
       count(*)::integer as games,
       (count(*) filter (where ms.won))::integer as wins,
       sum(ms.chests_opened)::integer as chests_opened,
       sum(ms.monster_kills)::integer as monster_kills,
       sum(ms.damage_dealt)::integer as damage_dealt
  from staging.match_stats ms
  join matches m on m.game_id = ms.game_id
 group by lower(trim(ms.nickname));

revoke all on staging.hall_of_fame from public, anon, authenticated;
grant select on staging.hall_of_fame to anon, authenticated;
