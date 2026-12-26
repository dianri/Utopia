/**
 * Supabase simulado en memoria para probar la app completa sin red.
 *
 * Reproduce lo que la app necesita del backend real:
 *  - Consultas perezosas: como en supabase-js, una consulta sin `await`/`.then()` NO se envía.
 *  - RLS básica: solo los miembros leen `games`/`players` y cada usuario solo escribe su fila
 *    de `players`. Un UPDATE denegado no da error: afecta a 0 filas, igual que en Postgres.
 *  - Las RPC de las migraciones (pertenencia, estados y transición idempotente de cofres).
 *  - Canales Realtime: broadcast, presence y postgres_changes.
 */
type Row = Record<string, any>;
type TableName = 'games' | 'players' | 'match_stats';
type Result = { data: any; error: { message: string } | null };
type Handler = { type: string; filter: Row; cb: (payload: any) => void };

export interface SentBroadcast {
  channel: string;
  event: string;
  payload: any;
}

const GAME_UPDATABLE = [
  'settings',
  'active_crates',
  'active_wild_pets',
  'active_dropped_items',
  'active_loot',
  'host_id',
  'updated_at',
];

const clone = <T>(value: T): T => (value === undefined ? value : structuredClone(value));
const fail = (message: string): Result => ({ data: null, error: { message } });

class FakeChannel {
  handlers: Handler[] = [];
  subscribed = false;
  private onStatus?: (status: string) => void;

  constructor(
    private server: FakeServer,
    public name: string
  ) {}

  on(type: string, filter: Row, cb: (payload: any) => void) {
    this.handlers.push({ type, filter, cb });
    return this;
  }

  subscribe(cb?: (status: string) => void) {
    this.onStatus = cb;
    queueMicrotask(() => {
      if (!this.server.channels.includes(this)) return;
      this.subscribed = true;
      cb?.('SUBSCRIBED');
    });
    return this;
  }

  /** Corte de red del canal. */
  drop() {
    this.subscribed = false;
    this.onStatus?.('CHANNEL_ERROR');
  }

  async track(meta: Row) {
    this.server.setOnline(meta.userId, meta);
    return 'ok';
  }

  async untrack() {
    return 'ok';
  }

  presenceState() {
    return this.server.presence();
  }

  async send(message: { event: string; payload: any }) {
    this.server.sent.push({ channel: this.name, event: message.event, payload: clone(message.payload) });
    return 'ok';
  }

  async unsubscribe() {
    this.server.removeChannel(this);
    return 'ok';
  }
}

class Query implements PromiseLike<Result> {
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private body: any = null;
  private filters: ((row: Row) => boolean)[] = [];
  private returning = false;
  private cardinality: 'many' | 'single' | 'maybeSingle' = 'many';

  constructor(
    private server: FakeServer,
    private table: TableName
  ) {}

  select(_columns?: string) {
    this.returning = true;
    return this;
  }
  insert(body: Row | Row[]) {
    this.op = 'insert';
    this.body = body;
    return this;
  }
  update(body: Row) {
    this.op = 'update';
    this.body = body;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown) {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  is(column: string, value: unknown) {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  single() {
    this.cardinality = 'single';
    return this;
  }
  maybeSingle() {
    this.cardinality = 'maybeSingle';
    return this;
  }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return Promise.resolve()
      .then(() => this.run())
      .then(onFulfilled, onRejected);
  }

  private run(): Result {
    const rows = this.execute();
    if (!Array.isArray(rows)) return rows;
    if (this.op !== 'select' && !this.returning) return { data: null, error: null };
    if (this.cardinality === 'many') return { data: clone(rows), error: null };
    if (rows.length === 1) return { data: clone(rows[0]), error: null };
    if (rows.length === 0 && this.cardinality === 'maybeSingle') return { data: null, error: null };
    return fail(`Se esperaba 1 fila y hay ${rows.length}`);
  }

  private execute(): Row[] | Result {
    const { server, table } = this;
    const matching = () =>
      server.tables[table].filter((row) => server.canRead(table, row) && this.filters.every((f) => f(row)));

    switch (this.op) {
      case 'select':
        return matching();
      case 'insert': {
        const incoming: Row[] = Array.isArray(this.body) ? this.body : [this.body];
        for (const row of incoming) {
          const owner = table === 'games' ? row.host_id : row.user_id;
          if (table === 'match_stats' || owner !== server.userId) {
            return fail(`new row violates row-level security policy for table "${table}"`);
          }
        }
        return incoming.map((row) => server.insertRow(table, row));
      }
      case 'update': {
        if (table === 'match_stats') return fail('permission denied for table match_stats');
        const forbidden = Object.keys(this.body).filter((k) => table === 'games' && !GAME_UPDATABLE.includes(k));
        if (forbidden.length > 0) return fail('permission denied for table games');
        const rows = matching().filter((row) => server.canWrite(table, row));
        rows.forEach((row) => server.patchRow(table, row, this.body));
        return rows;
      }
      case 'delete': {
        const rows = matching().filter((row) => table === 'players' && server.canWrite(table, row));
        rows.forEach((row) => server.deleteRow(table, row));
        return rows;
      }
    }
  }
}

/** Resultado de una RPC: también es perezoso y admite `.maybeSingle()`/`.single()`. */
class RpcCall implements PromiseLike<Result> {
  constructor(
    private execute: () => Result,
    private first = false
  ) {}
  maybeSingle() {
    return new RpcCall(this.execute, true);
  }
  single() {
    return new RpcCall(this.execute, true);
  }
  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return Promise.resolve()
      .then(() => {
        const result = this.execute();
        return this.first && Array.isArray(result.data) ? { ...result, data: result.data[0] ?? null } : result;
      })
      .then(onFulfilled, onRejected);
  }
}

