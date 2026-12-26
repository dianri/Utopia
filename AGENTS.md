# Directrices de Desarrollo Multi-Agente en Paralelo — Utopia

Este documento define el protocolo operativo para que dos o más agentes de IA trabajen de forma concurrente sobre el repositorio sin generar colisiones de Git, desincronización de dependencias ni conflictos en la base de datos de Supabase.

---

## 1. Principio Fundamental: División de Dominios y "File Ownership"

Para evitar solapamientos, las tareas en paralelo deben asignarse a dominios aislados. Dos agentes **nunca** deben editar el mismo archivo simultáneamente.

### Dominios Arquitectónicos Desacoplados:
- **Dominio UI / HUD / Map Engine:**
  - Directorios exclusivos: `src/components/`, `src/hooks/useGeolocation.ts`.
  - Responsabilidad: Renderizado de MapLibre, estilos Tailwind, modales, vistas del lobby y componentes visuales.
  - **Avisos del HUD:** todo aviso nuevo se añade como hijo de `TacticalHeader` en `GameHud.tsx` (columna `.hud-alerts`), nunca con su propio `fixed top-…`. Lo que vaya abajo entra en `.hud-bottom-bar` y los botones del mapa dentro del desplegable de `MapControls.tsx` (`.hud-map-controls`), nunca sueltos en el lateral.
  - **Edificios en 3D:** `syncBuildings3d` los pone en el evento `idle` del mapa, nunca antes: mientras carga su fuente `isStyleLoaded()` es falso y retrasaría la zona de juego. En la vista táctica se reutiliza la fuente `openmaptiles` del estilo.
  - **Arenas de combate:** `CombatArena` y `PvPArena` comparten la rejilla `.arena-layout` (`index.css`): blanco, estado y HUIR. HUIR es `FleeButton`, con su regla de vida en `matchRules.ts` (`canFleeWithHp`), y va siempre en `.arena-flee`, fuera de cualquier bloque que pueda recortarse. Comprobar los cambios a 391×642 y 320×500.
  - **Efectos de las arenas:** los destellos y partículas se pintan en el lienzo único de `ArenaFx`, sin estado de React ni `shadowBlur`; lo demás son animaciones CSS de `transform` y `opacity`. Nunca se anima `transform` en el contenedor que lleva la posición del enemigo (la anula), ni se cambia el tamaño de ese contenedor: es la zona de acierto. Todo efecto nuevo debe contemplar `prefers-reduced-motion`.
  - **Mascotas:** alcances, tiempos y textos de los poderes están en el `content.ts` de cada modo (`petRules` y `pets`). El dibujo se pide con `getPetIcon`, nunca con `pet.icon`, que puede venir guardado de otra versión. Los del mapa los aplica `usePetPowers`, que publica `petCues` (qué acaba de pasar) para que `usePetCueEffects` lo pinte en el mapa; los del ratón y el gato van en `CombatArena`. El robot médico cura desde `usePetPowers` salvo en los duelos, donde lo hace `PvPArena` porque lleva la cuenta de la salud. Un golpe de mascota pasa `weapon: null` a `handleArenaAttack`: con un arma, gastaría balas.
- **Dominio Lógica de Juego / Red / Audio / IA:**
  - Directorios exclusivos: `src/services/`, `src/hooks/usePvPCombat.ts`, `src/hooks/useMonsterAI.ts`, `src/hooks/useEnemyEvasion.ts`.
  - Responsabilidad: Máquina de estados del monstruo, bucle de combate PvE y PvP en tiempo real, síntesis Web Audio y broadcast de Supabase.
