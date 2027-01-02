import type { World } from '../world/World';
import type { Chunk } from '../world/Chunk';
import { Hive, type HiveHost, type SavedHive } from './hive';
import { AIR, BLOCKS, IS_SHULKER_BOX, MOVING, RS_STATE, CHEST_STATE, chestsMatch, HIVE_STATE, blockByName, chestBlock, BREWING_STANDS, SPAWNER, IS_BARREL, STAND_BOTTLES, chestPartnerStep, furnaceKind, getBlock, type FurnaceKind, type HiveState } from '../world/blocks';
import { cleanName, copyStack, maxStack, sameItem, sanitize, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { findSmeltingRecipe, fuelTicks } from '../inventory/recipes';
import { BrewingStand, type SavedBrewer } from './brewingStand';
import { CHUNK_SIZE } from '../world/constants';
import { saveMoving, type SavedMoving } from '../world/moving';
import { fillChest, LOOT, rollLoot } from './loot';
import { dataKind, freshData, loadData, type BlockData } from '../world/blockData';
import { MobSpawner, type SavedSpawner, type SpawnerWorld } from './mobSpawner';
import { CommandCell, type SavedCommandCell } from './commands/cell';

export const FURNACE_INPUT = 0, FURNACE_FUEL = 1, FURNACE_OUTPUT = 2;

export interface SavedFurnace {
  type: 'furnace';
  x: number; y: number; z: number;
  items: (ItemStack | null)[];
  litTime: number;
  litDuration: number;
  cookTime: number;
  cookTotal: number;
  /** What has been smelted since the output was last taken: experience a piece, and how many. */
  xp?: [number, number][];
}

/**
 * A furnace's inventory and progress (vanilla AbstractFurnaceBlockEntity):
 * fuel burns while there is something it can smelt, each item takes 200
 * ticks, and progress decays when the fire goes out.
 */
export class Furnace {
  readonly type = 'furnace' as const;
  items: (ItemStack | null)[] = [null, null, null];
  /** Ticks of fuel left, and how long the current fuel lasts in total. */
  litTime = 0;
  litDuration = 0;
  cookTime = 0;
  cookTotal = 200;
  removed = false;
  /** Bumped on every change; menus resend when it moves. */
  version = 0;
  /** The version comparators were last told of. */
  told = 0;
  /** Things smelted whose experience nobody has had yet: experience a piece, to how many (vanilla recipesUsed). */
  readonly smelted = new Map<number, number>();

  constructor(readonly x: number, readonly y: number, readonly z: number, readonly kind: FurnaceKind = 'furnace') {}

  /** What it makes of an item (vanilla SMOKING and BLASTING: food only, ores and metal only, both in half the time). */
  recipe(item: string): { result: string; time: number; xp: number } | null {
    const r = findSmeltingRecipe(item);
    if (!r || this.kind === 'furnace') return r;
    const fits = this.kind === 'smoker' ? !!getItem(r.result)?.food : /_ore$|:raw_|:(iron|golden|chainmail|copper)_/.test(item);
    return fits ? { result: r.result, time: r.time / 2, xp: r.xp } : null;
  }

  get lit(): boolean {
    return this.litTime > 0;
  }

  /** Called when the input slot changes: a different item restarts cooking. */
  inputChanged(prev: ItemStack | null): void {
    const now = this.items[FURNACE_INPUT];
    if (!now || !prev || !sameItem(now, prev)) {
      this.cookTotal = now ? this.recipe(now.item)?.time ?? 200 : 200;
      this.cookTime = 0;
    }
    this.version++;
  }

  /** The experience everything smelted here has earned, leaving none behind; a part of a point is a chance of one (vanilla createExperience). */
  takeXp(rand: () => number): number {
    let sum = 0;
    for (const [xp, n] of this.smelted) {
      const total = xp * n, whole = Math.floor(total + 1e-9);
      sum += whole + (rand() < total - whole ? 1 : 0);
    }
    this.smelted.clear();
    return sum;
  }

  private canBurn(): { result: string; xp: number } | null {
    const input = this.items[FURNACE_INPUT];
    if (!input) return null;
    const recipe = this.recipe(input.item);
    if (!recipe) return null;
    const out = this.items[FURNACE_OUTPUT];
    if (!out) return recipe;
    if (out.item !== recipe.result || out.damage) return null;
    return out.count < maxStack(out.item) ? recipe : null;
  }

  /** One server tick. Returns true when the lit state changed. */
  tick(): { litChanged: boolean; changed: boolean } {
    const wasLit = this.lit;
    let changed = false;
    if (this.lit) this.litTime--;
    const fuel = this.items[FURNACE_FUEL];
    const input = this.items[FURNACE_INPUT];
    if (this.lit || (fuel && input)) {
      const can = this.canBurn();
      if (!this.lit && can && fuel) {
        this.litTime = fuelTicks(fuel.item);
        this.litDuration = this.litTime;
        if (this.lit) {
          fuel.count--;
          if (fuel.count <= 0) {
            // A lava bucket leaves its empty bucket behind (vanilla craftRemainder).
            const rest = getItem(fuel.item)?.craftRemainder;
            this.items[FURNACE_FUEL] = rest ? { item: rest, count: 1 } : null;
          }
          changed = true;
        }
      }
      if (this.lit && can) {
        this.cookTime++;
        if (this.cookTime >= this.cookTotal) {
          this.cookTime = 0;
          const out = this.items[FURNACE_OUTPUT];
          if (out) out.count++;
          else this.items[FURNACE_OUTPUT] = { item: can.result, count: 1 };
          this.smelted.set(can.xp, (this.smelted.get(can.xp) ?? 0) + 1);
          const inp = this.items[FURNACE_INPUT]!;
          inp.count--;
          if (inp.count <= 0) this.items[FURNACE_INPUT] = null;
          this.cookTotal = this.items[FURNACE_INPUT] ? this.recipe(this.items[FURNACE_INPUT]!.item)?.time ?? 200 : 200;
        }
        changed = true;
      } else if (this.cookTime > 0) {
        this.cookTime = 0;
        changed = true;
      }
    } else if (!this.lit && this.cookTime > 0) {
      this.cookTime = Math.max(0, Math.min(this.cookTotal, this.cookTime - 2));
      changed = true;
    }
    if (this.lit) changed = true; // the flame gauge moves
    if (changed) this.version++;
    return { litChanged: wasLit !== this.lit, changed };
  }

  save(): SavedFurnace {
    return {
      type: 'furnace', x: this.x, y: this.y, z: this.z,
      items: this.items.map((s) => (s ? copyStack(s) : null)),
      litTime: this.litTime, litDuration: this.litDuration, cookTime: this.cookTime, cookTotal: this.cookTotal,
      ...(this.smelted.size ? { xp: [...this.smelted] } : {}),
    };
  }

  static load(s: SavedFurnace, kind: FurnaceKind = 'furnace'): Furnace {
    const f = new Furnace(s.x, s.y, s.z, kind);
    f.items = [0, 1, 2].map((i) => {
      const st = s.items?.[i];
      return st && getItem(st.item) && st.count > 0 ? sanitize(st) : null;
    });
    f.litTime = Math.max(0, s.litTime | 0);
    f.litDuration = Math.max(0, s.litDuration | 0);
    f.cookTime = Math.max(0, s.cookTime | 0);
    f.cookTotal = Math.max(1, s.cookTotal | 0 || 200);
    if (Array.isArray(s.xp)) for (const [xp, n] of s.xp) if (xp > 0 && xp < 100 && n > 0) f.smelted.set(xp, Math.floor(n));
    return f;
  }
}

export const CHEST_SIZE = 27;

export interface SavedChest { type: 'chest'; x: number; y: number; z: number; items: (ItemStack | null)[]; /** Of a hopper: ticks until it moves the next thing. */ wait?: number; /** Of a shulker box that was given a name. */ name?: string }

/** What one chest block holds (vanilla ChestBlockEntity); a double chest is two of these side by side. Barrels, dispensers, droppers and hoppers are the same with room for more or less. */
export class Chest {
  readonly type = 'chest' as const;
  readonly items: (ItemStack | null)[];
  removed = false;
  /** Bumped on every change; everyone looking inside is sent it again. */
  version = 0;
  /** What a shulker box is called, if somebody named it. */
  name = '';

  constructor(readonly x: number, readonly y: number, readonly z: number, size = CHEST_SIZE) { this.items = new Array<ItemStack | null>(size).fill(null); }

  save(): SavedChest {
    return { type: 'chest', x: this.x, y: this.y, z: this.z, items: this.items.map((s) => (s ? copyStack(s) : null)), ...(this.name ? { name: this.name } : {}) };
  }

  static load(s: SavedChest, id = 0): Chest {
    const c = holderOf(id) === HOPPER_BOX ? new Hopper(s.x, s.y, s.z) : new Chest(s.x, s.y, s.z, SIZES[holderOf(id)] || CHEST_SIZE);
    for (let i = 0; i < c.items.length; i++) {
      const st = s.items?.[i];
      if (st && getItem(st.item) && st.count > 0) c.items[i] = sanitize(st);
    }
    c.name = cleanName(s.name);
    if (c instanceof Hopper) c.wait = Math.max(0, Math.min(HOPPER_WAIT, (s.wait ?? 0) | 0));
    return c;
  }
}

/** Ticks between one thing a hopper moves and the next. */
export const HOPPER_WAIT = 8;
/** What a hopper holds, and how long it rests (vanilla HopperBlockEntity). */
export class Hopper extends Chest {
  wait = 0;
  /** The tick it last had its turn: one that already had it this tick rests the longer. */
  turn = 0;
  constructor(x: number, y: number, z: number) { super(x, y, z, SIZES[HOPPER_BOX]); }
  save(): SavedChest { return { ...super.save(), ...(this.wait > 0 ? { wait: this.wait } : {}) }; }
}

/** Kinds of blocks that hold stacks, and how many. One turning into another kind drops what it held. */
const CHEST_BOX = 1, BARREL_BOX = 2, DISPENSER_BOX = 3, DROPPER_BOX = 4, HOPPER_BOX = 5, SHULKER_BOX = 6, SIZES = [0, CHEST_SIZE, CHEST_SIZE, 9, 9, 5, CHEST_SIZE];
const holderOf = (id: number): number => {
  if (CHEST_STATE[id]) return CHEST_BOX;
  if (IS_BARREL[id] === 1) return BARREL_BOX;
  if (IS_SHULKER_BOX[id] === 1) return SHULKER_BOX;
  const k = RS_STATE[id]?.kind;
  return k === 'dispenser' ? DISPENSER_BOX : k === 'dropper' ? DROPPER_BOX : k === 'hopper' ? HOPPER_BOX : 0;
};
const holdsItems = (id: number) => holderOf(id) !== 0;
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const commands = (id: number) => RS_STATE[id]?.kind === 'command';

/** What a sign, shelf, campfire, banner or jukebox keeps (world/blockData.ts); clients near it are shown it. */
export interface Kept { readonly type: 'data'; x: number; y: number; z: number; data: BlockData; /** Bumped on every change. */ version: number; /** The tick a disc went in; -1 when it has played to its end. */ since: number }
export interface SavedKept { type: 'data'; x: number; y: number; z: number; data: BlockData }
export type SavedBlockEntity = SavedFurnace | SavedChest | SavedHive | SavedBrewer | SavedSpawner | SavedKept | SavedCommandCell;
/** What a pot of a structure holds is settled the first time someone asks. */
export function openPot(d: Extract<BlockData, { kind: 'pot' }>): void {
  if (!d.loot) return;
  d.item = (Object.hasOwn(LOOT, d.loot) ? rollLoot(d.loot, d.seed ?? 0)[0] : null) ?? null;
  delete d.loot; delete d.seed;
}
const stackOf = (v: unknown): ItemStack | null => { const s = v as ItemStack | null; return s && typeof s.item === 'string' && getItem(s.item) && s.count >= 1 ? sanitize(s) : null; };

/**
 * Block entities (furnaces, chests, brewing stands and hives) of loaded chunks. Like entities, they are saved
 * with their chunk and restored when it loads. One whose block is removed
 * drops its contents.
 */
export class BlockEntityManager {
  readonly furnaces = new Map<string, Furnace>();
  readonly chests = new Map<string, Chest>();
  /** Those of them that are hoppers, in the order they move things. */
  readonly hoppers = new Set<Hopper>();
  /** One tick of every hopper (set by the server). */
  runHoppers: ((all: Iterable<Hopper>) => void) | null = null;
  readonly hives = new Map<string, Hive>();
  readonly stands = new Map<string, BrewingStand>();
  readonly spawners = new Map<string, MobSpawner>();
  readonly kept = new Map<string, Kept>();
  /** What command blocks are told to do. Only operators are ever shown it. */
  readonly cells = new Map<string, CommandCell>();
  /** Where spawners bring their mobs (set by the server). */
  spawnerWorld: SpawnerWorld | null = null;
  /** A brew is done (set by the server). */
  brewed: (x: number, y: number, z: number) => void = () => undefined;
  /** Lets bees in and out (set by the server). */
  hiveHost: HiveHost | null = null;
  /** Leave experience in the middle of a block (set by the server). */
  spillXp: (x: number, y: number, z: number, amount: number) => void = () => undefined;
  rand: () => number = Math.random;
  /** A map from a chest here to somewhere. */
  charts: (to: string, x: number, z: number) => ItemStack | null = () => null;
  private ticks = 0;
  /** Spill items into the world (set by the server). */
  spill: (x: number, y: number, z: number, stack: ItemStack) => void = () => undefined;

  /** A shulker box was taken away: it lies there as an item with everything in it (set by the server). */
  boxed: (x: number, y: number, z: number, box: ItemStack) => void = () => undefined;
  /** What becomes of a box that goes: it is left whole; only if there is something in it (broken in Creative Mode); not at all. */
  boxes: 'keep' | 'full' | 'none' = 'keep';

  constructor(private world: World) {
    world.onBlockChanged((ch) => {
      const was = getBlock(ch.prev).menu === 'furnace', now = getBlock(ch.id).menu === 'furnace';
      if (was && (!now || furnaceKind(ch.prev) !== furnaceKind(ch.id))) this.removeFurnace(ch.x, ch.y, ch.z, true);
      if (now) this.furnaceAt(ch.x, ch.y, ch.z, true);
      const held = holderOf(ch.prev), holds = holderOf(ch.id);
      if (held === SHULKER_BOX) { if (getBlock(ch.prev).item !== getBlock(ch.id).item) this.packUp(ch.x, ch.y, ch.z, getBlock(ch.prev).item!); }
      else if (held > CHEST_BOX && held !== holds) this.removeChest(ch.x, ch.y, ch.z);
      // (Hoppers work, and copper golems look for chests, whether anybody has looked into them or not.)
      if (holds === HOPPER_BOX || (CHEST_STATE[ch.id] && !CHEST_STATE[ch.prev])) this.chestAt(ch.x, ch.y, ch.z);
      if (STAND_BOTTLES[ch.prev] >= 0 && STAND_BOTTLES[ch.id] < 0) this.removeStand(ch.x, ch.y, ch.z);
      if (ch.prev === SPAWNER && ch.id !== SPAWNER) { const s = this.spawners.get(key(ch.x, ch.y, ch.z)); if (s) { s.removed = true; this.spawners.delete(key(ch.x, ch.y, ch.z)); } }
      else if (ch.id === SPAWNER && ch.prev !== SPAWNER) this.spawners.set(key(ch.x, ch.y, ch.z), new MobSpawner(ch.x, ch.y, ch.z));
      const kind = dataKind(ch.id), had = this.kept.get(key(ch.x, ch.y, ch.z));
      if (had && had.data.kind !== kind) this.removeKept(had);
      if (kind && had?.data.kind !== kind) this.kept.set(key(ch.x, ch.y, ch.z), { type: 'data', x: ch.x, y: ch.y, z: ch.z, data: freshData(kind), version: 1, since: -1 });
      // (One kind of command block that becomes another goes on with what it was told.)
      if (commands(ch.prev) !== commands(ch.id)) { const c = this.cells.get(key(ch.x, ch.y, ch.z)); if (c && commands(ch.prev)) { c.removed = true; this.cells.delete(key(ch.x, ch.y, ch.z)); } else if (commands(ch.id)) this.commandAt(ch.x, ch.y, ch.z); }
      const hive = HIVE_STATE[ch.prev];
      if (hive && !HIVE_STATE[ch.id]) this.removeHive(ch.x, ch.y, ch.z, hive);
      else if (HIVE_STATE[ch.id] && !hive) this.hives.set(key(ch.x, ch.y, ch.z), new Hive(ch.x, ch.y, ch.z));
      const chest = CHEST_STATE[ch.prev];
      const turned = CHEST_STATE[ch.id];
      if (chest && turned && turned.base !== chest.base && turned.type !== 'single' && turned.type === chest.type) {
        // One half scraped, waxed or gone green takes the other along (vanilla CopperChestBlock.updateShape).
        const step = chestPartnerStep(turned)!, [x, z] = [ch.x + step[0], ch.z + step[1]], other = CHEST_STATE[world.getBlock(x, ch.y, z)];
        if (other && other.base !== turned.base && chestsMatch(other, turned) && other.facing === turned.facing && other.type !== 'single' && other.type !== turned.type) world.setBlock(x, ch.y, z, chestBlock(other.facing, other.type, turned.base));
      }
      if (chest && !CHEST_STATE[ch.id]) {
        this.removeChest(ch.x, ch.y, ch.z);
        // The other half of a double chest is a single one again (vanilla ChestBlock.updateShape).
        const step = chestPartnerStep(chest);
        if (step) {
          const [x, z] = [ch.x + step[0], ch.z + step[1]], other = CHEST_STATE[world.getBlock(x, ch.y, z)];
          if (other && chestsMatch(other, chest) && other.facing === chest.facing && other.type !== 'single' && other.type !== chest.type) world.setBlock(x, ch.y, z, chestBlock(other.facing, 'single', other.base));
        }
      }
    });
  }

  furnaceAt(x: number, y: number, z: number, create = false): Furnace | null {
    let f = this.furnaces.get(key(x, y, z)) ?? null;
    if (!f && create && getBlock(this.world.getBlock(x, y, z)).menu === 'furnace') {
      f = new Furnace(x, y, z, furnaceKind(this.world.getBlock(x, y, z)));
      this.furnaces.set(key(x, y, z), f);
    }
    return f;
  }

  /** The contents of the chest, barrel, dispenser, dropper or hopper at (x, y, z), or null when there is none there. */
  chestAt(x: number, y: number, z: number): Chest | null {
    const box = holderOf(this.world.getBlock(x, y, z));
    if (!box) return null;
    let c = this.chests.get(key(x, y, z));
    if (!c) this.keep(c = box === HOPPER_BOX ? new Hopper(x, y, z) : new Chest(x, y, z, SIZES[box]));
    return c;
  }
  private keep(c: Chest): void { this.chests.set(key(c.x, c.y, c.z), c); if (c instanceof Hopper) this.hoppers.add(c); }

  /** What the command block at (x, y, z) is told to do, or null. */
  commandAt(x: number, y: number, z: number): CommandCell | null {
    if (!commands(this.world.getBlockOr(x, y, z, 0))) return null;
    let c = this.cells.get(key(x, y, z));
    if (!c) this.cells.set(key(x, y, z), c = new CommandCell(x, y, z));
    return c;
  }

  /** The brewing stand at (x, y, z), or null. */
  standAt(x: number, y: number, z: number): BrewingStand | null {
    if (STAND_BOTTLES[this.world.getBlockOr(x, y, z, 0)] < 0) return null;
    let b = this.stands.get(key(x, y, z));
    if (!b) this.stands.set(key(x, y, z), b = new BrewingStand(x, y, z));
    return b;
  }

  private removeStand(x: number, y: number, z: number): void {
    const b = this.stands.get(key(x, y, z));
    if (!b) return;
    b.removed = true;
    this.stands.delete(key(x, y, z));
    for (const s of b.items) if (s) this.spill(x, y, z, s);
  }

  /** What the block at (x, y, z) keeps, or null. */
  keptAt(x: number, y: number, z: number): Kept | null {
    const kind = dataKind(this.world.getBlockOr(x, y, z, 0));
    if (!kind) return null;
    let k = this.kept.get(key(x, y, z));
    if (k?.data.kind !== kind) this.kept.set(key(x, y, z), k = { type: 'data', x, y, z, data: freshData(kind), version: 1, since: -1 });
    return k!;
  }
  /** Something about it is different now: save it, and let clients know. */
  changed(k: Kept): void { k.version++; this.markDirty(k); this.touched?.(k.x, k.y, k.z); }
  /** Something was put into a chest, a barrel or a machine here, or taken out. */
  filled(c: { x: number; y: number; z: number }): void { this.markDirty(c); this.touched?.(c.x, c.y, c.z); }
  private removeKept(k: Kept): void {
    this.kept.delete(key(k.x, k.y, k.z));
    const d = k.data;
    if (d.kind === 'pot') openPot(d);
    for (const s of d.kind === 'shelf' || d.kind === 'campfire' || d.kind === 'books' || d.kind === 'crafter' ? d.items : d.kind === 'jukebox' ? [d.disc] : d.kind === 'lectern' ? [d.book] : d.kind === 'pot' ? [d.item] : []) if (s) this.spill(k.x, k.y, k.z, s);
  }

  /** The hive or nest at (x, y, z), or null. */
  hiveAt(x: number, y: number, z: number): Hive | null {
    if (!HIVE_STATE[this.world.getBlockOr(x, y, z, 0)]) return null;
    let h = this.hives.get(key(x, y, z));
    if (!h) this.hives.set(key(x, y, z), h = new Hive(x, y, z));
    return h;
  }

  /** A hive that is gone lets its bees out, whatever the weather. */
  private removeHive(x: number, y: number, z: number, was: HiveState): void {
    const h = this.hives.get(key(x, y, z));
    if (!h) return;
    h.removed = true;
    this.hives.delete(key(x, y, z));
    if (this.hiveHost) h.empty(this.hiveHost, was);
  }

  private removeChest(x: number, y: number, z: number): void {
    const c = this.chests.get(key(x, y, z));
    if (!c) return;
    c.removed = true;
    this.chests.delete(key(x, y, z));
    if (c instanceof Hopper) this.hoppers.delete(c);
    for (const s of c.items) if (s) this.spill(x, y, z, s);
  }

  /** A shulker box goes with all it holds, in one piece: nothing of it spills (vanilla ShulkerBoxBlock). */
  private packUp(x: number, y: number, z: number, item: string): void {
    const c = this.chests.get(key(x, y, z)), box: ItemStack = { item, count: 1 };
    if (c) {
      c.removed = true;
      this.chests.delete(key(x, y, z));
      if (c.name) box.name = c.name;
      if (c.items.some((s) => s)) box.contents = c.items.map((s) => (s ? copyStack(s) : null));
    }
    if (this.boxes === 'keep' || (this.boxes === 'full' && box.contents)) this.boxed(x, y, z, box);
  }
  /** What an item keeps comes to stand in the box it has become. */
  unpack(x: number, y: number, z: number, from: ItemStack): void {
    const c = IS_SHULKER_BOX[this.world.getBlock(x, y, z)] ? this.chestAt(x, y, z) : null;
    if (!c) return;
    c.name = from.name ?? '';
    from.contents?.forEach((s, i) => { if (i < c.items.length) c.items[i] = s ? copyStack(s) : null; });
    c.version++;
    this.filled(c);
  }

  private removeFurnace(x: number, y: number, z: number, drop: boolean): void {
    const f = this.furnaces.get(key(x, y, z));
    if (!f) return;
    f.removed = true;
    this.furnaces.delete(key(x, y, z));
    if (!drop) return;
    for (const s of f.items) if (s) this.spill(x, y, z, s);
    this.spillXp(x, y, z, f.takeXp(this.rand));
  }

  /** Bees are at work in the hive here. */
  humming: ((x: number, y: number, z: number) => void) | null = null;

  tick(): void {
    for (const f of this.furnaces.values()) {
      const { litChanged, changed } = f.tick();
      if (litChanged) {
        // Swap to the lit/unlit twin, keeping the facing.
        const def = getBlock(this.world.getBlock(f.x, f.y, f.z));
        const twin = def.litTwin ? blockByName(def.litTwin) : undefined;
        if (twin) this.world.setBlock(f.x, f.y, f.z, twin.id);
      }
      if (changed) this.markDirty(f);
      if (f.version !== f.told) { f.told = f.version; this.touched?.(f.x, f.y, f.z); }
    }
    for (const b of this.stands.values()) {
      const { changed, brewed } = b.tick((s) => this.spill(b.x, b.y, b.z, s));
      // The block shows which places have a bottle on them.
      const id = this.world.getBlock(b.x, b.y, b.z);
      if (STAND_BOTTLES[id] >= 0 && STAND_BOTTLES[id] !== b.bottles) { this.world.setBlock(b.x, b.y, b.z, BREWING_STANDS[b.bottles]); this.markDirty(b); }
      if (brewed) this.brewed(b.x, b.y, b.z);
      if (changed) this.markDirty(b);
      if (b.version !== b.told) { b.told = b.version; this.touched?.(b.x, b.y, b.z); }
    }
    if (this.hoppers.size) this.runHoppers?.(this.hoppers);
    if (this.spawnerWorld) for (const s of this.spawners.values()) if (s.tick(this.spawnerWorld)) this.markDirty(s);
    this.ticks++;
    if (this.hiveHost) for (const h of this.hives.values()) {
      if (h.bees.length === 0) continue;
      // vanilla BeehiveBlockEntity.serverTick: now and then one hears them at work in there.
      if (Math.random() < 0.005) this.humming?.(h.x, h.y, h.z);
      const fire = this.ticks % 20 === 0 && h.nearFire(this.world); // vanilla: fire beside it drives them out
      if (fire ? h.empty(this.hiveHost).length > 0 : h.tick(this.hiveHost)) this.markDirty(h);
    }
  }

  /** What something holds is another than it was: a comparator may read it. */
  touched: ((x: number, y: number, z: number) => void) | null = null;

  markDirty(f: { x: number; z: number }): void {
    const c = this.world.getChunk(Math.floor(f.x / CHUNK_SIZE), Math.floor(f.z / CHUNK_SIZE));
    if (c) { c.dirty = true; c.modified = true; }
  }

  chunkLoaded(chunk: Chunk): void {
    const saved = chunk.blockEntities as unknown as (SavedBlockEntity | SavedMoving)[] | null;
    chunk.blockEntities = null;
    if (!saved) return;
    for (const s of saved) {
      if (![s.x, s.y, s.z].every(Number.isInteger)) continue;
      if (s.type === 'moving') this.moveOn(s); else if (this.take(s)) chunk.dirty = chunk.modified = true;
    }
  }
  /** Put what a loot table gives into a chest that stands there. */
  fill(x: number, y: number, z: number, loot: string, seed: number): void { this.take({ type: 'chest', x, y, z, items: [], loot, seed } as unknown as SavedBlockEntity); }
  /** Take what was saved to the block it belongs to, if that is there; true when it is another than it was saved as. */
  private take(s: SavedBlockEntity): boolean {
    const at = key(s.x, s.y, s.z), id = this.world.getBlock(s.x, s.y, s.z);
    switch (s.type) {
      case 'chest': {
        if (!holdsItems(id)) return false;
        const c = Chest.load(s, id), { loot, seed } = s as { loot?: string; seed?: number }, fresh = !!loot && Object.hasOwn(LOOT, loot);
        // One a structure came with: what is in it is settled now, and from then on it is a chest like any other.
        if (fresh) fillChest(c.items, loot, seed ?? 0, (to) => this.charts(to, s.x, s.z));
        this.keep(c);
        return fresh;
      }
      case 'data': { const kind = dataKind(id); if (kind) this.kept.set(at, { type: 'data', x: s.x, y: s.y, z: s.z, data: loadData(kind, s.data, stackOf), version: 1, since: -1 }); return false; }
      case 'spawner': if (id === SPAWNER) this.spawners.set(at, MobSpawner.load(s)); return true;
      case 'hive': if (HIVE_STATE[id]) this.hives.set(at, Hive.load(s)); return false;
      case 'brewer': if (STAND_BOTTLES[id] >= 0) this.stands.set(at, BrewingStand.load(s)); return false;
      case 'command': if (commands(id)) this.cells.set(at, CommandCell.load(s)); return false;
      case 'furnace': if (getBlock(id).menu === 'furnace') this.furnaces.set(at, Furnace.load(s, furnaceKind(id))); return false;
      default: return false;
    }
  }

  // --- For commands ---------------------------------------------------------------
  /** What the block here holds, as it would be saved; null when it holds nothing. */
  savedAt(x: number, y: number, z: number): SavedBlockEntity | null {
    const at = key(x, y, z), k = this.kept.get(at);
    if (k) return { type: 'data', x, y, z, data: structuredClone(k.data) };
    return (this.furnaces.get(at) ?? this.chests.get(at) ?? this.hives.get(at) ?? this.stands.get(at) ?? this.spawners.get(at) ?? this.cells.get(at))?.save() ?? null;
  }
  /** What the block here holds is gone, and nobody gets it. The block has something new and empty in its place if it is still there. */
  forget(x: number, y: number, z: number): void {
    const at = key(x, y, z), id = this.world.getBlock(x, y, z), kind = dataKind(id);
    for (const all of [this.furnaces, this.chests, this.hives, this.stands, this.spawners, this.cells] as Map<string, { removed: boolean }>[]) { const e = all.get(at); if (e) { e.removed = true; all.delete(at); if (e instanceof Hopper) this.hoppers.delete(e); } }
    this.kept.delete(at);
    this.furnaceAt(x, y, z, true);
    if (holderOf(id) === HOPPER_BOX) this.chestAt(x, y, z);
    if (id === SPAWNER) this.spawners.set(at, new MobSpawner(x, y, z));
    if (kind) this.kept.set(at, { type: 'data', x, y, z, data: freshData(kind), version: 1, since: -1 });
    this.markDirty({ x, z });
  }
  /** The block here holds what was saved somewhere, maybe at another place. */
  putAt(x: number, y: number, z: number, saved: SavedBlockEntity): void {
    this.forget(x, y, z);
    this.take({ ...structuredClone(saved), x, y, z });
    const k = this.kept.get(key(x, y, z));
    if (k) this.changed(k); else this.filled({ x, y, z });
  }

  /** A block that was on its way goes on from where it was. */
  private moveOn(s: SavedMoving): void {
    const id = BLOCKS.findIndex((b) => b.name === s.block), { x, y, z, dir, extending, source, progress } = s;
    if (this.world.getBlock(x, y, z) !== MOVING) return;
    if (id <= AIR || !(dir >= 0 && dir < 6) || (source && RS_STATE[id]?.kind !== (extending ? 'head' : 'piston'))) { this.world.setBlock(x, y, z, AIR); return; }
    this.world.moving.add({ x, y, z, id, dir, extending: !!extending, source: !!source, group: this.world.moving.newGroup() }, progress === 0.5 || progress === 1 ? progress : 0);
  }

  /** Put the chunk's block entities into `chunk.blockEntities`; `unload` also forgets them. */
  storeInChunk(chunk: Chunk, unload: boolean): void {
    const list: (SavedBlockEntity | SavedMoving)[] = [];
    for (const f of [...this.furnaces.values(), ...this.chests.values(), ...this.hives.values(), ...this.stands.values(), ...this.spawners.values(), ...this.cells.values()]) {
      if (Math.floor(f.x / CHUNK_SIZE) !== chunk.cx || Math.floor(f.z / CHUNK_SIZE) !== chunk.cz) continue;
      list.push(f.save());
      if (unload) { f.removed = true; if (f instanceof Hopper) this.hoppers.delete(f); (f.type === 'chest' ? this.chests : f.type === 'hive' ? this.hives : f.type === 'brewer' ? this.stands : f.type === 'spawner' ? this.spawners : f.type === 'command' ? this.cells : this.furnaces).delete(key(f.x, f.y, f.z)); }
    }
    for (const [k, d] of this.kept) {
      if (Math.floor(d.x / CHUNK_SIZE) !== chunk.cx || Math.floor(d.z / CHUNK_SIZE) !== chunk.cz) continue;
      list.push({ type: 'data', x: d.x, y: d.y, z: d.z, data: structuredClone(d.data) });
      if (unload) this.kept.delete(k);
    }
    for (const m of this.world.moving.inChunk(chunk.cx, chunk.cz)) list.push(saveMoving(m));
    chunk.blockEntities = list.length > 0 ? (list as unknown as Chunk['blockEntities']) : null;
    if (list.length > 0 && unload) chunk.dirty = true;
  }
}

/** All block ids that are furnaces (for tests and tools). */
export const FURNACE_BLOCKS = BLOCKS.filter((b) => b.menu === 'furnace').map((b) => b.id);
