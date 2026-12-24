import { FRAME_MOVES, COUNTED, LIMITS, MOVE_TICKS, type ArenaView, type NetMessage, type Notice, type Outfit, type ServerRules } from '../src/net/wire';
import { MOVE_KINDS, MoveEncoder } from '../src/net/moves';
import type { ClientMessage, GameMode, ServerMessage } from '../src/game/protocol';
import { Inventory } from '../src/inventory/Inventory';
import { cleanLayout, type MatchSetup } from '../src/pvp/kit';
import type { PlayerData, WorldMeta } from '../src/save/WorldStorage';
import { GameServer, createServerPlayer, type ServerPlayer } from '../src/server/GameServer';
import { Dimensions, otherServers, type Realm } from '../src/server/Dimensions';
import { MoveGuard } from '../src/server/moveGuard';
import { dimensionType } from '../src/world/dimensions';
import { PlayerStats } from '../src/server/PlayerStats';
import { CHUNK_SIZE, MAX_Y, chunkKey, seaLevelOf } from '../src/world/constants';
import { World } from '../src/world/World';
import type { Account } from './accounts';
import { ArenaHost } from './arenaHost';
import { Turns, type Db, type Sql, type Value } from './db';
import { RoomChunks } from './roomChunks';
import { clean } from './filter';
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

export interface Member { account: Account; wire: Wire; view: number; layout?: unknown; /** Round trip in ms. */ ping(): number }

interface Seat extends Member {
  p: ServerPlayer | null;
  out: (ServerMessage | NetMessage)[];
  moves: MoveEncoder;
  /** Messages of the COUNTED kind dealt with, and how many of those it knows of. */
  acted: number; told: number;
  gone: boolean;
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
type SavedPlayer = PlayerData & { set?: GameMode };

export interface RoomHost {
  notice(account: string, n: Notice): void;
  /** Tell everyone in the room something. */
  system(text: string, kind: 'join' | 'leave' | 'death' | 'info' | 'warn'): void;
  /** Throws unless this process still has the say over the worlds in the database. */
  ours(q: Sql): Promise<void>;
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
    readonly id: string, public rules: ServerRules, readonly meta: WorldMeta, saved: Map<string, Set<number>>, private db: Db, private workers: ChunkWorkers, private host: RoomHost, setup: MatchSetup | null,
  ) {
    this.world = new World(dimensionType(meta.dimension), seaLevelOf(meta.generator));
    this.server = new GameServer(this.world, {
      weather: meta.weather, time: meta.time, seed: meta.seed, difficulty: rules.difficulty, difficultyLocked: true, inhabited: meta.inhabited, trader: meta.trader, portals: meta.dimensions?.[meta.dimension]?.portals,
    });
    this.levels = [this.server, ...otherServers(this.server, meta.seed, meta.dimensions)].map((server) => this.level(server, saved));
    this.dimensions = new Dimensions(this.levels[0], this.levels.slice(1));
    this.dimensions.onLeave = (p, to, x, z) => this.moveOver(p, to as Level, x, z);
    this.chunks = this.levels[0].chunks;
    this.guard = this.levels[0].guard;
    if (meta.spawn) this.server.spawn = { ...meta.spawn };
    for (const l of this.levels) l.server.record = (p, what, message) => {
      const t = this.seats.get(p.id)?.account.totals;
      if (what === 'death') this.host.system(message!, 'death');
      if (!t) return;
      if (what === 'death') t.deaths++; else if (what === 'playerKill') t.playerKills++; else if (what === 'mobKill') t.mobKills++; else if (what === 'break') t.blocksBroken++; else t.blocksPlaced++;
    };
    if (setup) this.arena = new ArenaHost(this.server, setup, (view) => this.tellMatch(view));
    this.applyRules(rules);
  }