- **Modos de juego (`src/modes/<id>/`):**
  - Cada modo es independiente: sus pantallas, hooks, reglas y `content.ts` están en `src/modes/<id>/`, y sus dibujos en `public/assets/modes/<id>/`. Hoy existen `treasure-hunt` («Caza del tesoro») y `story`, que está en desarrollo y cerrado en producción.
  - **Un modo no importa nada de otro.** Si dos necesitan lo mismo, se sube al motor. El motor (`src/components/`, `src/hooks/`, `src/services/`) no importa ningún modo: pide dibujos, textos y números con `getModeContent()` (`src/services/modeContent.ts`), siempre al usarlos y nunca al cargar el módulo. `tests/modes.test.ts` comprueba las dos normas.
  - Un dibujo, un nombre o un número que pueda variar entre modos va en `ModeContent`, nunca escrito en el motor. `public/assets/icons/` es solo para lo común (`app/` y `hud/`).
  - **Añadir un modo:** crear sus dos carpetas, exportar un `GameMode` (`src/modes/types.ts`), apuntarlo en `src/modes/registry.ts`, cargar su `Screen` con `lazy()` y sacar sus dibujos de la precarga (`globIgnores` en `vite.config.ts`). `App.tsx` pregunta a qué jugar solo si hay más de uno abierto; un enlace `?room=` o una partida a medias van directos a `treasure-hunt`. `content` solo hace falta si el modo usa el mapa o el combate.
  - **Modos cerrados:** un modo con `needsRelease` no se ve hasta que tenga una fila en `mode_releases` con `opens_at` cumplido. El nombre y el texto de su tarjeta salen de esa fila. **El repositorio es público: ni el código, ni los commits, ni los PR cuentan su contenido; los textos van en la base de datos.** Al publicar, la fila de `public` se añade a mano y con la fecha acordada con el propietario. Con `access_key` el modo pide una clave (`ModeKey.tsx`), que solo se escribe en la base de datos; toda RPC que devuelva contenido suyo comprueba `has_mode_access`.
  - **Perfil (`useProfile.ts`, `services/profile.ts`):** nombre, avatar y cara en dibujo, comunes a todos los modos. `profiles.active_user_id` es el único móvil que lo tiene abierto; `claim_profile` lo pasa a otro con el código. Las tablas no se leen desde el cliente, solo con sus RPC. Los ids de avatar se guardan: no se renombran.
  - **Capítulos (`src/modes/story/`):** un capítulo es una lista de pasos guardada en `story_chapters`; su forma está en `services/chapter.ts` y `Chapter.tsx` enseña cada tipo de paso. Un tipo nuevo se añade en los dos sitios; las reglas de cada minijuego van en `services/` y su bucle usa `useFrames`. El progreso es el número de pasos superados: en un capítulo ya abierto se corrigen textos, pero no se quitan ni se reordenan pasos. Los personajes, textos y mapas nunca se escriben en el código ni en los tests. El mapa enseña siempre su atribución a OpenStreetMap. Quien juega al mismo capítulo se ve en el mapa por el canal privado `story:<esquema>:<capítulo>`: lo que llega se valida con `readMessage`, nunca lleva la cara ni el código, y el ritmo lo pone `pauseFor` para no pasar de los mensajes del plan gratuito. Los poderes de los disfraces están en `services/powers.ts` y ninguno puede hacer falta para ganar.
  - Un cambio en el motor afecta a todos los modos: se prueban todos.
- **Dominio Partida (`src/modes/treasure-hunt/hooks/`):**
  - `TreasureHunt.tsx` solo elige qué pantallas se ven; no se le añade lógica. `useGame.ts` reúne un hook por tema (movimiento, cofres, combate, unirse, inventario…) y cada uno recibe solo lo que usa de los anteriores. Dos agentes pueden trabajar a la vez en hooks distintos.
  - `useGameState.ts` (estado y refs comunes) y `useGame.ts` son zona compartida. **El orden de los hooks en `useGame.ts` importa** porque fija el orden de los efectos: no se reordena sin motivo.
  - Los eventos que llegan por Realtime se tratan en `src/modes/treasure-hunt/hooks/realtime/*Handlers.ts`. La clasificación y los límites de la zona van en `services/huntRules.ts` del modo; las reglas que usa el motor (custodia del cofre, huida), en `src/services/matchRules.ts`.
  - **Eventos de la partida:** el calendario sale de `src/modes/treasure-hunt/services/gameEvents.ts`, una función pura del id de la partida y del tiempo transcurrido según el servidor (`get_match_clock`). Nunca se usa `Math.random`, el reloj del móvil ni un aviso del anfitrión para decidir un evento: los móviles dejarían de coincidir. El evento n no puede empezar antes de n × 2 minutos, porque `claim_golden_chest` lo comprueba.
