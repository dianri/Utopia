-- Ver a quien está jugando al mismo capítulo: canales privados de Realtime `story:<esquema>:<capítulo>`.
--
-- Solo escucha y habla en ellos quien tiene acceso al modo (`has_mode_access`). No se guarda nada: las
-- posiciones van de un móvil a otro. Los canales públicos de los demás modos no pasan por estas políticas.
--
-- Se aplica en `staging`. En la release se aplica la misma en `public`
-- (cambiando `staging` por `public`) con el nombre `add_story_companions_public`.
--
-- ROLLBACK:
--   drop policy if exists story_companions_staging_read on realtime.messages;
--   drop policy if exists story_companions_staging_write on realtime.messages;
--   revoke execute on function staging.has_mode_access(text) from authenticated;

-- Las políticas se comprueban con el rol de quien se conecta. Solo dice si uno mismo tiene acceso.
grant execute on function staging.has_mode_access(text) to authenticated;

create policy story_companions_staging_read on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (select realtime.topic()) like 'story:staging:%'
    and (select staging.has_mode_access('story'))
  );

create policy story_companions_staging_write on realtime.messages
  for insert to authenticated
  with check (
    extension = 'broadcast'
    and (select realtime.topic()) like 'story:staging:%'
    and (select staging.has_mode_access('story'))
  );
