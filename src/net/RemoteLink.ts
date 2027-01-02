import { blockAnswers, itemWorks, turnedByHand } from '../world/uses';
import type { ClientMessage, GameMode, ServerMessage, StatsSnapshot } from '../game/protocol';
import { mortal } from '../game/protocol';
import { OFFHAND_SLOT, copyStack, type InventorySnapshot } from '../inventory/Inventory';
import { getItem, itemForBlock } from '../inventory/items';
import { MOBS } from '../mobs/defs';
import * as B from '../world/blocks';
import { AIR, getBlock } from '../world/blocks';
import { Chunk } from '../world/Chunk';
import { unpackMoving } from '../world/moving';
import { CHUNK_SIZE, chunkKey } from '../world/constants';
import type { MobType } from '../mobs/defs';
import type { World } from '../world/World';
import type { WorkerPool } from '../world/WorkerPool';
import { bedPartnerStep, partnerOf } from '../world/rules';
import { blockedBy, planPlacement } from '../server/placement';
import { Bag, screenOf, type Screen } from './bag';
import type { Blow } from './blows';
import { CHUNK_HEAD } from './chunkPacket';
import type { Connection, FrameSink } from './connection';
import { Echoes } from './echoes';
import { MoveDecoder } from './moves';
import { Playback, type Nudge } from './playback';
import { Saddle } from './saddle';
import { Shadow } from './shadow';
import { Pickups } from './pickup';
import { Boarding, type ShownMob } from './boarding';
import type { ArrowTarget } from '../server/arrows';
import { COUNTED, FRAME_CHUNK, FRAME_MOVES, FRAME_STEP, MOVE_TICKS, type JoinInfo, type NetMessage, type ServerFrame } from './wire';

/** What the link has to know of the game to show the player's own doings at once. */
export interface LinkGame {
  /** The dimension the player is in (it changes with a `dimension` message). */
  readonly world: World;
  pool: WorkerPool;
  receive(m: ServerMessage): void;
  inventory(): InventorySnapshot;
  mode(): GameMode;
  /** The player's levels of experience. */
  levels?(): number;
  player(): { x: number; y: number; z: number; yaw: number; pitch: number; sneaking: boolean; prone?: boolean; gliding?: boolean };
  others(): Iterable<{ x: number; y: number; z: number; halfWidth: number; height: number }>;
  /** What striking them now would do; null when that is for the server to say. */
  blow?(id: number): Blow | null;
  nameOf?(id: number): string | undefined;
  /** How the player is. */
  stats?(): StatsSnapshot | null;
  /** Whom something that flies can strike. */
  targets?(): Iterable<ArrowTarget>;
  /** Is it raining on a spot? */
  rains?(x: number, y: number, z: number): boolean;
  /** The block they look at. */
  facing?(): { x: number; y: number; z: number } | null;
  /** A mob as it is shown. */
  mob?(id: number): ShownMob | null;
  /** How many mobs sit in a boat. */
  crew?(id: number): number;
}

interface Guess { x: number; y: number; z: number; /** What the server last said is there. */ truth: number; n: number }
/** What a player's own blow sounds and looks like. */
const OWN_BLOW: ReadonlySet<string> = new Set(['attackStrong', 'attackWeak', 'attackCrit', 'attackSweep', 'attackKnockback']);
/** Arrows never hit these. */
const SHRUGS: ReadonlySet<string> = new Set(['enderman', 'breeze']);
const at = (x: number, y: number, z: number) => `${x},${y},${z}`;

/**
 * A game whose server is elsewhere. The game talks to it as to its own
 * server. This keeps the copy of the world up to date, plays back what
 * others do, and shows the player's own digging and building without
 * waiting; the server's word replaces each guess when it arrives.
 */
