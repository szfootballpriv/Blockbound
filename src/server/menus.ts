import { staysInGrid } from '../inventory/books';
import { enchantLevel } from '../inventory/enchantments';
import { bundleClick, pointAt } from '../inventory/bundles';
import { ARMOR_COUNT, ARMOR_SLOT_BASE, OFFHAND_SLOT, HOTBAR_SIZE, INVENTORY_SIZE, copyStack, fitsInBox, maxStack, sameItem, type Inventory, type ItemStack } from '../inventory/Inventory';
import { ARMOR_SLOTS, getItem, wornOn } from '../inventory/items';
import { type CraftingRecipe, STONECUTTING, craftingResult, cutCount, findCraftingRecipe, fuelTicks } from '../inventory/recipes';
import { choose, layOut, plain, stockOf } from '../inventory/recipeBook';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type MenuKind, type MenuSnapshot } from '../game/protocol';
import { priceOf, soldOut, type Offer } from '../mobs/trades';
import type { Mob } from './mobs/Mob';
import { changed as gearChanged, wearsOn } from './mobs/horse';
import { FURNACE_FUEL, FURNACE_INPUT, FURNACE_OUTPUT, type Chest, type Furnace } from './blockEntities';

/** What a menu needs from its player. */
export interface MenuOwner {
  inventory: Inventory;
  /** Throw a stack into the world in front of the player. */
  drop(stack: ItemStack): void;
  /** Experience for the player, as orbs at their feet. */
  gainXp?(amount: number): void;
  rand?(): number;
  /** In creative, where nothing costs levels and curses do not bind. */
  creative?(): boolean;
  /** Their levels, and what the enchanting table has in store for them until they use one. */
  levels?: { have(): number; spend(levels: number): void; seed(): number; reseed(): void };
  /** False: no more of this may be made here. */
  mayMake?(item: string): boolean;
  /** Called after an item is crafted or smelted out (exhaustion, stats). */
  onCrafted?(stack: ItemStack): void;
  /** Worn armor changed (equip sound, HUD): the slot index 0-3 and what was there before. */
  onArmorChanged?(slot: number, before: ItemStack | null, after: ItemStack | null): void;
}

type SlotKind = 'normal' | 'result' | 'fuel' | 'output';

let nextMenuId = 1;

/**
 * Server-side container menu (vanilla AbstractContainerMenu). Slots are
 * addressed like the protocol: 0-35 player inventory, 100+i the menu's own.
 * The player's cursor stack is `inventory.cursor`.
 */
export abstract class Menu {
  readonly id = nextMenuId++;
  abstract readonly kind: MenuKind;
  constructor(protected owner: MenuOwner) {}

  /** The menu's own slots (not the player inventory). */
  abstract readonly slots: (ItemStack | null)[];
  protected abstract slotKind(i: number): SlotKind;
  protected abstract mayPlace(i: number, stack: ItemStack): boolean;
  /** Shift-click from the player inventory: menu slots to try, or null to move hotbar <-> main. */
  protected abstract quickMoveTargets(stack: ItemStack): number[] | null;
  /**
   * Shift-click from a menu slot, in which order the player's slots fill: the
   * main inventory first ('main'); or the hotbar from its far end, as vanilla
   * does ('end'); or from its front, which is where things made here go.
   */
  protected quickMoveBack(i: number): 'main' | 'end' | 'front' { return this.slotKind(i) === 'result' || this.slotKind(i) === 'output' ? 'front' : 'main'; }
  protected changed(_i: number, _prev: ItemStack | null): void { /* recompute results etc. */ }
  /** Taking from a result slot (crafting) consumes ingredients. */
  protected onTakeResult(_i: number, _taken: ItemStack): void { /* crafting only */ }
  /** Can the result be taken, and not only looked at? */
  protected mayTake(_i: number): boolean { return true; }
  /** Something was taken from an output slot (a furnace's). */
  protected onTakeOutput(): void { /* furnaces only */ }
  /** Shift-clicked stacks only ever go into the menu, never between the hotbar and the rest (containers). */
  protected get menuOnly(): boolean { return false; }
  /** Where a menu slot's stack is kept. */
  protected write(i: number, s: ItemStack | null): void { this.slots[i] = s; }
  /** Moves when what the menu shows changes by itself or through someone else. */
  get version(): number { return 0; }
  abstract stillValid(): boolean;
  abstract snapshot(): MenuSnapshot;
  /** The slots whose stacks belong to the player and go back to them when it closes (crafting grids, trades). */
  protected readonly lent: readonly number[] = [];
  /** Those stacks. */
  loose(): ItemStack[] { return this.lent.map((i) => this.slots[i]).filter((s): s is ItemStack => !!s); }
  /** Return what the menu holds for the player when it closes; furnaces and chests keep theirs. */
  close(): void {
    for (const i of this.lent) {
      const s = this.slots[i];
      if (!s) continue;
      const left = this.inv.addStack(s);
      if (left > 0) this.owner.drop(copyStack(s, left));
      this.slots[i] = null;
    }
  }
  /** A line was chosen (a cut, a trade). */
  choose(_index: number): void { /* most menus have none */ }
  /** Go on from what another one of these showed: whoever plays far from the server has a copy of their own (net/bag.ts). */
  restore(s: MenuSnapshot): void { s.slots.forEach((x, i) => { if (i < this.slots.length) this.write(i, x && copyStack(x)); }); }

