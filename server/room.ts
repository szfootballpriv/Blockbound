import { exploredBy } from '../src/world/gen/structures/index';
import { WINGS_SECONDS, COMBAT_SECONDS, FRAME_MOVES, FRAME_STEP, COUNTED, HEARTS, LIMITS, MAX_HEARTS, MOVE_TICKS, type ArenaView, type NetMessage, type Notice, type Outfit, type ServerRules, type Unread } from '../src/net/wire';
import { carries } from '../src/player/glide';
import { MOVE_KINDS, MoveEncoder } from '../src/net/moves';
import type { ClientMessage, GameMode, ServerMessage } from '../src/game/protocol';
import { mortal } from '../src/game/protocol';
import { Inventory } from '../src/inventory/Inventory';
import { cleanLayout, type MatchSetup } from '../src/pvp/kit';
import type { PlayerData, WorldMeta } from '../src/save/WorldStorage';
import { GameServer, createServerPlayer, savedEnder, type ServerPlayer } from '../src/server/GameServer';
import { Haunts } from '../src/server/mobs/haunts';
import { Dimensions, otherServers, type Realm } from '../src/server/Dimensions';
import { MoveGuard } from '../src/server/moveGuard';
import { pushing } from '../src/server/fireworks';
import { dimensionType, OVERWORLD } from '../src/world/dimensions';
import { PlayerStats } from '../src/server/PlayerStats';
import { CHUNK_SIZE, MAX_Y, SIM_DISTANCE, chunkKey, seaLevelOf } from '../src/world/constants';
import { World } from '../src/world/World';
import type { Account } from './accounts';
import { ArenaHost } from './arenaHost';
import { MccHub } from '../src/mcc/hub';
import type { Outcome } from '../src/mcc/stats';
import type { Ask } from '../src/mcc/view';
import { Turns, type Db, type Sql, type Value } from './db';
import { RoomChunks } from './roomChunks';
import { clean } from './filter';
import { asCovers } from '../src/inventory/books';
import type { SignSide } from '../src/world/blockData';
import { refuse } from './util';
import type { ChunkWorkers } from './workers';

/** A connection, as far as a room needs one. */
export interface Wire {
  text(s: string): void;
  bytes(b: Uint8Array): void;
  /** Bytes handed over and not yet sent. */
  waiting(): number;
  /** All that is sent between the two goes out as one. */
  cork?(on: boolean): void;
}

export interface Member { account: Account; wire: Wire; view: number; /** What they may do here (see Source.level). */ rank?: number; layout?: unknown; /** Round trip in ms. */ ping(): number }

/** For a body nobody is behind. */
const NOBODY: Wire = { text: () => undefined, bytes: () => undefined, waiting: () => 0 };

interface Seat extends Member {
  p: ServerPlayer | null;
  out: (ServerMessage | NetMessage)[];
  moves: MoveEncoder;
  /** What others did just now, packed. */
  steps: Uint8Array[];
  /** Messages of the COUNTED kind dealt with, and how many of those it knows of. */
  acted: number; told: number;
  gone: boolean;
  /** Their line broke in the middle of a fight: the body stands there yet. */
  lost?: boolean;
  /** Their page has the land and they are in it, not still on the way in. */
  here: boolean;
  /** The lines of a sign they are rewriting, as they are and as they were shown them. */
  pen?: { lines: string[]; shown: string[] };
  /** Counted into the time played up to here. */
  since: number;
}

/** One dimension of the world, as the room keeps it. */
interface Level extends Realm { readonly chunks: RoomChunks; readonly guard: MoveGuard }

/** A player as stored with the world they play in. */
type SavedPlayer = PlayerData & { set?: GameMode; /** Lifesteal: how many they have. */ hearts?: number };

export interface RoomHost {
  notice(account: string, n: Notice): void;
  /** Tell everyone in the room something. */
  system(text: string, kind: 'join' | 'leave' | 'death' | 'info' | 'warn'): void;
  /** Throws unless this process still has the say over the worlds in the database. */
  ours(q: Sql): Promise<void>;
  /** A command has changed one of the server's own rules. */
  ruled?(change: Partial<Pick<ServerRules, 'pvp' | 'keepInventory' | 'difficulty'>>): void;
  /** Somebody has no hearts left. */
  outOfHearts(account: string, name: string): void;
  /** Everyone in the party of an account, itself included. */
  party(account: string): readonly string[];
  /** A minigame is over for somebody. */
  outcome(account: string, o: Outcome): void;
  /** The room cannot go on. */
  failed(e: unknown): void;
}

export const TICK_MS = 50;
/** A voice, a squid's stroke or the time of day may come a twentieth of a second later. */
const canWait = (o: ServerMessage | NetMessage): boolean => o.t === 'time' || (o.t === 'mobEvent' && (o.event === 'ambient' || o.event === 'pulse'));

/** While everybody is still on the way in, the world goes this many times slower, and the land they wait for comes the sooner. */
const ARRIVING = 10;
/** Around the place a world begins, and where a player left, land is stored to this distance. */
const KEEP_SPAWN = 4, KEEP_LEFT = 5;
/** While somebody plays, no more than this much of it with one save. */
const KEEP_AT_ONCE = 6;
const SAVE_TICKS = 30 * 20;
/** More than this waiting to be sent, and new terrain holds back; and with this much the connection is as good as dead. */
const BUSY_BYTES = 96 * 1024;
export const DEAD_BYTES = 8 * 1024 * 1024;

/** Durations of the latest ticks, for the measurements. */
export class Meter {
  private a = new Float64Array(1200);
  private n = 0;
  add(ms: number): void { this.a[this.n++ % this.a.length] = ms; }
  read(): { mean: number; p50: number; p95: number; p99: number; max: number; count: number } {
    const all = [...this.a.subarray(0, Math.min(this.n, this.a.length))].sort((x, y) => x - y), at = (q: number) => all[Math.min(all.length - 1, Math.floor(all.length * q))] ?? 0;
    return { mean: all.reduce((s, v) => s + v, 0) / (all.length || 1), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: all.at(-1) ?? 0, count: this.n };
  }
}

