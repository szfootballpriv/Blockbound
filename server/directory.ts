import { randomBytes } from 'node:crypto';
import { COMMAND_NAMES, HOUSE, REACHES, type Reach } from '../src/commands/names';
import { DIFFICULTIES, type Difficulty } from '../src/game/protocol';
import { BORDER, MOST_MACES, LIMITS, SERVER_MODES, type MemberInfo, type Role, type ServerInfo, type ServerRules, type ServerState, type Visibility, type WorldInfo } from '../src/net/wire';
import { ARENA_NAMES } from '../src/pvp/arena';
import { cleanSetup } from '../src/pvp/kit';
import { arenaMeta } from '../src/pvp/PvpSession';
import { mccMeta } from '../src/mcc/MccSession';
import { SAVE_VERSION, type WorldMeta } from '../src/save/WorldStorage';
import { CURRENT_GENERATOR } from '../src/world/gen/TerrainGenerator';
import { FLAT } from '../src/world/constants';
import { WORLD_KINDS, readLayers, variantOf } from '../src/world/gen/variants';

/** The land somebody asks for: any kind but the debug one. */
const landAsked = (d: Record<string, unknown>): number => {
  if (d.flat === true) return FLAT;
  const n = Number(d.land);
  return Number.isSafeInteger(n) && n >= 0 && n < 2_000_000 && n % FLAT === 0 && !/debug/.test(variantOf(n).kind) && Math.floor(n / FLAT) % 10 < WORLD_KINDS.length ? n : 0;
};
import { seedFromString } from '../src/world/gen/random';
import { DAY, hashPassword, matches, nameKey, type Account, type Accounts } from './accounts';
import { Turns, type Db, type Sql } from './db';
import { clean, decent } from './filter';
import { INVITE_DAYS } from './social';
import { isPlain, newId, oneOf, refuse, tidy } from './util';

/** A server as stored. */
export interface ServerRecord {
  id: string; owner: string; world: string; name: string; description: string; visibility: Visibility; pass: string | null; capacity: number; rules: ServerRules; stopped: boolean; created: number;
}
interface ServerRow { id: string; owner: string; world: string; name: string; name_key: string; description: string; visibility: string; pass: string | null; capacity: number; rules: string; stopped: number; created: number }
interface MemberRow { server: string; account: string; role: string; ends: number | null; reason: string | null; muted: number | null; visited: number | null }
export type Standing = Role | 'guest' | 'invited' | 'banned' | null;
export interface Place { role: Standing; ends: number | null; reason: string | null; muted: number | null; visited: number | null }

/** Eight letters and digits that are easy to read out: what a friend types to join. */
function serverCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  let s = '';
  for (const b of randomBytes(32)) if (b < 240 && s.length < 8) s += abc[b % 30];
  return s;
}
export const readCode = (v: unknown): string => (typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : '');

const DEFAULT_RULES: ServerRules = { mode: 'survival', difficulty: 'normal', pvp: true, keepInventory: false };
/** `base` with what of `d` makes sense. */
/** What a world is made from, as its owner may see it. */
const landOf = (m: WorldMeta): Pick<WorldInfo, 'seed' | 'kind'> => { const { kind } = variantOf(m.generator); return { seed: m.seedText, ...(kind !== 'default' ? { kind } : {}) }; };

/** Servers whose world is made for fights or games, and never kept. */
const made = (m: ServerRules['mode']): boolean => m === 'arena' || m === 'mcc';
const kindOf = (m: ServerRules['mode']): string => (made(m) ? m : 'world');