  /** The player's own inventory screen shows the four armor slots (addresses 36-39). */
  protected get armorSlots(): boolean { return false; }

  protected get inv(): Inventory {
    return this.owner.inventory;
  }

  private static isArmorAddr(addr: number): boolean {
    return addr >= ARMOR_SLOT_BASE && addr < ARMOR_SLOT_BASE + ARMOR_COUNT;
  }

  /** May this stack go into the armor slot at `addr` (vanilla ArmorSlot.mayPlace)? */
  private static fitsArmor(addr: number, stack: ItemStack): boolean {
    return wornOn(stack.item) === ARMOR_SLOTS[addr - ARMOR_SLOT_BASE];
  }

  private getAt(addr: number): ItemStack | null {
    if (Menu.isArmorAddr(addr)) return this.inv.armor[addr - ARMOR_SLOT_BASE] ?? null;
    if (addr === OFFHAND_SLOT) return this.inv.offhand;
    return addr < MENU_SLOT_BASE ? this.inv.slots[addr] ?? null : this.slots[addr - MENU_SLOT_BASE] ?? null;
  }

  private setAt(addr: number, s: ItemStack | null): void {
    if (s && s.count <= 0) s = null;
    if (Menu.isArmorAddr(addr)) {
      const i = addr - ARMOR_SLOT_BASE, before = this.inv.armor[i] ?? null;
      this.inv.armor[i] = s;
      this.owner.onArmorChanged?.(i, before, s);
      return;
    }
    if (addr < MENU_SLOT_BASE) { this.inv.put(addr, s); return; }
    const i = addr - MENU_SLOT_BASE;
    const prev = this.slots[i];
    this.write(i, s);
    this.changed(i, prev);
  }

  private validAddr(addr: number): boolean {
    if (!Number.isInteger(addr)) return false;
    if (addr >= 0 && addr < INVENTORY_SIZE) return true;
    if (Menu.isArmorAddr(addr) || addr === OFFHAND_SLOT) return this.armorSlots;
    const i = addr - MENU_SLOT_BASE;
    return i >= 0 && i < this.slots.length;
  }

