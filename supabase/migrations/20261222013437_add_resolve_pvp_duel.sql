-- Desenlace autoritativo de los duelos PvP.
--
-- La política `players_update_self` solo deja que cada jugador escriba su propia fila, así que el
-- UPDATE con el que el ganador dejaba abatido a su rival afectaba a 0 filas sin dar error.
-- `resolve_pvp_duel` registra la derrota del rival en nombre del ganador y decide quién gana si
-- los dos se abaten a la vez: bloquea ambas filas y solo vale la primera llamada.
--
-- `players.pvp_downed_at` permite que el derrotado se entere aunque perdiera el aviso en tiempo
-- real (móvil en segundo plano, corte de red): su cliente lo compara al releer su fila.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_resolve_pvp_duel_public`.
--
-- ROLLBACK:
--   drop function if exists staging.resolve_pvp_duel(uuid);
--   alter table staging.players drop column if exists pvp_downed_at;

alter table staging.players add column if not exists pvp_downed_at timestamptz;

-- Devuelve 'won' si quien llama gana el duelo, o 'lost' si su rival lo abatió antes.
create or replace function staging.resolve_pvp_duel(p_loser_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game_id uuid;
  v_caller staging.players%rowtype;
  v_loser staging.players%rowtype;
begin
  select p.game_id into v_game_id from staging.players p where p.id = p_loser_id;

  if v_game_id is null or not staging.is_game_member(v_game_id) then
    raise exception 'No perteneces a esta partida';
  end if;
  if not exists (select 1 from staging.games g where g.id = v_game_id and g.status = 'playing') then
    raise exception 'La partida no está en curso';
  end if;

  -- Bloqueo en orden fijo: dos llamadas cruzadas se resuelven en serie y sin interbloqueo.
  perform 1
     from staging.players p
    where p.game_id = v_game_id
      and (p.id = p_loser_id or p.user_id = (select auth.uid()))
    order by p.id
      for update;

  select * into v_caller from staging.players p
   where p.game_id = v_game_id and p.user_id = (select auth.uid());
  select * into v_loser from staging.players p where p.id = p_loser_id;

  if v_caller.id is null or v_loser.id is null then
    raise exception 'Jugador no encontrado';
  end if;
  if v_caller.id = v_loser.id then
    raise exception 'No puedes batirte en duelo contigo mismo';
  end if;

  if v_caller.status = 'critically_wounded' then
    return 'lost';
  end if;

  if v_loser.status is distinct from 'critically_wounded' then
    update staging.players
       set hp = 0,
           status = 'critically_wounded',
           pvp_downed_at = now()
     where id = v_loser.id;
  end if;

  return 'won';
end;
$$;

revoke execute on function staging.resolve_pvp_duel(uuid) from public, anon;
grant execute on function staging.resolve_pvp_duel(uuid) to authenticated;