export class FakeServer {
  userId = 'user-me';
  tables: Record<TableName, Row[]> = { games: [], players: [], match_stats: [] };
  channels: FakeChannel[] = [];
  sent: SentBroadcast[] = [];
  rpcCalls: { name: string; args: Row }[] = [];
  /** Modos que la base de datos da por abiertos, además de la caza del tesoro. */
  openModes: { mode_id: string; name: string; tagline: string }[] = [];
  /** Clave del modo, si la pide, y si este móvil ya la ha acertado. */
  modeKey: string | null = null;
  isUnlocked = false;
  /** Perfiles, cada uno con el móvil (usuario anónimo) que lo tiene abierto. */
  profiles: Row[] = [];
  /** Cuánto adelanta el reloj del servidor al del móvil. */
  clockAheadMs = 0;
  /** Historia: capítulos, mapa y progreso por perfil. */
  chapters: Row[] = [];
  storyMap: Row | null = null;
  storyProgress = new Map<string, Row[]>();
  storyRoles: Row[] = [];
  storyUncast = new Set<string>();
  castingKey = '';
  canCast = false;
  private online = new Map<string, Row>();
  private nextId = 1;
  private wrongCodes = 0;

  reset() {
    this.userId = 'user-me';
    this.tables = { games: [], players: [], match_stats: [] };
    this.channels = [];
    this.sent = [];
    this.rpcCalls = [];
    this.openModes = [];
    this.modeKey = null;
    this.isUnlocked = false;
    this.profiles = [];
    this.wrongCodes = 0;
    this.chapters = [];
    this.storyMap = null;
    this.storyProgress.clear();
    this.storyRoles = [];
    this.storyUncast.clear();
    this.castingKey = '';
    this.canCast = false;
    this.clockAheadMs = 0;
    this.online.clear();
    this.nextId = 1;
  }

  // ---------- Permisos ----------
  isMember(gameId: string) {
    return this.tables.players.some((p) => p.game_id === gameId && p.user_id === this.userId);
  }
  canRead(table: TableName, row: Row) {
    if (table === 'games') return row.host_id === this.userId || this.isMember(row.id);
    if (table === 'players') return row.user_id === this.userId || this.isMember(row.game_id);
    return true;
  }
  canWrite(table: TableName, row: Row) {
    return table === 'players' ? row.user_id === this.userId : this.canRead(table, row);
  }