/**
 * One open server: its world, running the very same GameServer as a
 * single-player game, and whoever is on it. It exists only while someone is
 * there; everything it knows is written to the database in one piece, so a
 * crash at any moment finds the world, its chests and its players as they
 * stood together at one tick.
 */
export class Room {
  /** The dimension the world begins in. */
  readonly world: World;
  readonly server: GameServer;
  readonly chunks: RoomChunks;
  readonly guard: MoveGuard;
  readonly dimensions: Dimensions;
  private readonly levels: Level[];
  private arena: ArenaHost | null = null;
  mcc: MccHub | null = null;
  /** So many matches and bots of the minigames at once, and how long others may join before bots do (ticks). */
  static mcc = { matches: 3, bots: 12, wait: 15 * 20 };
  readonly seats = new Map<string, Seat>();
  /** Players who left since the last save. */
  private away = new Map<string, SavedPlayer>();
  private saves = new Turns();
  private sinceSave = 0;
  private arriving = 0;
  private spawnKept = false;
  private flushing = false;
  private errors = 0;
  closed = false;
  readonly ticks = new Meter();
  readonly saveTimes = new Meter();
  /** Milliseconds since when nobody has been here (0: somebody is). */
  emptySince = Date.now();

  private constructor(
    readonly id: string, public rules: ServerRules, readonly meta: WorldMeta, saved: Map<string, Set<number>>, private db: Db, private workers: ChunkWorkers, private host: RoomHost, setup: MatchSetup | 'mcc' | null,
  ) {
    this.world = new World(dimensionType(meta.dimension), seaLevelOf(meta.generator));
    this.server = new GameServer(this.world, {
      weather: meta.weather, time: meta.time, seed: meta.seed, difficulty: rules.difficulty, difficultyLocked: true, inhabited: meta.inhabited, trader: meta.trader, portals: meta.dimensions?.[meta.dimension]?.portals,
      commands: meta.commands, land: meta.generator ?? 1, explored: meta.explored,
    });
    this.levels = [this.server, ...otherServers(this.server, meta.seed, meta.dimensions)].map((server) => this.level(server, saved));
    this.dimensions = new Dimensions(this.levels[0], this.levels.slice(1));
    this.dimensions.onLeave = (p, to, x, z) => this.moveOver(p, to as Level, x, z);
    this.chunks = this.levels[0].chunks;
    this.guard = this.levels[0].guard;
    if (meta.spawn) this.server.spawn = { ...meta.spawn };
    for (const l of this.levels) l.server.record = (p, what, message) => {
      if (setup === 'mcc') return; // (its own book is kept of that)
      const t = this.seats.get(p.id)?.account.totals;
      if (what === 'death' && this.server.gamerules.get('show_death_messages')) this.host.system(message!, 'death');
      if (!t) return;
      if (what === 'death') t.deaths++; else if (what === 'playerKill') t.playerKills++; else if (what === 'mobKill') t.mobKills++; else if (what === 'break') t.blocksBroken++; else t.blocksPlaced++;
    };
    for (const { server } of this.levels) {
      server.onFight = (p, by) => this.fight(p, by);
      server.onSlain = (p, foe) => this.slain(p, foe);
      server.onLastLife = (p) => this.lookOn(p.id);
    }
    const { commands } = this.server;
    commands.match = !!setup;
    this.server.waypoints.on = !setup;
    this.server.maces.made = meta.maces ?? 0;
    this.server.maces.on = (p, made, most) => { if (most < Infinity) for (const s of this.seats.values()) if (s.p) this.host.notice(s.p.id, { n: 'system', text: `${p.name} made a mace: number ${made} of ${most}.${made >= most ? ' No more can be made here.' : ''}` }); };
    this.server.waypoints.load(meta.waypoints);
    this.server.maps.made = meta.maps ?? 0;
    if (this.persistent) this.server.maps.fetch = async (id) => (await this.db.one<{ data: string }>('SELECT data FROM players WHERE world = ? AND account = ?', meta.id, `map:${id}`))?.data ?? null;
    commands.onMode = (p, mode) => this.given(p, mode);
    commands.rules.heard.push((name, on) => { if (!this.ruling && (name === 'pvp' || name === 'keep_inventory')) this.host.ruled?.(name === 'pvp' ? { pvp: !!on } : { keepInventory: !!on }); });
    this.server.onDifficulty = (difficulty) => { if (!this.ruling) this.host.ruled?.({ difficulty }); };
    this.server.spawnMoved = () => { this.meta.spawn = { ...this.server.spawn }; this.groundKnown = true; this.spawnKept = false; };
    if (setup === 'mcc') this.mcc = new MccHub(this.server, {
      ...Room.mcc, chunks: this.chunks, party: (id) => this.host.party(id), outcome: (id, o) => this.host.outcome(id, o),
      view: (id, view) => this.host.notice(id, { n: 'mcc', view }), say: (id, text) => this.host.notice(id, { n: 'system', text, kind: 'info' }),
      talk: (id, l) => this.host.notice(id, { n: 'chat', scope: 'team', id: 0, from: '', tag: l.from, text: l.text, team: l.team, bot: true, ...(l.asks ? { asks: true } : {}) }),
    }); else if (setup) this.arena = new ArenaHost(this.server, setup, (view) => this.tellMatch(view));
    this.applyRules(rules);
  }

