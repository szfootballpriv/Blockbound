import type { ClientMessage } from '../game/protocol';
import { END, NETHER, OVERWORLD } from '../world/dimensions';
import { World } from '../world/World';
import { GameServer, type ServerPlayer } from './GameServer';
import type { SavedEnd } from './end';
import { PLAYER_WAIT, type SavedPortal } from './portals';

/** Whatever loads a dimension's chunks: around its players, and around these spots. */
export interface ChunkKeeper {
  /** Keep everything within `r` chunks of a spot loaded, under a name; the same name again moves it. */
  hold(name: string, x: number, z: number, r: number): void;
  letGo(name: string): void;
  /** Is everything within `r` chunks of a spot loaded? */
  around(x: number, z: number, r: number): boolean;
}

/** One dimension of a world that is open. */
export interface Realm { readonly server: GameServer; readonly chunks: ChunkKeeper }

/** Where somebody is going, and what to do when the place is there. */
export interface Journey {
  /** The dimension. */
  to: string;
  x: number; y: number; z: number;
  /** Chunks around the spot that have to be loaded before `arrive`. */
  reach: number;
  /** The place is loaded: say where exactly the player comes out. */
  arrive(there: GameServer, p: ServerPlayer): { x: number; y: number; z: number; yaw?: number };
  /** They are there. */
  after?(there: GameServer, p: ServerPlayer): void;
}

/** What is kept with the world of a dimension besides its chunks (WorldMeta.dimensions). */
export interface DimensionState { inhabited?: Record<string, number>; portals?: SavedPortal[]; end?: SavedEnd }

/** The servers of the other dimensions of a world that begins with this one: an overworld has its Nether and its End, an arena nothing. */
export function otherServers(main: GameServer, seed: number, saved: Record<string, DimensionState> = {}): GameServer[] {
  if (main.world.dimension !== OVERWORLD) return [];
  return [NETHER, END].map((d) => new GameServer(new World(d), {
    main, seed: (seed ^ (d === END ? 0x656e64 : 0x6e657468)) | 0, terrain: seed, difficulty: main.difficulty, difficultyLocked: main.difficultyLocked, hardcore: main.hardcore, inhabited: saved[d.id]?.inhabited, portals: saved[d.id]?.portals, end: saved[d.id]?.end,
  }));
}

interface Trip { p: ServerPlayer; from: Realm; to: Realm; goal: Journey; ticks: number }

/** The ground around a player is waited for this long (3 minutes) before they are put back where they came from. */
const GIVE_UP = 3 * 60 * 20;
/** Someone whose client is still loading the new place is safe for this long at most (vanilla: until it has loaded the terrain). */
const SETTLE = 60 * 20;
/** Chunks around the far end of a portal stay loaded this long after something went through (vanilla portal ticket: 300 ticks). */
const LINGER = 300;

/**
 * The dimensions of one world: a GameServer for each, with a world, chunks,
 * mobs and players of its own. They share the clock, the difficulty and the
 * players' records, and never look into each other. This runs them in step
 * and carries players across: out of one server, and into the other once
 * the ground there is loaded. A player is in one of them or on the way,
 * never in two.
 */
export class Dimensions {
  private readonly realms = new Map<string, Realm>();
  private readonly trips = new Map<string, Trip>();
  /** Spots kept loaded for a while, by name, and until which tick. */
  private readonly lingering = new Map<string, { realm: Realm; until: number; r: number }>();
  /** A player is on the way: whoever sends them chunks now sends those of the other world (after the client was told). */
  onLeave: ((p: ServerPlayer, to: Realm, x: number, z: number) => void) | null = null;

  constructor(readonly main: Realm, others: Realm[] = []) {
    for (const r of [main, ...others]) {
      this.realms.set(r.server.world.dimension.id, r);
      r.server.dimensions = this;
    }
  }

  get all(): Iterable<Realm> { return this.realms.values(); }
  get(id: string): Realm | undefined { return this.realms.get(id); }

  /** The realm a player stands in; while on the way, the one they are going to. */
  of(player: string): Realm | undefined {
    const t = this.trips.get(player);
    if (t) return t.to;
    for (const r of this.realms.values()) if (r.server.players.has(player)) return r;
    return undefined;
  }
  player(id: string): ServerPlayer | undefined {
    return this.trips.get(id)?.p ?? this.of(id)?.server.players.get(id);
  }
  travelling(id: string): boolean { return this.trips.has(id); }

  /** Everyone in every dimension, and between them. */
  *players(): Generator<ServerPlayer> {
    for (const r of this.realms.values()) yield* r.server.players.values();
    for (const t of this.trips.values()) yield t.p;
  }

