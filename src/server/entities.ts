import type { World } from '../world/World';
import type { Chunk } from '../world/Chunk';
import type { SavedEffect } from '../mobs/effects';
import { ANVILS, ANVIL_WEAR, FIRE_AGE, FLUID_KIND, FLUID_LAVA, FLUID_LEVEL, FLUID_WATER, HARDENS, SLIPPERINESS, IS_SOLID, IS_REPLACEABLE, AIR, BLOCKS, BLOCK_COUNT, blockByName, remnant, stOf } from '../world/blocks';
import { bodyInsideBlock, moveBody } from '../player/physics';
import { copyStack, maxStack, sameItem, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import type { EntityState } from '../game/protocol';
import { carryInBubbles } from '../world/bubbles';
import { meetsPortal } from '../world/portalShape';
import { CHUNK_SIZE, MIN_Y } from '../world/constants';
import type { MobManager } from './mobs/manager';
import type { Mob, SavedMob } from './mobs/Mob';
import { Arrow, tickArrow, type ArrowHost, type SavedArrow } from './arrows';
import { XpOrb, type OrbHost, type SavedOrb } from './xpOrbs';
import { splitXp } from '../player/xp';
import { BREATH, Cloud, type Breath, type CloudHost, type SavedCloud } from './clouds';
import { Bobber } from './fishing';
import { Thrown, tickThrown, type ThrownHost, type SavedThrown } from './thrown';

/** Item entities: 0.25 x 0.25 blocks, like vanilla. */
export const ITEM_HALF = 0.125;
export const ITEM_SIZE = 0.25;
/** Despawn after 5 minutes (vanilla 6000 ticks). */
export const ITEM_LIFETIME = 6000;
/** Pickup delay for block drops (vanilla 10) and items thrown by players (vanilla 40). */
export const PICKUP_DELAY_DROP = 10;
export const PICKUP_DELAY_THROWN = 40;

/** Persisted form of an entity, stored with its chunk (JSON-safe). */
/** A falling block saved with its chunk (vanilla saves FallingBlockEntity too). */
export interface SavedFallingBlock {
  kind: 'fallingBlock';
  block: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  time: number;
  /** How far it has come down (what an anvil does depends on it). */
  fallen?: number;
  hurts?: number;
  /** TNT that is lit: ticks left. */
  fuse?: number;
}

export interface SavedEntity {
  kind: 'item';
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  stack: ItemStack;
  age: number;
  pickupDelay: number;
  /** Vanilla ItemEntity health (5): fire and lava wear it down. */
  health?: number;
}

type SavedAny = SavedEntity | SavedFallingBlock | SavedMob | SavedArrow | SavedThrown | SavedOrb | SavedCloud;

export class ItemEntity {
  /** Ticks until a portal takes it (again), and how long it has been held in one while the other side loads. */
  portalWait = 0;
  gripped = 0;
  readonly kind = 'item' as const;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  onGround = false;
  age = 0;
  pickupDelay = PICKUP_DELAY_DROP;
  removed = false;
  /** Vanilla ItemEntity health: 1 damage per tick in fire, 4 in lava; at 0 it burns up. */
  health = 5;
  /** Ticks left on fire (set by lava; burns 1 health a second; water puts it out). */
  fire = 0;
  /** The stack changed (merge, partial pickup): clients get the new state. */
  stackChanged = false;
  /** Position last sent to clients (to send moves only when changed). */
  sentX = NaN; sentY = NaN; sentZ = NaN;
  readonly bob: number;

  constructor(readonly id: number, x: number, y: number, z: number, public stack: ItemStack, rand: () => number) {
    this.x = x; this.y = y; this.z = z;
    this.bob = rand() * Math.PI * 2;
  }

  state(): EntityState {
    return { id: this.id, kind: 'item', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: copyStack(this.stack), bob: this.bob, ...(this.pickupDelay > 0 ? { wait: this.pickupDelay } : {}) };
  }

  save(): SavedEntity {
    return { kind: 'item', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: copyStack(this.stack), age: this.age, pickupDelay: this.pickupDelay, health: this.health };
  }
}

/** Height of a fluid's surface in its cell (sources and flowing levels, falling = full). */
function fluidHeight(id: number): number {
  if (!FLUID_KIND[id]) return 0;
  const l = FLUID_LEVEL[id];
  return l >= 8 ? 1 : l === 0 ? 8 / 9 : (8 - l) / 9;
}

/**
 * Direction water flows at a block (vanilla FlowingFluid.getFlow): towards
 * lower neighbouring surfaces and down into drops. Used to push items.
 */
export function fluidFlow(world: World, x: number, y: number, z: number): [number, number] {
  const id = world.getBlock(x, y, z);
  const kind = FLUID_KIND[id];
  if (!kind) return [0, 0];
  const own = fluidHeight(id);
  let fx = 0, fz = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const n = world.getBlock(x + dx, y, z + dz);
    let diff = 0;
    if (FLUID_KIND[n] === kind) diff = own - fluidHeight(n);
    else if (!IS_SOLID[n]) {
      const below = world.getBlock(x + dx, y - 1, z + dz);
      if (FLUID_KIND[below] === kind) diff = own - (fluidHeight(below) - 8 / 9);
      else if (!IS_SOLID[below]) diff = own; // a drop: flow over the edge
    }
    fx += dx * diff; fz += dz * diff;
  }
  const len = Math.hypot(fx, fz);
  return len > 1e-6 ? [fx / len, fz / len] : [0, 0];
}