  private level(server: GameServer, saved: Map<string, Set<number>>): Level {
    const { meta, db } = this, { world } = server, dimension = world.dimension.id, main = dimension === meta.dimension;
    server.difficultyLocked = false;
    const guard = new MoveGuard(world, () => server.tickCount, (p) => this.crowd(server, p));
    guard.backs = (p) => server.mobs.backsNear(p);
    guard.gliders = world.gliders;
    guard.charge = (p) => server.chargeNear(p);
    guard.rockets = (p, late) => pushing(server, p, late);
    server.guard = guard;
    world.onBlockChanged((c) => guard.blockChanged(c.x, c.y, c.z));
    const terrain = { dimension, seed: meta.seed, generator: meta.generator ?? 1, ...(main ? { explored: meta.explored } : {}) };
    if (dimension === OVERWORLD.id) server.mobs.haunts = new Haunts((fx, fz) => this.workers.haunts(terrain, fx, fz));
    const chunks = new RoomChunks(world, this.workers, terrain, saved.get(dimension) ?? new Set(), async (cx, cz) => {
      const r = await (main ? db.one<{ data: Uint8Array }>('SELECT data FROM chunks WHERE world = ? AND cx = ? AND cz = ?', meta.id, cx, cz)
        : db.one<{ data: Uint8Array }>('SELECT data FROM dimension_chunks WHERE world = ? AND dimension = ? AND cx = ? AND cz = ?', meta.id, dimension, cx, cz));
      return r ? new Uint8Array(r.data) : null;
    });
    return { server, chunks, guard };
  }
  /** The level a player is in, or on the way to. */
  private levelOf(id: string): Level { return (this.dimensions.of(id) ?? this.levels[0]) as Level; }

  /** A player went off to another dimension: from now on they get the chunks of that one. */
  private moveOver(p: ServerPlayer, to: Level, x: number, z: number): void {
    const s = this.seats.get(p.id);
    if (!s) return;
    for (const l of this.levels) { l.chunks.remove(p.id); l.guard.forget(p.id); }
    // All that was said of the old one, and that it is over, is out before anything of the new one follows.
    s.moves = new MoveEncoder();
    this.flushSeat(s, null);
    to.chunks.add(p.id, x, z, this.viewOf(s.view), { chunk: (b) => s.wire.bytes(b), ready: () => s.wire.waiting() < BUSY_BYTES });
  }

  static async open(id: string, rules: ServerRules, meta: WorldMeta, setup: MatchSetup | 'mcc' | null, db: Db, workers: ChunkWorkers, host: RoomHost): Promise<Room> {
    const saved = new Map<string, Set<number>>();
    const put = (d: string, cx: number, cz: number) => { let s = saved.get(d); if (!s) saved.set(d, s = new Set()); s.add(chunkKey(cx, cz)); };
    if (!setup) {
      for (const c of await db.all<{ cx: number; cz: number }>('SELECT cx, cz FROM chunks WHERE world = ?', meta.id)) put(meta.dimension, c.cx, c.cz);
      for (const c of await db.all<{ dimension: string; cx: number; cz: number }>('SELECT dimension, cx, cz FROM dimension_chunks WHERE world = ?', meta.id)) put(c.dimension, c.cx, c.cz);
    }
    // A world from before there were structures gets them where nobody has been; that is settled once, before anything is made.
    if (!setup && meta.explored === undefined) {
      const chunks = await db.all<{ cx: number; cz: number }>('SELECT cx, cz FROM chunks WHERE world = ?', meta.id), players: { x: number; z: number }[] = [];
      for (const { data } of await db.all<{ data: string }>('SELECT data FROM players WHERE world = ?', meta.id)) { const p = JSON.parse(data) as { x: number; z: number; dimension?: string }; if ((p.dimension ?? meta.dimension) === meta.dimension && Number.isFinite(p.x) && Number.isFinite(p.z)) players.push(p); }
      const explored = exploredBy(meta, chunks.map((c) => [c.cx, c.cz] as const), ...players);
      if (explored !== undefined) { meta = { ...meta, explored }; await db.run('UPDATE worlds SET meta = ? WHERE id = ?', JSON.stringify(meta), meta.id); }
    }
    if (!meta.spawn) {
      const c = await workers.spawn({ dimension: meta.dimension, seed: meta.seed, generator: meta.generator ?? 1, explored: meta.explored });
      return new Room(id, rules, { ...meta, spawn: { x: c.x + 0.5, y: MAX_Y, z: c.z + 0.5 } }, saved, db, workers, host, setup).unsettled();
    }
    return new Room(id, rules, meta, saved, db, workers, host, setup);
  }
  /** The height of the ground where the world begins is known once it is loaded. */
  private groundKnown = true;
  private unsettled(): this { this.groundKnown = false; return this; }

  get persistent(): boolean { return !this.arena && !this.mcc; }
  get online(): number { let n = 0; for (const s of this.seats.values()) if (s.p) n++; return n; }

  private crowd(server: GameServer, p: ServerPlayer): number {
    let n = 0;
    for (const o of server.players.values()) if (o !== p && !o.stats.dead && Math.abs(o.x - p.x) < 0.8 && Math.abs(o.z - p.z) < 0.8 && Math.abs(o.y - p.y) < 2) n++;
    for (const _ of server.mobs.touching(p.x - 0.6, p.y - 0.3, p.z - 0.6, p.x + 0.6, p.y + 2.1, p.z + 0.6)) n++;
    return n;
  }

  // --- Coming and going -----------------------------------------------------------