  private level(server: GameServer, saved: Map<string, Set<number>>): Level {
    const { meta, db } = this, { world } = server, dimension = world.dimension.id, main = dimension === meta.dimension;
    server.difficultyLocked = false;
    const guard = new MoveGuard(world, () => server.tickCount, (p) => this.crowd(server, p));
    guard.backs = (p) => server.mobs.backsNear(p);
    server.guard = guard;
    world.onBlockChanged((c) => guard.blockChanged(c.x, c.y, c.z));
    const chunks = new RoomChunks(world, this.workers, { dimension, seed: meta.seed, generator: meta.generator ?? 1 }, saved.get(dimension) ?? new Set(), async (cx, cz) => {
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

  static async open(id: string, rules: ServerRules, meta: WorldMeta, setup: MatchSetup | null, db: Db, workers: ChunkWorkers, host: RoomHost): Promise<Room> {
    const saved = new Map<string, Set<number>>();
    const put = (d: string, cx: number, cz: number) => { let s = saved.get(d); if (!s) saved.set(d, s = new Set()); s.add(chunkKey(cx, cz)); };
    if (!setup) {
      for (const c of await db.all<{ cx: number; cz: number }>('SELECT cx, cz FROM chunks WHERE world = ?', meta.id)) put(meta.dimension, c.cx, c.cz);
      for (const c of await db.all<{ dimension: string; cx: number; cz: number }>('SELECT dimension, cx, cz FROM dimension_chunks WHERE world = ?', meta.id)) put(c.dimension, c.cx, c.cz);
    }
    if (!meta.spawn) {
      const c = await workers.spawn({ dimension: meta.dimension, seed: meta.seed, generator: meta.generator ?? 1 });
      return new Room(id, rules, { ...meta, spawn: { x: c.x + 0.5, y: MAX_Y, z: c.z + 0.5 } }, saved, db, workers, host, setup).unsettled();
    }
    return new Room(id, rules, meta, saved, db, workers, host, setup);
  }
  /** The height of the ground where the world begins is known once it is loaded. */
  private groundKnown = true;
  private unsettled(): this { this.groundKnown = false; return this; }

  get persistent(): boolean { return !this.arena; }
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
    this.leave(id);
    const seat: Seat = { ...m, p: null, out: [], moves: new MoveEncoder(), acted: 0, told: 0, gone: false, here: false, since: Date.now() };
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
        const { x, z } = this.server.spawn, off = () => (this.groundKnown && this.persistent ? Math.floor(Math.random() * 9) - 4 : 0);
        const s = this.persistent ? this.server.findSpawnPoint(Math.floor(x) + off(), Math.floor(z) + off()) : this.server.spawn;
        if (!this.groundKnown) { this.meta.spawn = { ...s }; this.server.spawn = { ...s }; this.groundKnown = true; }
        Object.assign(at, s);
      }
      const inventory = new Inventory(), stats = new PlayerStats();
      if (saved) { inventory.load(saved.inventory); stats.load(saved.stats); }
      const mode: GameMode = saved?.set ?? this.baseMode;
      const p = createServerPlayer({
        id, name: m.account.tag, x: at.x, y: at.y, z: at.z, yaw: at.yaw, pitch: at.pitch, flying: !!saved?.flying, gameMode: mode, op: false, inventory, stats,
        send: (msg) => this.tell(seat, msg), spawnPoint: saved?.spawnPoint ?? null, shoulders: saved?.shoulders, dimension: level.server.world.dimension.id, portalWait: saved?.portalWait,
      });
      p.outfit = m.account.outfit;
      if (saved?.set) this.set.set(id, saved.set);
      seat.p = p;
      this.dimensions.join(p);
      this.away.delete(id);
      if (this.arena) { this.arena.layout(id, cleanLayout(m.layout)); this.arena.joined(p); }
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

  /** Is this the seat somebody has (and not one they had before)? */
  leave(id: string): void {
    const s = this.seats.get(id);
    if (!s) return;
    s.gone = true;
    this.seats.delete(id);
    for (const l of this.levels) l.chunks.remove(id);
    if (s.p) {
      this.countTime(s);
      this.arena?.left(id);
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
      spawnPoint: p.spawnPoint, shoulders: p.shoulders, set: this.set.get(p.id),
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
  private get baseMode(): GameMode { return this.rules.mode === 'creative' ? 'creative' : 'survival'; }

  applyRules(r: ServerRules): void {
    this.rules = r;
    for (const { server } of this.levels) {
      server.pvp = r.pvp || r.mode === 'arena';
      server.keepInventory = r.keepInventory;
    }
    if (this.arena) return;
    this.server.setDifficulty(r.difficulty);
    for (const s of this.seats.values()) if (s.p && !this.set.has(s.p.id)) this.levelOf(s.p.id).server.setGameMode(s.p, this.baseMode);
  }

  /** Give a player a mode of their own; the server's own mode takes it back. */
  setMode(id: string, mode: 'survival' | 'creative'): void {
    if (this.arena) refuse('denied', 'Arena servers have no other modes.');
    if (mode === this.baseMode) this.set.delete(id); else this.set.set(id, mode);
    const p = this.seats.get(id)?.p;
    if (p) this.levelOf(id).server.setGameMode(p, mode);
    else refuse('missing', 'That player is not here.');
  }
  /** Other clothes: everyone is told of the player anew. */
  dress(p: ServerPlayer, o: Outfit): void {
    p.outfit = o;
    for (const v of this.levelOf(p.id).server.players.values()) if (v.others.delete(p.entityId)) v.send({ t: 'playerRemove', id: p.entityId });
  }
  modeOf(id: string): GameMode | null { return this.seats.get(id)?.p?.gameMode ?? null; }

  // --- Playing ------------------------------------------------------------------

  handle(id: string, msgs: ClientMessage[]): void {
    const s = this.seats.get(id);
    if (!s?.p) return;
    s.here = true;
    for (const m of msgs) {
      const { guard } = this.levelOf(id);
      guard.actor = id;
      try {
        // (Lines they left as they saw them stay what they were.)
        if (m.t === 'signText' && s.pen) { const { lines, shown } = s.pen; m.lines = m.lines.map((l, i) => (l === shown[i] ? lines[i] : l)); s.pen = undefined; }
        this.dimensions.handle(id, m);
      } catch (e) {
        console.error(`A ${m.t} message failed:`, e);
      }
      guard.actor = null;
      if (COUNTED.has(m.t)) s.acted++;
      // A block that breaks when its time has come: until then their page must not take its own word for wrong, and put it back.
      if (m.t === 'breakBlock') { const l = s.p.late.at(-1); if (l && l.n === undefined) l.n = s.acted; }
      if (m.t === 'placeBlock') s.p.sent.invDirty = true; // the client has taken one off already, and may be wrong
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
      case 'entityRemove': for (const id of msg.ids) s.moves.forget(id); break;
      case 'playerRemove': s.moves.forget(msg.id); break;
    }
    s.out.push(s.account.filter ? this.tamed(s, msg) : msg);
  }

  /** Signs with foul words starred out, for those who have the filter on (vanilla SignText.getMessages(filtered)). */
  private tamed(s: Seat, msg: ServerMessage): ServerMessage {
    if (msg.t === 'blockData' && msg.data.kind === 'sign') {
      const side = (v: SignSide): SignSide => ({ ...v, lines: v.lines.map(clean) });
      return { ...msg, data: { ...msg.data, front: side(msg.data.front), back: side(msg.data.back) } };
    }
    if (msg.t !== 'editSign') return msg;
    s.pen = { lines: msg.lines, shown: msg.lines.map(clean) };
    return { ...msg, lines: s.pen.shown };
  }

  private flush(): void {
    for (const [id, s] of this.seats) this.flushSeat(s, this.levelOf(id).chunks.take(id));
  }
  private flushSeat(s: Seat, changed: ReturnType<RoomChunks['take']>): void {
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
    s.wire.text(JSON.stringify({ k: this.server.tickCount, m }));
  }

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
        for (const s of this.seats.values()) {
          if (!s.p) continue;
          if (!this.dimensions.travelling(s.p.id)) this.levelOf(s.p.id).chunks.move(s.p.id, s.p.x, s.p.z);
          // They see others as the last updates had them, and what they do takes as long again to get here.
          s.p.lag = Math.ceil(s.ping() / TICK_MS) + MOVE_TICKS + 2;
        }
      }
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
      const totals: Account[] = [], players: [string, string][] = [...away].map(([id, d]) => [id, JSON.stringify(d)]);
      for (const s of this.seats.values()) if (s.p) { players.push([s.p.id, JSON.stringify(this.playerData(s.p))]); this.countTime(s); totals.push(s.account); }
      const { sim } = this.server;
      Object.assign(this.meta, {
        weather: { ...sim.weather }, time: { ...sim.time }, trader: { ...this.server.mobs.traders.clock }, inhabited: Object.fromEntries(this.server.inhabited), dimensions: this.dimensions.state(),
        difficulty: this.server.difficulty, lastPlayed: now,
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
