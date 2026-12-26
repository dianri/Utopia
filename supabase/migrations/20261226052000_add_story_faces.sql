-- Las demás personas ven en la historia el dibujo de la cara, y quien dirige puede dejar a alguien sin personaje.
--
-- La foto sigue sin salir del móvil: lo que se enseña es el dibujo que ya estaba en `profiles.portrait`.
-- Solo se enseña cuando esa persona ha visto el aviso de que lo verán (`shares_portrait`).
--
-- Va después de `add_story_roles`. Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_faces_public`.
--
-- ROLLBACK:
--   drop function staging.share_portrait(), staging.assign_story_role(uuid, text);
--   volver a crear `profile_json`, `join_story_cast` y `swap_story_roles` como estaban;
--   drop table staging.story_uncast; alter table staging.profiles drop column shares_portrait;

set lock_timeout = '3s';

alter table staging.profiles add column shares_portrait boolean not null default false;

create or replace function staging.profile_json(p staging.profiles)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'code', p.code, 'nickname', p.nickname, 'avatar', p.avatar, 'portrait', p.portrait,
    'shares_portrait', p.shares_portrait
  );
$$;

-- La llama la app cuando esta persona ya sabe que verán su dibujo
create function staging.share_portrait()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update staging.profiles p
     set shares_portrait = true, updated_at = now()
   where p.active_user_id = (select auth.uid())
  returning staging.profile_json(p);
$$;

-- A quién ha dejado sin personaje quien dirige: al entrar no se le da otro
create table staging.story_uncast (
  profile_id uuid primary key references staging.profiles (id) on delete cascade
);
alter table staging.story_uncast enable row level security;
revoke all on staging.story_uncast from public, anon, authenticated;

-- Da papel a quien no lo tiene, si queda alguno, y devuelve el reparto
create or replace function staging.join_story_cast()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_is_director boolean;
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

  v_is_director := exists (select 1 from staging.story_roles r where r.is_director and r.profile_id = v_profile_id);
  return jsonb_build_object(
    'is_director', v_is_director,
    'roles', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'role', r.role, 'name', r.name, 'nickname', p.nickname, 'avatar', p.avatar,
          'portrait', case when p.shares_portrait then p.portrait end,
          'is_me', coalesce(p.id = v_profile_id, false)
        ) order by r.position)
      from staging.story_roles r
      left join staging.profiles p on p.id = r.profile_id
    ), '[]'::jsonb),
    -- Todas las personas, para repartir. Solo para quien dirige
    'players', case when v_is_director then coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'nickname', q.nickname, 'avatar', q.avatar, 'role', q.role) order by q.created_at)
      from (
        select p.id, p.nickname, p.avatar, p.created_at, r.role
          from staging.profiles p
          left join staging.story_roles r on r.profile_id = p.id
         where p.id <> v_profile_id
         order by p.created_at
         limit 200
      ) q
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

drop function staging.swap_story_roles(text, text);

-- Da un personaje a una persona, o se lo quita si `p_role` es null. Si ese personaje ya era de alguien,
-- se cambian; si no hay con qué cambiar, ese alguien se queda sin personaje.
-- Falso si no lo pide quien dirige.
create function staging.assign_story_role(p_player uuid, p_role text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_role text;
  v_previous uuid;
begin
  if not staging.has_mode_access('story') or not exists (
    select 1
      from staging.story_roles r
      join staging.profiles p on p.id = r.profile_id
     where r.is_director and p.active_user_id = (select auth.uid())
  ) then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('story_roles', 0));
  if not exists (select 1 from staging.profiles p where p.id = p_player)
     or exists (select 1 from staging.story_roles r where r.is_director and (r.profile_id = p_player or r.role = p_role))
     or (p_role is not null and not exists (select 1 from staging.story_roles r where r.role = p_role)) then
    raise exception 'Ese cambio no se puede hacer';
  end if;

  select r.role into v_old_role from staging.story_roles r where r.profile_id = p_player;
  if p_role is null then
    update staging.story_roles set profile_id = null where role = v_old_role;
    insert into staging.story_uncast (profile_id) values (p_player) on conflict do nothing;
    return true;
  end if;
  if v_old_role = p_role then
    return true;
  end if;

  select r.profile_id into v_previous from staging.story_roles r where r.role = p_role;
  -- Primero se quedan libres: nadie puede tener dos a la vez
  update staging.story_roles set profile_id = null where role in (p_role, v_old_role);
  update staging.story_roles set profile_id = p_player where role = p_role;
  delete from staging.story_uncast where profile_id = p_player;
  if v_previous is not null then
    if v_old_role is not null then
      update staging.story_roles set profile_id = v_previous where role = v_old_role;
    else
      insert into staging.story_uncast (profile_id) values (v_previous) on conflict do nothing;
    end if;
  end if;
  return true;
end;
$$;

revoke execute on function staging.share_portrait(), staging.assign_story_role(uuid, text)
from public, anon, authenticated;
grant execute on function staging.share_portrait(), staging.assign_story_role(uuid, text) to authenticated;