  /** Come in: load what is around, then stand there. What it takes from storage is this player's from the last save on, or from when they left. */
  async join(m: Member): Promise<{ dimension: string; x: number; y: number; z: number; yaw: number; pitch: number; mode: GameMode; dead: boolean }> {
    const id = m.account.id;
    if (this.closed) return refuse('stopped', 'This server is just closing. Try again.');
    this.leave(id, true);
    const seat: Seat = { ...m, p: null, out: [], moves: new MoveEncoder(), steps: [], acted: 0, told: 0, gone: false, here: false, since: Date.now() };
    this.seats.set(id, seat);
    this.emptySince = 0;
    try {
      let saved = this.away.get(id) ?? null;
      if (!saved && this.persistent) {
        const r = await this.db.one<{ data: string }>('SELECT data FROM players WHERE world = ? AND account = ?', this.meta.id, id);
        saved = this.away.get(id) ?? (r ? JSON.parse(r.data) as SavedPlayer : null);
      }
      const at = saved ?? { ...this.server.spawn, yaw: 0, pitch: 0 };
      const level = (saved && this.levels.find((l) => l.server.world.dimension.id === saved.dimension)) || this.levels[0];
      level.chunks.add(id, at.x, at.z, this.viewOf(m.view), { chunk: (b) => seat.wire.bytes(b), ready: () => seat.wire.waiting() < BUSY_BYTES });
      // Given up only when nothing comes any more: a small machine may take long.
      let give = Date.now() + 60_000, loads = level.chunks.loads;
      while (!level.chunks.around(at.x, at.z, 1)) {
        if (seat.gone || this.closed) return refuse('stopped', 'You left before the world was ready.');
        if (level.chunks.loads !== loads) { loads = level.chunks.loads; give = Date.now() + 60_000; }
        if (Date.now() > give) return refuse('busy', 'The world took too long to load. Try again.');
        await new Promise((go) => setTimeout(go, 20));
      }
      if (seat.gone || this.closed) return refuse('stopped', 'You left before the world was ready.');
      if (!saved) {
        const { x, z } = this.server.spawn, s = !this.persistent ? this.server.spawn : this.groundKnown ? this.server.spawnSpot() : this.server.findSpawnPoint(Math.floor(x), Math.floor(z));
        if (!this.groundKnown) { this.meta.spawn = { ...s }; this.server.spawn = { ...s }; this.groundKnown = true; }
        Object.assign(at, s);
      }
      const inventory = new Inventory(), stats = new PlayerStats();
      if (saved?.hearts !== undefined) this.hearts.set(id, Math.max(0, Math.min(MAX_HEARTS, Math.floor(saved.hearts))));
      // (Out once: only the mode that put them out keeps them there. And whoever was let back in begins anew.)
      const set = saved?.set === 'spectator' && this.rules.mode !== 'hardcore' && this.rules.mode !== 'lifesteal' ? undefined : saved?.set;
      if (this.hearts.get(id) === 0 && set !== 'spectator') this.hearts.delete(id);
      if (this.rules.mode === 'lifesteal') stats.hearts = this.hearts.get(id) ?? HEARTS;
      if (saved) { inventory.load(saved.inventory); stats.load(saved.stats); }
      const { mode: first } = this.server.commands, begins = !saved && first && first !== this.baseMode && this.persistent ? first : undefined, mode: GameMode = set ?? begins ?? this.baseMode;
      const p = createServerPlayer({
        id, name: m.account.tag, x: at.x, y: at.y, z: at.z, yaw: at.yaw, pitch: at.pitch, flying: !!saved?.flying, gameMode: mode, op: false, rank: m.rank ?? 0, tags: saved?.tags, inventory, stats,
        send: (msg) => this.tell(seat, msg), spawnPoint: saved?.spawnPoint ?? null, ender: saved?.ender, sawCredits: saved?.sawCredits, shoulders: saved?.shoulders, dimension: level.server.world.dimension.id, portalWait: saved?.portalWait,
      });
      p.outfit = m.account.outfit;
      if (set ?? begins) this.set.set(id, (set ?? begins)!); else this.set.delete(id);
      seat.p = p;
      this.dimensions.join(p);
      this.server.waypoints.loadPlayer(p.id, saved?.waypoints);
      this.server.commands.greet(p);
      this.away.delete(id);
      if (this.arena) { this.arena.layout(id, cleanLayout(m.layout)); this.arena.joined(p); }
      this.mcc?.joined(p);
      this.clip(id);
      if (this.bound(id) > 0) this.host.notice(id, { n: 'combat', seconds: this.bound(id), foe: this.fights.get(id)!.foe });
      return { dimension: p.dimension, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, mode: p.gameMode, dead: p.stats.dead };
    } catch (e) {
      if (this.seats.get(id) === seat) { this.seats.delete(id); for (const l of this.levels) l.chunks.remove(id); }
      this.checkEmpty();
      throw e;
    }
  }

  layKit(id: string, layout: unknown): void {
    if (!this.arena) refuse('bad', 'This server has no kits.');
    if (this.seats.get(id)?.p) this.arena!.layout(id, cleanLayout(layout));
  }

  /** Something a player asks of the minigames: why not, or null when it is done. */
  askMcc(id: string, a: Ask): string | null {
    if (!this.mcc) return refuse('bad', 'There are no minigames on this server.');
    return this.seats.get(id)?.p ? this.mcc.ask(id, a) : 'You are not here yet.';
  }

  /** Is this the seat somebody has (and not one they had before)? */
  leave(id: string, back = false): void {
    const s = this.seats.get(id);
    if (!s) return;
    s.gone = true;
    this.seats.delete(id);
    if (!back) this.fights.delete(id);
    for (const l of this.levels) l.chunks.remove(id);
    if (s.p) {
      this.countTime(s);
      this.arena?.left(id);
      this.mcc?.left(s.p);
      // First out of whatever they were in the middle of (menus give back what lies in them), then what they have is noted.
      const level = this.levelOf(id);
      level.server.closeMenu(s.p, false);
      const data = this.playerData(s.p);
      if (this.persistent) level.chunks.keep(s.p.x, s.p.z, Math.min(this.viewOf(s.view), KEEP_LEFT));
      this.dimensions.leave(id);
      level.guard.forget(id);
      if (this.persistent) { this.away.set(id, data); this.sinceSave = Math.max(this.sinceSave, SAVE_TICKS - 40); }
    }
    this.checkEmpty();
  }

  private checkEmpty(): void {
    if (this.seats.size || this.emptySince) return;
    this.emptySince = Date.now();
    // Nothing moves from here on: put it away at once.
    if (!this.closed) void this.save().catch((e) => { console.error('Saving failed; closing the server tries again:', e); });
  }