/**
 * Server-side entities (dropped items for now). Entities live while their
 * chunk is loaded: on unload they are stored with the chunk and restored when
 * it loads again. Nothing here assumes a single player: pickups go to whoever
 * is in range, and each player tracks the entities near them.
 */
/** Blocks that fall when nothing holds them up (vanilla FallingBlock: sand, red sand, gravel). */
/** What concrete powder is in this cell: concrete where water touches it from the side, from above or was there (vanilla ConcretePowderBlock). */
export function wetted(w: World, x: number, y: number, z: number, id: number): number {
  const hard = HARDENS.get(id);
  if (hard === undefined) return id;
  const water = (ax: number, ay: number, az: number) => FLUID_KIND[w.getBlock(ax, ay, az)] === FLUID_WATER;
  return water(x, y, z) || water(x, y + 1, z) || water(x + 1, y, z) || water(x - 1, y, z) || water(x, y, z + 1) || water(x, y, z - 1) ? hard : id;
}
export const GRAVITY = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) if (/:(sand|red_sand|gravel|\w+_concrete_powder|suspicious_(sand|gravel)(_\d)?|dragon_egg)$/.test(b.name) || ANVIL_WEAR[b.id] >= 0) GRAVITY[b.id] = 1;

/** Can a falling block move into this cell (vanilla FallingBlock.isFree: air, fire, fluids, replaceable plants)? */
export function isFree(id: number): boolean {
  return id === AIR || FIRE_AGE[id] >= 0 || FLUID_KIND[id] !== 0 || IS_REPLACEABLE[id] === 1;
}

/** Ticks from lighting TNT to the bang (vanilla 80). */
export const TNT_FUSE = 80;
/** A falling block is 0.98 wide (vanilla FallingBlockEntity). */
const FALL_HALF = 0.49, FALL_SIZE = 0.98;

/**
 * A block falling as an entity (vanilla FallingBlockEntity): gravity 0.04 a
 * tick and 2% drag; when it lands it becomes a block again where it can,
 * or drops as an item where it cannot (a torch, a slab of air in a plant...).
 */
export class FallingBlock {
  portalWait = 0;
  gripped = 0;
  readonly kind = 'fallingBlock' as const;
  x: number; y: number; z: number;
  vx = 0; vy = 0; vz = 0;
  onGround = false;
  time = 0;
  /** What it hurts for each block it fell: the tip of a stalactite. */
  hurts = 0;
  /** In a cobweb since the last move. */
  webbed = false;
  /** How far it has come down. */
  fallen = 0;
  removed = false;
  stackChanged = false;
  sentX = NaN; sentY = NaN; sentZ = NaN;
  /** Lit TNT (vanilla PrimedTnt) goes the way of a falling block, but never becomes one again: ticks until it goes off, or -1. */
  fuse = -1;
  /** The player who lit it, by id. */
  litBy: string | null = null;
  constructor(readonly id: number, public block: number, x: number, y: number, z: number) {
    this.x = x; this.y = y; this.z = z;
  }

  get item(): string {
    return BLOCKS[this.block].item ?? BLOCKS[this.block].name;
  }

  save(): SavedFallingBlock {
    return { kind: 'fallingBlock', block: BLOCKS[this.block].name, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, time: this.time, ...(this.hurts ? { hurts: this.hurts } : {}), ...(this.fallen ? { fallen: this.fallen } : {}), ...(this.fuse >= 0 ? { fuse: this.fuse } : {}) };
  }