export function readRules(d: unknown, base: ServerRules = DEFAULT_RULES): ServerRules {
  const o = isPlain(d) ? d : {}, mode = oneOf(o.mode, SERVER_MODES, base.mode);
  const border = o.border === undefined ? base.border : Number.isFinite(o.border) && (o.border as number) > 0 ? Math.max(BORDER.min, Math.min(BORDER.max, Math.floor(o.border as number))) : undefined;
  const maces = o.maces === undefined ? base.maces : Number.isFinite(o.maces) && (o.maces as number) > 0 ? Math.min(MOST_MACES, Math.max(1, Math.floor(o.maces as number))) : undefined;
  const combatLog = !made(mode) && (typeof o.combatLog === 'boolean' ? o.combatLog : base.combatLog);
  const elytraCombat = typeof o.elytraCombat === 'boolean' ? o.elytraCombat : base.elytraCombat;
  const commands = isPlain(o.commands) ? Object.fromEntries(Object.entries(o.commands).filter(([k, v]) => COMMAND_NAMES.includes(k) && REACHES.includes(v as Reach) && !(v === 'everyone' && HOUSE.has(k))).sort(([p], [q]) => (p < q ? -1 : 1))) as ServerRules['commands'] : base.commands;
  const commandBlocks = typeof o.commandBlocks === 'boolean' ? o.commandBlocks : base.commandBlocks;
  return {
    mode, difficulty: mode === 'hardcore' ? 'hard' : oneOf<Difficulty>(o.difficulty, DIFFICULTIES, base.difficulty),
    pvp: mode === 'lifesteal' || (typeof o.pvp === 'boolean' ? o.pvp : base.pvp), keepInventory: typeof o.keepInventory === 'boolean' ? o.keepInventory : base.keepInventory,
    ...(border && !made(mode) ? { border } : {}), ...(combatLog ? { combatLog } : {}), ...(elytraCombat === false && !made(mode) ? { elytraCombat } : {}), ...(maces && !made(mode) ? { maces } : {}),
    ...(commands && Object.keys(commands).length ? { commands } : {}), ...(commandBlocks === false ? { commandBlocks } : {}),
    ...(mode === 'arena' ? { arena: cleanSetup(o.arena ?? base.arena) } : {}),
  };
}

/** What of a server only the hub knows: who is on it. */
export interface Live { online: number; running: boolean; players: string[] }

/**
 * Servers, the worlds they run, and everyone's place on them. All of it is
 * in the database; nothing here depends on a server being open.
 */
export class Directory {
  /** Making and changing servers, one at a time, so that limits and "one server for a world" hold. */
  private turns = new Turns();

  constructor(private db: Db, private accounts: Accounts, private live: (id: string) => Live) {}

  private read(r: ServerRow): ServerRecord {
    return { id: r.id, owner: r.owner, world: r.world, name: r.name, description: r.description, visibility: r.visibility as Visibility, pass: r.pass, capacity: r.capacity, rules: readRules(JSON.parse(r.rules)), stopped: Number(r.stopped) !== 0, created: r.created };
  }

  async byId(id: unknown): Promise<ServerRecord> {
    const code = readCode(id), r = code.length === 8 ? await this.db.one<ServerRow>('SELECT * FROM servers WHERE id = ?', code) : undefined;
    return r ? this.read(r) : refuse('missing', 'There is no server with that code.');
  }

  async place(s: ServerRecord, account: string): Promise<Place> {
    const m = await this.db.one<MemberRow>('SELECT * FROM members WHERE server = ? AND account = ?', s.id, account);
    let role = (s.owner === account ? 'owner' : m?.role ?? null) as Standing, ends = m?.ends ?? null;
    if (role === 'banned' && ends !== null && ends < Date.now()) { role = null; ends = null; await this.db.run('DELETE FROM members WHERE server = ? AND account = ?', s.id, account); }
    return { role, ends, reason: m?.reason ?? null, muted: m?.muted ?? null, visited: m?.visited ?? null };
  }

  private async setPlace(server: string, account: string, role: string, more: { ends?: number | null; reason?: string | null } = {}): Promise<void> {
    await this.db.run('INSERT INTO members (server, account, role, ends, reason) VALUES (?, ?, ?, ?, ?) ON CONFLICT (server, account) DO UPDATE SET role = excluded.role, ends = excluded.ends, reason = excluded.reason',
      server, account, role, more.ends ?? null, more.reason ?? null);
  }

