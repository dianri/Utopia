-- La cara de quien juega sin tener personaje, para verla también en el mapa, los saludos y las listas.
--
-- Solo la de quien ha visto el aviso de que la verán (`shares_portrait`).
--
-- Va después de `add_story_casting_key`. Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_other_faces_public`.
--
-- ROLLBACK:
--   volver a crear `join_story_cast` de `add_story_casting_key`;

set lock_timeout = '3s';

create or replace function staging.join_story_cast()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_can_cast boolean;
begin
  select p.id into v_profile_id from staging.profiles p where p.active_user_id = (select auth.uid());
  if v_profile_id is null or not staging.has_mode_access('story') then
    return null;
  end if;

  if not exists (select 1 from staging.story_roles r where r.profile_id = v_profile_id)
     and not exists (select 1 from staging.story_uncast u where u.profile_id = v_profile_id) then
    -- De uno en uno, para que dos personas no se lleven el mismo
    perform pg_advisory_xact_lock(hashtextextended('story_roles', 0));
    update staging.story_roles
       set profile_id = v_profile_id
     where role = (
       select r.role from staging.story_roles r
        where r.profile_id is null and not r.is_director
        order by r.position
        limit 1
     )
       and not exists (select 1 from staging.story_roles r where r.profile_id = v_profile_id);
  end if;

  v_can_cast := exists (select 1 from staging.story_casting_unlocks u where u.user_id = (select auth.uid()));
  return jsonb_build_object(
    'can_cast', v_can_cast,
    'roles', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'role', r.role, 'name', r.name, 'nickname', p.nickname, 'avatar', p.avatar,
          'portrait', case when p.shares_portrait then p.portrait end,
          'is_me', coalesce(p.id = v_profile_id, false), 'is_fixed', r.is_director
        ) order by r.position)
      from staging.story_roles r
      left join staging.profiles p on p.id = r.profile_id
    ), '[]'::jsonb),
    -- Todas las personas, para repartir. Solo con la clave
    'players', case when v_can_cast then coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'nickname', q.nickname, 'avatar', q.avatar, 'role', q.role) order by q.created_at)
      from (
        select p.id, p.nickname, p.avatar, p.created_at, r.role
          from staging.profiles p
          left join staging.story_roles r on r.profile_id = p.id
         where r.is_director is distinct from true
         order by p.created_at
         limit 200
      ) q
    ), '[]'::jsonb) else '[]'::jsonb end,
    -- Quienes juegan sin personaje, para verles también la cara
    'others', coalesce((
      select jsonb_agg(jsonb_build_object('nickname', q.nickname, 'avatar', q.avatar, 'portrait', q.portrait))
      from (
        select p.nickname, p.avatar, p.portrait
          from staging.profiles p
         where p.shares_portrait and p.portrait is not null
           and not exists (select 1 from staging.story_roles r where r.profile_id = p.id)
         order by p.created_at
         limit 30
      ) q
    ), '[]'::jsonb)
  );
end;
$$;