  state(): EntityState {
    return { id: this.id, kind: 'fallingBlock', x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, stack: { item: this.item, count: 1 }, bob: 0, ...(this.fuse >= 0 ? { fuse: this.fuse } : {}) };
  }
}

/** What a falling block does to the world it lands in. */
export interface FallHost {
  /** An anvil came down on whoever was under it, this hard. */
  crush(e: FallingBlock, damage: number): void;
  /** It came to rest: as a block, or in pieces. */
  landed(e: FallingBlock, x: number, y: number, z: number, broke: boolean): void;
  /** TNT goes off. */
  boom(e: FallingBlock): void;
}

export class EntityManager {
  readonly items = new Map<number, ItemEntity>();
  readonly falling = new Map<number, FallingBlock>();
  readonly arrows = new Map<number, Arrow>();
  /** Thrown eggs in flight. */
  readonly thrown = new Map<number, Thrown>();
  readonly orbs = new Map<number, XpOrb>();
  /** What fishing rods have out. Never saved: it goes with whoever holds the rod. */
  readonly bobbers = new Map<number, Bobber>();
  /** Hits on mobs and players, set by the server. */
  arrowHost: ArrowHost | null = null;
  thrownHost: ThrownHost | null = null;
  fallHost: FallHost | null = null;
  orbHost: OrbHost | null = null;
  /** What lingering potions leave in the air. */
  readonly clouds = new Map<number, Cloud>();
  cloudHost: CloudHost | null = null;
  private get nextId(): number { return this.ids.next; }
  private set nextId(n: number) { this.ids.next = n; }
  /** Ids removed this tick (sent to tracking players). */
  readonly removedThisTick: number[] = [];
  /** Where items burned up this tick (x, y, z triples), for the burn effect. */
  readonly burnedThisTick: number[] = [];

  /** Mobs, which share the id space and are stored with chunks too (set by the server). */
  mobs: MobManager | null = null;

  /** `ids`: the last id given out, one sequence for all dimensions of a world. */
  constructor(private world: World, private rand: () => number, readonly ids = { next: 1 }) {}

  /** A fresh entity id (items, falling blocks and mobs share one sequence). */
  allocId(): number {
    return this.nextId++;
  }

  get count(): number {
    return this.items.size;
  }

  /** Spawn a dropped item. Velocity defaults to vanilla's small random pop. */
  spawnItem(x: number, y: number, z: number, stack: ItemStack, v?: [number, number, number], pickupDelay = PICKUP_DELAY_DROP): ItemEntity | null {
    if (!getItem(stack.item) || stack.count <= 0) return null;
    const e = new ItemEntity(this.nextId++, x, y, z, copyStack(stack), this.rand);
    if (v) { e.vx = v[0]; e.vy = v[1]; e.vz = v[2]; }
    else { e.vx = this.rand() * 0.2 - 0.1; e.vy = 0.2; e.vz = this.rand() * 0.2 - 0.1; }
    e.pickupDelay = pickupDelay;
    this.items.set(e.id, e);
    return e;
  }

  /** Drop a block's loot like vanilla Block.popResource: random spot inside the block. */
  popResource(bx: number, by: number, bz: number, stack: ItemStack): void {
    const r = () => this.rand() * 0.5 + 0.25;
    this.spawnItem(bx + r(), by + r() - ITEM_HALF, bz + r(), stack);
  }

  remove(e: ItemEntity | FallingBlock | Arrow | Thrown | XpOrb | Cloud | Bobber): void {
    if (e.removed && e.kind !== 'arrow' && e.kind !== 'thrown') return;
    if (e.kind === 'arrow' && !this.arrows.has(e.id)) return;
    if (e.kind === 'thrown' && !this.thrown.has(e.id)) return;
    e.removed = true;
    if (e.kind === 'item') this.items.delete(e.id);
    else if (e.kind === 'xp') this.orbs.delete(e.id);
    else if (e.kind === 'bobber') this.bobbers.delete(e.id);
    else if (e.kind === 'cloud') this.clouds.delete(e.id);
    else if (e.kind === 'arrow') this.arrows.delete(e.id);
    else if (e.kind === 'thrown') this.thrown.delete(e.id);
    else this.falling.delete(e.id);
    this.removedThisTick.push(e.id);
  }

  /** Every entity (for tracking and syncing). */
  *all(): Generator<ItemEntity | FallingBlock | Arrow | Thrown | XpOrb | Cloud | Bobber> {
    yield* this.items.values();
    yield* this.falling.values();
    yield* this.arrows.values();
    yield* this.thrown.values();
    yield* this.orbs.values();
    yield* this.clouds.values();
    yield* this.bobbers.values();
  }