  /** May they come in? Whoever does by an invitation or the password need not show it again. */
  async admit(s: ServerRecord, a: Account, password: unknown): Promise<Place> {
    const p = await this.place(s, a.id);
    if (p.role === 'banned') {
      const until = p.ends === null ? '' : ` until ${new Date(p.ends).toUTCString().replace(/:\d\d GMT/, ' UTC')}`;
      refuse('banned', `You are banned from this server${until}.${p.reason ? ` Reason: ${p.reason}` : ''}`);
    }
    if (p.role === 'owner' || p.role === 'admin' || p.role === 'member') return p;
    const invited = p.role === 'invited' || !!(await this.db.one('SELECT id FROM invites WHERE to_account = ? AND server = ? AND at > ?', a.id, s.id, Date.now() - INVITE_DAYS * DAY));
    if (!invited) {
      if (s.pass) {
        if (typeof password !== 'string' || !password) refuse('password', 'This server needs a password.');
        if (!(await matches((password as string).slice(0, LIMITS.serverPassword), s.pass))) refuse('password', 'That is not the password of this server.');
      } else if (s.visibility === 'private') refuse('denied', 'This server is private. You need an invitation to join it.');
    }
    const role = invited || s.pass ? 'member' : 'guest';
    if (role !== p.role) await this.setPlace(s.id, a.id, role);
    await this.db.run('DELETE FROM invites WHERE to_account = ? AND server = ?', a.id, s.id);
    return { ...p, role };
  }
  async visited(s: ServerRecord, a: Account): Promise<void> {
    await this.db.run('INSERT INTO members (server, account, role, visited) VALUES (?, ?, ?, ?) ON CONFLICT (server, account) DO UPDATE SET visited = excluded.visited', s.id, a.id, 'owner', Date.now());
  }

  state(s: ServerRecord): ServerState { return s.stopped ? 'stopped' : this.live(s.id).running ? 'running' : 'asleep'; }

  /** What `place` lets someone see of a server. */
  async info(s: ServerRecord, place: Place | null = null): Promise<ServerInfo> {
    const live = this.live(s.id), owner = await this.accounts.byId(s.owner);
    const world = s.rules.mode === 'mcc' ? 'Seven minigames' : s.rules.mode === 'arena' ? ARENA_NAMES[s.rules.arena!.arena] : (await this.db.one<{ name: string }>('SELECT name FROM worlds WHERE id = ?', s.world))?.name ?? '';
    const role = place?.role === 'owner' || place?.role === 'admin' || place?.role === 'member' ? place.role : undefined;
    return {
      id: s.id, name: s.name, description: s.description, owner: owner?.tag ?? '', visibility: s.visibility, password: !!s.pass, online: live.online, capacity: s.capacity, world, rules: s.rules, state: this.state(s), created: s.created,
      ...(role ? { role, players: live.players } : {}), ...(place?.visited ? { visited: place.visited } : {}),
    };
  }