export class RemoteLink implements FrameSink {
  private game: LinkGame | null = null;
  /** What came before the game was ready for it. */
  private early: (ServerFrame | Uint8Array)[] = [];
  private out: ClientMessage[] = [];
  private decoder = new MoveDecoder();
  readonly playback: Playback;
  private tickHeard = 0;
  /** Chunks being unpacked, and what changed in them meanwhile. */
  private unpacking = new Map<number, { later: number[] }>();
  private guesses = new Map<string, Guess>();
  /** Messages of the COUNTED kind: sent, and dealt with by the server. */
  private counted = 0;
  private acked = 0;
  /** The player's things: their own clicks and uses are done here at once. */
  readonly bag = new Bag({
    mode: () => this.game!.mode(), levels: () => this.game!.levels?.() ?? 0, mob: (id) => this.kinds.get(id), riding: () => this.playback.direct,
    bag: (inventory) => this.game!.receive({ t: 'inventory', inventory }),
    menu: (menu) => this.game!.receive({ t: 'menu', menu }),
    threw: (s) => this.shadow?.drop(s, this.counted),
    wore: (item) => this.wore(item),
    worked: (kind, x, y, z) => this.now({ t: 'fx', kind, x, y, z }),
  });
  /** The chest or barrel one looks into: its lid is heard to fall when the screen is closed. */
  private lid: Screen['lid'];
  /** Lids others hold open: such a one makes no sound when we look in too, nor when we have seen enough. */
  private ajar = new Set<string>();
  /** Sounds and splinters of our own doings, shown already. */
  private echoes = new Echoes();
  /** The server's rules at work here, for what the player does with the things in their hands. */
  private shadow: Shadow | null = null;
  private pickups = new Pickups({
    me: () => this.game!.player(), others: () => this.game!.others(),
    ripe: () => this.shadow!.ghosts.ripe(), took: (id) => this.shadow!.ghosts.took(id),
    put: (s, key) => this.bag.put(s, key, this.counted), landed: (key) => this.bag.landed(key), back: (key) => this.bag.back(key),
    receive: (m) => this.game!.receive(m), player: () => this.info.playerId, way: () => this.conn.ping / 50, free: (id) => this.shadow!.ghosts.free(id),
    mayNot: () => this.frozen || this.playback.direct !== null || this.game!.mode() === 'spectator' || !!this.game!.stats?.()?.dead,
  });
  /** Something is in use, since the message of this number. */
  private using = false;
  private usedSince = 0;
  /** A float of ours that was out before the shadow knew of it. */
  private line: number | null = null;
  /** How the player is by the server's word, and meals since. */
  private vital: StatsSnapshot | null = null;
  private meals: { n: number; food: number }[] = [];
  /** What blocks keep that was changed here: what the server last said of it, and the ticks since it has dealt with the change. */
  private told = new Map<string, Extract<ServerMessage, { t: 'blockData' }>>();
  private changed = new Map<string, { n: number; truth: Extract<ServerMessage, { t: 'blockData' }> | null; due: number }>();
  /** Before a round begins nobody does anything with their hands. */
  private frozen = false;
  /** In an arena only what was put there comes away. */
  private touched: { has(k: string): boolean; add(k: string): void; place?(x: number, y: number, z: number): boolean } | null = null;
  /** The minigames say it by their maps. */
  loose: { has(k: string): boolean; add(k: string): void; place?(x: number, y: number, z: number): boolean } | null = null;
  /** The mount one steers oneself, and what kind each mob is. */
  saddle: Saddle | null = null;
  private kinds = new Map<number, MobType>();
  /** Getting on and off. */
  private boarding = new Boarding({
    world: () => this.game!.world, mob: (id) => this.game!.mob?.(id) ?? null, crew: (id) => this.game!.crew?.(id) ?? 0, player: () => this.game!.player(),
    held: () => { const inv = this.game!.inventory(); return inv.slots[inv.selected]?.item ?? null; },
    able: () => !this.frozen && this.game!.mode() !== 'spectator' && !this.game!.stats?.()?.dead,
    acked: () => this.acked, ping: () => this.conn.ping,
    show: (m) => { if (m.t === 'mount') this.sat(m); this.game!.receive(m); },
  });
  /** Blows of ours; `open` until the server has said what came of them, `shown` with what was shown of them at once. */
  private blows: { id: number; x: number; z: number; until: number; open: boolean; shown: boolean; crit: boolean; push: Nudge | null }[] = [];
  /** May players hurt each other here, just now? */
  pvp: () => boolean = () => true;
  /** How far everyone plays from the server (ms, there and back), by name. */
  pings = new Map<string, number>();
  chunksReceived = 0;
  wrongGuesses = 0;
  /** Blows shown that the server refused. */
  wrongBlows = 0;

  constructor(readonly conn: Connection, clock?: () => number) { this.playback = new Playback(clock); conn.game = this; }
  info!: JoinInfo;

  start(game: LinkGame): void {
    this.game = game;
    this.playback.world = () => game.world;
    if (this.info.server.rules.mode === 'arena') this.touched = new Set(); else if (this.loose) this.touched = this.loose;
    const early = this.early;
    this.early = [];
    for (const f of early) if (f instanceof Uint8Array) this.bytes(f); else this.frame(f);
  }

  /** No more of this game: the connection may go on to another. */
  close(): void { if (this.conn.game === this) this.conn.game = null; this.game = null; this.early = []; }

  // --- From the server ----------------------------------------------------------------

  frame(f: ServerFrame): void {
    if (!this.game) { this.early.push(f); return; }
    this.tickHeard = Math.max(this.tickHeard, f.k);
    this.playback.heard(f.k);
    for (const m of f.m) this.take(m, f.k);
    this.bag.tell();
  }

  bytes(b: Uint8Array): void {
    if (!this.game) { this.early.push(b); return; }
    if (b[0] === FRAME_MOVES) {
      // The stamp is the low byte of the update's number; the ticks heard of lately tell the rest.
      const near = Math.round(this.tickHeard / MOVE_TICKS), n = near + ((b[1] - near + 128) & 255) - 128, k = n * MOVE_TICKS;
      this.tickHeard = Math.max(this.tickHeard, k);
      this.playback.heard(k);
      this.decoder.read(b.subarray(2), (kind, id, x, y, z, angles) => this.playback.sample(k, kind, id, x, y, z, angles));
    } else if (b[0] === FRAME_STEP) {
      const k = new DataView(b.buffer, b.byteOffset).getInt32(1, true);
      this.decoder.read(b.subarray(5), (_, id, x, y, z, angles) => this.playback.went(k, id, x, y, z, angles));
    } else if (b[0] === FRAME_CHUNK) this.chunk(b);
  }