  castBobber(owner: string, hand: 'main' | 'off', x: number, y: number, z: number, luck: number, lure: number): Bobber {
    const b = new Bobber(this.nextId++, owner, hand, x, y, z, luck, lure);
    this.bobbers.set(b.id, b);
    return b;
  }

  /**
   * Leave `amount` experience at a spot, split into orbs (vanilla
   * ExperienceOrb.award): each joins one just like it lying there, if any.
   */
  dropXp(x: number, y: number, z: number, amount: number): void {
    for (const value of splitXp(amount)) {
      const id = this.nextId++;
      const like = [...this.orbs.values()].find((o) => o.value === value && (o.id - id) % 40 === 0 && Math.abs(o.x - x) < 0.75 && Math.abs(o.z - z) < 0.75 && Math.abs(o.y - y) < 0.75);
      if (like) { like.count++; like.age = 0; continue; }
      const o = new XpOrb(id, x, y, z, value);
      o.vx = (this.rand() * 0.2 - 0.1) * 2; o.vy = this.rand() * 0.2 * 2; o.vz = (this.rand() * 0.2 - 0.1) * 2;
      this.orbs.set(id, o);
    }
  }

  /** One orb of just so much, lying still. */
  spawnOrb(x: number, y: number, z: number, value: number): XpOrb {
    const o = new XpOrb(this.nextId++, x, y, z, value);
    this.orbs.set(o.id, o);
    return o;
  }

  /** Orbs alike and touching become one (vanilla ExperienceOrb.scanForMerges). */
  private mergeOrbs(o: XpOrb): void {
    for (const p of this.orbs.values()) {
      if (!o.mergesWith(p) || Math.abs(p.x - o.x) > 1 || Math.abs(p.y - o.y) > 1 || Math.abs(p.z - o.z) > 1) continue;
      o.count += p.count;
      o.age = Math.min(o.age, p.age);
      this.remove(p);
    }
  }

  /** A thrown item (an egg) at (x, y, z); the caller launches it. */
  spawnThrown(item: string, x: number, y: number, z: number): Thrown {
    const t = new Thrown(this.nextId++, item, x, y, z);
    this.thrown.set(t.id, t);
    return t;
  }

  /** The cloud of a lingering potion that broke at (x, y, z). */
  spawnCloud(item: string, x: number, y: number, z: number, owner: string | null): Cloud {
    const c = new Cloud(this.nextId++, item, x, y, z);
    c.owner = owner;
    this.clouds.set(c.id, c);
    return c;
  }
  /** What was in force on a creeper that went off. */
  spawnLeft(mix: SavedEffect[], x: number, y: number, z: number): Cloud {
    const c = Cloud.left(this.nextId++, mix, x, y, z);
    this.clouds.set(c.id, c);
    return c;
  }
  /** The breath of a dragon. */
  spawnBreath(x: number, y: number, z: number, radius: number, breath: Breath): Cloud {
    const c = new Cloud(this.nextId++, BREATH, x, y, z);
    c.radius = radius; c.breath = breath;
    this.clouds.set(c.id, c);
    return c;
  }

  /** A new arrow at (x, y, z); the caller launches it. */
  spawnArrow(x: number, y: number, z: number): Arrow {
    const a = new Arrow(this.nextId++, x, y, z);
    this.arrows.set(a.id, a);
    return a;
  }

  /** Turn the block at (x, y, z) into a falling block entity (the cell becomes air). */
  startFalling(x: number, y: number, z: number): FallingBlock | null {
    const block = this.world.getBlock(x, y, z);
    if (!GRAVITY[block] && !stOf(block, 'spike') && !stOf(block, 'scaffolding')) return null;
    const e = this.spawnFalling(block, x + 0.5, y, z + 0.5);
    this.world.setBlock(x, y, z, remnant(block));
    return e;
  }

  spawnFalling(block: number, x: number, y: number, z: number): FallingBlock {
    const e = new FallingBlock(this.nextId++, block, x, y, z);
    this.falling.set(e.id, e);
    return e;
  }

  /** Light the TNT that was at a cell (vanilla PrimedTnt): it hops a little, and has `fuse` ticks to go. */
  lightTnt(x: number, y: number, z: number, block: number, fuse = TNT_FUSE, by: string | null = null): FallingBlock {
    const e = this.spawnFalling(block, x + 0.5, y, z + 0.5), a = this.rand() * Math.PI * 2;
    e.fuse = fuse; e.litBy = by;
    e.vx = -Math.sin(a) * 0.02; e.vy = 0.2; e.vz = -Math.cos(a) * 0.02;
    return e;
  }