  click(addr: number, button: 0 | 1, shift: boolean): void {
    const inv = this.inv;
    if (addr === SLOT_OUTSIDE) {
      const c = inv.cursor;
      if (!c) return;
      if (button === 0) { this.owner.drop(c); inv.cursor = null; } else { this.owner.drop(copyStack(c, 1)); c.count--; if (c.count <= 0) inv.cursor = null; }
      return;
    }
    if (!this.validAddr(addr)) return;
    const menuSlot = addr >= MENU_SLOT_BASE ? addr - MENU_SLOT_BASE : -1;
    const kind: SlotKind = menuSlot >= 0 ? this.slotKind(menuSlot) : 'normal';
    // A piece with the Curse of Binding stays on until it breaks or its wearer dies (vanilla ArmorSlot.mayPickup).
    if (Menu.isArmorAddr(addr) && enchantLevel(this.getAt(addr), 'binding_curse') && !this.owner.creative?.()) return;
    if (shift) { this.point(addr, -1); this.quickMove(addr); return; }
    const s = this.getAt(addr), c = inv.cursor;
    const may = (st: ItemStack) => (Menu.isArmorAddr(addr) ? Menu.fitsArmor(addr, st) : menuSlot < 0 || this.mayPlace(menuSlot, st));
    const max = (item: string) => Math.min(maxStack(item), menuSlot >= 0 ? this.slotMax(menuSlot) : Menu.isArmorAddr(addr) ? 1 : 64);
    const made = kind === 'result' || kind === 'output', b = made && s && !this.mayTake(menuSlot) ? null : bundleClick(c, s, button, made, may, max);
    if (b) {
      inv.cursor = b.c;
      if (b.s === s) return;
      const taken = made && copyStack(s!);
      if (kind === 'result') { this.onTakeResult(menuSlot, taken as ItemStack); return; }
      this.setAt(addr, b.s);
      if (made) { this.onTakeOutput(); this.owner.onCrafted?.(taken as ItemStack); }
      return;
    }

    if (made) {
      // Take-only: the whole stack goes to the cursor if it fits there.
      if (!s || !this.mayTake(menuSlot)) return;
      if (c && (!sameItem(c, s) || c.count + s.count > maxStack(s.item))) return;
      const taken = copyStack(s);
      if (c) c.count += s.count; else inv.cursor = copyStack(s);
      if (kind === 'result') this.onTakeResult(menuSlot, taken);
      else { this.setAt(addr, null); this.onTakeOutput(); this.owner.onCrafted?.(taken); }
      return;
    }
    if (button === 0) {
      if (!c) { if (s) { delete s.chosen; inv.cursor = s; this.setAt(addr, null); } return; }
      if (!s) { if (may(c)) { const n = Math.min(c.count, max(c.item)); this.setAt(addr, copyStack(c, n)); c.count -= n; if (c.count <= 0) inv.cursor = null; } return; }
      if (sameItem(s, c)) {
        const n = Math.min(max(s.item) - s.count, c.count);
        if (n > 0) { const prev = copyStack(s); s.count += n; c.count -= n; if (c.count <= 0) inv.cursor = null; if (menuSlot >= 0) this.changed(menuSlot, prev); }
        return;
      }
      if (may(c) && c.count <= max(c.item)) { this.setAt(addr, c); inv.cursor = s; }
      return;
    }
    // Right click.
    if (!c) {
      if (!s) return;
      const take = Math.ceil(s.count / 2);
      inv.cursor = copyStack(s, take);
      this.setAt(addr, s.count - take > 0 ? copyStack(s, s.count - take) : null);
      return;
    }
    if (!s) { if (may(c)) { this.setAt(addr, copyStack(c, 1)); c.count--; if (c.count <= 0) inv.cursor = null; } return; }
    if (sameItem(s, c)) {
      if (s.count < max(s.item)) { const prev = copyStack(s); s.count++; c.count--; if (c.count <= 0) inv.cursor = null; if (menuSlot >= 0) this.changed(menuSlot, prev); }
      return;
    }
    if (may(c) && c.count <= max(c.item)) { this.setAt(addr, c); inv.cursor = s; }
  }

  /** One of the things in the bundle there is pointed at, to come out next. */
  point(addr: number, index: number): void {
    if (this.validAddr(addr)) pointAt(this.getAt(addr), index);
  }

  /** What a slot is, and whether its stack may be taken out of it. */
  private taking(addr: number): { i: number; kind: SlotKind; may: boolean } {
    const i = addr >= MENU_SLOT_BASE ? addr - MENU_SLOT_BASE : -1, kind = i >= 0 ? this.slotKind(i) : 'normal';
    return { i, kind, may: (i < 0 || kind === 'normal' || this.mayTake(i)) && (!Menu.isArmorAddr(addr) || !enchantLevel(this.getAt(addr), 'binding_curse') || !!this.owner.creative?.()) };
  }

  /** A hotbar key or the offhand key over a slot: the two stacks change places (vanilla ClickType.SWAP). */
  swap(addr: number, to: number): void {
    const inv = this.inv;
    if (inv.cursor || !this.validAddr(addr) || addr === to || !((to >= 0 && to < HOTBAR_SIZE && Number.isInteger(to)) || to === OFFHAND_SLOT)) return;
    this.point(addr, -1);
    const mine = this.getAt(to), s = this.getAt(addr), { i, kind, may } = this.taking(addr);
    if ((!mine && !s) || (s && !may)) return;
    if (mine && (kind !== 'normal' || !(Menu.isArmorAddr(addr) ? Menu.fitsArmor(addr, mine) : i < 0 || this.mayPlace(i, mine)))) return;
    if (!mine) {
      const taken = copyStack(s!);
      this.setAt(to, copyStack(s!));
      if (kind === 'result') this.onTakeResult(i, taken);
      else { this.setAt(addr, null); if (kind === 'output') { this.onTakeOutput(); this.owner.onCrafted?.(taken); } }
      return;
    }
    const most = Math.min(maxStack(mine.item), i >= 0 ? this.slotMax(i) : Menu.isArmorAddr(addr) ? 1 : 64);
    if (mine.count <= most) { this.setAt(to, s); this.setAt(addr, mine); return; }
    // More of them than the slot holds: it takes what it can, and what was in it finds a place or falls.
    this.setAt(to, copyStack(mine, mine.count - most));
    this.setAt(addr, copyStack(mine, most));
    if (s) { const left = inv.addStack(s); if (left > 0) this.owner.drop(copyStack(s, left)); }
  }