  private chunk(b: Uint8Array): void {
    const { world, pool } = this.game!, v = new DataView(b.buffer, b.byteOffset), cx = v.getInt32(1, true), cz = v.getInt32(5, true), key = chunkKey(cx, cz);
    const job = { later: [] as number[] };
    this.unpacking.set(key, job);
    this.chunksReceived++;
    pool.unpack(b.slice(CHUNK_HEAD), world.dimension.hasSkyLight, () => 0).then((c) => {
      if (this.unpacking.get(key) !== job) return; // it was taken away again, or replaced
      this.unpacking.delete(key);
      if (!c || !this.game) return;
      const { later } = job;
      if (world.hasChunk(cx, cz)) world.removeChunk(cx, cz);
      world.addChunk(new Chunk(cx, cz, c.sections, c.biomes, c.light, world.dimension.hasSkyLight));
      for (let i = 0; i < later.length; i += 4) this.setTruth(later[i], later[i + 1], later[i + 2], later[i + 3]);
    }, (e) => { console.error('A chunk could not be read:', cx, cz, e); this.unpacking.delete(key); });
  }

  private setTruth(x: number, y: number, z: number, id: number): void {
    const { world } = this.game!, k = at(x, y, z), g = this.guesses.get(k);
    this.touched?.add(k);
    this.bag.seen.delete(k);
    if (g) g.truth = id; else world.setBlock(x, y, z, id);
  }

