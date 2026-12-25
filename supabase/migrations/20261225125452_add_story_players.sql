-- Lista de quién juega al modo historia y por dónde va, para enseñarla dentro del modo.
--
-- Solo para quien tiene un perfil. Devuelve el nombre, el avatar y los pasos superados: nunca el
-- código ni el dibujo de la cara, porque cualquiera puede crearse un perfil.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_players_public`.
--
-- ROLLBACK:
--   drop function if exists staging.list_story_players();

create function staging.list_story_players()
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
     where exists (select 1 from staging.profiles me where me.active_user_id = (select auth.uid()))
     order by g.chapter desc nulls last, g.step desc, g.updated_at, p.created_at
     limit 100
  ) q;
$$;

revoke execute on function staging.list_story_players() from public, anon, authenticated;
grant execute on function staging.list_story_players() to authenticated;