  /** The drop key over a slot: one of its stack, or with Ctrl all, is thrown (vanilla ClickType.THROW). */
  throwOut(addr: number, all: boolean): void {
    if (this.inv.cursor || !this.validAddr(addr)) return;
    const { i, kind, may } = this.taking(addr), first = this.getAt(addr);
    if (!first || !may) return;
    if (kind === 'result') {
      // What is made comes out whole; with Ctrl, for as long as there is more of the same.
      const like = copyStack(first);
      for (let n = 0; n < (all ? 64 : 1); n++) {
        const r = this.slots[i];
        if (!r || !sameItem(r, like) || !this.mayTake(i)) return;
        const taken = copyStack(r);
        this.owner.drop(copyStack(r));
        this.onTakeResult(i, taken);
      }
      return;
    }
    const n = all ? first.count : 1, out = copyStack(first, n);
    this.setAt(addr, first.count > n ? copyStack(first, first.count - n) : null);
    this.owner.drop(copyStack(out));
    if (kind === 'output') { this.onTakeOutput(); this.owner.onCrafted?.(out); }
  }

  /** The most one slot holds, whatever the item (vanilla Slot.getMaxStackSize). */
  protected slotMax(_i: number): number { return 64; }

  /** Merge `stack` into the given addresses, then fill empty ones. Returns what is left. */
  private moveInto(stack: ItemStack, addrs: number[]): number {
    let left = stack.count;
    const max = maxStack(stack.item);
    for (const a of addrs) {
      if (left <= 0) break;
      const t = this.getAt(a);
      if (t && sameItem(t, stack) && t.count < max && (a < MENU_SLOT_BASE || this.slotMax(a - MENU_SLOT_BASE) >= max)) {
        const n = Math.min(max - t.count, left);
        const prev = copyStack(t);
        t.count += n; left -= n;
        if (a >= MENU_SLOT_BASE) this.changed(a - MENU_SLOT_BASE, prev);
      }
    }
    for (const a of addrs) {
      if (left <= 0) break;
      if (this.getAt(a)) continue;
      if (a >= MENU_SLOT_BASE && !this.mayPlace(a - MENU_SLOT_BASE, stack)) continue;
      const n = Math.min(max, left, a >= MENU_SLOT_BASE ? this.slotMax(a - MENU_SLOT_BASE) : 64);
      this.setAt(a, copyStack(stack, n));
      left -= n;
    }
    return left;
  }

  private static range(from: number, to: number, reverse = false): number[] {
    const r: number[] = [];
    for (let i = from; i < to; i++) r.push(i);
    return reverse ? r.reverse() : r;
  }

  /** Shift-click (vanilla quickMoveStack). */
  private quickMove(addr: number): void {
    const s = this.getAt(addr);
    if (!s) return;
    if (addr >= MENU_SLOT_BASE) {
      const i = addr - MENU_SLOT_BASE;
      const kind = this.slotKind(i);
      const to = this.quickMoveBack(i), end = to === 'end';
      const targets = to !== 'main' ? [...Menu.range(0, HOTBAR_SIZE, end), ...Menu.range(HOTBAR_SIZE, INVENTORY_SIZE, end)] : [...Menu.range(HOTBAR_SIZE, INVENTORY_SIZE), ...Menu.range(0, HOTBAR_SIZE)];
      if (kind === 'result') {
        // Craft as many as fit, one batch at a time.
        for (let guard = 0; guard < 64; guard++) {
          const r = this.slots[i];
          if (!r || !this.mayTake(i) || this.inv.roomFor(r) < r.count) break;
          const taken = copyStack(r);
          this.moveInto(taken, targets);
          this.onTakeResult(i, taken);
        }
        return;
      }
      const left = this.moveInto(copyStack(s), targets);
      if (kind === 'output' && left < s.count) this.onTakeOutput();
      if (kind === 'output' && left < s.count) this.owner.onCrafted?.(copyStack(s, s.count - left));
      this.setAt(addr, left > 0 ? copyStack(s, left) : null);
      return;
    }
    if (Menu.isArmorAddr(addr) || addr === OFFHAND_SLOT) {
      // Off with it: into the main inventory, then the hotbar (vanilla InventoryMenu.quickMoveStack).
      const left = this.moveInto(copyStack(s), [...Menu.range(HOTBAR_SIZE, INVENTORY_SIZE), ...Menu.range(0, HOTBAR_SIZE)]);
      this.setAt(addr, left > 0 ? copyStack(s, left) : null);
      return;
    }
    // A piece of armor goes on when its slot is free.
    const slot = wornOn(s.item);
    if (this.armorSlots && slot) {
      const a = ARMOR_SLOT_BASE + ARMOR_SLOTS.indexOf(slot);
      if (!this.getAt(a)) {
        this.setAt(a, copyStack(s, 1));
        this.inv.slots[addr] = s.count > 1 ? copyStack(s, s.count - 1) : null;
        return;
      }
    }
    // A shield goes to the free offhand (vanilla: its equipment slot).
    if (this.armorSlots && getItem(s.item)?.use === 'block' && !this.inv.offhand) {
      this.inv.offhand = s;
      this.inv.slots[addr] = null;
      return;
    }
    const menuTargets = this.quickMoveTargets(s);
    let left = s.count;
    if (menuTargets && menuTargets.length > 0) left = this.moveInto(copyStack(s), menuTargets.map((i) => MENU_SLOT_BASE + i));
    if (left === s.count && !this.menuOnly) {
      // Nothing went into the menu: move between hotbar and main inventory.
      const targets = addr < HOTBAR_SIZE ? Menu.range(HOTBAR_SIZE, INVENTORY_SIZE) : Menu.range(0, HOTBAR_SIZE);
      left = this.moveInto(copyStack(s), targets);
    }
    this.inv.slots[addr] = left > 0 ? copyStack(s, left) : null;
  }
}

