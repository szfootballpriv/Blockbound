import { copyStack, sanitize, type ItemStack } from '../inventory/Inventory';
import { BREWING_FUEL, BREW_TICKS, FUEL_USES, brew } from '../inventory/brewing';
import { getItem } from '../inventory/items';

export const BREW_INGREDIENT = 3, BREW_FUEL = 4;

export interface SavedBrewer { type: 'brewer'; x: number; y: number; z: number; items: (ItemStack | null)[]; fuel: number; time: number; ingredient?: string }

/**
 * A brewing stand (vanilla BrewingStandBlockEntity): three bottles, an
 * ingredient that goes into all of them at once, and blaze powder to burn.
 * A brew takes 400 ticks, and comes to nothing when what it needs is taken away.
 */
export class BrewingStand {
  readonly type = 'brewer' as const;
  items: (ItemStack | null)[] = [null, null, null, null, null];
  /** Brews left in the powder, and ticks left of this one. */
  fuel = 0;
  time = 0;
  /** What this brew was begun with. */
  ingredient = '';
  removed = false;
  version = 0;
  /** The version comparators were last told of. */
  told = 0;

  constructor(readonly x: number, readonly y: number, readonly z: number) {}

  /** The places with something standing on them, a bit each, as the block shows them. */
  get bottles(): number { return (this.items[0] ? 1 : 0) | (this.items[1] ? 2 : 0) | (this.items[2] ? 4 : 0); }

  private get brewable(): boolean {
    const i = this.items[BREW_INGREDIENT];
    return !!i && [0, 1, 2].some((n) => this.items[n] && brew(this.items[n]!.item, i.item));
  }

  /** One server tick; `left` is told of what an ingredient leaves behind when there is no room for it. */
  tick(left: (s: ItemStack) => void): { changed: boolean; brewed: boolean } {
    let changed = false, brewed = false;
    const powder = this.items[BREW_FUEL];
    if (this.fuel <= 0 && powder?.item === BREWING_FUEL) {
      this.fuel = FUEL_USES;
      if (--powder.count <= 0) this.items[BREW_FUEL] = null;
      changed = true;
    }
    if (this.time > 0) {
      this.time--;
      const can = this.brewable;
      if (this.time === 0 && can) { this.finish(left); brewed = true; } else if (!can || this.items[BREW_INGREDIENT]!.item !== this.ingredient) this.time = 0;
      changed = true;
    } else if (this.fuel > 0 && this.brewable) {
      this.fuel--;
      this.time = BREW_TICKS;
      this.ingredient = this.items[BREW_INGREDIENT]!.item;
      changed = true;
    }
    if (changed) this.version++;
    return { changed, brewed };
  }

  private finish(left: (s: ItemStack) => void): void {
    const i = this.items[BREW_INGREDIENT]!;
    for (let n = 0; n < 3; n++) {
      const s = this.items[n], to = s && brew(s.item, i.item);
      if (to) this.items[n] = { item: to, count: 1 };
    }
    const rest = getItem(i.item)?.craftRemainder;
    if (--i.count <= 0) this.items[BREW_INGREDIENT] = rest ? { item: rest, count: 1 } : null;
    else if (rest) left({ item: rest, count: 1 });
  }

  save(): SavedBrewer {
    return { type: 'brewer', x: this.x, y: this.y, z: this.z, items: this.items.map((s) => (s ? copyStack(s) : null)), fuel: this.fuel, time: this.time, ...(this.time ? { ingredient: this.ingredient } : {}) };
  }

  static load(s: SavedBrewer): BrewingStand {
    const b = new BrewingStand(s.x, s.y, s.z);
    b.items = b.items.map((_, i) => { const st = s.items?.[i]; return st && getItem(st.item) && st.count > 0 ? sanitize(st) : null; });
    b.fuel = Math.max(0, Math.min(FUEL_USES, s.fuel | 0));
    b.time = Math.max(0, Math.min(BREW_TICKS, s.time | 0));
    b.ingredient = typeof s.ingredient === 'string' ? s.ingredient : '';
    return b;
  }
}
