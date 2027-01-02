// (First: the files about mobs need each other in the order the server loads them.)
import { GameServer, createServerPlayer, type ServerPlayer } from '../server/GameServer';
import type { ClientMessage, GameMode, ServerMessage, StatsSnapshot } from '../game/protocol';
import { mortal } from '../game/protocol';
import { Inventory, type InventorySnapshot, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { enchantLevel } from '../inventory/enchantments';
import { lootFor } from '../interaction/breaking';
import type { ArrowTarget } from '../server/arrows';
import { EAT_TICKS } from '../server/PlayerStats';
import * as B from '../world/blocks';
import { MAX_Y } from '../world/constants';
import type { Chunk } from '../world/Chunk';
import { World } from '../world/World';
import { Random } from '../world/gen/random';
import { changesBetween, type SlotChange } from './bag';
import { Ghosts, type GhostHost } from './ghosts';

export interface ShadowHost extends Omit<GhostHost, 'receive'> {
  readonly world: World;
  /** The player's id on the server. */
  readonly me: string;
  mode(): GameMode;
  player(): { x: number; y: number; z: number; yaw: number; pitch: number; sneaking: boolean; prone?: boolean; gliding?: boolean };
  inventory(): InventorySnapshot;
  stats(): StatsSnapshot | null;
  /** Whom something that flies can strike. */
  bodies(): Iterable<ArrowTarget>;
  /** An arrow went into this one. */
  struck(t: ArrowTarget): void;
  riding(): number | null;
  /** Is it raining on this spot? */
  rains(x: number, y: number, z: number): boolean;
  /** In an arena: what may be taken away there. */
  readonly touched: { has(k: string): boolean; place?(x: number, y: number, z: number): boolean } | null;
  /** This block is so from now on. */
  guess(x: number, y: number, z: number, id: number): void;
  /** Something heard or seen of message `n`, or (without it) of what flies by itself; the server will say it too. */
  show(m: ServerMessage, n?: number): void;
  /** To the game, and no more of it. */
  receive(m: ServerMessage): void;
  /** These slots changed. */
  change(all: SlotChange[], n: number): void;
}

/** Dice that know whether they were rolled: what comes after that the server alone can say. */
class Dice extends Random {
  rolls = 0;
  override nextUint(): number { this.rolls++; return super.nextUint(); }
}

/** The page's world as the server's rules see it: they read it as it is, and what they change in it is a guess. */
class Mirror extends World {
  put: ((x: number, y: number, z: number, id: number) => void) | null = null;
  constructor(private real: () => World) { super(real().dimension, real().seaLevel); }
  override getChunk(cx: number, cz: number): Chunk | undefined { return this.real().getChunk(cx, cz); }
  override hasChunk(cx: number, cz: number): boolean { return this.real().hasChunk(cx, cz); }
  override get chunkCount(): number { return this.real().chunkCount; }
  override allChunks(): IterableIterator<Chunk> { return this.real().allChunks(); }
  override getBlock(x: number, y: number, z: number): number { return this.real().getBlock(x, y, z); }
  override getBlockOr(x: number, y: number, z: number, fallback: number): number { return this.real().getBlockOr(x, y, z, fallback); }
  override isLoadedAt(x: number, z: number): boolean { return this.real().isLoadedAt(x, z); }
  override settled(x: number, z: number, r: number): boolean { return this.real().settled(x, z, r); }
  override getSkyLight(x: number, y: number, z: number): number { return this.real().getSkyLight(x, y, z); }
  override getBlockLight(x: number, y: number, z: number): number { return this.real().getBlockLight(x, y, z); }
  override getHeight(x: number, z: number): number { return this.real().getHeight(x, z); }
  override setBlock(x: number, y: number, z: number, id: number): boolean {
    const w = this.real();
    if (y < this.minY || y >= MAX_Y || !w.isLoadedAt(x, z)) return false;
    if (w.getBlock(x, y, z) !== id) this.put?.(x, y, z, id);
    return true;
  }
}

/** What is heard or seen in any case, however the dice fall: they only decided how far something scatters. */
const SURE: ReadonlySet<string> = new Set(['bonemeal', 'eggThrow', 'bowShoot', 'crossbowShoot', 'cast', 'reel', 'entity.vehicle.place', 'entity.wind_charge.throw', 'item.trident.throw', 'item.trident.riptide_1', 'item.trident.riptide_2', 'item.trident.riptide_3', 'item.bundle.drop_contents', 'item.spyglass.use', 'item.spyglass.stop_using']);
/** What there is to hear and see of things in flight and of a bow being drawn, message or not. */
const FLYING: ReadonlySet<string> = new Set(['bobberSplash', 'crossbowLoad', 'arrowHit', 'item.crossbow.hit', 'item.crossbow.quick_charge', 'thrownBreak', 'blink', 'splash', 'gust', 'entity.wind_charge.wind_burst', 'item.trident.hit', 'item.trident.hit_ground']);
const SPAWNS = /(_spawn_egg|:lead)$/;
/** Ids no server ever gets to. */
const FAR_IDS = 2 ** 30;

/**
 * The server's own rules, run on the page for the player's own doings: what
 * using a bucket, a bow or a hoe does is seen in the same moment, and not
 * only when the server's word of it has come all the way back. This is a
 * game server with one player and a world that is the page's. All it says
 * are guesses: each is known by the message it came of, and is undone when
 * the server has dealt with that and says otherwise. What depends on dice,
 * and what only the server knows of, is left to it.
 */
export class Shadow {
  readonly server: GameServer;
  readonly ghosts: Ghosts;
  readonly p: ServerPlayer;
  private dice = new Dice(1);
  private mirror: Mirror;
  /** The message being done; null: something flies on by itself. */
  private n: number | null = null;
  private known: InventorySnapshot | null = null;
  /** What blocks keep, changed by the message being done. */
  private filled = new Set<string>();

  constructor(private host: ShadowHost) {
    const { dice } = this, at = host.player();
    this.mirror = new Mirror(() => host.world);
    const s = this.server = new GameServer(this.mirror, { seed: 1, spawn: { x: at.x, y: at.y, z: at.z } }), es = s.entities;
    (s as unknown as { rng: Random }).rng = dice;
    es.ids.next = FAR_IDS;
    s.sim.isRainingAt = (x, y, z) => host.rains(x, y, z);
    es.fallHost = null;
    es.dropXp = () => undefined;
    es.merging = false;
    s.mobs.spawning = false;
    // How a tool wears is a matter of luck; that it does is told soon enough.
    s.damageItemIn = () => undefined;
    // Dice that only say how far something pops or scatters say nothing about whether it does.
    const quietly = <A extends unknown[], R>(f: (...a: A) => R) => (...a: A): R => { const was = dice.rolls, out = f(...a); dice.rolls = was; return out; };
    const pop = quietly(es.popResource.bind(es));
    es.spawnItem = quietly(es.spawnItem.bind(es));
    es.popResource = (...a) => { if (!dice.rolls) pop(...a); };
    s.throwItem = quietly(s.throwItem.bind(s));
    s.blockEntities.touched = (x, y, z) => { this.filled.add(`${x},${y},${z}`); };
    es.arrowHost = {
      rand: s.rand, targets: () => host.bodies(), rainingAt: () => false,
      // Whether it hurts them is for the server to say; it is no longer to be seen.
      hit: (a, t) => { host.struck(t); if (a.trident) { this.say({ t: 'sound', name: 'item.trident.hit', x: a.x, y: a.y, z: a.z }); return false; } this.say(a.crossbow ? { t: 'sound', name: 'item.crossbow.hit', x: a.x, y: a.y, z: a.z, pitch: 1.2 } : { t: 'fx', kind: 'arrowHit', x: a.x, y: a.y, z: a.z }); return true; },
      landed: (a) => { this.say(a.trident ? { t: 'sound', name: 'item.trident.hit_ground', x: a.x, y: a.y, z: a.z } : a.crossbow ? { t: 'sound', name: 'item.crossbow.hit', x: a.x, y: a.y, z: a.z, pitch: 1.2 } : { t: 'fx', kind: 'arrowHit', x: a.x, y: a.y, z: a.z }); },
    };
    es.thrownHost = {
      targets: () => host.bodies(), hitEntity: () => undefined,
      broke: (t) => {
        const { x, y, z, item } = t, def = getItem(item);
        // What it does to doors and to others is for the server to say; that it lifts one off the ground cannot wait.
        if (t.fireball === 'wind') { s.windBursts(t); return; }
        if (def?.potion || item === 'blockbound:experience_bottle') this.say({ t: 'fx', kind: 'splash', x, y, z, id: def?.potion ?? 'water' });
        else this.say({ t: 'fx', kind: 'thrownBreak', x, y, z, id: item });
        if (item === 'blockbound:ender_pearl') this.say({ t: 'fx', kind: 'blink', x, y, z });
      },
    };
    if (host.touched) s.rules = { hurts: () => true, keepInventory: false, mayRespawn: true, died: () => undefined, frozen: false, mayPlace: (x, y, z) => host.touched?.place?.(x, y, z) ?? true, mayBreak: (x, y, z) => !!host.touched?.has(`${x},${y},${z}`) };
    this.p = createServerPlayer({ id: host.me, ...at, gameMode: host.mode(), dimension: host.world.dimension.id, send: (m) => this.say(m) });
    s.players.set(host.me, this.p);
    this.ghosts = new Ghosts(s, { receive: (m) => host.receive(m), way: () => host.way(), acked: () => host.acked(), send: (m) => host.send(m), named: (here, s) => host.named(here, s) });
  }

  /** The player as the page has them now. */
  private sync(): void {
    const { p, host } = this, at = host.player(), inv = host.inventory(), st = host.stats();
    p.x = at.x; p.y = at.y; p.z = at.z; p.yaw = at.yaw; p.pitch = at.pitch; p.sneaking = at.sneaking; p.prone = !!at.prone; p.gliding = !!at.gliding;
    p.gameMode = host.mode();
    p.riding = host.riding();
    p.menu = p.lid = p.sleeping = null;
    p.unsettled = 0;
    if (inv !== this.known) { p.inventory = Inventory.from(inv); this.known = inv; }
    if (st) { p.stats.health = Math.max(st.health, st.dead ? 0 : 0.1); p.stats.dead = st.dead; p.stats.food = st.food; p.stats.saturation = st.saturation; p.stats.xp.level = st.level; }
  }

  private say(m: ServerMessage): void {
    const { n } = this;
    if (this.ghosts.quiet) return;
    switch (m.t) {
      case 'fx': case 'sound': {
        const name = m.t === 'fx' ? m.kind : m.name;
        if (n === null ? FLYING.has(name) : !this.dice.rolls || SURE.has(name)) this.host.show(m, n ?? undefined);
        return;
      }
      case 'knockback': if (m.own) this.host.show(m); return;
      case 'blockBreakFx': if (n !== null && !this.dice.rolls) this.host.show(m, n); return;
      case 'cooldown': case 'useFinished': case 'editSign': if (n !== null) this.host.show(m, n); return;
    }
  }

  /** Can what this does be told without the server at all? */
  private tells(m: ClientMessage): boolean {
    const { p, host } = this, off = (m.t === 'useItem' || m.t === 'placeBlock' || m.t === 'startUse') && m.hand === 'off', item = (off ? p.inventory.offhand : p.inventory.selectedStack())?.item ?? '';
    if (p.gameMode === 'spectator' || p.stats.dead) return false;
    if (m.t === 'useItem') return item !== 'blockbound:warped_fungus_on_a_stick' && item !== 'blockbound:ender_eye'; // (only the server knows the way)
    if (m.t !== 'placeBlock') return true;
    if (SPAWNS.test(item)) return false;
    const id = host.world.getBlock(m.x, m.y, m.z), d = B.getBlock(id), builds = p.sneaking && (item !== '' || p.inventory.offhand !== null);
    // Beds, screens nobody here knows the inside of, a fence somebody may be tied to, an anchor that may blow up.
    if (!builds && (d.bedPart || d.menu || (B.IS_FENCE[id] && !item))) return false;
    return !(B.ANCHOR_CHARGE[id] >= 0 && !builds && (item !== 'blockbound:glowstone' || B.ANCHOR_CHARGE[id] >= 4));
  }

  /** Do what one of the player's messages does, the `n`th of the counted ones. */
  run(m: ClientMessage, n: number): void {
    const { host, server, mirror, dice, p } = this;
    this.sync();
    if (!this.tells(m)) return;
    const was = host.inventory(), from = server.entities.ids.next;
    this.n = n;
    dice.rolls = 0;
    this.filled.clear();
    mirror.border = host.world.border;
    mirror.put = (x, y, z, id) => { if (!dice.rolls) host.guess(x, y, z, id); };
    try { server.handle(p.id, m); } catch (e) { console.error(`What a ${m.t} does could not be shown at once:`, e); }
    this.after();
    this.known = null;
    host.change(changesBetween(was, p.inventory.snapshot()), n);
    this.ghosts.sweep();
    this.ghosts.born(from, n);
    for (const k of this.filled) { const kept = server.blockEntities.kept.get(k); if (kept) host.show({ t: 'blockData', x: kept.x, y: kept.y, z: kept.z, data: structuredClone(kept.data) }, n); }
    this.n = null;
  }

  private after(): void {
    const { mirror, server } = this;
    mirror.put = null;
    mirror.ticks.clear();
    mirror.signals.clear();
    server.entities.removedThisTick.length = server.entities.burnedThisTick.length = server.mobs.events.length = 0;
    this.p.menu = this.p.sleeping = null;
  }

  /** What falls out of a block the player has just broken, as far as it is not a matter of luck. */
  loot(id: number, x: number, y: number, z: number, n: number): void {
    if (this.ghosts.duds > 1) return; // (nothing falls out of blocks here: a rule of this world)
    this.sync();
    const { server, dice, p } = this, held = p.inventory.selectedStack(), from = server.entities.ids.next;
    if (!mortal(p.gameMode) || (B.HIVE_STATE[id] && enchantLevel(held, 'silk_touch'))) return;
    dice.rolls = 0;
    const all = lootFor(id, held, server.rand);
    if (dice.rolls) return;
    for (const s of all) server.entities.popResource(x, y, z, s);
    this.ghosts.born(from, n, true);
  }

  /** Something out of the bag flies off. */
  drop(stack: ItemStack, n: number): void {
    this.sync();
    const from = this.server.entities.ids.next;
    this.server.throwItem(this.p, stack);
    this.ghosts.born(from, n);
  }

  /** The server says so: an item has to rest. */
  rest(item: string, ticks: number): void { if (ticks > 0) this.p.cooldowns.set(item, this.server.tickCount + ticks); else this.p.cooldowns.delete(item); }

  /** How long the thing in hand has been in use (ticks); undefined: it is not. */
  get held(): number | undefined { return this.p.using?.ticks; }
  /** The page has let go of it without a word (another slot, another hand). */
  letGo(): void { this.p.using = null; }

  /** Once a tick: is a meal eaten up, or has what was in use gone from the hand? */
  tick(): 'eaten' | 'lost' | null {
    const { p, server } = this, u = p.using;
    server.tickCount++;
    if (p.bobber || u || this.ghosts.size) this.sync();
    this.ghosts.tick();
    if (!u) return null;
    const s = p.inventory.at(u.slot), item = s && getItem(s.item);
    if (!s || !item || s.item !== u.item || (u.hand === 'main' && p.inventory.selected !== u.slot)) { p.using = null; return 'lost'; }
    if (item.loads) { (server as unknown as { tickUsing(p: ServerPlayer): void }).tickUsing(p); return null; }
    u.ticks = Math.min(u.ticks + 1, 72000);
    return (item.food || item.use === 'drink') && u.ticks >= (item.food?.ticks ?? EAT_TICKS) ? 'eaten' : null;
  }

  /** What the server says a block keeps. */
  learn(m: Extract<ServerMessage, { t: 'blockData' }>): void {
    this.server.blockEntities.kept.set(`${m.x},${m.y},${m.z}`, { type: 'data', x: m.x, y: m.y, z: m.z, data: structuredClone(m.data), version: 1, since: -1 });
  }

  /** Another dimension: nothing of this one is left. */
  clear(): void { this.ghosts.clear(); this.server.blockEntities.kept.clear(); this.p.using = null; this.p.bobber = null; }
}