/** The 2x2 grid in the player's inventory, or the 3x3 crafting table. */
export class CraftingMenu extends Menu {
  readonly kind: MenuKind;
  private readonly grid: (ItemStack | null)[];
  readonly slots: (ItemStack | null)[];

  constructor(owner: MenuOwner, readonly size: 2 | 3, private valid: () => boolean = () => true) {
    super(owner);
    this.kind = size === 2 ? 'inventory' : 'crafting';
    this.slots = new Array(1 + size * size).fill(null);
    this.grid = this.slots; // grid = slots[1..]
    this.lent = this.slots.map((_, i) => i).slice(1);
  }
  protected readonly lent: readonly number[];

  protected get armorSlots(): boolean { return this.kind === 'inventory'; }
  protected slotKind(i: number): SlotKind { return i === 0 ? 'result' : 'normal'; }
  protected mayPlace(i: number): boolean { return i !== 0; }
  protected quickMoveTargets(): number[] | null { return null; }
  stillValid(): boolean { return this.valid(); }

  private gridStacks(): (ItemStack | null)[] {
    return this.grid.slice(1);
  }

  protected changed(i: number): void {
    if (i === 0) return;
    this.updateResult();
  }

  updateResult(): void {
    this.slots[0] = craftingResult(this.gridStacks(), this.size);
    if (!this.mayTake(0)) this.slots[0] = null;
  }
  /** (Asked again when it is taken: somebody else may have made the last one since it was laid out.) */
  protected mayTake(i: number): boolean { const s = i === 0 ? this.slots[0] : null; return !s || this.owner.mayMake?.(s.item) !== false; }

  protected onTakeResult(_i: number, taken: ItemStack): void {
    for (let k = 1; k < this.slots.length; k++) {
      const s = this.slots[k];
      if (!s || staysInGrid(taken, s)) continue;
      s.count--;
      if (s.count <= 0) this.slots[k] = null;
      // A container ingredient leaves its container (vanilla craftRemainder): in the slot if it emptied, else in the inventory.
      const rest = getItem(s.item)?.craftRemainder;
      if (rest) {
        if (!this.slots[k]) this.slots[k] = { item: rest, count: 1 };
        else if (this.inv.add(rest, 1) > 0) this.owner.drop({ item: rest, count: 1 });
      }
    }
    this.updateResult();
    this.owner.onCrafted?.(taken);
  }