  private take(m: ServerMessage | NetMessage, k: number): void {
    const { world, receive } = this.game!;
    switch (m.t) {
      case 'blocks':
        world.light.hold(); // (many at once are lit once)
        for (let i = 0; i < m.d.length; i += 4) {
          const [x, y, z, id] = [m.d[i], m.d[i + 1], m.d[i + 2], m.d[i + 3]], job = this.unpacking.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
          if (job) job.later.push(x, y, z, id); else this.setTruth(x, y, z, id);
        }
        world.light.release();
        return;
      case 'unload':
        for (let i = 0; i < m.d.length; i += 2) { this.unpacking.delete(chunkKey(m.d[i], m.d[i + 1])); world.removeChunk(m.d[i], m.d[i + 1]); }
        return;
      case 'moving': {
        // (Only what the world has a place for: a chunk may still be on its way.)
        const group = world.moving.newGroup();
        for (let i = 0; i < m.d.length; i += 5) { const e = unpackMoving(m.d, i, group); if (e && world.getBlock(e.x, e.y, e.z) === B.MOVING) world.moving.add(e); }
        return;
      }
      case 'ack': this.settle(m.n); return;
      case 'dimension':
        // All that was said of the world so far was said of another.
        this.unpacking.clear();
        this.guesses.clear();
        this.echoes.clear();
        this.ajar.clear();
        this.blows = [];
        this.playback.clear();
        this.bag.leave();
        this.pickups.clear();
        this.shadow?.clear();
        this.shadow = null;
        this.using = false;
        this.line = null;
        this.changed.clear();
        this.told.clear();
        this.saddle = null;
        this.boarding.clear();
        this.kinds.clear();
        this.decoder = new MoveDecoder();
        break;
      case 'entityAdd': {
        const e = m.entity;
        this.playback.add(e.id, 'entity', k, [e.x, e.y, e.z]);
        if (this.shadow?.ghosts.meet(e, m.own) || this.shadow?.ghosts.again(e) || !this.pickups.seen(e)) return;
        if (e.kind === 'bobber' && e.owner === this.info.playerId) this.line = e.id;
        break;
      }
      case 'mobAdd': this.shadow?.ghosts.meetMob(m.mob, m.own); this.kinds.set(m.mob.id, m.mob.mob); this.playback.add(m.mob.id, 'mob', k, [m.mob.x, m.mob.y, m.mob.z, m.mob.yaw, m.mob.headYaw, m.mob.pitch]); break;
      case 'playerStep': { const [id, x, y, z, ...angles] = m.data; this.playback.went(m.k, id, x, y, z, angles); return; }
      case 'playerAdd': if (m.player.k !== undefined) { const { id, x, y, z, yaw, pitch } = m.player; this.playback.meet(id, m.player.k, [x, y, z, yaw, pitch]); } else this.playback.add(m.player.id, 'player', k, [m.player.x, m.player.y, m.player.z, m.player.yaw, m.player.pitch]); break;
      case 'entityRemove': {
        for (const id of m.ids) { this.forget(id); this.pickups.gone(id); }
        const ids = this.shadow?.ghosts.gone(m.ids) ?? m.ids;
        if (ids.length) receive({ t: 'entityRemove', ids });
        return;
      }
      case 'itemPickup': { const id = this.shadow?.ghosts.name(m.id) ?? m.id; if (!this.pickups.picked(m, id)) receive({ ...m, id }); return; }
      case 'stats': this.vital = m.stats; if (m.n !== undefined) { const { n } = m; this.meals = this.meals.filter((e) => e.n > n); } this.feel(); return;
      case 'useFinished':
        // (Of something they let go of long ago, or have finished here already.)
        if (!this.using || (m.n ?? this.acked) < this.usedSince) return;
        this.using = false;
        this.shadow?.letGo();
        break;
      case 'cooldown':
        this.shadow?.rest(m.item, m.ticks);
        if (this.echoes.is(`cooldown:${m.item}`, 0, 0, 0)) return;
        break;
      case 'editSign': if (this.echoes.is('editSign', m.x, m.y, m.z)) return; break;
      case 'blockData': {
        const c = this.changed.get(at(m.x, m.y, m.z));
        this.told.set(at(m.x, m.y, m.z), m);
        if (c && c.n > this.acked) { c.truth = m; return; }
        this.changed.delete(at(m.x, m.y, m.z));
        this.shadow?.learn(m);
        break;
      }
      case 'playerRemove': this.forget(m.id); break;
      case 'mount': if (this.boarding.mount(m)) return; this.sat(m); break;
      case 'teleport': if (this.boarding.teleport(m)) return; break;
      case 'rode': if (this.saddle?.id === m.id) this.saddle.truth(m.n, m.s); return;
      case 'peeked': { const s = screenOf(this.game!.world, m.x, m.y, m.z); if (s?.menu.kind === m.menu.kind && s.menu.slots.length === m.menu.slots.length) this.bag.peeked(s.at, { ...s.menu, ...m.menu, ...(s.menu.title === undefined ? {} : { title: s.menu.title }) }); return; }
      case 'inventory': this.bag.truth(m.inventory, m.n ?? this.acked); return;
      case 'menu': this.bag.menuTruth(m.menu, m.n ?? this.acked); return;
      case 'hold': this.frozen = m.on; break;
      case 'blockBreakFx': if (this.echoes.is('break', m.x, m.y, m.z)) return; break;
      case 'sound': {
        if (this.echoes.is(m.name, m.x, m.y, m.z)) return;
        const way = /^block\.(?:chest|barrel|shulker_box)\.(open|close)$/.exec(m.name)?.[1];
        if (way === 'open') this.ajar.add(at(m.x, m.y, m.z)); else if (way) this.ajar.delete(at(m.x, m.y, m.z));
        break;
      }
      case 'lid': if (m.shared) this.ajar.add(at(m.x, m.y, m.z)); else this.ajar.delete(at(m.x, m.y, m.z)); return;
      case 'mobEvent': case 'playerEvent': {
        if (m.event === 'crit') { const b = this.pending().find((b) => b.id === m.id && b.crit); if (b) { b.crit = false; return; } }
        if (m.event === 'hurt') { const b = this.pending().find((b) => b.id === m.id && b.open); if (b) { b.open = false; if (b.shown) return; } }
        break;
      }
      // One's own charge of wind: felt when it burst here.
      case 'knockback': if (m.own) { const now = this.ticks; this.flung = this.flung.filter((t) => t > now); if (this.flung.shift() !== undefined) return; } break;
      case 'actionRejected': if (m.action === 'attack') this.missed(this.pending().find((b) => b.open && !Number.isNaN(b.x))); break;
      case 'fx':
        // (What a blow sounds like comes from exactly where it was struck.)
        if (OWN_BLOW.has(m.kind) && this.pending().some((b) => b.shown && Math.hypot(m.x - b.x, m.z - b.z) < (m.kind === 'attackSweep' ? 1.01 : 0.01))) return;
        if (m.kind === 'attackNoDamage') this.missed(this.pending().find((b) => b.open && Math.hypot(m.x - b.x, m.z - b.z) < 0.01));
        if (this.echoes.is(`fx:${m.kind}`, m.x, m.y, m.z)) return;
        break;
    }
    receive(m as ServerMessage);
  }

  private forget(id: number): void { if (id === this.line) this.line = null; this.kinds.delete(id); this.playback.remove(id); this.decoder.forget(id); }

  /** The server has dealt with our first `n`: what it said by now is what became of them. */
  private settle(n: number): void {
    this.acked = n;
    const { world } = this.game!;
    for (const [k, g] of this.guesses) {
      if (g.n > n) continue;
      this.guesses.delete(k);
      if (world.getBlock(g.x, g.y, g.z) !== g.truth) { this.wrongGuesses++; world.setBlock(g.x, g.y, g.z, g.truth); }
    }
    this.bag.done(n);
    this.echoes.done(n);
    if (this.meals.length && this.meals[0].n <= n) { this.meals = this.meals.filter((e) => e.n > n); this.feel(); }
  }

