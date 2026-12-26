-- Cambiar el reparto se protege con una clave, en vez de poder hacerlo solo quien dirige.
--
-- La clave se guarda aparte, solo en la base de datos. Quien la acierta no la vuelve a escribir en ese móvil.
-- Los intentos se limitan como los de la clave del modo, en la misma tabla.
--
-- Va después de `add_story_faces`. Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_casting_key_public`.
--
-- ROLLBACK:
--   volver a crear `join_story_cast` y `assign_story_role` de `add_story_faces`;
--   drop function staging.unlock_story_casting(text);
--   drop table staging.story_casting_unlocks, staging.story_casting_key;

set lock_timeout = '3s';

create table staging.story_casting_key (
  -- Una sola fila
  is_only boolean primary key default true check (is_only),
  access_key text not null check (char_length(access_key) between 4 and 40)
);
create table staging.story_casting_unlocks (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table staging.story_casting_key enable row level security;
alter table staging.story_casting_unlocks enable row level security;
revoke all on staging.story_casting_key, staging.story_casting_unlocks from public, anon, authenticated;

-- 'ok', 'wrong' o 'wait'. Sin clave puesta nadie entra
create function staging.unlock_story_casting(p_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
begin
  if v_uid is null or not staging.has_mode_access('story') then
    raise exception 'Hace falta acceso al modo';
  end if;
  select k.access_key into v_key from staging.story_casting_key k;

  -- De uno en uno, para que no se salten el tope con peticiones simultáneas
  perform pg_advisory_xact_lock(hashtextextended('mode_key:story-casting', 0));
  delete from staging.mode_key_failures where failed_at < now() - interval '1 day';
  if (select count(*) filter (where f.user_id = v_uid) >= 5 or count(*) >= 100
        from staging.mode_key_failures f
       where f.mode_id = 'story-casting' and f.failed_at > now() - interval '15 minutes') then
    return 'wait';
  end if;
  if v_key is null or trim(coalesce(p_key, '')) <> v_key then
    insert into staging.mode_key_failures (mode_id, user_id) values ('story-casting', v_uid);
    return 'wrong';
  end if;
  insert into staging.story_casting_unlocks (user_id) values (v_uid) on conflict do nothing;
  return 'ok';
end;
$$;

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
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

-- Igual que antes, pero lo puede pedir quien ha acertado la clave. El papel de quien dirige sigue siendo fijo
create or replace function staging.assign_story_role(p_player uuid, p_role text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_role text;
  v_previous uuid;
begin
  if not staging.has_mode_access('story')
     or not exists (select 1 from staging.profiles p where p.active_user_id = (select auth.uid()))
     or not exists (select 1 from staging.story_casting_unlocks u where u.user_id = (select auth.uid())) then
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

revoke execute on function staging.unlock_story_casting(text) from public, anon, authenticated;
grant execute on function staging.unlock_story_casting(text) to authenticated;
