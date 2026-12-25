-- Perfil del jugador con código para cambiar de móvil, y apertura de los modos de juego.
--
--  * `mode_releases`: qué modos nuevos están abiertos y desde cuándo. Un modo sin fila, o con una
--    fecha futura, no se enseña. El nombre y el texto se guardan solo aquí, porque el repositorio
--    es público. Las filas se añaden a mano, nunca en una migración.
--  * `profiles`: nombre, avatar y dibujo de cada persona. `active_user_id` es el móvil que lo usa
--    (cada móvil tiene su sesión anónima). Solo hay uno: el último que entra con el código.
--  * `profile_code_failures`: códigos fallidos, para frenar a quien prueba códigos al azar.
--
-- Las tres tablas tienen RLS sin políticas y ningún permiso: solo se usan con las RPC.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_profiles_and_mode_releases_public`.
-- Es compatible con la web anterior. Mientras `mode_releases` esté vacía no cambia nada a la vista.
--
-- ROLLBACK:
--   drop function if exists staging.list_open_modes();
--   drop function if exists staging.get_my_profile();
--   drop function if exists staging.save_profile(text, text, text);
--   drop function if exists staging.claim_profile(text);
--   drop function if exists staging.renew_profile_code();
--   drop function if exists staging.profile_json(staging.profiles);
--   drop function if exists staging.new_profile_code();
--   drop function if exists staging.normalize_profile_code(text);
--   drop table if exists staging.profile_code_failures;
--   drop table if exists staging.profiles;
--   drop table if exists staging.mode_releases;

create table staging.mode_releases (
  mode_id text primary key,
  name text not null,
  tagline text not null default '',
  opens_at timestamptz not null
);

create table staging.profiles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  nickname text not null check (char_length(nickname) between 2 and 20),
  avatar text not null check (avatar ~ '^[a-z-]{1,24}$'),
  -- Dibujo ya convertido en el móvil. La foto original no llega nunca al servidor.
  portrait text check (
    char_length(portrait) <= 200000
    and portrait ~ '^data:image/(png|webp);base64,[A-Za-z0-9+/]+=*$'
  ),
  active_user_id uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table staging.profile_code_failures (
  user_id uuid not null,
  failed_at timestamptz not null default now()
);
create index idx_profile_code_failures_user on staging.profile_code_failures (user_id, failed_at);

alter table staging.mode_releases enable row level security;
alter table staging.profiles enable row level security;
alter table staging.profile_code_failures enable row level security;
revoke all on staging.mode_releases, staging.profiles, staging.profile_code_failures
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Modos abiertos
-- ---------------------------------------------------------------------------
create function staging.list_open_modes()
returns table (mode_id text, name text, tagline text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.mode_id, r.name, r.tagline
    from staging.mode_releases r
   where r.opens_at <= now()
   order by r.opens_at;
$$;

-- ---------------------------------------------------------------------------
-- Códigos: dos palabras y cuatro cifras, fáciles de leer y de dictar
-- ---------------------------------------------------------------------------
-- Admite minúsculas, tildes, espacios o ningún separador: solo cuentan las letras y las cifras.
create function staging.normalize_profile_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(translate(upper(coalesce(p_code, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z0-9]', '', 'g');
$$;

create function staging.new_profile_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  c_words constant text[] := array[
    'TORTILLA','LIMON','TOMATE','PIMIENTO','MIGAS','QUESO','JAMON','PAELLA','CHORIZO','MORCILLA','ACEITUNA','ALMENDRA',
    'NARANJA','MELON','SANDIA','CEREZA','FRESA','HIGO','GRANADA','UVA','PERA','MANZANA','CIRUELA','DATIL',
    'PAN','ROSCO','CHURRO','BUNUELO','TORRIJA','FLAN','NATILLA','TURRON','MIEL','CANELA','VAINILLA','CACAO',
    'GAZPACHO','CROQUETA','EMPANADA','PISTO','LENTEJA','GARBANZO','ARROZ','FIDEO','PATATA','CEBOLLA','AJO','PEPINO',
    'SARDINA','GAMBA','PULPO','CALAMAR','ATUN','BACALAO','MEJILLON','ALMEJA','ALBAHACA','ROMERO','TOMILLO','LAUREL',
    'MESA','MANTEL','CESTA','BRASA'
  ];
  v_bits bit(48);
  v_code text;
begin
  loop
    -- Los 12 primeros dígitos de un uuid v4 son aleatorios y salen de una fuente segura
    v_bits := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48);
    v_code := c_words[1 + substring(v_bits from 1 for 6)::integer]
      || '-' || c_words[1 + substring(v_bits from 7 for 6)::integer]
      || '-' || lpad((substring(v_bits from 17 for 32)::bigint % 10000)::text, 4, '0');
    exit when not exists (
      select 1 from staging.profiles p
       where staging.normalize_profile_code(p.code) = staging.normalize_profile_code(v_code)
    );
  end loop;
  return v_code;
end;
$$;

create unique index idx_profiles_normalized_code on staging.profiles (staging.normalize_profile_code(code));

create function staging.profile_json(p staging.profiles)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'code', p.code, 'nickname', p.nickname, 'avatar', p.avatar, 'portrait', p.portrait
  );
$$;

-- ---------------------------------------------------------------------------
-- Perfil
-- ---------------------------------------------------------------------------
-- Devuelve null si este móvil no tiene perfil o si se ha abierto en otro.
create function staging.get_my_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select staging.profile_json(p) from staging.profiles p where p.active_user_id = (select auth.uid());
$$;

-- Crea el perfil de este móvil o cambia el que ya tiene.
create function staging.save_profile(p_nickname text, p_avatar text, p_portrait text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_nickname text := regexp_replace(trim(coalesce(p_nickname, '')), '\s+', ' ', 'g');
  v_profile staging.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Hace falta una sesión';
  end if;

  insert into staging.profiles (code, nickname, avatar, portrait, active_user_id)
  values (staging.new_profile_code(), v_nickname, p_avatar, p_portrait, v_uid)
  on conflict (active_user_id) do update
     set nickname = excluded.nickname,
         avatar = excluded.avatar,
         portrait = excluded.portrait,
         updated_at = now()
  returning * into v_profile;

  return staging.profile_json(v_profile);
end;
$$;

-- Trae a este móvil el perfil de un código; el móvil anterior deja de tenerlo.
-- Devuelve {status: 'ok' | 'wrong' | 'wait', profile}. No lanza un error si falla,
-- porque desharía la anotación del intento.
create function staging.claim_profile(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_profile staging.profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Hace falta una sesión';
  end if;

  -- Un intento cada vez por persona, para que no se salten el tope con peticiones simultáneas
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  delete from staging.profile_code_failures where failed_at < now() - interval '1 day';
  if (select count(*) from staging.profile_code_failures f
       where f.user_id = v_uid and f.failed_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('status', 'wait');
  end if;

  select p.id into v_id
    from staging.profiles p
   where staging.normalize_profile_code(p.code) = staging.normalize_profile_code(p_code)
     for update;
  if v_id is null then
    insert into staging.profile_code_failures (user_id) values (v_uid);
    return jsonb_build_object('status', 'wrong');
  end if;

  update staging.profiles set active_user_id = null where active_user_id = v_uid and id <> v_id;
  update staging.profiles set active_user_id = v_uid, updated_at = now() where id = v_id
  returning * into v_profile;
  delete from staging.profile_code_failures where user_id = v_uid;

  return jsonb_build_object('status', 'ok', 'profile', staging.profile_json(v_profile));
end;
$$;

-- Cambia el código por otro; el anterior deja de valer.
create function staging.renew_profile_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile staging.profiles%rowtype;
begin
  update staging.profiles
     set code = staging.new_profile_code(), updated_at = now()
   where active_user_id = (select auth.uid())
  returning * into v_profile;
  if not found then
    raise exception 'Este móvil no tiene ningún perfil';
  end if;
  return staging.profile_json(v_profile);
end;
$$;

revoke execute on function
  staging.list_open_modes(),
  staging.normalize_profile_code(text),
  staging.new_profile_code(),
  staging.profile_json(staging.profiles),
  staging.get_my_profile(),
  staging.save_profile(text, text, text),
  staging.claim_profile(text),
  staging.renew_profile_code()
from public, anon, authenticated;
grant execute on function
  staging.get_my_profile(),
  staging.save_profile(text, text, text),
  staging.claim_profile(text),
  staging.renew_profile_code()
to authenticated;
-- La pantalla para elegir modo se pinta antes de tener sesión
grant execute on function staging.list_open_modes() to anon, authenticated;