  /** There are portals in this world. */
  portals = false;
  /** And end portals and gateways. */
  gates: { meets(x: number, y: number, z: number, dx: number, dy: number, dz: number): number } | null = null;
  /** Where on its next step something in flight goes into a portal that takes it: nothing behind that is its concern. */
  private gate(e: Arrow | Thrown): number {
    if (e.portalWait !== 0 || (e.kind === 'arrow' && e.inGround)) return Infinity;
    const far = this.gates?.meets(e.x, e.y, e.z, e.vx, e.vy, e.vz) ?? Infinity;
    return this.portals ? Math.min(far, meetsPortal(this.world, e.x, e.y, e.z, e.vx, e.vy, e.vz)) : far;
  }

  tick(): void {
    for (const e of this.items.values()) {
      if (e.removed || e.gripped) continue;
      if (!this.world.isLoadedAt(e.x, e.z)) continue; // frozen at the edge of loaded terrain
      this.tickItem(e);
    }
    for (const e of this.falling.values()) {
      if (e.removed || e.gripped) continue;
      if (!this.world.isLoadedAt(e.x, e.z)) continue; // frozen like items until its chunk is saved
      this.tickFalling(e);
    }
    if (this.orbHost) this.tickOrbs(this.orbHost);
    if (this.cloudHost) {
      for (const c of this.clouds.values()) {
        if (c.gripped || !this.world.isLoadedAt(c.x, c.z)) continue;
        c.tick(this.cloudHost);
        if (c.removed) { c.removed = false; this.remove(c); }
      }
    }
    if (this.arrowHost) {
      for (const a of this.arrows.values()) {
        if (a.gripped || !this.world.isLoadedAt(a.x, a.z)) continue;
        tickArrow(a, this.world, this.arrowHost, this.gate(a));
        if (!a.removed && !a.inGround) carryInBubbles(this.world, a, 0.25, 0.5);
        if (a.removed) this.remove(a);
      }
    }
    if (this.thrownHost) {
      for (const t of this.thrown.values()) {
        if (t.gripped || !this.world.isLoadedAt(t.x, t.z)) continue;
        tickThrown(t, this.world, this.thrownHost, this.gate(t));
        if (!t.removed && !t.fireball) carryInBubbles(this.world, t, 0.125, 0.25);
        if (t.removed) { t.removed = false; this.remove(t); }
      }
    }
  }

  private tickOrbs(host: OrbHost): void {
    for (const o of this.orbs.values()) {
      if (o.removed || o.gripped || !this.world.isLoadedAt(o.x, o.z)) continue;
      if (!o.tick(this.world, host)) { this.remove(o); continue; }
      if (o.age % 20 === 1) this.mergeOrbs(o);
    }
  }