  /** How the player is, with what they have eaten since the server last said so. */
  private feel(): void {
    if (this.vital) this.game!.receive({ t: 'stats', stats: this.meals.length ? { ...this.vital, food: Math.min(20, this.meals.reduce((a, e) => a + e.food, this.vital.food)) } : this.vital });
  }

  private makeShadow(): Shadow {
    const link = this, g = this.game!;
    const s = new Shadow({
      get world() { return g.world; }, me: this.info.playerId ?? 'me', get touched() { return link.touched; },
      mode: () => g.mode(), player: () => g.player(), inventory: () => g.inventory(), stats: () => g.stats?.() ?? null, bodies: () => g.targets?.() ?? [], struck: (t) => this.struck(t), rains: (x, y, z) => g.rains?.(x, y, z) ?? false, riding: () => this.playback.direct,
      way: () => this.conn.ping / 50, acked: () => this.acked, send: (m) => this.send(m), receive: (m) => g.receive(m), named: (here, s) => this.pickups.named(here, s),
      guess: (x, y, z, id) => this.guess(x, y, z, id), change: (all, n) => this.bag.change(all, n), show: (m, n) => this.show(m, n),
    });
    for (const m of this.told.values()) s.learn(m);
    return s;
  }

  /** Until when (ticks) the server's word of each push by one's own wind is still to be waited for. */
  private flung: number[] = [];

  /** What the shadow of the server says is shown; the server's own word of it is not another one. */
  private show(m: ServerMessage, n?: number): void {
    switch (m.t) {
      case 'fx': case 'sound': {
        const what = m.t === 'fx' ? `fx:${m.kind}` : m.name;
        if (n === undefined) this.echoes.await(what, m.x, m.y, m.z, this.conn.ping + 1000, 3); else this.echoes.expect(what, m.x, m.y, m.z, n, 3);
        break;
      }
      case 'blockBreakFx': this.echoes.expect('break', m.x, m.y, m.z, n ?? this.counted); break;
      case 'cooldown': if (m.ticks > 0) this.echoes.expect(`cooldown:${m.item}`, 0, 0, 0, n ?? this.counted); break;
      case 'editSign': this.echoes.expect('editSign', m.x, m.y, m.z, n ?? this.counted); break;
      case 'useFinished': if (!this.using) return; this.using = false; break;
      case 'knockback': this.flung.push(this.ticks + Math.ceil(this.conn.ping / 50) + 30); break;
      case 'blockData': { const k = at(m.x, m.y, m.z), c = this.changed.get(k); this.changed.set(k, { n: n ?? this.counted, truth: c?.truth ?? this.told.get(k) ?? null, due: 0 }); break; }
    }
    this.game!.receive(m);
  }

  /** Someone who looks at a chest will perhaps open it: what is in it had better be here by then. */
  private glance(): void {
    const t = this.game!.facing?.() ?? null, k = t && at(t.x, t.y, t.z);
    if (!t || !k || k !== this.faced?.k) { this.faced = t && k ? { k, ticks: 0 } : null; return; }
    if (++this.faced.ticks % 60 !== 2 || this.game!.mode() === 'spectator') return; // (and every three seconds from then on)
    const s = screenOf(this.game!.world, t.x, t.y, t.z);
    if (s && (s.menu.kind === 'chest' || s.menu.kind === 'crafter' || s.menu.kind === 'beacon' || s.menu.kind === 'furnace' || s.menu.kind === 'brewing')) this.out.push({ t: 'peek', x: t.x, y: t.y, z: t.z });
  }
  private faced: { k: string; ticks: number } | null = null;

  /** They sit somewhere, or no longer. */
  private sat(m: Extract<ServerMessage, { t: 'mount' }>): void {
    this.playback.direct = m.id;
    const kind = m.id !== null && m.seat === 0 ? this.kinds.get(m.id) : undefined;
    // (Whoever sat behind and moves up has sent nothing that counts yet.)
    this.saddle = kind && MOBS[kind].mount ? new Saddle(m.id!, kind, () => this.game!.world) : null;
  }

  /** What blocks keep that was changed here and by the server's word never was. */
  private undo(): void {
    for (const [k, c] of this.changed) {
      if (c.n > this.acked || ++c.due < 20) continue;
      this.changed.delete(k);
      if (c.truth) { this.shadow?.learn(c.truth); this.game!.receive(c.truth); }
    }
  }

  /** Something of one's own is heard and seen at once; the server's word of it, from `r` blocks off at most, is not another one. */
  private now(m: Extract<ServerMessage, { t: 'fx' | 'sound' }>, r = 0.01): void {
    this.game!.receive(m);
    this.echoes.expect(m.t === 'fx' ? `fx:${m.kind}` : m.name, m.x, m.y, m.z, this.counted, r);
  }

  private pending(): typeof this.blows {
    const now = performance.now();
    while (this.blows.length && this.blows[0].until < now) this.blows.shift();
    return this.blows;
  }

