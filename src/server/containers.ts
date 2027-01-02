import { copyStack, fitsInBox, maxStack, sameItem, type ItemStack } from '../inventory/Inventory';
import { BREWING_FUEL, isIngredient } from '../inventory/brewing';
import { discOf } from '../inventory/discs';
import { getItem } from '../inventory/items';
import { fuelTicks } from '../inventory/recipes';
import { BLOCKS, CHEST_STATE, COMPOST_LEVEL, HIVE_STATE, IS_SHULKER_BOX, RS_STATE, STAND_BOTTLES } from '../world/blocks';
import { fullCube } from '../world/rules';
import { shelves } from '../world/uses';
import { DOWN, DX, DY, DZ, UP, wayOf } from '../world/signals';
import { FURNACE_FUEL, FURNACE_INPUT, FURNACE_OUTPUT, HOPPER_WAIT, type Chest, type Hopper } from './blockEntities';
import { BREW_FUEL, BREW_INGREDIENT } from './brewingStand';
import { compostChance } from './composting';
import { crafterTakes } from './restUses';
import type { ItemEntity } from './entities';
import type { GameServer } from './GameServer';

type Slot = ItemStack | null;

/**
 * Anything that hoppers and droppers put things into and take them from
 * (vanilla Container and WorldlyContainer): what its places hold, which of
 * them are reached from which side, and what goes there.
 */
export interface Container {
  readonly size: number;
  get(i: number): Slot;
  /** Put a stack in a place, or nothing. `changed` still has to be called. */
  set(i: number, s: Slot): void;
  /** The places reached from a side (signals.ts), in the order they are tried. */
  reach(side: number): readonly number[];
  mayPut(i: number, s: ItemStack, side: number): boolean;
  mayTake(i: number, s: ItemStack, side: number, into: Container): boolean;
  /** What it holds is another than it was: it is saved, shown and read anew. */
  changed(): void;
  /** Of a hopper that is a block. */
  readonly hopper?: Hopper;
}

const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const COUNTS: number[][] = [];
/** Every place, whatever the side. */
export const all = (n: number): readonly number[] => COUNTS[n] ??= upTo(n);

/** Something whose every place takes anything from any side: chests, barrels, hoppers, dispensers, carts. */
export function box(parts: readonly { items: Slot[] }[], changed: () => void, hopper?: Hopper, picky = false): Container {
  const each = parts[0].items.length;
  return {
    size: each * parts.length, hopper,
    get: (i) => parts[Math.floor(i / each)].items[i % each],
    set: (i, s) => { parts[Math.floor(i / each)].items[i % each] = s; },
    reach: () => all(each * parts.length),
    mayPut: picky ? (_, s) => fitsInBox(s.item) : () => true,
    mayTake: () => true,
    changed,
  };
}

const NOWHERE: readonly number[] = [], INPUT = [FURNACE_INPUT], FUEL = [FURNACE_FUEL], UNDER = [FURNACE_OUTPUT, FURNACE_FUEL];
const STAND_TOP = [BREW_INGREDIENT], STAND_SIDE = [0, 1, 2, BREW_FUEL], STAND_UNDER = [0, 1, 2, BREW_INGREDIENT];