  /** Vanilla FallingBlockEntity.tick. */
  tickFalling(e: FallingBlock): void {
    e.time++;
    e.vy -= 0.04;
    const y0 = e.y;
    moveBody(e, FALL_HALF, FALL_SIZE, this.world, e.vx, e.vy, e.vz);
    if (e.webbed) e.fallen = 0; else if (e.y < y0) e.fallen += y0 - e.y;
    e.vx *= 0.98; e.vy *= 0.98; e.vz *= 0.98;
    if (e.fuse >= 0) {
      if (e.onGround) { e.vx *= 0.7; e.vy *= -0.5; e.vz *= 0.7; }
      if (FLUID_KIND[this.world.getBlock(Math.floor(e.x), Math.floor(e.y + 0.4), Math.floor(e.z))]) { const [fx, fz] = fluidFlow(this.world, Math.floor(e.x), Math.floor(e.y + 0.4), Math.floor(e.z)); e.vx += fx * 0.014; e.vz += fz * 0.014; }
      if (--e.fuse <= 0) { this.remove(e); this.fallHost?.boom(e); }
      else if (e.y < MIN_Y - 64) this.remove(e);
      return;
    }
    if (e.onGround) { this.land(e); return; }
    // Powder that falls into water is concrete there and then (vanilla FallingBlockEntity.tick).
    if (HARDENS.has(e.block) && FLUID_KIND[this.world.getBlock(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))] === FLUID_WATER) { e.y = Math.floor(e.y); this.remove(e); this.world.setBlock(Math.floor(e.x), e.y, Math.floor(e.z), HARDENS.get(e.block)!); return; }
    if (e.time > 600 || e.y < MIN_Y - 64) {
      if (e.y >= MIN_Y - 64) this.dropAsItem(e);
      this.remove(e);
    }
  }

  /** Become a block in the cell it rests in, or an item when that cell is taken. */
  private land(e: FallingBlock): void {
    const w = this.world;
    const bx = Math.floor(e.x), by = Math.floor(e.y + 0.01), bz = Math.floor(e.z);
    const here = w.getBlock(bx, by, bz), wear = ANVIL_WEAR[e.block];
    this.remove(e);
    if (wear >= 0) {
      // vanilla FallingBlockEntity.causeFallDamage: 2 a block after the first, 40 at most, and the anvil itself may give.
      const far = Math.ceil(e.fallen - 1);
      if (far > 0) {
        this.fallHost?.crush(e, Math.min(40, far * 2));
        if (this.rand() < 0.05 + far * 0.05) {
          if (wear === 2) { this.fallHost?.landed(e, bx, by, bz, true); return; }
          e.block = ANVILS[wear + 1][BLOCKS[e.block].facing!];
        }
      }
      this.fallHost?.landed(e, bx, by, bz, false);
    }
    if (stOf(e.block, 'spike')) {
      const far = Math.ceil(e.fallen - 1);
      if (e.hurts && far > 0) this.fallHost?.crush(e, Math.min(40, far * e.hurts));
      this.fallHost?.landed(e, bx, by, bz, true);
      this.dropAsItem(e);
      return;
    }
    // Air, fire, fluids and replaceable plants give way (vanilla replaces them without drops);
    // anything else in the cell (a torch, a flower) leaves the block as an item.
    if (isFree(here) && !isFree(w.getBlock(bx, by - 1, bz))) w.setBlock(bx, by, bz, wetted(w, bx, by, bz, e.block));
    else this.dropAsItem(e);
  }

  /** Do boats, carts and falling blocks leave anything (the rule entity_drops)? */
  leaves: () => boolean = () => true;
  private dropAsItem(e: FallingBlock): void {
    if (!this.leaves()) return;
    this.spawnItem(e.x, e.y, e.z, { item: e.item, count: 1 });
  }

  /** Something lying there is destroyed; what was in it falls out (vanilla ItemUtils.onContainerDestroyed). */
  destroyed(e: ItemEntity): void {
    this.remove(e);
    for (const s of [...e.stack.contents ?? [], ...e.stack.bundle ?? []]) if (s) this.spawnItem(e.x, e.y, e.z, copyStack(s));
  }

  /** Do things alike that lie together become one? */
  merging = true;

  tickItem(e: ItemEntity): void {
    const w = this.world;
    if (e.pickupDelay > 0) e.pickupDelay--;
    const bx = Math.floor(e.x), bz = Math.floor(e.z);
    const fy = Math.floor(e.y + ITEM_HALF);
    const fid = w.getBlock(bx, fy, bz);
    const inFluid = FLUID_KIND[fid] !== 0 && e.y + ITEM_HALF < fy + fluidHeight(fid);
    // Fire and lava burn items (vanilla: fire 1 damage a tick, lava 4 and a hop).
    const inLava = inFluid && FLUID_KIND[fid] === FLUID_LAVA;
    const inFire = FIRE_AGE[fid] >= 0 || FIRE_AGE[w.getBlock(bx, Math.floor(e.y), bz)] >= 0;
    // vanilla damage_resistant: what is made of netherite floats on lava unharmed.
    const proof = !!getItem(e.stack.item)?.fireproof;
    let hurt = proof ? 0 : inLava ? 4 : inFire ? 1 : 0;
    if (inFluid && !inLava) e.fire = 0;
    if (proof) e.fire = 0;
    else if (inLava) e.fire = 300;
    else if (e.fire > 0 && e.fire-- % 20 === 0) hurt += 1;
    if (hurt > 0) {
      e.health -= hurt;
      if (e.health <= 0) {
        this.burnedThisTick.push(e.x, e.y + ITEM_HALF, e.z);
        this.destroyed(e);
        return;
      }
      if (inLava) { e.vx = (this.rand() - this.rand()) * 0.2; e.vy = 0.2; e.vz = (this.rand() - this.rand()) * 0.2; }
    }
    if (inFluid) {
      // Float up gently and drift with the current (vanilla setUnderwaterMovement + fluid push).
      e.vx *= 0.99; e.vz *= 0.99;
      if (e.vy < 0.06) e.vy += 5e-4;
      const [fx, fz] = fluidFlow(w, bx, fy, bz);
      e.vx += fx * 0.014; e.vz += fz * 0.014;
    } else {
      e.vy -= 0.04;
    }
    // Stuck inside a block (e.g. one was placed on it): push it up and out.
    if (bodyInsideBlock(e, ITEM_HALF, ITEM_SIZE, w)) {
      e.y += 0.1; e.vy = Math.max(e.vy, 0);
    } else if (!(e.onGround && e.vx * e.vx + e.vy * e.vy + e.vz * e.vz < 1e-5 && (e.age + e.id) % 4 !== 0)) {
      const { hitY } = moveBody(e, ITEM_HALF, ITEM_SIZE, w, e.vx, e.vy, e.vz);
      if (hitY && !e.onGround) e.vy = 0;
      let f = 0.98;
      if (e.onGround) f = SLIPPERINESS[w.getBlockOr(Math.floor(e.x), Math.floor(e.y - 0.99), Math.floor(e.z), 0)] * 0.98;
      e.vx *= f; e.vy *= 0.98; e.vz *= f;
      if (e.onGround && e.vy < 0) e.vy *= -0.5;
      if (e.onGround && Math.abs(e.vy) < 0.01) e.vy = 0;
    }
    if (inFluid && !inLava) carryInBubbles(w, e, ITEM_HALF, ITEM_SIZE);
    e.age++;
    // Despawn after 5 minutes, or once fallen out of the world (vanilla discards below the void).
    if (e.age >= (e.stack.item === 'blockbound:nether_star' ? ITEM_LIFETIME * 2 : ITEM_LIFETIME) || e.y < MIN_Y - 64) { this.remove(e); return; }
    // vanilla ItemEntity.tick: every other tick on entering another block, else every two seconds.
    const moved = Math.floor(e.x) !== Math.floor(e.sentX) || Math.floor(e.y) !== Math.floor(e.sentY) || Math.floor(e.z) !== Math.floor(e.sentZ);
    if (this.merging && e.age % (moved ? 2 : 40) === 0) this.mergeNearby(e);
  }

  /** Merge with nearby identical stacks (vanilla ItemEntity.mergeWithNeighbours). */
  private mergeNearby(e: ItemEntity): void {
    const max = maxStack(e.stack.item);
    if (e.stack.count >= max) return;
    for (const o of this.items.values()) {
      if (o === e || o.removed || !sameItem(o.stack, e.stack)) continue;
      if (Math.abs(o.x - e.x) > 0.75 || Math.abs(o.z - e.z) > 0.75 || Math.abs(o.y - e.y) > ITEM_SIZE) continue;
      if (o.stack.count + e.stack.count > max) continue;
      // The larger stack absorbs the smaller one.
      const [into, from] = o.stack.count >= e.stack.count ? [o, e] : [e, o];
      into.stack.count += from.stack.count;
      into.stackChanged = true;
      into.pickupDelay = Math.max(into.pickupDelay, from.pickupDelay);
      into.age = Math.min(into.age, from.age);
      this.remove(from);
      if (from === e) return;
    }
  }

  /** Items whose box touches `box` (for pickups). */
  *itemsTouching(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Generator<ItemEntity> {
    for (const e of this.items.values()) {
      if (e.removed) continue;
      if (e.x + ITEM_HALF < minX || e.x - ITEM_HALF > maxX || e.z + ITEM_HALF < minZ || e.z - ITEM_HALF > maxZ) continue;
      if (e.y + ITEM_SIZE < minY || e.y > maxY) continue;
      yield e;
    }
  }

  /** Called when a chunk loads: restore the entities saved with it. */
  chunkLoaded(chunk: Chunk): void {
    const saved = chunk.entities as unknown as SavedEntity[] | null;
    chunk.entities = null;
    chunk.hasSavedEntities = !!saved && saved.length > 0;
    // A chunk never stored is freshly generated: it comes with its animals.
    if (!chunk.modified && !saved) this.mobs?.chunkGenerated(chunk);
    if (!saved) return;
    for (const s of saved as SavedAny[]) this.load(s);
  }

  /** Bring something saved back, with an id of its own; null when it makes no sense. */
  load(s: SavedAny): Mob | ItemEntity | FallingBlock | Arrow | Thrown | XpOrb | Cloud | null {
    if (s.kind === 'mob') return this.mobs?.load(s) ?? null;
    if (s.kind === 'arrow') {
      const a = Arrow.load(this.nextId, s);
      if (a) { this.nextId++; this.arrows.set(a.id, a); this.restoreGround(a); }
      return a;
    }
    if (s.kind === 'xp') {
      const o = XpOrb.load(this.nextId, s);
      if (o) { this.nextId++; this.orbs.set(o.id, o); }
      return o;
    }
    if (s.kind === 'cloud') {
      const c = Cloud.load(this.nextId, s);
      if (c) { this.nextId++; this.clouds.set(c.id, c); }
      return c;
    }
    if (s.kind === 'thrown') {
      const t = getItem(s.item) ? Thrown.load(this.nextId, s) : null;
      if (t) { this.nextId++; this.thrown.set(t.id, t); }
      return t;
    }
    if (s.kind === 'fallingBlock') {
      const block = blockByName(s.block);
      if (block && (GRAVITY[block.id] || stOf(block.id, 'scaffolding') || s.fuse !== undefined) && [s.x, s.y, s.z].every(Number.isFinite)) {
        const e = this.spawnFalling(block.id, s.x, s.y, s.z);
        e.vx = s.vx || 0; e.vy = s.vy || 0; e.vz = s.vz || 0;
        e.time = Math.max(0, s.time | 0);
        if (s.fuse !== undefined) e.fuse = Math.max(1, s.fuse | 0);
        e.hurts = Number.isFinite(s.hurts) ? Math.max(0, Math.min(400, s.hurts!)) : 0;
        e.fallen = Number.isFinite(s.fallen) ? Math.max(0, Math.min(400, s.fallen!)) : 0;
        return e;
      }
      return null;
    }
    if (s.kind !== 'item' || !getItem(s.stack?.item) || !(s.stack.count > 0)) return null;
    if (![s.x, s.y, s.z].every(Number.isFinite)) return null;
    const e = this.spawnItem(s.x, s.y, s.z, s.stack, [s.vx || 0, s.vy || 0, s.vz || 0], Math.max(0, s.pickupDelay | 0));
    if (e) {
      e.age = Math.max(0, Math.min(ITEM_LIFETIME - 1, s.age | 0));
      if (Number.isFinite(s.health) && s.health! > 0) e.health = Math.min(5, s.health!);
    }
    return e;
  }

  /** A loaded stuck arrow sticks to the block it points into. */
  private restoreGround(a: Arrow): void {
    if (!a.inGround) return;
    const c = Math.cos(a.pitch);
    const fx = -Math.sin(a.yaw) * c, fy = Math.sin(a.pitch), fz = -Math.cos(a.yaw) * c;
    a.groundX = Math.floor(a.x + fx * 0.1); a.groundY = Math.floor(a.y + fy * 0.1); a.groundZ = Math.floor(a.z + fz * 0.1);
    a.groundBlock = this.world.getBlockOr(a.groundX, a.groundY, a.groundZ, 0);
  }

  private inChunk(e: { x: number; z: number }, chunk: Chunk): boolean {
    return Math.floor(e.x / CHUNK_SIZE) === chunk.cx && Math.floor(e.z / CHUNK_SIZE) === chunk.cz;
  }

  /**
   * Put the chunk's entities into `chunk.entities` for saving. When `unload`
   * is set they also leave the world. The chunk is marked dirty when it has
   * entities to save, or had some in storage that must now be cleared.
   */
  storeInChunk(chunk: Chunk, unload: boolean): void {
    const list: (SavedEntity | SavedFallingBlock | SavedMob | SavedArrow | SavedThrown | SavedOrb | SavedCloud)[] = [];
    for (const e of this.all()) {
      if (e.kind === 'bobber' || e.removed || !this.inChunk(e, chunk)) continue;
      list.push(e.save());
      if (unload) this.remove(e);
    }
    if (this.mobs) {
      for (const m of this.mobs.mobs.values()) {
        // Riders are saved inside their vehicle and stored with the chunk it stands in.
        if (m.removed || m.vehicle || m.fleeting || !this.inChunk(m, chunk)) continue;
        // Dying mobs are gone for good; their loot has already dropped.
        if (!m.dead) list.push(m.save());
        if (unload) this.mobs.remove(m);
      }
    }
    if (list.length > 0 || chunk.hasSavedEntities) {
      chunk.entities = list as unknown as Chunk['entities'];
      chunk.dirty = true;
      chunk.modified = true;
      chunk.hasSavedEntities = list.length > 0;
    }
  }
}