- **Zona Compartida / Contratos de Interfaz (Bloqueo previo):**
  - Archivos: `src/types/game.ts`, `src/types/supabase.ts`, `src/lib/supabase.ts`, `package.json`, `src/services/modeContent.ts`, `src/modes/registry.ts`, `public/assets/icons/`, `scripts/extract_icons.py`, `scripts/optimize_icons.py`.
  - **Peso de la descarga:** la PWA precarga todo lo que hay en `public/`. Todo icono nuevo se pasa por `python3 scripts/optimize_icons.py` antes del commit. `GameMap` y `LocationPickerModal` se importan siempre desde `src/components/LazyMap.tsx`; importarlos directamente devuelve MapLibre a la carga inicial.
  - **Regla estricta:** Si una tarea requiere modificar tipos o el cliente de Supabase, un único agente debe definir y fusionar el contrato de interfaz en `main` **antes** de que el resto comience a implementar sobre él.

---

## 2. Entornos y Flujo Git (con pre-producción)

| Entorno | Rama | URL | Supabase |
|:---|:---|:---|:---|
| **Pre-producción** | `develop` | `https://dev.utopia.dianrie.com` | esquema `staging` |
| **Producción** | `main` | `https://utopia.dianrie.com` | esquema `public` |

Una sola base de datos de Supabase con dos esquemas (mismo enfoque que ColeFinder). La app elige el esquema con `VITE_SUPABASE_SCHEMA` (`src/lib/supabase.ts` → `supabaseSchema`): en Vercel vale `public` en *Production* y `staging` en *Preview*/*Development*. Nunca se escribe `'public'` a mano en el código (por ejemplo en `postgres_changes`): se usa `supabaseSchema`. Nada llega a producción sin haberse probado antes en pre-producción.

**Despliegues limitados:** el plan gratuito de Vercel permite 100 despliegues al día **para toda la cuenta** (Utopia, MisDecimos, ColeFinder PWA, Tembleque y Qué comemos hoy). Por eso `vercel.json` (`git.deploymentEnabled`) solo despliega `main` y `develop`: las ramas `feat/`, `fix/`, `claude/*` o de Dependabot **no generan preview**. No se quita esta regla ni se fuerzan despliegues manuales de ramas.

1. **Ramas protegidas:** prohibido commitear directamente en `main` o `develop`. Solo reciben merges `--no-ff`.
2. **Una rama por tarea, siempre desde `develop` actualizada** (`git checkout develop && git pull origin develop`):
   - `feat/<nombre>` para funcionalidades, `fix/<nombre>` para correcciones.
   - En trabajo paralelo de varios agentes se añade el identificador: `feat/agent-<id>-<nombre>`.
   - `hotfix/<nombre>` **solo para urgencias de producción** cuando `develop` tiene cambios sin publicar: se crea desde `main`, sus cambios de BD se aplican primero en `staging` y, con el visto bueno del propietario, se fusiona en `main` y también en `develop`.
   - Los agentes en la nube trabajan igual: la rama de sesión `claude/*` puede usarse como rama de la tarea con un PR contra `develop`.
3. **Desarrollo contra staging:** las migraciones de la rama se aplican **solo en el esquema `staging`** (sección 3.B). Se prueba en local (`npm run dev` con `VITE_SUPABASE_SCHEMA=staging`) y, tras el merge, en `dev.utopia.dianrie.com`. Las ramas no tienen preview en Vercel.
4. **Validación previa a merge:** `npm run build` sin errores ni advertencias y `npm test` en verde; si hay cambios de BD, migración aplicada en `staging`.
5. **Integración en `develop` (cierre de cada rama):**
   - Subir la versión en `package.json` (`feat/` → minor, `fix/`/`hotfix/` → patch) y actualizar `CHANGELOG.md`, `README.md` y `AGENTS.md` **dentro de la rama**.
   - Fusionar en `develop` con `--no-ff`, borrar la rama y `git push origin develop`. Vercel publica `dev.utopia.dianrie.com`, donde el propietario lo prueba. Agrupar cambios en una sola rama y un solo push cuando se pueda: cada push a `develop` o `main` es un despliegue.
   - Añadir la versión a la tarjeta de Trello «🚀 Pendiente de publicar» (sección 5) con sus migraciones.
6. **Release a producción, solo cuando el propietario lo pide («publica»):**
   - Comparar los objetos de `staging` y `public` y aplicar en `public` las **mismas** migraciones pendientes, con el mismo SQL cambiando `staging` por `public`, en el mismo orden y con nombre `<nombre>_public`. Si transforman datos existentes, ensayarlas antes en una transacción que se deshace (`BEGIN … ROLLBACK`).
   - Fusionar `develop` en `main` con `--no-ff` (mensaje «Release vX.Y.Z»), `git push origin develop main` y verificar `https://utopia.dianrie.com`.
   - Trello: vaciar «🚀 Pendiente de publicar» (dejando «Última publicación: vX.Y.Z (fecha)») y mover las tarjetas hechas a la lista de la jornada («✅ vA – vX.Y.Z · fecha (publicado)»).
7. **Informe final:** rama creada/fusionada, versión, entorno alcanzado (`develop`/staging o `main`/producción), archivos modificados, cambios de BD y cómo revertirlos, pruebas hechas y estado de la documentación.

---

## 3. Protocolo de Resolución de Conflictos y Archivos Críticos

### A. Gestión de package.json y Dependencias
- Si un agente necesita instalar una librería (`npm i <paquete>`), debe notificarlo en su resumen de tarea.
- Si dos ramas añaden dependencias distintas, resolver los conflictos en `package.json` y regenerar `package-lock.json` mediante `npm install` antes de completar la integración.

### B. Modificaciones en Base de Datos (Supabase / DDL)
- Ningún agente debe modificar migraciones previas ya aplicadas.
- Cada cambio en base de datos es una nueva migración en `supabase/migrations/` (`YYYYMMDDHHMMSS_<descripcion>.sql`), aplicada con `apply_migration` del servidor MCP `utopia` **solo sobre el esquema `staging`** (objetos calificados `staging.*`, `set search_path to 'staging'` en funciones). El archivo lleva un bloque `-- ROLLBACK:` con cómo deshacerla.
- Los esquemas `staging` y `public` deben tener la misma estructura después de cada release. `auth.users` es compartido; las tablas nuevas deben añadirse también a la publicación `supabase_realtime` si la app escucha sus cambios.
- **Modelo de permisos (desde v1.1.1):** `games` y `players` solo los leen el anfitrión y los jugadores de la partida (`is_game_member`). En `games` el rol `authenticated` solo tiene `UPDATE` sobre `settings`, `active_crates`, `active_wild_pets`, `active_dropped_items`, `active_loot`, `host_id` (solo hacia uno mismo, trigger `guard_host_change`) y `updated_at`; cualquier otro cambio de la partida va por una RPC `SECURITY DEFINER` que valide pertenencia. `match_stats` solo se escribe con `record_match_stats` o el trigger `trg_finish_game`; `score` es una columna generada. En `players` cada usuario solo escribe su fila: un `UPDATE` sobre la de otro afecta a 0 filas **sin dar error**, así que abatir a un rival pasa por la RPC `resolve_pvp_duel`. La sala de revancha se reserva con la RPC `claim_rematch`, que evita que dos jugadores creen dos. El cofre dorado se reclama con `claim_golden_chest`, la única que escribe `games.golden_claims`. Los ajustes de la sala que deban durar van en una columna propia: el latido del anfitrión reescribe `settings`. Una consulta de supabase-js sin `await`/`.then()` no se envía. Toda función nueva debe revocar `EXECUTE` a `public` y `anon` (los privilegios por defecto del esquema la conceden). `supabase.rpc()` devuelve `{ error }` y no lanza: comprobar siempre `error`.
- **No aplicar `20261026040000_cleanup_stale_games.sql`:** quedó sustituida por `20261221013744_secure_games_and_cleanup`.
- **Producción, confirmación obligatoria:** sobre el esquema `public` solo se hacen sin preguntar consultas de lectura. Cualquier cambio (DDL, datos, políticas, funciones) requiere el «sí» explícito del propietario, salvo la release pedida con «publica».

### C. Trello
- Tablero **Utopia · Juego**: https://trello.com/b/osAF7W9v/utopia-juego. Flujo: 📋 Pendiente → 🔨 En curso (Develop) → lista ✅ de la jornada al publicarse (ver la tarjeta «📌 Cómo usar este tablero»).
- Tarjeta «🚀 Pendiente de publicar»: `ari:cloud:trello::card/workspace/6a2ead2950af1510fbcc0204/6b2871b50556c4d9a8d88bd9`. Al cerrar cada rama se añade una línea `- vX.Y.Z (fecha): qué cambia, migraciones (nombre exacto)`, manteniendo al final «Última publicación: …».

### D. Sincronización Continua de Documentación (`README.md` y `AGENTS.md`)
- **Regla estricta:** Con cada nueva feature, refactor o corrección de comportamiento, el agente **DEBE revisar y sincronizar obligatoriamente tanto `README.md` como `AGENTS.md`**:
  - `README.md`: Debe reflejar inmediatamente cualquier nueva mecánica de juego, controles, cambios en la UI/HUD, reglas de combate o arquitectura técnica visible para usuarios y desarrolladores.
  - `AGENTS.md`: Debe actualizarse si la tarea introduce nuevos dominios de código, nuevos archivos compartidos, cambios en el flujo de trabajo concurrente o directrices operativas.

---

## 4. Checklist de Validación para el Agente antes de Finalizar

Cada agente debe cumplir y reportar el siguiente checklist al culminar su intervención:

- [ ] ¿He editado únicamente los archivos relacionados con mi tarea asignada?
- [ ] ¿He partido de `develop` actualizada y fusionado en `develop` (nunca directamente en `main`)?
- [ ] ¿Las migraciones nuevas se han aplicado solo en `staging`?
- [ ] ¿He actualizado la tarjeta «🚀 Pendiente de publicar» de Trello?
- [ ] ¿He ejecutado `npm run build` sin errores de compilación ni advertencias de tipos TypeScript?
- [ ] ¿Pasa `npm test`? Si cambio una regla del juego, ¿he actualizado su test?
- [ ] ¿He probado que la aplicación compila con `vite-plugin-pwa` y no rompe los chunks de build?
- [ ] ¿Se ha documentado en el mensaje de commit qué módulos fueron modificados y qué endpoints o eventos de Supabase se vieron afectados?
- [ ] ¿He registrado mis cambios (Added, Changed, Fixed, Database, Documentation) en la sección [Unreleased] de CHANGELOG.md?
- [ ] ¿He revisado y actualizado `README.md` reflejando las nuevas mecánicas, controles o cambios arquitectónicos introducidos?
- [ ] ¿He revisado y actualizado `AGENTS.md` si la intervención modifica dominios, contratos de interfaz o directrices operativas?

---

## 🧭 Contexto del Proyecto

Datos objetivos del repositorio que el agente debe tener presentes:

- **Repositorio:** <https://github.com/dianri/Utopia> (público).
- **Dominios:** producción `https://utopia.dianrie.com` (antes `meriendas.dianrie.com`), pre-producción `https://dev.utopia.dianrie.com` (rama `develop`). Proyecto de Vercel `utopia`.
- **Backend:** Supabase, proyecto `iadiswktxduqetzjujli` (`https://iadiswktxduqetzjujli.supabase.co`), esquemas `public` (producción) y `staging` (pre-producción), ambos expuestos en la Data API.
- **Acceso a datos:** Servidor MCP `utopia` (remoto, scopeado a ese proyecto, definido en `.mcp.json`). Para cambios de esquema usar `apply_migration`; `execute_sql` solo para consultas.
- **Stack de aplicación:** React 18+, Vite, TypeScript, Tailwind CSS, MapLibre GL, Supabase JS, Web Audio API, `vite-plugin-pwa`.
- **Comando de build:** `npm run build` (`tsc && vite build`). El Quality Gate se ejecuta obligatoriamente antes de cada commit y merge asegurando 0 errores y 0 advertencias.

- **Tests:** `npm test` (Vitest, carpeta `tests/`). Montan `App` entera y solo sustituyen el mapa, el GPS, el reloj, el azar y Supabase. `tests/support/fakeSupabase.ts` imita RLS y RPC: si una migración cambia una regla o añade una RPC que usa la app, se refleja también ahí.
- **Versión de la app:** el botón de versión compara `package.json` con `/version.json`, así que un cambio publicado sin subir la versión no avisa a los jugadores. `version.json` no puede entrar en la precarga del Service Worker (`globIgnores`). La app nunca se recarga sola: podría cortar una partida.
- **Marcadores del mapa:** se escucha `click`, nunca `touchend` con `stopPropagation()`: MapLibre necesita ver cada `touchend` para no arrastrar el mapa en el siguiente toque (`tests/map-touch.test.tsx`).

### Secretos
- **Nunca** commitear: tokens `sbp_…`, claves `service_role`, `.env` / `.env.*` ni credenciales de base de datos.
- **Seguro para el repo (público):** la URL del proyecto y la clave publicable (`sb_publishable_…`) únicamente si el código la consume desde el cliente.
- `.mcp.json` solo referencia las variables de entorno `SUPABASE_PROJECT_REF` y `SUPABASE_ACCESS_TOKEN` del entorno del agente; el token nunca se escribe en el repositorio.
