import type { World } from '../world/World';
import type { Chunk } from '../world/Chunk';
import { BLOCKS, blockByName, getBlock } from '../world/blocks';
import { copyStack, maxStack, sameItem, sanitize, type ItemStack } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { findSmeltingRecipe, fuelTicks } from '../inventory/recipes';
import { CHUNK_SIZE } from '../world/constants';

export const FURNACE_INPUT = 0, FURNACE_FUEL = 1, FURNACE_OUTPUT = 2;

export interface SavedFurnace {
  type: 'furnace';
  x: number; y: number; z: number;
  items: (ItemStack | null)[];
  litTime: number;
  litDuration: number;
  cookTime: number;
  cookTotal: number;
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

  constructor(readonly x: number, readonly y: number, readonly z: number) {}

  get lit(): boolean {
    return this.litTime > 0;
  }

  /** Called when the input slot changes: a different item restarts cooking. */
  inputChanged(prev: ItemStack | null): void {
    const now = this.items[FURNACE_INPUT];
    if (!now || !prev || !sameItem(now, prev)) {
      this.cookTotal = now ? findSmeltingRecipe(now.item)?.time ?? 200 : 200;
      this.cookTime = 0;
    }
    this.version++;
  }

  private canBurn(): { result: string } | null {
    const input = this.items[FURNACE_INPUT];
    if (!input) return null;
    const recipe = findSmeltingRecipe(input.item);
    if (!recipe) return null;
    const out = this.items[FURNACE_OUTPUT];
    if (!out) return { result: recipe.result };
    if (out.item !== recipe.result || out.damage) return null;
    return out.count < maxStack(out.item) ? { result: recipe.result } : null;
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
          const inp = this.items[FURNACE_INPUT]!;
          inp.count--;
          if (inp.count <= 0) this.items[FURNACE_INPUT] = null;
          this.cookTotal = this.items[FURNACE_INPUT] ? findSmeltingRecipe(this.items[FURNACE_INPUT]!.item)?.time ?? 200 : 200;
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
    };
  }

  static load(s: SavedFurnace): Furnace {
    const f = new Furnace(s.x, s.y, s.z);
    f.items = [0, 1, 2].map((i) => {
      const st = s.items?.[i];
      return st && getItem(st.item) && st.count > 0 ? sanitize(st) : null;
    });
    f.litTime = Math.max(0, s.litTime | 0);
    f.litDuration = Math.max(0, s.litDuration | 0);
    f.cookTime = Math.max(0, s.cookTime | 0);
    f.cookTotal = Math.max(1, s.cookTotal | 0 || 200);
    return f;
  }
}

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

/**
 * Block entities (furnaces) of loaded chunks. Like entities, they are saved
 * with their chunk and restored when it loads. A furnace whose block is
 * removed drops its contents.
 */
export class BlockEntityManager {
  readonly furnaces = new Map<string, Furnace>();
  /** Spill items into the world (set by the server). */
  spill: (x: number, y: number, z: number, stack: ItemStack) => void = () => undefined;

  constructor(private world: World) {
    world.onBlockChanged((ch) => {
      const was = getBlock(ch.prev).menu === 'furnace', now = getBlock(ch.id).menu === 'furnace';
      if (was && !now) this.removeFurnace(ch.x, ch.y, ch.z, true);
      else if (!was && now) this.furnaceAt(ch.x, ch.y, ch.z, true);
    });
  }

  furnaceAt(x: number, y: number, z: number, create = false): Furnace | null {
    let f = this.furnaces.get(key(x, y, z)) ?? null;
    if (!f && create && getBlock(this.world.getBlock(x, y, z)).menu === 'furnace') {
      f = new Furnace(x, y, z);
      this.furnaces.set(key(x, y, z), f);
    }
    return f;
  }

  private removeFurnace(x: number, y: number, z: number, drop: boolean): void {
    const f = this.furnaces.get(key(x, y, z));
    if (!f) return;
    f.removed = true;
    this.furnaces.delete(key(x, y, z));
    if (drop) for (const s of f.items) if (s) this.spill(x, y, z, s);
  }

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
    }
  }

  markDirty(f: Furnace): void {
    const c = this.world.getChunk(Math.floor(f.x / CHUNK_SIZE), Math.floor(f.z / CHUNK_SIZE));
    if (c) { c.dirty = true; c.modified = true; }
  }

  chunkLoaded(chunk: Chunk): void {
    const saved = chunk.blockEntities as unknown as SavedFurnace[] | null;
    chunk.blockEntities = null;
    if (!saved) return;
    for (const s of saved) {
      if (s.type !== 'furnace' || ![s.x, s.y, s.z].every(Number.isInteger)) continue;
      if (getBlock(this.world.getBlock(s.x, s.y, s.z)).menu !== 'furnace') continue;
      this.furnaces.set(key(s.x, s.y, s.z), Furnace.load(s));
    }
  }

  /** Put the chunk's block entities into `chunk.blockEntities`; `unload` also forgets them. */
  storeInChunk(chunk: Chunk, unload: boolean): void {
    const list: SavedFurnace[] = [];
    for (const f of this.furnaces.values()) {
      if (Math.floor(f.x / CHUNK_SIZE) !== chunk.cx || Math.floor(f.z / CHUNK_SIZE) !== chunk.cz) continue;
      list.push(f.save());
      if (unload) { f.removed = true; this.furnaces.delete(key(f.x, f.y, f.z)); }
    }
    chunk.blockEntities = list.length > 0 ? (list as unknown as Chunk['blockEntities']) : null;
    if (list.length > 0 && unload) chunk.dirty = true;
  }
}

/** All block ids that are furnaces (for tests and tools). */
export const FURNACE_BLOCKS = BLOCKS.filter((b) => b.menu === 'furnace').map((b) => b.id);