  private countTime(s: Seat): void {
    const now = Date.now();
    s.account.totals.playSeconds += (now - s.since) / 1000;
    s.account.lastPlayed = now;
    s.since = now;
  }

  private playerData(p: ServerPlayer): SavedPlayer {
    return {
      x: p.x, y: p.y, z: p.z, dimension: p.dimension, ...(p.portal.wait ? { portalWait: p.portal.wait } : {}), yaw: p.yaw, pitch: p.pitch, flying: p.flying, inventory: this.server.savedInventory(p), stats: p.stats.save(),
      spawnPoint: p.spawnPoint, ender: savedEnder(p), ...(p.sawCredits ? { sawCredits: true } : {}), shoulders: p.shoulders, ...(p.tags.size ? { tags: [...p.tags] } : {}), waypoints: this.server.waypoints.savePlayer(p.id), set: this.set.get(p.id), ...(this.hearts.has(p.id) ? { hearts: this.hearts.get(p.id)! } : {}),
    };
  }

  private viewOf(v: unknown): number { return Number.isFinite(v) ? Math.max(LIMITS.view.min, Math.min(LIMITS.view.max, Math.floor(v as number))) : 6; }
  setView(id: string, v: unknown): number {
    const s = this.seats.get(id), view = this.viewOf(v);
    if (s?.p) { s.view = view; if (!this.dimensions.travelling(id)) this.levelOf(id).chunks.move(id, s.p.x, s.p.z, view); }
    return view;
  }

  // --- Rules --------------------------------------------------------------------

  /** Players an administrator put in a mode of their own. */
  private set = new Map<string, GameMode>();
  /** Who may not leave just yet: until which tick, and because of whom. */
  private fights = new Map<string, { until: number; foe: string; id: string }>();
  private get baseMode(): GameMode { return this.rules.mode === 'creative' ? 'creative' : 'survival'; }

  /** The rules are being set, not changed by a command. */
  private ruling = false;
  applyRules(r: ServerRules): void {
    this.ruling = true;
    try { this.setRules(r); } finally { this.ruling = false; }
  }
  private setRules(r: ServerRules): void {
    const other = r.mode !== this.rules.mode;
    this.rules = r;
    for (const { server } of this.levels) {
      server.world.border = r.border ?? Infinity;
      server.world.changes++; // whoever stands still beyond it is not to stay there
      server.hardcore = r.mode === 'hardcore';
    }
    const { commands } = this.server;
    this.server.pvp = r.pvp || r.mode === 'arena' || r.mode === 'mcc';
    this.server.keepInventory = r.keepInventory;
    this.server.maces.most = r.maces ?? Infinity;
    commands.reach = r.commands ?? {};
    commands.allowBlocks(r.commandBlocks !== false && r.mode !== 'arena' && r.mode !== 'mcc');
    if (r.mode === 'arena' || r.mode === 'mcc') return;
    for (const l of this.levels) l.server.difficultyLocked = false;
    this.server.setDifficulty(r.difficulty);
    // For good in Hardcore, as in vanilla; elsewhere operators may change it while they play.
    for (const l of this.levels) l.server.difficultyLocked = r.mode === 'hardcore';
    if (!r.combatLog) for (const id of [...this.fights.keys()]) this.calm(id);
    if (r.elytraCombat !== false) for (const id of [...this.clipped.keys()]) this.unclip(id);
    // Another mode: whoever was out is in again, and everyone has the hearts that go with it.
    if (other) for (const s of this.seats.values()) if (s.p) {
      if (this.set.get(s.p.id) === 'spectator') this.set.delete(s.p.id);
      this.setHearts(s.p, r.mode === 'lifesteal' ? this.hearts.get(s.p.id) || HEARTS : HEARTS);
    }
    for (const s of this.seats.values()) if (s.p && !this.set.has(s.p.id)) this.levelOf(s.p.id).server.setGameMode(s.p, this.baseMode);
  }

  /** Give a player a mode of their own; the server's own mode takes it back. */
  setMode(id: string, mode: GameMode): void {
    if (!this.persistent) refuse('denied', 'Arena and minigame servers have no other modes.');
    const p = this.seats.get(id)?.p;
    if (p) this.given(p, mode);
    if (p) this.levelOf(id).server.setGameMode(p, mode);
    else refuse('missing', 'That player is not here.');
  }
  private given(p: ServerPlayer, mode: GameMode): void {
    if (mode === this.baseMode) this.set.delete(p.id); else this.set.set(p.id, mode);
    if (p.stats.hearts <= 0) { this.hearts.set(p.id, HEARTS); this.setHearts(p, HEARTS); }
  }
  /** Somebody may do more or less here than before. */
  promote(id: string, rank: number): void { const p = this.seats.get(id)?.p; if (p) this.server.commands.promote(p, rank); }
  // --- Hearts, and fights nobody walks out of ----------------------------------------

  /** The hearts everyone has on this world as a lifesteal server, kept through other modes. */
  private hearts = new Map<string, number>();
  private setHearts(p: ServerPlayer, n: number): void {
    p.stats.hearts = n;
    if (!p.stats.dead) p.stats.health = Math.min(p.stats.health, p.stats.maxHealth);
  }

  /** Killed by a player: a heart changes hands. */
  private slain(p: ServerPlayer, foe: string): void {
    if (this.rules.mode !== 'lifesteal' || p.name === foe) return;
    const left = Math.max(0, p.stats.hearts - 1), say = (id: string, text: string) => this.host.notice(id, { n: 'system', text, kind: 'info' });
    this.hearts.set(p.id, left);
    this.setHearts(p, left);
    const by = [...this.seats.values()].find((s) => s.p?.name === foe)?.p;
    if (by && by.stats.hearts > 0) {
      const now = Math.min(MAX_HEARTS, by.stats.hearts + 1);
      say(by.id, now > by.stats.hearts ? `You took a heart from ${p.name}. You have ${now}.` : `You have ${MAX_HEARTS} hearts already, the most there are.`);
      this.hearts.set(by.id, now);
      this.setHearts(by, now);
    }
    if (left) say(p.id, `${foe} took a heart from you. You have ${left} left.`);
    else this.host.outOfHearts(p.id, p.name);
  }
  /** The owner cannot be shut out of their own server: they look on. */
  lookOn(id: string): void { this.set.set(id, 'spectator'); }