  /** Nothing came of a blow. */
  private missed(b: (typeof this.blows)[number] | undefined): void {
    if (!b) return;
    b.open = false;
    if (b.shown) { this.wrongBlows++; this.playback.unnudge(b.push); }
  }

  /** The flash, the sound and the push of a blow, at once: from here to the server and back it would be long over. */
  private guessBlow(id: number): void {
    const g = this.game!, p = g.player(), { ping } = this.conn, now = { id, x: p.x, z: p.z, until: performance.now() + ping + 700, open: true, shown: false, crit: false, push: null as Nudge | null };
    this.pending().push(now);
    const b = g.blow?.(id);
    if (!b || (!b.mob && !this.pvp())) return;
    now.shown = true;
    now.crit = b.crit;
    g.receive(b.mob ? { t: 'mobEvent', id, event: 'hurt' } : { t: 'playerEvent', id, event: 'hurt' });
    if (b.crit) g.receive(b.mob ? { t: 'mobEvent', id, event: 'crit' } : { t: 'playerEvent', id, event: 'crit' });
    for (const f of b.fx) g.receive({ t: 'fx', ...f });
    // To the server and back, a tick or two on either side, and the while others are shown late; players first hear of it themselves.
    now.push = this.playback.nudge(id, b.path, (ping + (b.mob ? 0 : this.pings.get(g.nameOf?.(id) ?? '') ?? 0)) / 50 + this.playback.delayOf(id) / this.playback.pace + (b.mob ? 0.5 : this.playback.has(id) ? 0.75 : 1.5), b.who);
  }

  /** An arrow of ours went into somebody: they flinch at once, as far as one can tell. */
  private struck(t: ArrowTarget): void {
    const id = t.id as number, kind = this.kinds.get(id);
    // (Not behind a shield, nor while they are still red from the last one.)
    if (!this.game!.blow?.(id) || (t.kind === 'player' ? !this.pvp() : !kind || SHRUGS.has(kind) || MOBS[kind].craft || kind.endsWith('minecart'))) return;
    if (this.pending().some((b) => b.id === id && b.open)) return;
    this.blows.push({ id, x: NaN, z: NaN, until: performance.now() + this.conn.ping + 700, open: true, shown: true, crit: false, push: null });
    this.game!.receive({ t: t.kind === 'player' ? 'playerEvent' : 'mobEvent', id, event: 'hurt' });
  }

  private ticks = 0;
  /** What they have before them, told with each move: a shot counts where it was seen to strike. */
  private sight(m: { x: number; y: number; z: number; yaw: number; pitch: number } | null): { seen?: number; who?: [number, number] } {
    const at = this.playback.showing, g = this.game;
    let who: [number, number] | undefined, best = 0.8;
    if (m && g) for (const o of g.targets?.() ?? []) {
      const id = o.id as number, k = o.kind === 'player' ? this.playback.showingOf(id) : null;
      if (k === null) continue;
      const dx = o.x - m.x, dy = o.y - m.y, dz = o.z - m.z, c = Math.cos(m.pitch), near = (-Math.sin(m.yaw) * c * dx + Math.sin(m.pitch) * dy - Math.cos(m.yaw) * c * dz) / (Math.hypot(dx, dy, dz) || 1);
      if (near > best) { best = near; who = [id, Math.max(0, Math.round(k))]; }
    }
    return { ...(at === null ? {} : { seen: Math.round(at) }), ...(who ? { who } : {}) };
  }

  // --- To the server --------------------------------------------------------------------

  send(m: ClientMessage): void {
    if (m.t === 'ride' && m.sneak && this.game) m = this.boarding.off(m);
    else if (m.t === 'ride' && this.saddle) m = this.saddle.send(m);
    // (So the server knows whom they aim at, and where.)
    if (m.t === 'move' || m.t === 'ride') m = { ...m, k: this.ticks, ...this.sight(m.t === 'move' ? m : null) };
    // (What is shown and not yet there on the server has no name for it: that is asked when it has.)
    if ((m.t === 'interact' || m.t === 'attack') && this.shadow?.ghosts.ask(m)) return;
    if (m.t === 'stopUse' && this.shadow && m.ticks === undefined && this.shadow.held !== undefined) m = { t: 'stopUse', ticks: this.shadow.held };
    this.out.push(m);
    if (m.t === 'attack' && this.game) this.guessBlow(m.id);
    if (!COUNTED.has(m.t)) return;
    this.counted++;
    if (!this.game) return;
    if (m.t === 'interact' && this.boarding.click(m.id, this.counted)) this.using = false;
    if (m.t === 'startUse') { this.using = true; this.usedSince = this.counted; }
    if (m.t === 'breakBlock') this.guessBreak(m.x, m.y, m.z);
    else if (m.t === 'placeBlock') this.guessPlace(m);
    else if (m.t === 'pickBlock') { const item = itemForBlock(this.game.world.getBlock(m.x, m.y, m.z)); if (item) this.bag.pick(item.id, this.counted); }
    else if (m.t === 'useItem' || m.t === 'startUse' || m.t === 'stopUse' || m.t === 'extinguish') this.work(m);
    else if (m.t !== 'drop' || !this.frozen) this.bag.play(m, this.counted);
    if (m.t === 'stopUse') this.using = false;
    if (m.t === 'closeInventory') this.dropLid();
    this.bag.tell();
  }

