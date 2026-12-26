-- La lista de quién juega también dice el título que cada persona eligió en el recuento.
--
-- Es solo el identificador, recortado: el texto está en el contenido del capítulo, así que nadie
-- puede poner ahí lo que quiera. No cambia nada más de `list_story_players`.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_titles_public`.
--
-- ROLLBACK: volver a crear la función de `add_story_players`.

create or replace function staging.list_story_players()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('nickname', q.nickname, 'avatar', q.avatar, 'is_me', q.is_me, 'chapter', q.chapter, 'step', q.step, 'title', q.title)
    order by q.chapter desc nulls last, q.step desc, q.updated_at, q.created_at
  ), '[]'::jsonb)
  from (
    select p.nickname, p.avatar, p.created_at, g.chapter, g.step, g.updated_at, t.title,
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
      left join lateral (
        select left(s.state->>'title', 40) as title
          from staging.story_progress s
         where s.profile_id = p.id and s.state ? 'title'
         order by s.chapter desc
         limit 1
      ) t on true
     where exists (select 1 from staging.profiles me where me.active_user_id = (select auth.uid()))
     order by g.chapter desc nulls last, g.step desc, g.updated_at, p.created_at
     limit 100
  ) q;
$$;

revoke execute on function staging.list_story_players() from public, anon, authenticated;
grant execute on function staging.list_story_players() to authenticated;