  // ---------- Datos ----------
  insertRow(table: TableName, values: Row): Row {
    const defaults: Row =
      table === 'games'
        ? { status: 'lobby', ended_at: null, started_at: null, winner: null, events_enabled: true, golden_claims: {}, created_at: new Date().toISOString() }
        : table === 'players'
          ? { damage_dealt: 0, revives_done: 0, crates_opened: 0, monster_kills: 0, chests_opened: 0 }
          : {};
    const row = { id: `${table}-${this.nextId++}`, ...defaults, ...clone(values) };
    this.tables[table].push(row);
    this.notify(table, 'INSERT', row, null);
    return row;
  }
  patchRow(table: TableName, row: Row, values: Row) {
    const old = clone(row);
    Object.assign(row, clone(values));
    this.notify(table, 'UPDATE', row, old);
  }
  deleteRow(table: TableName, row: Row) {
    this.tables[table] = this.tables[table].filter((r) => r !== row);
    this.notify(table, 'DELETE', null, row);
  }
  private notify(table: TableName, eventType: string, row: Row | null, old: Row | null) {
    const subject = (row ?? old) as Row;
    for (const channel of this.channels) {
      for (const { type, filter, cb } of channel.handlers) {
        if (type !== 'postgres_changes' || filter.table !== table) continue;
        if (filter.event !== '*' && filter.event !== eventType) continue;
        const [column, value] = String(filter.filter ?? '').split('=eq.');
        if (value !== undefined && String(subject[column]) !== value) continue;
        const payload = { eventType, new: clone(row) ?? {}, old: clone(old) ?? {} };
        setTimeout(() => channel.subscribed && cb(payload), 0);
      }
    }
  }

  // ---------- Realtime ----------
  removeChannel(channel: FakeChannel) {
    channel.subscribed = false;
    this.channels = this.channels.filter((c) => c !== channel);
  }
  presence() {
    return Object.fromEntries([...this.online].map(([userId, meta]) => [userId, [meta]]));
  }
  setOnline(userId: string, meta: Row | null) {
    if (meta) this.online.set(userId, meta);
    else this.online.delete(userId);
    for (const channel of this.channels) {
      channel.handlers
        .filter((h) => h.type === 'presence' && h.filter.event === 'sync')
        .forEach((h) => channel.subscribed && h.cb({}));
    }
  }
  /** Entrega a la app un broadcast emitido por otro jugador. */
  receive(event: string, payload: any) {
    let delivered = 0;
    for (const channel of [...this.channels]) {
      for (const { type, filter, cb } of channel.handlers) {
        if (type === 'broadcast' && filter.event === event && channel.subscribed) {
          delivered++;
          cb({ event, payload: clone(payload) });
        }
      }
    }
    if (delivered === 0) throw new Error(`Nadie escucha el broadcast "${event}"`);
  }
  sentEvents(event: string) {
    return this.sent.filter((message) => message.event === event).map((message) => message.payload);
  }