  /** Public servers, found and sorted by the server, a page at a time. */
  async list(d: Record<string, unknown>): Promise<{ servers: ServerInfo[]; total: number }> {
    const words = tidy(d.query, 40).toLowerCase(), mode = SERVER_MODES.find((m) => m === d.mode), sort = oneOf(d.sort, ['players', 'new', 'name'] as const, 'players'), size = 20;
    const page = Number.isInteger(d.page) && (d.page as number) >= 0 ? d.page as number : 0;
    const rows = await this.db.all<ServerRow>("SELECT * FROM servers WHERE visibility = 'public' AND stopped = 0 ORDER BY created DESC LIMIT 2000");
    const found = rows.map((r) => this.read(r)).filter((s) => (!mode || s.rules.mode === mode) && (!words || `${s.name} ${s.description}`.toLowerCase().includes(words)));
    if (sort === 'players') { const n = new Map(found.map((s) => [s, this.live(s.id).online])); found.sort((a, b) => n.get(b)! - n.get(a)!); }
    if (sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
    return { servers: await Promise.all(found.slice(page * size, page * size + size).map((s) => this.info(s))), total: found.length };
  }

  /** The servers somebody owns, belongs to or was on lately. */
  async mine(a: Account): Promise<ServerInfo[]> {
    const rows = await this.db.all<ServerRow>(
      "SELECT * FROM servers WHERE owner = ? OR id IN (SELECT server FROM members WHERE account = ? AND role <> 'banned') ORDER BY created DESC LIMIT 200", a.id, a.id);
    const out: ServerInfo[] = [];
    for (const r of rows) {
      const s = this.read(r), p = await this.place(s, a.id);
      // Somewhere they once were as a guest, and which has since closed its doors, is nothing to them now.
      if (p.role === 'guest' && (s.visibility === 'private' || p.visited === null)) continue;
      if (p.role !== 'invited') out.push(await this.info(s, p));
    }
    return out.sort((x, y) => (y.visited ?? y.created) - (x.visited ?? x.created));
  }

  // --- Making and changing -----------------------------------------------------------

  private async readName(v: unknown, not?: string): Promise<{ name: string; name_key: string }> {
    const name = tidy(v, LIMITS.serverName.max), name_key = nameKey(name);
    if ([...name].length < LIMITS.serverName.min) refuse('bad', `Server names need at least ${LIMITS.serverName.min} characters.`);
    if (!decent(name)) refuse('bad', 'That server name is not allowed.');
    const other = await this.db.one<{ id: string }>('SELECT id FROM servers WHERE name_key = ?', name_key);
    if (other && other.id !== not) refuse('taken', 'There is a server with that name already.');
    return { name, name_key };
  }
  private readText(v: unknown, max: number, what: string): string {
    const s = tidy(v, max);
    return clean(s) === s ? s : refuse('bad', `Please keep the ${what} friendly.`);
  }
  private readCapacity(v: unknown, or: number): number { return Number.isFinite(v) ? Math.max(LIMITS.capacity.min, Math.min(LIMITS.capacity.max, Math.floor(v as number))) : or; }
  /** undefined: as it is; '' or null: none. */
  private async readPass(v: unknown, was: string | null): Promise<string | null> {
    if (v === undefined) return was;
    if (v === null || v === '') return null;
    if (typeof v !== 'string' || v.length > LIMITS.serverPassword) return refuse('bad', `Server passwords can have at most ${LIMITS.serverPassword} characters.`);
    if (v.length < 4) refuse('bad', 'Server passwords need at least 4 characters.');
    return hashPassword(v);
  }

  create(a: Account, d: Record<string, unknown>): Promise<ServerRecord> {
    return this.turns.run(async () => {
      const mine = await this.db.all('SELECT id FROM servers WHERE owner = ?', a.id);
      if (mine.length >= LIMITS.servers) refuse('limit', `You can have ${LIMITS.servers} servers at most. Delete one first.`);
      const { name, name_key } = await this.readName(d.name), description = this.readText(d.description, LIMITS.serverDescription, 'description');
      const rules = readRules(d.rules), pass = await this.readPass(d.password, null), visibility = oneOf(d.visibility, ['private', 'public'] as const, 'private');
      const world = made(rules.mode) ? '' : await this.worldFor(a, d, rules), id = serverCode(), now = Date.now();
      await this.db.run('INSERT INTO servers (id, owner, world, name, name_key, description, visibility, pass, capacity, rules, stopped, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)',
        id, a.id, world, name, name_key, description, visibility, pass, this.readCapacity(d.capacity, LIMITS.capacity.usual), JSON.stringify(rules), now);
      return this.byId(id);
    });
  }

  /** One of their worlds that no server uses, or a new one. */
  private async worldFor(a: Account, d: Record<string, unknown>, rules: ServerRules): Promise<string> {
    if (typeof d.world === 'string' && d.world) {
      const w = await this.db.one<{ id: string }>('SELECT id FROM worlds WHERE id = ? AND owner = ?', d.world, a.id);
      if (!w) return refuse('missing', 'You have no such world.');
      if (await this.db.one('SELECT id FROM servers WHERE world = ?', w.id)) refuse('taken', 'Another server of yours uses that world.');
      return w.id;
    }
    const all = await this.db.all('SELECT id FROM worlds WHERE owner = ?', a.id);
    if (all.length >= LIMITS.worlds) refuse('limit', `You can keep ${LIMITS.worlds} worlds at most. Delete one first.`);
    const seedText = tidy(d.seed, 40), seed = seedFromString(seedText), now = Date.now(), id = newId();
    const name = this.readText(d.worldName, LIMITS.worldName, 'world name') || 'World';
    const meta: WorldMeta = {
      id, name, seedText: seedText || String(seed), seed, gameMode: rules.mode === 'creative' ? 'creative' : 'survival', dimension: 'blockbound:overworld', created: now, lastPlayed: now, playTime: 0,
      spawn: null, version: SAVE_VERSION, generator: CURRENT_GENERATOR + landAsked(d), ...(typeof d.layers === 'string' && d.layers.length <= 600 && variantOf(landAsked(d)).kind === 'flat' && readLayers(d.layers) ? { explored: d.layers } : {}), difficulty: rules.difficulty,
    };
    await this.db.run('INSERT INTO worlds (id, owner, name, meta, created, last_played) VALUES (?, ?, ?, ?, ?, ?)', id, a.id, name, JSON.stringify(meta), now, now);
    return id;
  }

  edit(s: ServerRecord, d: Record<string, unknown>): Promise<ServerRecord> {
    return this.turns.run(async () => {
      const { name, name_key } = d.name === undefined ? { name: s.name, name_key: nameKey(s.name) } : await this.readName(d.name, s.id);
      const description = d.description === undefined ? s.description : this.readText(d.description, LIMITS.serverDescription, 'description'), rules = readRules(d.rules, s.rules);
      // A world stays a world, and an arena an arena: they are different things underneath.
      if (kindOf(rules.mode) !== kindOf(s.rules.mode)) refuse('bad', 'Arena and minigame servers cannot become world servers, or the other way about. Make a new server.');
      await this.db.run('UPDATE servers SET name = ?, name_key = ?, description = ?, visibility = ?, pass = ?, capacity = ?, rules = ? WHERE id = ?',
        name, name_key, description, oneOf(d.visibility, ['private', 'public'] as const, s.visibility), await this.readPass(d.password, s.pass), this.readCapacity(d.capacity, s.capacity), JSON.stringify(rules), s.id);
      return this.byId(s.id);
    });
  }
  async setStopped(s: ServerRecord, stopped: boolean): Promise<void> { s.stopped = stopped; await this.db.run('UPDATE servers SET stopped = ? WHERE id = ?', stopped ? 1 : 0, s.id); }

  /** The server goes; its world stays with its owner. */
  remove(s: ServerRecord): Promise<void> {
    return this.turns.run(() => this.db.tx(async (q) => {
      await q.run('DELETE FROM servers WHERE id = ?', s.id);
      await q.run('DELETE FROM members WHERE server = ?', s.id);
      await q.run('DELETE FROM invites WHERE server = ?', s.id);
      await q.run('DELETE FROM reports WHERE server = ?', s.id);
    }));
  }

  // --- People on it -------------------------------------------------------------------

  async members(s: ServerRecord): Promise<MemberInfo[]> {
    const rows = await this.db.all<MemberRow>("SELECT * FROM members WHERE server = ? AND role <> 'owner' ORDER BY visited DESC LIMIT 300", s.id), on = new Set(this.live(s.id).players), out: MemberInfo[] = [];
    const add = async (id: string, role: MemberInfo['role'], m?: MemberRow) => {
      const a = await this.accounts.byId(id);
      if (a) out.push({ username: a.username, tag: a.tag, role, online: on.has(a.username), ...(m?.ends ? { until: m.ends } : {}), ...(m?.reason ? { reason: m.reason } : {}), ...(m?.muted && m.muted > Date.now() ? { muted: true } : {}) });
    };
    await add(s.owner, 'owner');
    for (const m of rows) if (m.account !== s.owner && !(m.role === 'banned' && m.ends !== null && m.ends < Date.now())) await add(m.account, m.role as MemberInfo['role'], m);
    for (const i of await this.db.all<{ to_account: string }>('SELECT to_account FROM invites WHERE server = ?', s.id)) if (!rows.some((m) => m.account === i.to_account)) await add(i.to_account, 'invited');
    return out;
  }
  async promote(s: ServerRecord, who: Account, role: 'admin' | 'member'): Promise<void> { await this.setPlace(s.id, who.id, role); }
  /** No longer one of them: a private server then needs a new invitation. */
  async dismiss(s: ServerRecord, who: Account): Promise<void> {
    await this.db.run('DELETE FROM members WHERE server = ? AND account = ?', s.id, who.id);
    await this.db.run('DELETE FROM invites WHERE server = ? AND to_account = ?', s.id, who.id);
  }
  /** Leave it for good, or just take it off the list. (Being muted there stays.) */
  async forgetPlace(s: ServerRecord, a: Account): Promise<void> {
    if (s.owner === a.id) refuse('bad', 'This is your own server.');
    await this.db.run("UPDATE members SET role = 'guest', visited = NULL WHERE server = ? AND account = ? AND role <> 'banned'", s.id, a.id);
  }
  async ban(s: ServerRecord, who: Account, minutes: unknown, reason: string): Promise<void> {
    const ends = Number.isFinite(minutes) && (minutes as number) > 0 ? Date.now() + Math.min(minutes as number, 5_256_000) * 60_000 : null;
    await this.setPlace(s.id, who.id, 'banned', { ends, reason: reason || null });
    await this.db.run('DELETE FROM invites WHERE server = ? AND to_account = ?', s.id, who.id);
  }
  /** 0 minutes: they may speak again. */
  async mute(s: ServerRecord, who: Account, minutes: unknown): Promise<number | null> {
    const until = Number.isFinite(minutes) && (minutes as number) > 0 ? Date.now() + Math.min(minutes as number, 525_600) * 60_000 : null;
    await this.db.run("INSERT INTO members (server, account, role, muted) VALUES (?, ?, 'guest', ?) ON CONFLICT (server, account) DO UPDATE SET muted = excluded.muted", s.id, who.id, until);
    return until;
  }

  // --- Worlds -------------------------------------------------------------------------

  async worlds(a: Account): Promise<WorldInfo[]> {
    const rows = await this.db.all<{ id: string; name: string; meta: string; created: number; last_played: number; chunks: number; used: string | null }>(
      'SELECT w.id, w.name, w.meta, w.created, w.last_played, (SELECT COUNT(*) FROM chunks c WHERE c.world = w.id) + (SELECT COUNT(*) FROM dimension_chunks d WHERE d.world = w.id) AS chunks, (SELECT s.name FROM servers s WHERE s.world = w.id) AS used FROM worlds w WHERE w.owner = ? ORDER BY w.last_played DESC', a.id);
    return rows.map((w) => ({ id: w.id, name: w.name, ...landOf(JSON.parse(w.meta) as WorldMeta), created: w.created, lastPlayed: w.last_played, chunks: Number(w.chunks), usedBy: w.used }));
  }
  renameWorld(a: Account, d: Record<string, unknown>): Promise<void> {
    return this.turns.run(async () => {
      const name = this.readText(d.name, LIMITS.worldName, 'world name');
      if (!name) refuse('bad', 'Worlds need a name.');
      if (!(await this.db.run('UPDATE worlds SET name = ? WHERE id = ? AND owner = ?', name, String(d.id), a.id))) refuse('missing', 'You have no such world.');
    });
  }
  deleteWorld(a: Account, id: unknown): Promise<void> {
    return this.turns.run(async () => {
      if (typeof id !== 'string' || !(await this.db.one('SELECT id FROM worlds WHERE id = ? AND owner = ?', id, a.id))) return refuse('missing', 'You have no such world.');
      if (await this.db.one('SELECT id FROM servers WHERE world = ?', id)) refuse('denied', 'A server uses this world. Delete the server first.');
      await this.db.tx((q) => this.dropWorld(q, id));
    });
  }
  private async dropWorld(q: Sql, id: string): Promise<void> {
    await q.run('DELETE FROM chunks WHERE world = ?', id);
    await q.run('DELETE FROM dimension_chunks WHERE world = ?', id);
    await q.run('DELETE FROM players WHERE world = ?', id);
    await q.run('DELETE FROM worlds WHERE id = ?', id);
  }

  async owned(a: Account): Promise<ServerRecord[]> { return (await this.db.all<ServerRow>('SELECT * FROM servers WHERE owner = ?', a.id)).map((r) => this.read(r)); }
  /** Everything of an account that is leaving: its servers are closed by now. */
  async forget(a: Account): Promise<void> {
    for (const s of await this.owned(a)) await this.remove(s);
    for (const w of await this.db.all<{ id: string }>('SELECT id FROM worlds WHERE owner = ?', a.id)) await this.db.tx((q) => this.dropWorld(q, w.id));
  }

  /** The world of a server, ready to open. */
  async meta(s: ServerRecord): Promise<WorldMeta> {
    if (s.rules.mode === 'mcc') return { ...mccMeta(), id: `mcc:${s.id}` };
    if (s.rules.mode === 'arena') {
      const m = arenaMeta(s.rules.arena!);
      return { ...m, id: `arena:${s.id}`, name: ARENA_NAMES[s.rules.arena!.arena], spawn: { x: m.spawn!.x, y: m.spawn!.y + 9, z: m.spawn!.z + 6 } };
    }
    const w = await this.db.one<{ meta: string; name: string }>('SELECT meta, name FROM worlds WHERE id = ?', s.world);
    return w ? { ...JSON.parse(w.meta) as WorldMeta, name: w.name } : refuse('missing', 'The world of this server is gone.');
  }
}