  /**
   * The recipe book: lay a recipe's things out in the grid (vanilla
   * ServerPlaceRecipe). What lay there goes back first. The same recipe once
   * more adds one of each, `most` as many as there are; when something is
   * missing the grid stays empty.
   */
  placeRecipe(r: CraftingRecipe, most: boolean): void {
    const at = layOut(r, this.size);
    if (!at) return;
    const inv = this.inv, before = inv.slots.map((s) => (s ? copyStack(s) : null)), off = inv.offhand ? copyStack(inv.offhand) : null;
    const again = findCraftingRecipe(this.gridStacks(), this.size) === r ? Math.min(...this.gridStacks().map((s) => s?.count ?? 64)) : 0;
    for (const s of this.gridStacks()) {
      if (!s || inv.addStack(copyStack(s)) === 0) continue;
      before.forEach((b, i) => { inv.slots[i] = b; }); inv.offhand = off; // no room for it: all stays as it was
      return;
    }
    this.slots.fill(null);
    const ings = at.map(([, ing]) => ing), stock = stockOf(inv.slots);
    let picked = choose(ings, stock), n = picked ? 1 : 0;
    for (const want = most ? 64 : again + 1; picked && n < want; n++) {
      const more = choose(ings, stock, n + 1);
      if (!more || more.some((id) => maxStack(id) <= n)) break;
      picked = more;
    }
    if (picked) at.forEach(([i], k) => {
      let left = n;
      for (let j = 0; j < inv.slots.length && left > 0; j++) {
        const s = inv.slots[j];
        if (s && s.item === picked[k] && plain(s)) left -= inv.removeFromSlot(j, left);
      }
      this.slots[1 + i] = { item: picked[k], count: n - left };
    });
    this.updateResult();
  }

  close(): void {
    super.close();
    this.slots[0] = null;
  }

  snapshot(): MenuSnapshot {
    return { id: this.id, kind: this.kind, slots: this.slots.map((s) => (s ? copyStack(s) : null)) };
  }
}

export class FurnaceMenu extends Menu {
  readonly kind = 'furnace' as const;

  constructor(owner: MenuOwner, readonly furnace: Furnace, private valid: () => boolean) {
    super(owner);
  }

  get slots(): (ItemStack | null)[] {
    return this.furnace.items;
  }

  protected slotKind(i: number): SlotKind {
    return i === FURNACE_OUTPUT ? 'output' : i === FURNACE_FUEL ? 'fuel' : 'normal';
  }

  protected mayPlace(i: number, stack: ItemStack): boolean {
    if (i === FURNACE_OUTPUT) return false;
    if (i === FURNACE_FUEL) return fuelTicks(stack.item) > 0;
    return true;
  }

  protected quickMoveTargets(stack: ItemStack): number[] | null {
    if (this.furnace.recipe(stack.item)) return [FURNACE_INPUT];
    if (fuelTicks(stack.item) > 0) return [FURNACE_FUEL];
    return null;
  }

  protected changed(i: number, prev: ItemStack | null): void {
    if (i === FURNACE_INPUT) this.furnace.inputChanged(prev);
    else this.furnace.version++;
  }

  protected onTakeOutput(): void { this.owner.gainXp?.(this.furnace.takeXp(this.owner.rand ?? Math.random)); }

  get version(): number { return this.furnace.version; }
  restore(s: MenuSnapshot): void {
    super.restore(s);
    Object.assign(this.furnace, { litDuration: 1, litTime: s.burn ?? 0, cookTotal: 1, cookTime: s.cook ?? 0 });
  }

  stillValid(): boolean {
    return !this.furnace.removed && this.valid();
  }

  snapshot(): MenuSnapshot {
    const f = this.furnace;
    return {
      id: this.id, kind: 'furnace', ...(f.kind === 'furnace' ? {} : { title: f.kind === 'smoker' ? 'Smoker' : 'Blast Furnace' }), slots: f.items.map((s) => (s ? copyStack(s) : null)),
      burn: f.litDuration > 0 ? f.litTime / f.litDuration : 0,
      cook: f.cookTotal > 0 ? f.cookTime / f.cookTotal : 0,
    };
  }
}

/** A chest, or both halves of a double one: its right half's rows come first (vanilla ChestMenu, DoubleBlockCombiner). */
export interface Holds { items: (ItemStack | null)[]; version: number; removed: boolean }
export class ChestMenu<C extends Holds = Chest> extends Menu {
  readonly kind = 'chest' as const;

  constructor(owner: MenuOwner, private readonly parts: C[], private valid: () => boolean, private onChange: (c: C) => void, private title?: string, /** A shulker box: no other goes into it. */ private readonly picky = false) {
    super(owner);
  }