  /** The things in hand at work: by the server's rules, but here and now. */
  private work(m: ClientMessage): void {
    const s = this.shadow, g = this.game!;
    if (!s || (this.frozen && m.t !== 'stopUse')) return;
    if (m.t === 'useItem' && this.line !== null) { const inv = g.inventory(); if (((m.hand === 'off' ? inv.offhand : inv.slots[inv.selected])?.item) === 'blockbound:fishing_rod') return; }
    const food = this.vital && g.stats?.()?.food;
    s.run(m, this.counted);
    if (m.t === 'stopUse' && typeof food === 'number' && s.p.stats.food > food) { this.meals.push({ n: this.counted, food: s.p.stats.food - food }); this.feel(); }
  }

  /** A chest opens under one's own hands. */
  private open(s: Screen): void {
    this.dropLid();
    this.lid = s.lid;
    this.creak('open');
    this.bag.look(s, this.counted);
  }
  private dropLid(): void { this.creak('close'); this.lid = undefined; }
  private creak(way: 'open' | 'close'): void {
    if (!this.lid) return;
    const { kind, x, y, z } = this.lid;
    if (!this.ajar.has(at(x, y, z))) this.now({ t: 'sound', name: `block.${kind}.${way}`, x, y, z, volume: 0.5, pitch: 0.9 + Math.random() * 0.1 });
  }
  /** A piece of armor goes on. */
  private wore(item: string): void {
    const id = getItem(item)?.armor?.material, p = this.game!.player();
    if (id) this.now({ t: 'fx', kind: 'equip', x: p.x, y: p.y + 1, z: p.z, id }, 3);
  }

  /** What was done since the last call goes out as one. */
  flush(): void {
    if (!this.out.length) return;
    this.conn.play(this.out);
    this.out = [];
  }

  private guess(x: number, y: number, z: number, id: number): void {
    const { world } = this.game!, k = at(x, y, z), g = this.guesses.get(k);
    if (g) g.n = this.counted; else this.guesses.set(k, { x, y, z, truth: world.getBlock(x, y, z), n: this.counted });
    world.setBlock(x, y, z, id);
  }

  private guessBreak(x: number, y: number, z: number): void {
    const { world, receive } = this.game!, id = world.getBlock(x, y, z), def = getBlock(id);
    // What does not simply go (eggs one by one, ice that melts), and what an arena keeps, is for the server to say.
    if (this.frozen || id === AIR || B.EGG_STATE[id] || id === B.ICE || B.FROSTED_ICE.includes(id) || (this.touched && !this.touched.has(at(x, y, z)))) return;
    const inHand = getItem(this.game!.inventory().slots[this.game!.inventory().selected]?.item ?? '');
    if (inHand?.use === 'debug' || (this.game!.mode() === 'creative' && (inHand?.tool?.kind === 'sword' || inHand?.tool?.kind === 'trident'))) return;
    const door = B.DOOR_STATE[id];
    // (What it gives is that of its lower half.)
    const low = (door?.half === 'upper' && B.DOOR_STATE[world.getBlock(x, y - 1, z)]) || (def.survive === 'double_upper' && world.getBlock(x, y - 1, z) === partnerOf(id));
    const loot = low ? world.getBlock(x, y - 1, z) : id;
    if (door) { const oy = door.half === 'upper' ? y - 1 : y + 1; if (B.DOOR_STATE[world.getBlock(x, oy, z)]) this.guess(x, oy, z, AIR); }
    if (def.survive === 'double_upper' || def.survive === 'double_lower') { const oy = def.survive === 'double_upper' ? y - 1 : y + 1; if (world.getBlock(x, oy, z) === partnerOf(id)) this.guess(x, oy, z, B.remnant(partnerOf(id))); }
    if (def.survive === 'bed') { const [dx, dz] = bedPartnerStep(id); if (world.getBlock(x + dx, y, z + dz) === partnerOf(id)) this.guess(x + dx, y, z + dz, AIR); }
    this.guess(x, y, z, B.remnant(id));
    receive({ t: 'blockBreakFx', x, y, z, id: def.name });
    this.echoes.expect('break', x, y, z, this.counted);
    this.shadow?.loot(loot, x, low ? y - 1 : y, z, this.counted);
  }

