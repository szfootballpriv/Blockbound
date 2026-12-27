/**
 * The database behind the server: a SQLite file (nothing to install, for a
 * computer or machine with a disk) or PostgreSQL (for hosts whose disk is
 * wiped on every restart). Queries are written once, with `?` for values.
 */
export type Value = string | number | null | Uint8Array;
export type Row = Record<string, Value>;

export interface Sql {
  all<T = Row>(sql: string, ...values: Value[]): Promise<T[]>;
  /** The first row, or undefined. */
  one<T = Row>(sql: string, ...values: Value[]): Promise<T | undefined>;
  /** How many rows changed. */
  run(sql: string, ...values: Value[]): Promise<number>;
}

export interface Db extends Sql {
  readonly kind: 'sqlite' | 'postgres';
  /** All of it happens or none of it. */
  tx<T>(work: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** BLOB and REAL are the words for bytes and for whole numbers past 32 bits (times); each database gets its own. */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, username TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, tag TEXT NOT NULL, pass TEXT NOT NULL, recovery TEXT NOT NULL,
     bio TEXT NOT NULL DEFAULT '', outfit TEXT NOT NULL, privacy TEXT NOT NULL, filter INTEGER NOT NULL DEFAULT 1, totals TEXT NOT NULL, created REAL NOT NULL, last_played REAL)`,
  // What people drew themselves (accounts say which one they wear).
  `CREATE TABLE IF NOT EXISTS skins (account TEXT PRIMARY KEY, id TEXT NOT NULL, slim INTEGER NOT NULL, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS skins_id ON skins (id)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, account TEXT NOT NULL, created REAL NOT NULL, used REAL NOT NULL, expires REAL NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account)`,
  `CREATE TABLE IF NOT EXISTS worlds (id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, meta TEXT NOT NULL, created REAL NOT NULL, last_played REAL NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS worlds_owner ON worlds (owner)`,
  `CREATE TABLE IF NOT EXISTS chunks (world TEXT NOT NULL, cx INTEGER NOT NULL, cz INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (world, cx, cz))`,
  // The other dimensions of a world (`chunks` has the one it begins in).
  `CREATE TABLE IF NOT EXISTS dimension_chunks (world TEXT NOT NULL, dimension TEXT NOT NULL, cx INTEGER NOT NULL, cz INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (world, dimension, cx, cz))`,
  `CREATE TABLE IF NOT EXISTS players (world TEXT NOT NULL, account TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (world, account))`,
  `CREATE TABLE IF NOT EXISTS servers (id TEXT PRIMARY KEY, owner TEXT NOT NULL, world TEXT NOT NULL, name TEXT NOT NULL, name_key TEXT NOT NULL, description TEXT NOT NULL, visibility TEXT NOT NULL,
     pass TEXT, capacity INTEGER NOT NULL, rules TEXT NOT NULL, stopped INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS servers_owner ON servers (owner)`,
  `CREATE TABLE IF NOT EXISTS members (server TEXT NOT NULL, account TEXT NOT NULL, role TEXT NOT NULL, ends REAL, reason TEXT, muted REAL, visited REAL, PRIMARY KEY (server, account))`,
  `CREATE INDEX IF NOT EXISTS members_account ON members (account)`,
  `CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, asked REAL NOT NULL, since REAL, PRIMARY KEY (a, b))`,
  `CREATE INDEX IF NOT EXISTS friends_b ON friends (b)`,
  `CREATE TABLE IF NOT EXISTS blocks (a TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (a, b))`,
  `CREATE TABLE IF NOT EXISTS invites (id TEXT PRIMARY KEY, to_account TEXT NOT NULL, from_account TEXT NOT NULL, server TEXT NOT NULL, at REAL NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS invites_to ON invites (to_account)`,
  // Between friends. `pair`: both accounts, always in the same order.
  `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, pair TEXT NOT NULL, from_account TEXT NOT NULL, to_account TEXT NOT NULL, text TEXT NOT NULL, at REAL NOT NULL, seen INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS messages_pair ON messages (pair, at)`,
  `CREATE INDEX IF NOT EXISTS messages_to ON messages (to_account, seen)`,
  // The minigames: what everyone reached, their last matches, and the best times on each map (named "game:map").
  `CREATE TABLE IF NOT EXISTS mcc_stats (account TEXT NOT NULL, game TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (account, game))`,
  `CREATE TABLE IF NOT EXISTS mcc_past (id TEXT NOT NULL, account TEXT NOT NULL, at REAL NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, account))`,
  `CREATE INDEX IF NOT EXISTS mcc_past_account ON mcc_past (account, at)`,
  `CREATE TABLE IF NOT EXISTS mcc_best (map TEXT NOT NULL, account TEXT NOT NULL, ticks INTEGER NOT NULL, at REAL NOT NULL, PRIMARY KEY (map, account))`,
  `CREATE INDEX IF NOT EXISTS mcc_best_map ON mcc_best (map, ticks)`,
  `CREATE TABLE IF NOT EXISTS lease (k INTEGER PRIMARY KEY, holder TEXT NOT NULL, ends REAL NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, by_account TEXT NOT NULL, about TEXT NOT NULL, server TEXT, reason TEXT NOT NULL, context TEXT NOT NULL, at REAL NOT NULL, handled INTEGER NOT NULL DEFAULT 0)`,
];

/** One thing after another. */
export class Turns {
  private last: Promise<unknown> = Promise.resolve();
  run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.last.then(work, work);
    this.last = next.catch(() => undefined);
    return next;
  }
}

/** `file` is a path, or ':memory:'. */
export async function openSqlite(file: string): Promise<Db> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  // WAL with FULL sync: a finished save survives the power going out.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000');
  for (const s of SCHEMA) db.exec(s);
  const prepared = new Map<string, ReturnType<typeof db.prepare>>();
  const st = (sql: string) => {
    let s = prepared.get(sql);
    if (!s) prepared.set(sql, s = db.prepare(sql));
    return s;
  };
  const sql: Sql = {
    all: async <T>(q: string, ...v: Value[]) => st(q).all(...v) as T[],
    one: async <T>(q: string, ...v: Value[]) => st(q).get(...v) as T | undefined,
    run: async (q, ...v) => Number(st(q).run(...v).changes),
  };
  // There is one connection, so whatever comes in while a transaction is open waits for its end.
  const turns = new Turns();
  return {
    kind: 'sqlite',
    all: (q, ...v) => turns.run(() => sql.all(q, ...v)),
    one: (q, ...v) => turns.run(() => sql.one(q, ...v)),
    run: (q, ...v) => turns.run(() => sql.run(q, ...v)),
    tx: (work) => turns.run(async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const r = await work(sql);
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }),
    close: () => turns.run(async () => { db.close(); }),
  };
}

type PgClient = { query(q: string, v: unknown[]): Promise<{ rows: unknown[]; rowCount: number | null }> };

/** `?` as PostgreSQL's own `$1`, `$2` and so on. */
function numberedValues(q: string): string {
  return q.split('?').reduce((s, part, i) => `${s}$${i}${part}`);
}

export async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
  // A sleeping database drops idle connections; the pool makes new ones.
  pool.on('error', (e) => console.warn('Database connection lost:', e.message));
  const bytes = (v: Value[]) => v.map((x) => (x instanceof Uint8Array ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : x));
  const over = (c: PgClient): Sql => ({
    all: async <T>(q: string, ...v: Value[]) => (await c.query(numberedValues(q), bytes(v))).rows as T[],
    one: async <T>(q: string, ...v: Value[]) => (await c.query(numberedValues(q), bytes(v))).rows[0] as T | undefined,
    run: async (q, ...v) => (await c.query(numberedValues(q), bytes(v))).rowCount ?? 0,
  });
  for (const s of SCHEMA) await pool.query(s.replaceAll('BLOB', 'BYTEA').replaceAll('REAL', 'DOUBLE PRECISION'));
  return {
    kind: 'postgres', ...over(pool as unknown as PgClient),
    async tx(work) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const r = await work(over(c as unknown as PgClient));
        await c.query('COMMIT');
        return r;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
  };
}

/** `postgres://...` or a file. */
export function openDb(where: string): Promise<Db> {
  return where.startsWith('postgres://') || where.startsWith('postgresql://') ? openPostgres(where) : openSqlite(where);
}