  handle(player: string, msg: ClientMessage, n?: number): void {
    if (this.trips.has(player)) return; // nobody is there to do anything
    this.of(player)?.server.handle(player, msg, n);
  }

  /** Put a player into the dimension they were last in. */
  join(p: ServerPlayer): void { (this.realms.get(p.dimension) ?? this.main).server.addPlayer(p); }
  leave(player: string): void {
    const t = this.trips.get(player);
    if (t) { this.trips.delete(player); t.to.chunks.letGo(`trip:${player}`); return; }
    this.of(player)?.server.removePlayer(player);
  }

  /** Take a player out of the dimension they are in, on the way to another. */
  travel(p: ServerPlayer, goal: Journey): boolean {
    const from = this.of(p.id), to = this.realms.get(goal.to);
    if (!from || !to || this.trips.has(p.id) || !from.server.players.has(p.id)) return false;
    from.server.removePlayer(p.id);
    this.trips.set(p.id, { p, from, to, goal, ticks: 0 });
    to.chunks.hold(`trip:${p.id}`, goal.x, goal.z, goal.reach);
    p.send({ t: 'dimension', id: goal.to, x: goal.x, y: goal.y, z: goal.z });
    this.onLeave?.(p, to, goal.x, goal.z);
    return true;
  }

  /** Keep the chunks around a spot for a while: something came through there. */
  linger(realm: Realm, x: number, z: number, r = 1): void {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16), name = `portal:${cx},${cz}`, key = `${realm.server.world.dimension.id}|${name}`;
    const until = this.main.server.tickCount + LINGER, already = this.lingering.get(key);
    if (already && already.r >= r) { already.until = until; return; }
    realm.chunks.hold(name, cx * 16 + 8, cz * 16 + 8, r);
    this.lingering.set(key, { realm, until, r });
  }

  private arrive(id: string, t: Trip): void {
    this.trips.delete(id);
    const there = t.to.server, at = t.goal.arrive(there, t.p);
    this.enter(t.p, t.to, at);
    t.goal.after?.(there, t.p);
    t.to.chunks.letGo(`trip:${id}`);
    this.linger(t.to, at.x, at.z);
  }

  private enter(p: ServerPlayer, realm: Realm, at: { x: number; y: number; z: number; yaw?: number }): void {
    p.x = at.x; p.y = at.y; p.z = at.z;
    // Whatever portal they come out of leaves them alone until they have been out of it.
    p.portal.wait = PLAYER_WAIT;
    realm.server.addPlayer(p);
    realm.server.teleport(p, at.x, at.y, at.z, at.yaw);
    p.unsettled = realm.server.tickCount + SETTLE;
  }

  /** Run every dimension something goes on in for one tick. */
  tick(): void {
    const main = this.main.server;
    main.tick();
    for (const r of this.realms.values()) {
      if (r === this.main || (!r.server.players.size && !r.server.world.chunkCount)) continue;
      // They count together: what is timed by the count goes on across dimensions.
      r.server.tickCount = main.tickCount - 1;
      r.server.tick();
    }
    for (const [id, t] of [...this.trips]) {
      if (t.to.chunks.around(t.goal.x, t.goal.z, t.goal.reach)) this.arrive(id, t);
      else if (++t.ticks > GIVE_UP) {
        this.trips.delete(id);
        t.to.chunks.letGo(`trip:${id}`);
        const { x, y, z } = t.p;
        t.p.send({ t: 'dimension', id: t.from.server.world.dimension.id, x, y, z });
        this.onLeave?.(t.p, t.from, x, z);
        this.enter(t.p, t.from, { x, y, z });
        t.p.send({ t: 'message', text: 'The way to the other dimension is blocked' });
      }
    }
    for (const [k, l] of this.lingering) {
      if (l.until > main.tickCount) continue;
      this.lingering.delete(k);
      l.realm.chunks.letGo(k.slice(k.indexOf('|') + 1));
    }
  }

  /** What to keep with the world, other than chunks (of the one it begins in, the world keeps most itself). */
  state(): Record<string, DimensionState> {
    const out: Record<string, DimensionState> = {};
    for (const [id, r] of this.realms) out[id] = { ...(r !== this.main ? { inhabited: Object.fromEntries(r.server.inhabited) } : {}), portals: r.server.portals.save(), ...(r.server.end ? { end: r.server.end.save() } : {}) };
    return out;
  }

  /** Entities and block entities go into their chunks before a save. */
  prepareSave(): void { for (const r of this.realms.values()) r.server.prepareSave(); }
}
