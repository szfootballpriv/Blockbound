import { copyStack, type ItemStack } from '../inventory/Inventory';
import { BEACON_LIST, BEACON_PAYMENT, beaconPowers } from '../world/beacon';
import { MENU_SLOT_BASE, type MenuSnapshot } from '../game/protocol';
import type { BlockData } from '../world/blockData';
import { Menu, type MenuOwner } from './menus';
import { crafts } from './restUses';

type Kept<K extends BlockData['kind']> = { data: Extract<BlockData, { kind: K }>; version: number };
const RESULT = 9;

/**
 * A crafter (vanilla CrafterMenu): nine places that stay in the block, and
 * what it would make of them, to look at. A click on an empty place with an
 * empty hand switches it off, and on again.
 */
export class CrafterMenu extends Menu {
  readonly kind = 'crafter' as const;
  private made: ItemStack | null = null;
  private seen = -1;

  constructor(owner: MenuOwner, private readonly k: Kept<'crafter'>, private valid: () => boolean, private touched: () => void, private on: () => boolean) { super(owner); }

  private result(): ItemStack | null {
    if (this.seen !== this.k.version) { this.seen = this.k.version; this.made = crafts(this.k.data.items); }
    return this.made;
  }
  get slots(): (ItemStack | null)[] { return [...this.k.data.items, this.result()]; }
  protected write(i: number, s: ItemStack | null): void { if (i < RESULT) this.k.data.items[i] = s; }
  private off(i: number): boolean { return !!(this.k.data.off >> i & 1); }
  protected slotKind(i: number) { return i === RESULT ? 'result' as const : 'normal' as const; }
  protected mayTake(): boolean { return false; }
  protected mayPlace(i: number): boolean { return i < RESULT && !this.off(i); }
  protected quickMoveTargets(): number[] { return [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !this.off(i)); }
  protected quickMoveBack(): 'end' { return 'end'; }
  protected changed(): void { this.seen = -1; this.touched(); }

  click(addr: number, button: 0 | 1, shift: boolean): void {
    const i = addr - MENU_SLOT_BASE, d = this.k.data;
    if (i >= 0 && i < RESULT && !d.items[i] && !shift) {
      // vanilla CrafterScreen.slotClicked: an empty hand turns it off and on; something to put there turns it on first.
      if (this.off(i)) { d.off &= ~(1 << i); this.touched(); if (!this.inv.cursor) return; } else if (!this.inv.cursor) { d.off |= 1 << i; this.touched(); return; }
    }
    super.click(addr, button, shift);
  }
  get version(): number { return this.k.version * 2 + (this.on() ? 1 : 0); }
  restore(s: MenuSnapshot): void { super.restore(s); this.k.data.off = s.off ?? 0; this.seen = -1; }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'crafter', slots: this.slots.map((s) => (s ? copyStack(s) : null)), off: this.k.data.off, on: this.on() }; }
}

/** A beacon (vanilla BeaconMenu): one ingot or gem pays for the powers chosen. */
export class BeaconMenu extends Menu {
  readonly kind = 'beacon' as const;
  readonly slots: (ItemStack | null)[] = [null];
  protected readonly lent = [0];

  constructor(owner: MenuOwner, private readonly k: Kept<'beacon'>, private valid: () => boolean, private chosen: () => void) { super(owner); }

  protected slotKind() { return 'normal' as const; }
  protected slotMax(): number { return 1; }
  protected mayPlace(_i: number, s: ItemStack): boolean { return BEACON_PAYMENT.has(s.item); }
  protected quickMoveTargets(s: ItemStack): number[] | null { return BEACON_PAYMENT.has(s.item) && !this.slots[0] ? [0] : null; }

  /** `index`: the first power and ten times the second, each by its number in BEACON_LIST (from 1). */
  choose(index: number): void {
    const d = this.k.data, [first, second] = [BEACON_LIST[index % 10 - 1] ?? '', BEACON_LIST[Math.floor(index / 10) - 1] ?? ''], to = beaconPowers(d.levels, first, second);
    if (!this.slots[0] || !to.primary || to.primary !== first || to.secondary !== second) return;
    d.primary = to.primary; d.secondary = to.secondary;
    this.slots[0] = null;
    this.chosen();
  }
  get version(): number { return this.k.version; }
  restore(s: MenuSnapshot): void { super.restore(s); Object.assign(this.k.data, { levels: s.level ?? 0, primary: s.powers?.[0] ?? '', secondary: s.powers?.[1] ?? '' }); }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { const d = this.k.data; return { id: this.id, kind: 'beacon', slots: this.slots.map((s) => (s ? copyStack(s) : null)), level: d.levels, powers: [d.primary, d.secondary] }; }
}
