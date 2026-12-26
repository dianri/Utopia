-- Los capítulos se juegan en orden: el contenido de uno no se entrega hasta terminar el anterior.
-- Quien ya lo había empezado puede seguir. Además, la lista de quién juega dice el personaje de cada persona,
-- porque dos pueden llamarse igual, y vuelve a exigir acceso al modo (`add_story_titles` lo había perdido).
--
-- Va después de `add_story_roles`. Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_order_public`.
--
-- ROLLBACK: volver a crear `get_story` de `add_mode_access_key` y `list_story_players` de `add_story_titles`.

create or replace function staging.get_story()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'chapters', coalesce((
      select jsonb_agg(
        case
          when c.opens_at > now() then jsonb_build_object('chapter', c.chapter, 'opens_at', c.opens_at)
          when c.previous_steps is null or c.has_started or c.previous_step >= c.previous_steps
            then jsonb_build_object('chapter', c.chapter, 'opens_at', c.opens_at, 'title', c.title, 'content', c.content)
          else jsonb_build_object('chapter', c.chapter, 'opens_at', c.opens_at, 'is_waiting', true)
        end order by c.chapter)
      from (
        select h.*,
               (select jsonb_array_length(b.content -> 'steps') from staging.story_chapters b where b.chapter = h.chapter - 1) as previous_steps,
               (select g.step from staging.story_progress g where g.profile_id = p.id and g.chapter = h.chapter - 1) as previous_step,
               exists (select 1 from staging.story_progress g where g.profile_id = p.id and g.chapter = h.chapter and g.step > 0) as has_started
          from staging.story_chapters h
      ) c
    ), '[]'::jsonb),
    'progress', coalesce((
      select jsonb_agg(jsonb_build_object('chapter', g.chapter, 'step', g.step, 'state', g.state))
      from staging.story_progress g
      where g.profile_id = p.id
    ), '[]'::jsonb)
  )
  from staging.profiles p
  where p.active_user_id = (select auth.uid())
    and staging.has_mode_access('story');
$$;

create or replace function staging.list_story_players()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('nickname', q.nickname, 'avatar', q.avatar, 'is_me', q.is_me, 'chapter', q.chapter, 'step', q.step, 'title', q.title, 'role', q.role)
    order by q.chapter desc nulls last, q.step desc, q.updated_at, q.created_at
  ), '[]'::jsonb)
  from (
    select p.nickname, p.avatar, p.created_at, g.chapter, g.step, g.updated_at, t.title, r.role,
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
      left join staging.story_roles r on r.profile_id = p.id
     where staging.has_mode_access('story')
       and exists (select 1 from staging.profiles me where me.active_user_id = (select auth.uid()))
     order by g.chapter desc nulls last, g.step desc, g.updated_at, p.created_at
     limit 100
  ) q;
$$;