  /** A click that opens a door or throws a lever is seen and heard at once; what comes of it further on is the server's. */
  private guessTurn(m: Extract<ClientMessage, { t: 'placeBlock' }>, held: string | null): boolean {
    const { world, mode } = this.game!, id = world.getBlock(m.x, m.y, m.z);
    if (mode() === 'spectator' || (B.RS_STATE[id]?.kind === 'note' && m.face === 2 && /_(skull|head)$/.test(held ?? ''))) return false;
    const t = turnedByHand(world, m.x, m.y, m.z);
    if (!t) return false;
    if (this.touched) return true; // (An arena says itself what may be moved in it.)
    for (const [x, y, z, next] of t.cells) this.guess(x, y, z, next);
    if (t.fx) this.now({ t: 'fx', kind: t.fx, x: m.x + 0.5, y: m.y + 0.5, z: m.z + 0.5, id: t.name }, 1);
    return true;
  }

  private guessPlace(m: Extract<ClientMessage, { t: 'placeBlock' }>): void {
    const g = this.game!, { world } = g, inv = g.inventory(), off = m.hand === 'off', stack = off ? inv.offhand : inv.slots[inv.selected], item = stack ? getItem(stack.item) : undefined, p = g.player();
    if (this.frozen) return;
    if (!(p.sneaking && (inv.slots[inv.selected] || inv.offhand))) {
      if (this.guessTurn(m, stack?.item ?? null)) return;
      const screen = g.mode() === 'spectator' ? null : screenOf(world, m.x, m.y, m.z);
      if (screen) { this.open(screen); return; }
    }
    if (g.mode() === 'adventure' || !stack || !item || item.block === null || item.use === 'ignite' || item.use === 'fertilize' || item.use === 'till' || item.use === 'spawn') { this.shadow?.run(m, this.counted); return; }
    const clicked = world.getBlock(m.x, m.y, m.z), d = getBlock(clicked);
    // A click on these may do something else than build.
    if (itemWorks(clicked, stack.item) || (!p.sneaking && blockAnswers(clicked, stack.item, m.face))) { this.shadow?.run(m, this.counted); return; }
    if (!p.sneaking && (d.menu || d.bedPart || B.IS_FENCE[clicked] || B.HIVE_STATE[clicked] || B.BERRY_AGE[clicked] > 1 || B.COMPOST_LEVEL[clicked] >= 0 || B.CAULDRON_LEVEL[clicked] >= 0 || B.IS_CAULDRON[clicked] || B.ANCHOR_CHARGE[clicked] >= 0)) { this.shadow?.run(m, this.counted); return; }
    const pl = planPlacement(world, p, item.block, m.x, m.y, m.z, m.face, () => true, undefined, m.height);
    if (!pl || typeof pl === 'string') return;
    if ('door' in pl || B.EGG_STATE[pl.def.id]) { this.shadow?.run(m, this.counted); return; }
    if (blockedBy(pl, p)) return;
    for (const o of g.others()) if (blockedBy(pl, { x: o.x, y: o.y, z: o.z, sneaking: false }) && o.height > 1.4) return;
    const { x, y, z } = pl;
    this.guess(x, y, z, pl.def.id);
    if (pl.upper >= 0) this.guess(x, y + 1, z, pl.upper);
    if (pl.joins) this.guess(pl.joins[0], y, pl.joins[1], pl.joins[2]);
    if (pl.bedHead) this.guess(pl.bedHead[0], pl.bedHead[1], pl.bedHead[2], pl.bedHead[3]);
    this.touched?.add(at(x, y, z));
    this.now({ t: 'fx', kind: 'place', x: x + 0.5, y: y + 0.5, z: z + 0.5, id: pl.def.name });
    if (mortal(g.mode())) this.bag.change([{ slot: off ? OFFHAND_SLOT : inv.selected, was: copyStack(stack), now: stack.count > 1 ? copyStack(stack, stack.count - 1) : null }], this.counted);
  }

  /** Once a tick of the game: where everyone else is now. */
  tick(): void {
    const g = this.game;
    if (!g) return;
    this.ticks++;
    const s = this.shadow ??= this.makeShadow(), m = this.playback.tick(), entity = s.ghosts.moves(m.entity);
    if (entity.length) { this.pickups.moves(entity); g.receive({ t: 'entityMoves', data: entity }); }
    const use = s.tick();
    // (A meal is over when it is over here: the server hears how long it took.)
    if (use === 'eaten') this.send({ t: 'stopUse' });
    else if (use === 'lost' && this.using) { this.using = false; g.receive({ t: 'useFinished', done: false }); }
    if (this.changed.size) this.undo();
    this.boarding.tick();
    this.glance();
    this.pickups.tick();
    this.bag.tell();
    const ours = this.saddle?.shown();
    if (ours) {
      const id = this.saddle!.id, at = [id, ours.x, ours.y, ours.z, ours.yaw, ours.headYaw, ours.pitch];
      let i = 0;
      while (i < m.mob.length && m.mob[i] !== id) i += 7;
      m.mob.splice(i, 7, ...at);
    }
    if (m.mob.length) g.receive({ t: 'mobMoves', data: m.mob });
    if (m.player.length) g.receive({ t: 'playerMoves', data: m.player });
  }

  /** Seconds since anything was heard. */
  get silence(): number { return (performance.now() - this.conn.heard) / 1000; }
  get pendingChunks(): number { return this.unpacking.size; }
}
