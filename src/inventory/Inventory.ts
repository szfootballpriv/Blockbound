import { getItem } from './items';

export interface ItemStack {
  item: string;
  count: number;
}

export const HOTBAR_SIZE = 9;
export const MAIN_SIZE = 27;
export const INVENTORY_SIZE = HOTBAR_SIZE + MAIN_SIZE; // slots 0-8 hotbar, 9-35 main

export interface InventorySnapshot {
  slots: (ItemStack | null)[];
  selected: number;
  cursor: ItemStack | null;
}

function maxStack(item: string): number {
  return getItem(item)?.maxStack ?? 64;
}

const clone = (s: ItemStack | null): ItemStack | null => (s ? { item: s.item, count: s.count } : null);

/**
 * Player inventory: 9 hotbar slots + 27 main slots plus the "cursor" stack
 * carried while the inventory screen is open (like vanilla, the server owns it).
 * All mutation logic lives here so a server can run it authoritatively.
 */
export class Inventory {
  slots: (ItemStack | null)[] = new Array(INVENTORY_SIZE).fill(null);
  selected = 0;
  cursor: ItemStack | null = null;

  get(i: number): ItemStack | null {
    return this.slots[i] ?? null;
  }

  selectedStack(): ItemStack | null {
    return this.slots[this.selected];
  }

  select(i: number): void {
    if (i >= 0 && i < HOTBAR_SIZE && Number.isInteger(i)) this.selected = i;
  }

  /** Adds items, hotbar first, merging stacks. Returns the count that did not fit. */
  add(item: string, count: number): number {
    if (!getItem(item) || count <= 0) return count;
    const max = maxStack(item);
    for (let i = 0; i < INVENTORY_SIZE && count > 0; i++) {
      const s = this.slots[i];
      if (s && s.item === item && s.count < max) {
        const n = Math.min(max - s.count, count);
        s.count += n;
        count -= n;
      }
    }
    for (let i = 0; i < INVENTORY_SIZE && count > 0; i++) {
      if (!this.slots[i]) {
        const n = Math.min(max, count);
        this.slots[i] = { item, count: n };
        count -= n;
      }
    }
    return count;
  }

  /** Removes up to `count` items from a slot. Returns the removed amount. */
  removeFromSlot(i: number, count: number): number {
    const s = this.slots[i];
    if (!s) return 0;
    const n = Math.min(count, s.count);
    s.count -= n;
    if (s.count <= 0) this.slots[i] = null;
    return n;
  }

  count(item: string): number {
    let n = 0;
    for (const s of this.slots) if (s && s.item === item) n += s.count;
    return n;
  }

  findSlot(item: string): number {
    return this.slots.findIndex((s) => s?.item === item);
  }

  /**
   * Vanilla-style click on a slot while the inventory screen is open.
   * button 0 = left (pick up / place all / swap / merge), 1 = right (half / one).
   * shift moves the stack between hotbar and main inventory.
   */
  click(slot: number, button: 0 | 1, shift: boolean): void {
    if (slot < 0 || slot >= INVENTORY_SIZE) return;
    const s = this.slots[slot];
    if (shift) {
      if (!s) return;
      const toHotbar = slot >= HOTBAR_SIZE;
      const [from, to] = toHotbar ? [0, HOTBAR_SIZE] : [HOTBAR_SIZE, INVENTORY_SIZE];
      const max = maxStack(s.item);
      for (let i = from; i < to && s.count > 0; i++) {
        const t = this.slots[i];
        if (t && t.item === s.item && t.count < max) {
          const n = Math.min(max - t.count, s.count);
          t.count += n; s.count -= n;
        }
      }
      for (let i = from; i < to && s.count > 0; i++) {
        if (!this.slots[i]) { this.slots[i] = { item: s.item, count: s.count }; s.count = 0; }
      }
      if (s.count <= 0) this.slots[slot] = null;
      return;
    }
    const c = this.cursor;
    if (button === 0) {
      if (!c) { this.cursor = s; this.slots[slot] = null; return; }
      if (!s) { this.slots[slot] = c; this.cursor = null; return; }
      if (s.item === c.item) {
        const n = Math.min(maxStack(s.item) - s.count, c.count);
        s.count += n; c.count -= n;
        if (c.count <= 0) this.cursor = null;
        return;
      }
      this.slots[slot] = c; this.cursor = s;
      return;
    }
    // Right click.
    if (!c) {
      if (!s) return;
      const take = Math.ceil(s.count / 2);
      this.cursor = { item: s.item, count: take };
      s.count -= take;
      if (s.count <= 0) this.slots[slot] = null;
      return;
    }
    if (!s) { this.slots[slot] = { item: c.item, count: 1 }; c.count--; }
    else if (s.item === c.item && s.count < maxStack(s.item)) { s.count++; c.count--; }
    else { this.slots[slot] = c; this.cursor = s; return; }
    if (c.count <= 0) this.cursor = null;
  }

  /** Returns the carried stack to the inventory (when the screen closes). */
  returnCursor(): number {
    if (!this.cursor) return 0;
    const left = this.add(this.cursor.item, this.cursor.count);
    this.cursor = null;
    return left;
  }

  /** Creative mode: directly set a slot (validated item id). */
  setSlot(slot: number, stack: ItemStack | null): void {
    if (slot < 0 || slot >= INVENTORY_SIZE) return;
    if (stack && (!getItem(stack.item) || stack.count <= 0)) return;
    this.slots[slot] = stack ? { item: stack.item, count: Math.min(stack.count, maxStack(stack.item)) } : null;
  }

  setCursor(stack: ItemStack | null): void {
    this.cursor = stack && getItem(stack.item) ? { item: stack.item, count: Math.min(stack.count, maxStack(stack.item)) } : null;
  }

  snapshot(): InventorySnapshot {
    return { slots: this.slots.map(clone), selected: this.selected, cursor: clone(this.cursor) };
  }

  load(snap: Partial<InventorySnapshot> | undefined): void {
    this.slots = new Array(INVENTORY_SIZE).fill(null);
    if (!snap) return;
    (snap.slots ?? []).forEach((s, i) => {
      if (i < INVENTORY_SIZE && s && getItem(s.item) && s.count > 0) this.slots[i] = { item: s.item, count: Math.min(s.count, maxStack(s.item)) };
    });
    this.selected = Math.max(0, Math.min(HOTBAR_SIZE - 1, snap.selected ?? 0));
    this.cursor = null;
  }
}