  /** Two players hurt each other: neither leaves for a while. */
  private fight(p: ServerPlayer, by: { id: string; name: string }): void {
    const other = this.seats.get(by.id)?.p;
    if (!this.persistent || !other || other === p || p.stats.dead) return;
    if (this.rules.elytraCombat === false) for (const [a, b] of [[p, other], [other, p]]) {
      if (!mortal(a.gameMode) || a.stats.dead) continue;
      if (!this.clipped.has(a.id) && carries(a.inventory.armor[1])) this.host.notice(a.id, { n: 'system', text: `No elytra in combat, nor for ${WINGS_SECONDS} seconds after it.`, kind: 'warn' });
      this.clipped.set(a.id, { until: this.server.tickCount + (COMBAT_SECONDS + WINGS_SECONDS) * 20, foe: b.id });
      this.clip(a.id);
    }
    if (!this.rules.combatLog) return;
    for (const [a, b] of [[p, other], [other, p]]) {
      if (!mortal(a.gameMode) || a.stats.dead) continue;
      if (!this.fights.has(a.id)) this.host.notice(a.id, { n: 'system', text: `You are in combat with ${b.name}. Leave within ${COMBAT_SECONDS} seconds and you die${this.rules.mode === 'lifesteal' ? ' and lose a heart' : ''}.`, kind: 'warn' });
      this.fights.set(a.id, { until: this.server.tickCount + COMBAT_SECONDS * 20, foe: b.name, id: b.id });
      this.host.notice(a.id, { n: 'combat', seconds: COMBAT_SECONDS, foe: b.name });
    }
  }
  private calm(id: string): void { if (this.fights.delete(id)) this.host.notice(id, { n: 'combat', seconds: 0 }); }
  /** Whose wings stay shut after a fight, until when, and whom it was with. (Going away and coming back does not open them.) */
  private clipped = new Map<string, { until: number; foe: string }>();
  private clip(id: string): void {
    const p = this.seats.get(id)?.p, c = this.clipped.get(id);
    if (!p || !c) return;
    p.wingless = true; p.gliding = false;
    this.host.notice(id, { n: 'wings', seconds: Math.max(0, (c.until - this.server.tickCount) / 20) });
  }
  private unclip(id: string): void {
    this.clipped.delete(id);
    const p = this.seats.get(id)?.p;
    if (p) { p.wingless = false; this.host.notice(id, { n: 'wings', seconds: 0 }); }
  }
  private watchWings(): void {
    const now = this.server.tickCount;
    for (const [id, c] of [...this.clipped]) {
      const s = this.seats.get(id), them = this.seats.get(c.foe)?.p;
      if (c.until <= now || s?.p?.stats.dead) { this.unclip(id); continue; }
      // The other one is dead or gone: the fight is over now, and only the time after it is left.
      if ((!them || them.stats.dead) && c.until > now + WINGS_SECONDS * 20) { c.until = now + WINGS_SECONDS * 20; this.clip(id); }
    }
  }

  /** Seconds they have to stay yet. */
  private bound(id: string): number { const f = this.fights.get(id); return f ? Math.max(0, (f.until - this.server.tickCount) / 20) : 0; }

  /**
   * They go of their own will, or their line broke. In a fight the first
   * costs them their life; after the second they stand there until it is
   * over, and die of it unless they are back by then.
   */
  quit(id: string, lost = false): void {
    const s = this.seats.get(id), f = this.fights.get(id);
    if (!s?.p || s.p.stats.dead || !f || this.bound(id) <= 0) { this.leave(id); return; }
    if (lost) { s.lost = true; s.wire = NOBODY; return; }
    const { server } = this.levelOf(id);
    if (server.players.has(id)) server.slay(s.p, f.foe);
    this.leave(id);
  }

  private watchFights(): void {
    for (const id of [...this.fights.keys()]) {
      const s = this.seats.get(id), { foe, id: other } = this.fights.get(id)!, them = this.seats.get(other)?.p;
      // Over when the time is up, or with the death of either.
      const over = !s?.p || s.p.stats.dead || !them || them.stats.dead;
      if (!over && this.bound(id) > 0) continue;
      if (s?.lost) {
        const { server } = this.levelOf(id);
        if (!over && server.players.has(id)) server.slay(s.p!, foe);
        this.leave(id);
      } else this.calm(id);
    }
  }

  /** Other clothes: everyone is told of the player anew. */
  dress(p: ServerPlayer, o: Outfit): void {
    p.outfit = o;
    for (const v of this.levelOf(p.id).server.players.values()) if (v.others.delete(p.entityId)) v.send({ t: 'playerRemove', id: p.entityId });
  }
  modeOf(id: string): GameMode | null { return this.seats.get(id)?.p?.gameMode ?? null; }

  // --- Playing ------------------------------------------------------------------

  handle(id: string, msgs: (ClientMessage | Unread)[]): void {
    const s = this.seats.get(id);
    if (!s?.p) return;
    s.here = true;
    for (const m of msgs) {
      // (Counted first: what is said of their things while it is dealt with has it in it.)
      if (m.t === 'unread') { s.acted++; continue; }
      if (COUNTED.has(m.t)) s.acted++;
      const { guard } = this.levelOf(id);
      guard.actor = id;
      try {
        // (Lines they left as they saw them stay what they were.)
        if (m.t === 'signText' && s.pen) { const { lines, shown } = s.pen; m.lines = m.lines.map((l, i) => (l === shown[i] ? lines[i] : l)); s.pen = undefined; }
        this.dimensions.handle(id, m, COUNTED.has(m.t) ? s.acted : undefined);
      } catch (e) {
        console.error(`A ${m.t} message failed:`, e);
      }
      guard.actor = null;
      // A block that breaks when its time has come: until then their page must not take its own word for wrong, and put it back.
      if (m.t === 'breakBlock') { const l = s.p.late.at(-1); if (l && l.n === undefined) l.n = s.acted; }
    }
    this.soon();
  }