  get slots(): (ItemStack | null)[] { return this.parts.flatMap((c) => c.items); }
  /** Is it (or half of it) what stands at this place? */
  shows(x: number, y: number, z: number): boolean { return this.parts.some((c) => { const b = c as unknown as { x?: number; y?: number; z?: number }; return b.x === x && b.y === y && b.z === z; }); }
  /** Where what it shows stands. */
  places(): { x: number; y: number; z: number }[] { return this.parts as unknown as { x: number; y: number; z: number }[]; }
  private part(i: number): C { return this.parts[Math.floor(i / this.parts[0].items.length)]; }
  protected write(i: number, s: ItemStack | null): void { this.part(i).items[i % this.parts[0].items.length] = s; }
  protected slotKind(): SlotKind { return 'normal'; }
  protected mayPlace(_i: number, s: ItemStack): boolean { return !this.picky || fitsInBox(s.item); }
  protected get menuOnly(): boolean { return true; }
  protected quickMoveTargets(): number[] { return this.slots.map((_, i) => i); }
  protected quickMoveBack(): 'end' { return 'end'; }
  protected changed(i: number): void { const c = this.part(i); c.version++; this.onChange(c); }
  get version(): number { return this.parts.reduce((n, c) => n + c.version, 0); }
  stillValid(): boolean { return this.parts.every((c) => !c.removed) && this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'chest', ...(this.title ? { title: this.title } : {}), ...(this.picky ? { picky: true as const } : {}), slots: this.slots.map((s) => (s ? copyStack(s) : null)) }; }
}

/**
 * A mount's saddle, body armor and load (vanilla HorseInventoryMenu): slot 0
 * the saddle, slot 1 what it wears, then its chest if it carries one.
 */
export class MountMenu extends Menu {
  readonly kind = 'mount' as const;
  private readonly chest: boolean;

  constructor(owner: MenuOwner, readonly mob: Mob, private valid: () => boolean) {
    super(owner);
    this.chest = !!mob.steed!.chest;
  }

  get slots(): (ItemStack | null)[] { const g = this.mob.steed!; return [g.saddle, g.body, ...(g.chest ?? [])]; }
  protected write(i: number, s: ItemStack | null): void {
    const g = this.mob.steed!;
    if (i === 0) g.saddle = s; else if (i === 1) g.body = s; else if (g.chest) g.chest[i - 2] = s;
  }
  protected slotKind(): SlotKind { return 'normal'; }
  protected mayPlace(i: number, stack: ItemStack): boolean {
    const d = this.mob.def.mount!;
    if (i === 0) return d.saddle && stack.item === 'blockbound:saddle';
    if (i === 1) return wearsOn(d, stack.item);
    return true;
  }
  protected slotMax(i: number): number { return i < 2 ? 1 : 64; }
  protected quickMoveTargets(): number[] { return this.slots.map((_, i) => i); }
  protected changed(): void { gearChanged(this.mob); }
  get version(): number { return this.mob.steed!.version; }
  // (A chest put on or lost changes the screen: it closes.)
  stillValid(): boolean { return this.mob.alive && !!this.mob.steed!.chest === this.chest && this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'mount', mob: this.mob.id, slots: this.slots.map((s) => (s ? copyStack(s) : null)) }; }
}

/** One stone in, one of its shapes out at a time (vanilla StonecutterMenu). */
export class StonecutterMenu extends Menu {
  readonly kind = 'stonecutter' as const;
  readonly slots: (ItemStack | null)[] = [null, null];
  protected readonly lent = [0];
  private cuts: string[] = [];
  private picked = -1;

  constructor(owner: MenuOwner, private valid: () => boolean) { super(owner); }

  protected slotKind(i: number): SlotKind { return i === 1 ? 'result' : 'normal'; }
  protected mayPlace(i: number): boolean { return i === 0; }
  protected quickMoveTargets(stack: ItemStack): number[] | null { return STONECUTTING[stack.item] ? [0] : null; }
  protected changed(i: number): void {
    if (i !== 0) return;
    const cuts = STONECUTTING[this.slots[0]?.item ?? ''] ?? [];
    if (cuts !== this.cuts && cuts.join() !== this.cuts.join()) { this.cuts = cuts; this.picked = -1; }
    this.update();
  }
  private update(): void {
    const cut = this.slots[0] ? this.cuts[this.picked] : undefined;
    this.slots[1] = cut ? { item: cut, count: cutCount(cut, this.slots[0]!.item) } : null;
  }
  choose(i: number): void {
    if (i < 0 || i >= this.cuts.length) return;
    this.picked = i;
    this.update();
  }
  restore(s: MenuSnapshot): void { super.restore(s); this.cuts = STONECUTTING[this.slots[0]?.item ?? ''] ?? []; this.picked = s.picked ?? -1; }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    const s = this.slots[0]!;
    if (--s.count <= 0) this.slots[0] = null;
    this.changed(0);
    this.owner.onCrafted?.(taken);
  }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'stonecutter', slots: this.slots.map((s) => (s ? copyStack(s) : null)), cuts: [...this.cuts], picked: this.picked }; }
}

/** A mob whose offers a player is looking at. */
export interface Merchant {
  title: string;
  offers: Offer[];
  /** Villagers: their level, and how far they are to the next one; wandering traders have neither. */
  level?: number;
  progress?: number;
  version: number;
  /** A trade was made. */
  traded(o: Offer): void;
  /** The customer left. */
  left(): void;
}