  // ---------- RPC ----------
  private rpcs: Record<string, (args: Row) => Result> = {
    list_open_modes: () => ({
      data: this.openModes?.map((mode) => ({ ...mode, is_locked: this.modeKey !== null && !this.isUnlocked })),
      error: null,
    }),
    unlock_mode: ({ p_key }) => {
      if (this.wrongCodes >= 5) return { data: 'wait', error: null };
      this.isUnlocked = p_key === this.modeKey;
      if (!this.isUnlocked) this.wrongCodes++;
      return { data: this.isUnlocked ? 'ok' : 'wrong', error: null };
    },
    get_my_profile: () => ({ data: this.myProfile(), error: null }),
    save_profile: ({ p_nickname, p_avatar, p_portrait }) => {
      let mine = this.myProfile();
      if (!mine) {
        const id = this.nextId++;
        mine = { id: `profile-${id}`, code: `PRUEBA-CODIGO-${1000 + id}`, active_user_id: this.userId };
        this.profiles.push(mine);
      }
      return { data: Object.assign(mine, { nickname: p_nickname, avatar: p_avatar, portrait: p_portrait }), error: null };
    },
    share_portrait: () => ({ data: Object.assign(this.myProfile()!, { shares_portrait: true }), error: null }),
    claim_profile: ({ p_code }) => {
      if (this.wrongCodes >= 5) return { data: { status: 'wait' }, error: null };
      const profile = this.profiles.find(({ code }) => code === String(p_code).trim().toUpperCase());
      if (!profile) {
        this.wrongCodes++;
        return { data: { status: 'wrong' }, error: null };
      }
      const previous = this.myProfile();
      if (previous) previous.active_user_id = null;
      profile.active_user_id = this.userId;
      return { data: { status: 'ok', profile }, error: null };
    },
    get_story: () => {
      const mine = this.myProfile();
      return {
        data: mine && {
          chapters: this.chapters.map(({ title, content, ...info }) => {
            if (new Date(info.opens_at).getTime() > Date.now()) return info;
            const stepOf = (chapter: number) => this.storyProgress.get(mine.id)?.find((saved) => saved.chapter === chapter)?.step ?? 0;
            const previous = this.chapters.find(({ chapter }) => chapter === info.chapter - 1);
            const canPlay = !previous || stepOf(info.chapter) > 0 || stepOf(previous.chapter) >= previous.content.steps.length;
            return canPlay ? { ...info, title, content } : { ...info, is_waiting: true };
          }),
          progress: this.storyProgress.get(mine.id) ?? [],
        },
        error: null,
      };
    },
    list_story_players: () => ({
      data: this.profiles.map((profile) => {
        const last = (this.storyProgress.get(profile.id) ?? []).filter(({ step }) => step > 0).pop();
        return {
          nickname: profile.nickname, avatar: profile.avatar, is_me: profile === this.myProfile(),
          chapter: last?.chapter ?? null, step: last?.step ?? null, title: null,
          role: this.storyRoles.find(({ profile_id }) => profile_id === profile.id)?.role ?? null,
        };
      }),
      error: null,
    }),
    join_story_cast: () => {
      const mine = this.myProfile();
      if (!mine) return { data: null, error: null };
      if (!this.storyUncast.has(mine.id) && !this.storyRoles.some(({ profile_id }) => profile_id === mine.id)) {
        const free = this.storyRoles.find(({ profile_id, is_director }) => !profile_id && !is_director);
        if (free) free.profile_id = mine.id;
      }
      return {
        data: {
          can_cast: this.canCast,
          roles: this.storyRoles.map(({ role, name, profile_id, is_director }) => {
            const person = this.profiles.find(({ id }) => id === profile_id);
            return {
              role, name, nickname: person?.nickname ?? null, avatar: person?.avatar ?? null,
              portrait: person?.shares_portrait ? person.portrait : null, is_me: person === mine, is_fixed: is_director === true,
            };
          }),
          players: this.canCast
            ? this.profiles
                .filter(({ id }) => !this.storyRoles.some(({ is_director, profile_id }) => is_director && profile_id === id))
                .map(({ id, nickname, avatar }) => ({
                  id, nickname, avatar, role: this.storyRoles.find(({ profile_id }) => profile_id === id)?.role ?? null,
                }))
            : [],
          others: this.profiles
            .filter(({ id, portrait, shares_portrait }) => portrait && shares_portrait && !this.storyRoles.some(({ profile_id }) => profile_id === id))
            .map(({ nickname, avatar, portrait }) => ({ nickname, avatar, portrait })),
        },
        error: null,
      };
    },
    unlock_story_casting: ({ p_key }) => {
      this.canCast ||= p_key === this.castingKey;
      return { data: this.canCast ? 'ok' : 'wrong', error: null };
    },
    assign_story_role: ({ p_player, p_role }) => {
      if (!this.canCast) return { data: false, error: null };
      const old = this.storyRoles.find(({ profile_id }) => profile_id === p_player);
      const next = this.storyRoles.find(({ role }) => role === p_role);
      const previous = next?.profile_id;
      if (old) old.profile_id = null;
      if (!next) this.storyUncast.add(p_player);
      else {
        this.storyUncast.delete(p_player);
        next.profile_id = p_player;
        if (previous && old) old.profile_id = previous;
        else if (previous) this.storyUncast.add(previous);
      }
      return { data: true, error: null };
    },
    get_story_map: () => ({ data: this.storyMap, error: null }),
    save_story_progress: ({ p_chapter, p_step, p_state }) => {
      const mine = this.myProfile();
      if (!mine) return { data: false, error: null };
      const all = this.storyProgress.get(mine.id) ?? [];
      const saved = all.find(({ chapter }) => chapter === p_chapter);
      if (!saved) all.push({ chapter: p_chapter, step: p_step, state: p_state });
      else if (p_step >= saved.step) Object.assign(saved, { step: p_step, state: p_state });
      this.storyProgress.set(mine.id, all);
      return { data: true, error: null };
    },
    renew_profile_code: () => {
      const mine = this.myProfile();
      if (!mine) return fail('Este móvil no tiene perfil');
      mine.code = `PRUEBA-NUEVO-${1000 + this.nextId++}`;
      return { data: mine, error: null };
    },
    cleanup_stale_games: () => ({ data: null, error: null }),
    generate_room_code: () => ({ data: 'NUEVA1', error: null }),
    list_open_games: () => ({
      data: this.tables.games
        .filter((g) => ['lobby', 'playing'].includes(g.status) && (g.is_public !== false || this.canRead('games', g)))
        .map((g) => ({ ...g, treasure_lat: undefined, treasure_lng: undefined, players: [] })),
      error: null,
    }),
    find_game_by_code: ({ p_code }) => ({
      data: this.tables.games
        .filter((g) => g.code === String(p_code).trim().toUpperCase())
        .map(({ treasure_lat: _lat, treasure_lng: _lng, settings: _settings, ...g }) => ({
          ...g,
          nicknames: this.tables.players.filter((p) => p.game_id === g.id).map((p) => p.nickname),
        })),
      error: null,
    }),
    set_game_status: ({ p_game_id, p_status }) =>
      this.withGame(p_game_id, (game) => {
        this.finishGame(game, p_status);
        this.patchRow('games', game, {
          status: p_status,
          ...(p_status === 'playing' ? { started_at: new Date().toISOString() } : {}),
          ...(['victory', 'defeat', 'cancelled'].includes(p_status) ? { ended_at: new Date().toISOString() } : {}),
        });
      }),
    claim_rematch: ({ p_game_id, p_new_code }) => {
      if (!this.isMember(p_game_id)) return fail('No perteneces a esta partida');
      const game = this.tables.games.find((g) => g.id === p_game_id)!;
      const open = this.tables.games.find((g) => g.code === game.rematch_code && ['lobby', 'playing'].includes(g.status));
      if (open) return { data: open.code, error: null };
      if (!p_new_code) return { data: null, error: null };
      if (!['victory', 'defeat'].includes(game.status)) return fail('La partida no ha terminado');
      this.patchRow('games', game, { rematch_code: p_new_code });
      return { data: p_new_code, error: null };
    },
    update_chest_progress: ({ p_game_id, p_unlocked_steps, p_current_phase, p_progress_pct }) =>
      this.withGame(p_game_id, (game) => {
        if (game.status !== 'playing') return;
        this.patchRow('games', game, {
          chest_unlocked_steps: p_unlocked_steps,
          chest_current_phase: p_current_phase,
          chest_progress_pct: p_progress_pct,
        });
      }),
    transition_to_next_chest: ({ p_game_id, p_chest_index, p_treasure_lat, p_treasure_lng }) =>
      this.withGame(p_game_id, (game) => {
        const current = game.current_chest_index ?? game.settings?.current_chest_index ?? 1;
        if (game.status !== 'playing' || p_chest_index <= current) return;
        this.patchRow('games', game, {
          current_chest_index: p_chest_index,
          treasure_lat: p_treasure_lat,
          treasure_lng: p_treasure_lng,
          chest_unlocked_steps: 0,
          chest_current_phase: 1,
          chest_progress_pct: 0,
          settings: {
            ...game.settings,
            current_chest_index: p_chest_index,
            treasure_lat: p_treasure_lat,
            treasure_lng: p_treasure_lng,
          },
        });
      }),
    get_match_clock: ({ p_game_id }) => {
      if (!this.isMember(p_game_id)) return fail('No perteneces a esta partida');
      const game = this.tables.games.find((g) => g.id === p_game_id)!;
      const now = new Date(Date.now() + this.clockAheadMs).toISOString();
      return { data: { now, started_at: game.started_at }, error: null };
    },
    claim_golden_chest: ({ p_game_id, p_event_index }) => {
      if (!this.isMember(p_game_id)) return fail('No perteneces a esta partida');
      const game = this.tables.games.find((g) => g.id === p_game_id)!;
      const previous = game.golden_claims[p_event_index];
      if (previous) return { data: previous, error: null };
      if (game.status !== 'playing' || !game.events_enabled) return fail('La partida no admite eventos');
      const elapsed = Date.now() + this.clockAheadMs - new Date(game.started_at).getTime();
      if (elapsed < p_event_index * 120_000 - 5000) return fail('Ese evento aún no ha empezado');
      const me = this.tables.players.find((p) => p.game_id === game.id && p.user_id === this.userId)!;
      if (me.status === 'critically_wounded') return fail('Estás herido');
      const claim = { id: me.id, nickname: me.nickname };
      this.patchRow('games', game, { golden_claims: { ...game.golden_claims, [p_event_index]: claim } });
      this.patchRow('players', me, { chests_opened: (me.chests_opened ?? 0) + 2 });
      return { data: claim, error: null };
    },
    resolve_pvp_duel: ({ p_loser_id }) => {
      const loser = this.tables.players.find((p) => p.id === p_loser_id);
      if (!loser || !this.isMember(loser.game_id)) return fail('No perteneces a esta partida');
      const caller = this.tables.players.find((p) => p.game_id === loser.game_id && p.user_id === this.userId)!;
      if (caller === loser) return fail('No puedes batirte en duelo contigo mismo');
      if (this.tables.games.find((g) => g.id === loser.game_id)?.status !== 'playing') {
        return fail('La partida no está en curso');
      }
      if (caller.status === 'critically_wounded') return { data: 'lost', error: null };
      if (loser.status !== 'critically_wounded') this.downPlayer(loser);
      return { data: 'won', error: null };
    },
    finish_game_victory: ({ p_game_id, p_winner_nickname }) =>
      this.withGame(p_game_id, (game) => {
        if (game.status !== 'playing') return;
        this.finishGame(game, 'victory', p_winner_nickname);
        this.patchRow('games', game, {
          status: 'victory',
          ended_at: new Date().toISOString(),
        });
      }),
    record_match_stats: ({ p_game_id, ...stats }) =>
      this.withGame(p_game_id, (game) => {
        if (!['victory', 'defeat'].includes(game.status)) throw new Error('La partida no ha terminado');
        const me = this.tables.players.find((p) => p.game_id === game.id && p.user_id === this.userId)!;
        const won = game.status === 'victory' && [null, 'Escuadra', me.nickname].includes(game.winner);
        this.tables.match_stats = this.tables.match_stats.filter(
          (s) => s.game_id !== game.id || s.nickname !== me.nickname
        );
        this.tables.match_stats.push({
          game_id: game.id,
          nickname: me.nickname,
          won,
          damage_dealt: stats.p_damage_dealt,
          monster_kills: stats.p_monster_kills,
          chests_opened: stats.p_chests_opened,
        });
      }),
  };