  /** Answers go out at once, not with the next tick: what a player does is seen as quickly as the wire allows. */
  private soon(): void {
    if (this.flushing) return;
    this.flushing = true;
    setImmediate(() => { this.flushing = false; this.flush(); });
  }

  private tell(s: Seat, msg: ServerMessage): void {
    if (s.p) this.levelOf(s.p.id).guard.told(s.p, msg as never);
    switch (msg.t) {
      case 'entityMoves': s.moves.add('entity', msg.data); return;
      case 'mobMoves': s.moves.add('mob', msg.data); return;
      case 'playerMoves': s.moves.add('player', msg.data); return;
      // (After what is still to be said, which may be who that is.)
      case 'playerStep': { s.moves.add('player', msg.data); const b = s.moves.pack(['player'], FRAME_STEP, msg.k, true); if (b) s.steps.push(b); this.soon(); return; }
      case 'entityRemove': for (const id of msg.ids) s.moves.forget(id); break;
      case 'playerRemove': s.moves.forget(msg.id); break;
      // Their page is ahead of it by what has not come here yet.
      case 'inventory': case 'menu': case 'stats': case 'useFinished': s.out.push({ ...msg, n: s.acted }); return;
    }
    s.out.push(s.account.filter ? this.tamed(s, msg) : msg);
  }

  /** Signs with foul words starred out, for those who have the filter on (vanilla SignText.getMessages(filtered)). */
  private tamed(s: Seat, msg: ServerMessage): ServerMessage {
    if (msg.t === 'blockData' && msg.data.kind === 'sign') {
      const side = (v: SignSide): SignSide => ({ ...v, lines: v.lines.map(clean) });
      return { ...msg, data: { ...msg.data, front: side(msg.data.front), back: side(msg.data.back) } };
    }
    // (Pages they leave as they see them stay what they were: only those they write in are sent.)
    if (msg.t === 'openBook') return { ...msg, pages: msg.pages.map((p) => (typeof p === 'string' ? clean(p) : p.map((r) => ({ ...r, s: clean(r.s) })))), ...(msg.signed ? { signed: { ...msg.signed, title: clean(msg.signed.title) } } : {}) };
    if (msg.t === 'editBook') return { ...msg, pages: msg.pages.map(clean) };
    if (msg.t !== 'editSign') return msg;
    s.pen = { lines: msg.lines, shown: msg.lines.map(clean) };
    return { ...msg, lines: s.pen.shown };
  }

  private flush(): void {
    for (const [id, s] of this.seats) this.flushSeat(s, this.levelOf(id).chunks.take(id));
  }
  private flushSeat(s: Seat, changed: ReturnType<RoomChunks['take']>): void {
    this.tellSeat(s, changed);
    for (const b of s.steps) s.wire.bytes(b);
    s.steps.length = 0;
  }
  private tellSeat(s: Seat, changed: ReturnType<RoomChunks['take']>): void {
    const done = Math.max(s.told, Math.min(s.acted, ...(s.p?.late ?? []).map((l) => (l.n ?? Infinity) - 1)));
    if (!s.out.length && !changed && s.told === done) return;
    // Each trip to the line costs a small machine as much as a dozen animals: what nobody waits for goes with the next moves, a tick later.
    if (!changed && s.told === done && this.server.tickCount % MOVE_TICKS && s.out.every(canWait)) return;
    // The world first: what follows may be about it.
    const m: (ServerMessage | NetMessage)[] = [];
    if (changed?.gone.length) m.push({ t: 'unload', d: changed.gone });
    if (changed?.blocks.length) m.push({ t: 'blocks', d: changed.blocks });
    for (const o of s.out) m.push(o);
    if (s.told !== done) m.push({ t: 'ack', n: s.told = done });
    s.out = [];
    s.wire.text(asCovers(() => JSON.stringify({ k: this.server.tickCount, m })));
  }

  /** How hard the machine finds it (server/strain.ts). While nobody has arrived there is nobody to spare it for. */
  strained(level: number, pause = 0): void { for (const l of this.levels) { l.server.mobs.strain = level; l.chunks.easy = level < 2 && pause < 20; } }
  /** So far everybody has their land in any case, and the game goes on in it; what is farther off is only to be looked at. */
  reach(near: number): void { for (const l of this.levels) { l.chunks.base = near; l.server.world.awake = Math.min(SIM_DISTANCE, near + 1); } }

  tick(): void {
    if (this.closed || !this.seats.size) return;
    const from = performance.now(), wires = [...this.seats.values()].map((s) => s.wire);
    for (const w of wires) w.cork?.(true);
    try {
      let playing = false, here = false;
      for (const [id, s] of this.seats) if (s.p) { playing = true; s.here ||= this.levelOf(id).chunks.whole(id); here ||= s.here; }
      if (playing && !here && ++this.arriving % ARRIVING) playing = false;
      if (playing) {
        this.dimensions.tick();
        this.arena?.tick();
        this.mcc?.tick();
        if (this.fights.size) this.watchFights();
        if (this.clipped.size) this.watchWings();
        for (const s of this.seats.values()) {
          if (!s.p) continue;
          if (!this.dimensions.travelling(s.p.id)) this.levelOf(s.p.id).chunks.move(s.p.id, s.p.x, s.p.z);
          // They see others as the last updates had them, and what they do takes as long again to get here.
          s.p.lag = Math.ceil(s.ping() / TICK_MS) + MOVE_TICKS + 2;
        }
      }
      for (const l of this.levels) l.chunks.remembers = this.persistent;
      for (const l of this.levels) l.chunks.tick(this.server.tickCount + (playing ? 0 : 1));
      this.flush();
      if (this.server.tickCount % MOVE_TICKS === 0) {
        for (const s of this.seats.values()) { const b = s.moves.pack(MOVE_KINDS, FRAME_MOVES, this.server.tickCount / MOVE_TICKS); if (b) s.wire.bytes(b); }
      }
      this.errors = 0;
    } catch (e) {
      console.error('A tick failed:', e);
      if (++this.errors >= 40) { this.host.failed(e); return; }
    } finally { for (const w of wires) w.cork?.(false); }
    this.ticks.add(performance.now() - from);
    if (++this.sinceSave >= SAVE_TICKS) void this.save().catch((e) => { console.error('Saving failed; it is tried again:', e); });
  }