/**
 * Trading (vanilla MerchantMenu and MerchantContainer): what is paid goes in
 * the first two slots, and the offer they satisfy, the chosen one first,
 * shows its goods in the third.
 */
export class MerchantMenu extends Menu {
  readonly kind = 'merchant' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null];
  protected readonly lent = [0, 1];
  private picked = 0;
  private offer: Offer | null = null;

  constructor(owner: MenuOwner, private merchant: () => Merchant, private valid: () => boolean) { super(owner); }

  protected slotKind(i: number): SlotKind { return i === 2 ? 'result' : 'normal'; }
  protected mayPlace(i: number): boolean { return i < 2; }
  protected quickMoveTargets(): number[] | null { return null; }
  protected changed(i: number): void { if (i < 2) this.update(); }

  /** Do these stacks pay for an offer (vanilla MerchantOffer.satisfiedBy)? */
  private static pays(o: Offer, a: ItemStack | null, b: ItemStack | null): boolean {
    return !!a && a.item === o.a.item && a.count >= priceOf(o) && (o.b ? !!b && b.item === o.b.item && b.count >= o.b.count : !b);
  }
  private find(a: ItemStack | null, b: ItemStack | null): Offer | null {
    const offers = this.merchant().offers;
    if (this.picked > 0 && this.picked < offers.length) return MerchantMenu.pays(offers[this.picked], a, b) ? offers[this.picked] : null;
    return offers.find((o) => MerchantMenu.pays(o, a, b)) ?? null;
  }
  /** Which way round the slots pay for the offer. */
  private swapped = false;
  private update(): void {
    let [a, b] = [this.slots[0], this.slots[1]];
    if (!a) { a = b; b = null; this.swapped = true; } else this.swapped = false;
    let o = this.find(a, b);
    if ((!o || soldOut(o)) && b) { o = this.find(b, a); this.swapped = !this.swapped; }
    this.offer = o && !soldOut(o) ? o : null;
    this.slots[2] = this.offer ? { ...this.offer.gives } : null;
  }

  protected onTakeResult(_i: number, taken: ItemStack): void {
    const o = this.offer!;
    const pay = (i: number, n: number) => { const s = this.slots[i]; if (s && (s.count -= n) <= 0) this.slots[i] = null; };
    pay(this.swapped ? 1 : 0, priceOf(o));
    if (o.b) pay(this.swapped ? 0 : 1, o.b.count);
    o.uses++;
    this.merchant().traded(o);
    this.update();
    this.owner.onCrafted?.(taken);
  }

  /** Choose an offer: whatever lies in the slots goes back and what it costs comes in (vanilla tryMoveItems). */
  choose(i: number): void {
    const o = this.merchant().offers[i];
    if (!o) return;
    this.picked = i;
    for (const k of this.lent) {
      const s = this.slots[k];
      if (!s) continue;
      const left = this.inv.addStack(s);
      this.slots[k] = left > 0 ? copyStack(s, left) : null;
    }
    if (!this.slots[0] && !this.slots[1]) {
      this.bring(0, o.a.item);
      if (o.b) this.bring(1, o.b.item);
    }
    this.update();
  }
  private bring(k: number, item: string): void {
    for (let i = 0; i < this.inv.slots.length; i++) {
      const s = this.inv.slots[i], t = this.slots[k];
      if (!s || s.item !== item || (t && !sameItem(s, t))) continue;
      const n = Math.min(s.count, maxStack(item) - (t?.count ?? 0));
      if (n <= 0) break;
      if (t) t.count += n; else this.slots[k] = copyStack(s, n);
      if ((s.count -= n) <= 0) this.inv.slots[i] = null;
    }
  }

  get version(): number { return this.merchant().version; }
  restore(s: MenuSnapshot): void { super.restore(s); this.picked = s.picked ?? 0; this.update(); }
  stillValid(): boolean { return this.valid(); }
  close(): void { super.close(); this.slots[2] = null; this.merchant().left(); }
  snapshot(): MenuSnapshot {
    this.update(); // a restock or a new price may have changed what the slots buy
    const m = this.merchant();
    return {
      id: this.id, kind: 'merchant', title: m.title, slots: this.slots.map((s) => (s ? copyStack(s) : null)), picked: this.picked, level: m.level, progress: m.progress,
      offers: m.offers.map((o) => ({ a: { ...o.a, count: priceOf(o) }, base: o.a.count, b: o.b ? { ...o.b } : null, gives: { ...o.gives }, soldOut: soldOut(o), left: Math.max(0, o.maxUses - o.uses) })),
    };
  }
}
