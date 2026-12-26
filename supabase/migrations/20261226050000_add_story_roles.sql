-- Cada persona que juega hace de un personaje, y las demás la ven a ella en ese papel.
--
-- Los papeles se cargan aparte, con el contenido. Al entrar se da el primero libre. El de quien dirige no se
-- da solo: se asigna a mano, y esa persona puede cambiar los demás de manos.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_roles_public`.
--
-- ROLLBACK:
--   drop function staging.join_story_cast(), staging.swap_story_roles(text, text);
--   drop table staging.story_roles;

set lock_timeout = '3s';

create table staging.story_roles (
  -- Clave en `cast`, en el contenido de los capítulos
  role text primary key,
  name text not null,
  -- Orden en que se dan
  position integer not null unique,
  is_director boolean not null default false,
  profile_id uuid unique references staging.profiles (id) on delete set null
);
create unique index idx_story_roles_director on staging.story_roles (is_director) where is_director;

alter table staging.story_roles enable row level security;
revoke all on staging.story_roles from public, anon, authenticated;

-- Da papel a quien no lo tiene, si queda alguno, y devuelve el reparto
create function staging.join_story_cast()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
begin
  select p.id into v_profile_id from staging.profiles p where p.active_user_id = (select auth.uid());
  if v_profile_id is null or not staging.has_mode_access('story') then
    return null;
  end if;

  if not exists (select 1 from staging.story_roles r where r.profile_id = v_profile_id) then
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

  return jsonb_build_object(
    'is_director', exists (select 1 from staging.story_roles r where r.is_director and r.profile_id = v_profile_id),
    'roles', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'role', r.role, 'name', r.name, 'nickname', p.nickname, 'avatar', p.avatar,
          'is_me', coalesce(p.id = v_profile_id, false)
        ) order by r.position)
      from staging.story_roles r
      left join staging.profiles p on p.id = r.profile_id
    ), '[]'::jsonb)
  );
end;
$$;

-- Cambia de manos dos papeles; uno puede estar libre. Falso si no lo pide quien dirige
create function staging.swap_story_roles(p_role text, p_other text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_id uuid;
  v_other_id uuid;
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
  if p_role = p_other or (select count(*) from staging.story_roles r where r.role in (p_role, p_other) and not r.is_director) <> 2 then
    raise exception 'Esos papeles no se pueden cambiar';
  end if;
  select r.profile_id into v_profile_id from staging.story_roles r where r.role = p_role;
  select r.profile_id into v_other_id from staging.story_roles r where r.role = p_other;
  -- Primero se quedan libres: nadie puede tener dos a la vez
  update staging.story_roles set profile_id = null where role in (p_role, p_other);
  update staging.story_roles set profile_id = v_other_id where role = p_role;
  update staging.story_roles set profile_id = v_profile_id where role = p_other;
  return true;
end;
$$;

revoke execute on function staging.join_story_cast(), staging.swap_story_roles(text, text)
from public, anon, authenticated;
grant execute on function staging.join_story_cast(), staging.swap_story_roles(text, text) to authenticated;