  // --- Saving --------------------------------------------------------------------

  /** Everything, as of this moment, or nothing. */
  save(): Promise<void> {
    this.sinceSave = 0;
    if (!this.persistent) return Promise.resolve();
    return this.saves.run(async () => {
      const from = performance.now(), now = Date.now();
      if (!this.spawnKept && this.groundKnown) this.spawnKept = this.levels[0].chunks.keep(this.server.spawn.x, this.server.spawn.z, KEEP_SPAWN, this.online ? KEEP_AT_ONCE : Infinity);
      this.dimensions.prepareSave();
      const parts = this.levels.map((l) => ({ dimension: l.server.world.dimension.id, ...l.chunks.collect() })), away = new Map(this.away);
      // (The pictures of maps lie beside the players.)
      const drawn = this.server.maps.collect();
      const totals: Account[] = [], players: [string, string][] = [...away].map(([id, d]): [string, string] => [id, JSON.stringify(d)]).concat(drawn.maps.map(([id, d]) => [`map:${id}`, d]));
      for (const s of this.seats.values()) if (s.p) { players.push([s.p.id, JSON.stringify(this.playerData(s.p))]); this.countTime(s); totals.push(s.account); }
      const { sim } = this.server;
      Object.assign(this.meta, {
        weather: { ...sim.weather }, time: { ...sim.time }, trader: { ...this.server.mobs.traders.clock }, inhabited: Object.fromEntries(this.server.inhabited), dimensions: this.dimensions.state(),
        difficulty: this.server.difficulty, lastPlayed: now, commands: this.server.commands.save(), waypoints: this.server.waypoints.save(), ...(this.server.maces.made ? { maces: this.server.maces.made } : {}), ...(this.server.maps.made ? { maps: this.server.maps.made } : {}),
      });
      const meta = JSON.stringify(this.groundKnown ? this.meta : { ...this.meta, spawn: null });
      this.saveTimes.add(performance.now() - from);
      try {
        const rows: Value[][] = [], others: Value[][] = [];
        for (const { dimension, chunks } of parts) for (let i = 0; i < chunks.length; i += 24) {
          const part = chunks.slice(i, i + 24), blobs = await this.workers.pack({ op: 'pack', chunks: part, whole: true });
          part.forEach((c, j) => { if (dimension === this.meta.dimension) rows.push([this.meta.id, c.cx, c.cz, blobs[j]]); else others.push([this.meta.id, dimension, c.cx, c.cz, blobs[j]]); });
        }
        await this.db.tx(async (q) => {
          for (let i = 0; i < rows.length; i += 24) {
            const part = rows.slice(i, i + 24);
            await q.run(`INSERT INTO chunks (world, cx, cz, data) VALUES ${part.map(() => '(?, ?, ?, ?)').join(', ')} ON CONFLICT (world, cx, cz) DO UPDATE SET data = excluded.data`, ...part.flat());
          }
          for (let i = 0; i < others.length; i += 24) {
            const part = others.slice(i, i + 24);
            await q.run(`INSERT INTO dimension_chunks (world, dimension, cx, cz, data) VALUES ${part.map(() => '(?, ?, ?, ?, ?)').join(', ')} ON CONFLICT (world, dimension, cx, cz) DO UPDATE SET data = excluded.data`, ...part.flat());
          }
          for (const [id, data] of players) await q.run('INSERT INTO players (world, account, data) VALUES (?, ?, ?) ON CONFLICT (world, account) DO UPDATE SET data = excluded.data', this.meta.id, id, data);
          for (const a of totals) await q.run('UPDATE accounts SET totals = ?, last_played = ? WHERE id = ?', JSON.stringify(a.totals), a.lastPlayed, a.id);
          await this.host.ours(q);
          await q.run('UPDATE worlds SET meta = ?, last_played = ? WHERE id = ?', meta, now, this.meta.id);
        });
      } catch (e) {
        for (const p of parts) p.undo();
        drawn.again();
        throw e;
      }
      for (const p of parts) p.stored();
      for (const [id, d] of away) if (this.away.get(id) === d) this.away.delete(id);
    });
  }

  /** Put everyone out, save, and stop. */
  async close(): Promise<void> {
    if (this.closed) return;
    for (const id of [...this.seats.keys()]) this.leave(id);
    this.closed = true;
    // It has to be written: if the database is away for a moment, wait for it.
    for (let i = 0; ; i++) {
      try { await this.save(); break; } catch (e) {
        console.error('Saving a closing server failed:', e);
        if (i >= 5) throw e;
        await new Promise((go) => setTimeout(go, 1000 * 2 ** i));
      }
    }
    for (const l of this.levels) l.chunks.close();
  }

  private tellMatch(view: ArenaView | null): void { for (const id of this.seats.keys()) this.host.notice(id, { n: 'match', view }); }

  /** Chunks a player stands among, for the status line. */
  where(id: string): string | null { const p = this.seats.get(id)?.p; return p ? `${Math.floor(p.x / CHUNK_SIZE)},${Math.floor(p.z / CHUNK_SIZE)}` : null; }
}