/** What holds things at a place, with every half of a double chest; null when nothing does. */
export function containerAt(s: GameServer, x: number, y: number, z: number): Container | null {
  const w = s.world, id = w.getBlockOr(x, y, z, 0);
  if (!id) return null;
  const be = s.blockEntities;
  if (CHEST_STATE[id]) {
    // (With something on its lid too: vanilla asks for it with `override`.)
    const parts = (s.chestParts(x, y, z, true) ?? []).filter((c): c is Chest => !!c);
    return parts.length ? box(parts, () => { for (const p of parts) { p.version++; be.filled(p); } }) : null;
  }
  const c = be.chestAt(x, y, z);
  if (c) return box([c], () => { c.version++; be.filled(c); }, RS_STATE[id]?.kind === 'hopper' ? c as Hopper : undefined, IS_SHULKER_BOX[id] === 1);
  if (BLOCKS[id].menu === 'furnace') {
    const f = be.furnaceAt(x, y, z, true)!;
    return {
      size: 3, get: (i) => f.items[i],
      set: (i, st) => { const was = f.items[i]; f.items[i] = st; if (i === FURNACE_INPUT) f.inputChanged(was); },
      reach: (side) => (side === DOWN ? UNDER : side === UP ? INPUT : FUEL),
      mayPut: (i, st) => i === FURNACE_INPUT || (i === FURNACE_FUEL && (fuelTicks(st.item) > 0 || (st.item === 'blockbound:bucket' && f.items[i]?.item !== 'blockbound:bucket'))),
      // vanilla: what still burns is not drawn out from under it, only an empty bucket.
      mayTake: (i, st, side) => side !== DOWN || i !== FURNACE_FUEL || st.item === 'blockbound:bucket' || st.item === 'blockbound:water_bucket',
      changed: () => { f.told = ++f.version; be.filled(f); },
    };
  }
  if (STAND_BOTTLES[id] >= 0) {
    const b = be.standAt(x, y, z)!;
    return {
      size: 5, get: (i) => b.items[i], set: (i, st) => { b.items[i] = st; },
      reach: (side) => (side === UP ? STAND_TOP : side === DOWN ? STAND_UNDER : STAND_SIDE),
      mayPut: (i, st) => (i === BREW_INGREDIENT ? isIngredient(st.item) : i === BREW_FUEL ? st.item === BREWING_FUEL : !b.items[i] && (st.item === 'blockbound:glass_bottle' || !!getItem(st.item)?.potion)),
      mayTake: (i, st) => i !== BREW_INGREDIENT || st.item === 'blockbound:glass_bottle',
      changed: () => { b.told = ++b.version; be.filled(b); },
    };
  }
  const level = COMPOST_LEVEL[id];
  if (level >= 0) {
    // vanilla ComposterBlock.getContainer: something to compost from above, bone meal out below.
    let inside: Slot = level === 8 ? { item: 'blockbound:bone_meal', count: 1 } : null, put: Slot = null;
    return {
      size: 1, get: () => inside,
      set: (_, st) => { if (inside && !st) { inside = null; s.composterEmptied(x, y, z); } else put = st; },
      reach: (side) => (level === 8 ? (side === DOWN ? INPUT : NOWHERE) : level < 7 && side === UP ? INPUT : NOWHERE),
      mayPut: (_, st) => !put && compostChance(st.item) > 0,
      mayTake: () => level === 8,
      changed: () => { if (put) s.compostHere(x, y, z, put.item); put = null; },
    };
  }
  const k = be.keptAt(x, y, z), d = k?.data;
  if (d?.kind === 'jukebox') return {
    size: 1, get: () => d.disc,
    set: (_, st) => { d.disc = st; k!.since = st ? s.tickCount : -1; s.redstone.gaveOther(x, y, z); },
    reach: () => INPUT,
    mayPut: (_, st) => !d.disc && !!discOf(st.item),
    mayTake: (_i, _s, _d, into) => all(into.size).some((i) => !into.get(i)),
    changed: () => be.changed(k!),
  };
  // vanilla ChiseledBookShelfBlockEntity: a book in each place, and the block shows which are taken.
  if (d?.kind === 'books') return {
    size: 6, get: (i) => d.items[i], set: (i, st) => s.uses.rest.shelve(k!, i, st), reach: () => all(6),
    mayPut: (i, st) => !d.items[i] && shelves(st.item) && st.count === 1,
    mayTake: (_i, st, _d, into) => all(into.size).some((i) => { const o = into.get(i); return !o || (sameItem(o, st) && o.count < maxStack(o.item)); }),
    changed: () => be.changed(k!),
  };
  if (d?.kind === 'crafter') return { size: 9, get: (i) => d.items[i], set: (i, st) => { d.items[i] = st; }, reach: () => all(9), mayPut: (i, st) => crafterTakes(d, i, st), mayTake: () => true, changed: () => be.changed(k!) };
  if (d?.kind === 'shelf') return { size: 3, get: (i) => d.items[i], set: (i, st) => { d.items[i] = st; }, reach: () => all(3), mayPut: () => true, mayTake: () => true, changed: () => be.changed(k!) };
  return null;
}

/**
 * Put a stack into a container from one of its sides (vanilla
 * HopperBlockEntity.addItem). What does not fit is given back; `s` itself is
 * used up as far as it went in.
 */
export function insert(from: Container | null, to: Container, s: ItemStack, side: number): Slot {
  for (const i of to.reach(side)) {
    if (s.count <= 0) return null;
    if (!to.mayPut(i, s, side)) continue;
    const there = to.get(i), h = to.hopper, empty = !!h && h.items.every((it) => !it);
    if (!there) {
      to.set(i, copyStack(s));
      s.count = 0;
    } else {
      const n = Math.min(s.count, maxStack(there.item) - there.count);
      if (n <= 0 || !sameItem(there, s)) continue;
      there.count += n;
      s.count -= n;
    }
    // A hopper that was empty rests before it passes this on; one that had its turn after the giver, a tick less.
    if (h && empty && h.wait <= HOPPER_WAIT) h.wait = HOPPER_WAIT - (from?.hopper && h.turn >= from.hopper.turn ? 1 : 0);
    to.changed();
  }
  return s.count > 0 ? s : null;
}

/** Move one thing from a place of one container into another; true when it went. Nothing of it is ever in both, or in neither. */
function moveOne(from: Container, i: number, to: Container, side: number): boolean {
  const s = from.get(i);
  if (!s) return false;
  if (insert(from, to, copyStack(s, 1), side)) return false;
  if (s.count > 1) s.count--; else from.set(i, null);
  from.changed();
  return true;
}