  private myProfile(): Row | null {
    return this.profiles.find((profile) => profile.active_user_id === this.userId) ?? null;
  }

  /** El servidor registra la derrota de un jugador en un duelo (efecto de `resolve_pvp_duel`). */
  downPlayer(row: Row) {
    this.patchRow('players', row, {
      hp: 0,
      status: 'critically_wounded',
      pvp_downed_at: new Date().toISOString(),
    });
  }

  /** Trigger `finish_game`: decide el ganador y guarda el resultado de todos los jugadores. */
  private finishGame(game: Row, status: string, winner: string | null = game.winner) {
    if (!['victory', 'defeat'].includes(status) || game.status === status) return;
    const players = this.tables.players.filter((p) => p.game_id === game.id);
    const [best] = [...players].sort((a, b) => (b.chests_opened ?? 0) - (a.chests_opened ?? 0));
    game.winner = status === 'victory' && (winner ?? 'Escuadra') === 'Escuadra' ? best.nickname : winner;
    for (const p of players) {
      this.tables.match_stats.push({
        game_id: game.id,
        nickname: p.nickname,
        won: status === 'victory' && p.nickname === game.winner,
        damage_dealt: p.damage_dealt ?? 0,
        monster_kills: p.monster_kills ?? 0,
        chests_opened: p.chests_opened ?? 0,
      });
    }
  }

  private withGame(gameId: string, action: (game: Row) => void): Result {
    if (!this.isMember(gameId)) return fail('No perteneces a esta partida');
    try {
      action(this.tables.games.find((g) => g.id === gameId)!);
      return { data: null, error: null };
    } catch (err) {
      return fail((err as Error).message);
    }
  }

  callRpc(name: string, args: Row = {}): RpcCall {
    return new RpcCall(() => {
      this.rpcCalls.push({ name, args: clone(args) });
      const handler = this.rpcs[name];
      return handler ? clone(handler(args)) : fail(`Could not find the function ${name}`);
    });
  }

  // ---------- Cliente ----------
  client = {
    from: (table: TableName) => new Query(this, table),
    rpc: (name: string, args?: Row) => this.callRpc(name, args),
    channel: (name: string) => {
      const channel = new FakeChannel(this, name);
      this.channels.push(channel);
      return channel;
    },
    removeChannel: async (channel: FakeChannel) => {
      this.removeChannel(channel);
      return 'ok';
    },
    realtime: { setAuth: async () => {} },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: this.userId } } }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
}

export const server = new FakeServer();