/** Hoppers (vanilla HopperBlockEntity): once every eight ticks one thing on and one thing in, while no signal stops them. */
export class Hoppers {
  private items = new Map<string, ItemEntity[]>();
  private listed = -1;
  /** Counters for tests and measuring. */
  stats = { looked: 0, moved: 0 };

  constructor(private s: GameServer) {}

  run(hoppers: Iterable<Hopper>): void {
    const { world: w } = this.s, now = this.s.tickCount;
    for (const h of [...hoppers]) {
      if (h.removed) continue;
      h.wait--;
      h.turn = now;
      if (h.wait > 0) continue;
      h.wait = 0;
      const st = RS_STATE[w.getBlockOr(h.x, h.y, h.z, 0)];
      if (st?.kind !== 'hopper' || !st.enabled) continue;
      // At the edge of what is loaded nothing is known of what stands there: it waits.
      const a = h.x & 15, b = h.z & 15;
      if ((a === 0 || a === 15 || b === 0 || b === 15) && !w.settled(h.x, h.z, 1)) continue;
      this.stats.looked++;
      const me = this.of(h);
      let did = !h.items.every((it) => !it) && this.push(me, h.x, h.y, h.z, wayOf(st.facing));
      if (h.items.some((it) => !it || it.count < maxStack(it.item))) did = this.pull(me, h.x + 0.5, h.y, h.z + 0.5, true) || did;
      if (!did) continue;
      h.wait = HOPPER_WAIT;
      this.stats.moved++;
      this.s.blockEntities.markDirty(h);
    }
  }
  private of(h: Hopper): Container { return box([h], () => { h.version++; this.s.blockEntities.filled(h); }, h); }

  /** One thing into what it points at. */
  private push(me: Container, x: number, y: number, z: number, dir: number): boolean {
    const to = this.s.containerNear(x + DX[dir], y + DY[dir], z + DZ[dir]);
    if (!to) return false;
    const side = dir ^ 1;
    if (to.reach(side).every((i) => { const s = to.get(i); return s && s.count >= maxStack(s.item); })) return false;
    for (let i = 0; i < me.size; i++) if (me.get(i) && moveOne(me, i, to, side)) return true;
    return false;
  }

  /** One thing out of what is above, or a stack that lies on top, if there is nothing (vanilla suckInItems); `x`, `z` its middle and `y` its foot. */
  pull(me: Container, x: number, y: number, z: number, block: boolean): boolean {
    const { world: w } = this.s, bx = Math.floor(x), by = Math.floor(block ? y + 1 : y + 1.5), bz = Math.floor(z), above = w.getBlockOr(bx, by, bz, 0), from = this.s.containerNear(bx, by, bz);
    if (from) {
      for (const i of from.reach(DOWN)) { const s = from.get(i); if (s && from.mayTake(i, s, DOWN, me) && moveOne(from, i, me, -1)) return true; }
      return false;
    }
    if (block && fullCube(above) && !HIVE_STATE[above]) return false;
    for (const e of this.lying(x, y, z)) if (this.swallow(me, e)) return true;
    return false;
  }

  /** One that rolls picks up what it touches, a little beyond its sides (vanilla MinecartHopper.suckInItems). */
  sweep(me: Container, m: { x: number; y: number; z: number; width: number; height: number }): boolean {
    const h = m.width / 2 + 0.25 + 0.125;
    for (const e of [...this.s.entities.items.values()]) if (Math.abs(e.x - m.x) < h && Math.abs(e.z - m.z) < h && e.y < m.y + m.height && e.y + 0.25 > m.y && this.swallow(me, e)) return true;
    return false;
  }

  /** A stack lying about goes in, or as much of it as there is room for. */
  swallow(me: Container, e: ItemEntity): boolean {
    if (e.removed || e.stack.count <= 0) return false;
    const had = e.stack.count, left = insert(null, me, copyStack(e.stack), -1);
    if (!left) { this.s.entities.remove(e); return true; }
    if (left.count === had) return false;
    e.stack = left;
    e.stackChanged = true;
    return true;
  }

  /** The stacks in the bowl of a hopper and in the block above it. */
  *lying(x: number, y: number, z: number): Iterable<ItemEntity> {
    if (this.listed !== this.s.tickCount) {
      // Where each of them could be reached from.
      this.listed = this.s.tickCount;
      this.items.clear();
      for (const e of this.s.entities.items.values()) {
        const seen = new Set<string>();
        for (const dx of [-0.125, 0.125]) for (const dz of [-0.125, 0.125]) seen.add(`${Math.floor(e.x + dx)},${Math.floor(e.z + dz)}`);
        for (const k of seen) { const at = this.items.get(k); if (at) at.push(e); else this.items.set(k, [e]); }
      }
    }
    for (const e of this.items.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
      if (e.y + 0.25 > y + 11 / 16 && e.y < y + 2 && Math.abs(e.x - x) < 0.625 && Math.abs(e.z - z) < 0.625) yield e;
    }
  }
}
