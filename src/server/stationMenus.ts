import { cleanName, copyStack, sameItem, type ItemStack } from '../inventory/Inventory';
import { anvilWork, enchantable, enchanted, grindResult, grindXp, grindable, offered, smithResult, smithSlot, tableOffers, type AnvilWork, type TableOffer } from '../inventory/stations';
import { MAX_SCALE } from '../game/maps';
import { MAX_LAYERS, loomChoices } from '../inventory/bannerPatterns';
import { BREWING_FUEL, BREW_TICKS, FUEL_USES, isBottle, isIngredient } from '../inventory/brewing';
import { BREW_FUEL, BREW_INGREDIENT, type BrewingStand } from './brewingStand';
import type { MenuSnapshot } from '../game/protocol';
import { Menu, type MenuOwner } from './menus';

const ITEM = 0, LAPIS = 1;

/** An enchanting table (vanilla EnchantmentMenu): the item, the lapis lazuli, and three offers to choose from. */
export class EnchantingMenu extends Menu {
  readonly kind = 'enchanting' as const;
  readonly slots: (ItemStack | null)[] = [null, null];
  protected readonly lent = [ITEM, LAPIS];
  private offers: TableOffer[] = tableOffers(null, 0, 0);
  private power = 0;

  /** `shelves` counts the bookshelves around the table; `used` is told when something was enchanted. */
  constructor(owner: MenuOwner, private valid: () => boolean, private shelves: () => number, private used: () => void) { super(owner); this.power = shelves(); }

  protected slotKind() { return 'normal' as const; }
  protected slotMax(i: number): number { return i === ITEM ? 1 : 64; }
  protected mayPlace(i: number, s: ItemStack): boolean { return i === ITEM || s.item === 'blockbound:lapis_lazuli'; }
  protected quickMoveTargets(s: ItemStack): number[] | null { return s.item === 'blockbound:lapis_lazuli' ? [LAPIS] : enchantable(s) ? [ITEM] : null; }
  protected changed(i: number): void { if (i === ITEM) this.update(); }
  private update(): void {
    this.power = this.shelves();
    this.offers = tableOffers(this.slots[ITEM], this.power, this.owner.levels?.seed() ?? 0);
  }

  /** vanilla clickMenuButton: offer i takes i + 1 levels and as much lapis, and needs its level reached. */
  choose(i: number): void {
    const offer = this.offers[i], s = this.slots[ITEM], lapis = this.slots[LAPIS], price = i + 1, free = !!this.owner.creative?.(), purse = this.owner.levels;
    if (!offer?.level || !s || !enchantable(s) || !purse) return;
    if (!free && ((lapis?.count ?? 0) < price || purse.have() < price || purse.have() < offer.level)) return;
    const { picks } = offered(s, purse.seed(), i, offer.level);
    if (!picks.length) return;
    if (!free) {
      purse.spend(price);
      lapis!.count -= price;
      if (lapis!.count <= 0) this.slots[LAPIS] = null;
    }
    this.slots[ITEM] = enchanted(s, picks);
    purse.reseed();
    this.update();
    this.used();
  }

  /** New levels change what can be chosen. */
  get version(): number { return this.owner.levels?.have() ?? 0; }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot {
    // (Only the low bits of the seed go out, for the writing on the offers: the rest would give the enchantments away.)
    return {
      id: this.id, kind: 'enchanting', slots: this.slots.map((s) => (s ? copyStack(s) : null)), have: this.version, power: this.power,
      enchants: this.offers.map((o) => ({ level: o.level, ...(o.hint ? { id: o.hint.id, l: o.hint.level } : {}) })), runes: (this.owner.levels?.seed() ?? 0) & 0xfff,
    };
  }
}

/** An anvil (vanilla AnvilMenu): mends, joins and names things, for levels. */
export class AnvilMenu extends Menu {
  readonly kind = 'anvil' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null];
  protected readonly lent = [0, 1];
  private name = '';
  private work: AnvilWork = { result: null, cost: 0, uses: 0 };

  /** `used` is told each time something was made on it, and wears it. */
  constructor(owner: MenuOwner, private valid: () => boolean, private used: () => void) { super(owner); }

  protected slotKind(i: number) { return i === 2 ? 'result' as const : 'normal' as const; }
  protected mayPlace(i: number): boolean { return i < 2; }
  protected quickMoveTargets(): number[] | null { return [0, 1]; }
  protected changed(i: number, prev: ItemStack | null): void {
    // Something else on the anvil: the field shows its own name again.
    if (i === 0 && !(prev && this.slots[0] && sameItem(prev, this.slots[0]))) this.name = this.slots[0]?.name ?? '';
    if (i < 2) this.update();
  }
  private update(): void {
    this.work = anvilWork(this.slots[0], this.slots[1], this.name, this.owner.creative?.());
    this.slots[2] = this.work.result;
  }
  rename(name: unknown): void { this.name = cleanName(name); this.update(); }
  restore(s: MenuSnapshot): void { super.restore(s); this.rename(s.name); }

  protected mayTake(): boolean { return this.work.cost > 0 && (!!this.owner.creative?.() || (this.owner.levels?.have() ?? 0) >= this.work.cost); }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    const { cost, uses } = this.work, b = this.slots[1];
    if (!this.owner.creative?.()) this.owner.levels?.spend(cost);
    this.slots[0] = null;
    if (b && uses) { b.count -= uses; if (b.count <= 0) this.slots[1] = null; }
    this.name = '';
    this.update();
    this.owner.onCrafted?.(taken);
    this.used();
  }
  get version(): number { return this.owner.levels?.have() ?? 0; }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'anvil', slots: this.slots.map((s) => (s ? copyStack(s) : null)), have: this.version, cost: this.work.cost, name: this.name }; }
}

/** A grindstone (vanilla GrindstoneMenu): takes enchantments off for some of the experience they are worth, and makes one worn thing of two. */
export class GrindstoneMenu extends Menu {
  readonly kind = 'grindstone' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null];
  protected readonly lent = [0, 1];

  constructor(owner: MenuOwner, private valid: () => boolean, private used: () => void = () => undefined) { super(owner); }

  protected slotKind(i: number) { return i === 2 ? 'result' as const : 'normal' as const; }
  protected mayPlace(i: number, stack: ItemStack): boolean { return i < 2 && grindable(stack); }
  protected quickMoveTargets(stack: ItemStack): number[] | null { return grindable(stack) ? [0, 1] : null; }
  protected changed(i: number): void { if (i < 2) this.slots[2] = grindResult(this.slots[0], this.slots[1]); }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    const xp = grindXp([this.slots[0], this.slots[1]], () => this.owner.rand?.() ?? 0);
    this.slots[0] = this.slots[1] = this.slots[2] = null;
    if (xp) this.owner.gainXp?.(xp);
    this.owner.onCrafted?.(taken);
    this.used();
  }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'grindstone', slots: this.slots.map((s) => (s ? copyStack(s) : null)) }; }
}

/** A smithing table (vanilla SmithingMenu): a template, what it is for and the material make one better thing. */
export class SmithingMenu extends Menu {
  readonly kind = 'smithing' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null, null];
  protected readonly lent = [0, 1, 2];

  constructor(owner: MenuOwner, private valid: () => boolean, private used: () => void = () => undefined) { super(owner); }

  protected slotKind(i: number) { return i === 3 ? 'result' as const : 'normal' as const; }
  protected mayPlace(i: number, s: ItemStack): boolean { return i < 3 && smithSlot(s.item) === i; }
  protected quickMoveTargets(s: ItemStack): number[] | null { const i = smithSlot(s.item); return i < 0 ? null : [i]; }
  protected changed(i: number): void { if (i < 3) this.slots[3] = smithResult(this.slots[0], this.slots[1], this.slots[2]); }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    for (let i = 0; i < 3; i++) { const s = this.slots[i]; if (s && --s.count <= 0) this.slots[i] = null; }
    this.changed(0);
    this.owner.onCrafted?.(taken);
    this.used();
  }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'smithing', slots: this.slots.map((s) => (s ? copyStack(s) : null)) }; }
}

/** A loom (vanilla LoomMenu): a banner and a dye make a layer of the pattern picked; some patterns need a sheet of their own, which is kept. */
export class LoomMenu extends Menu {
  readonly kind = 'loom' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null, null];
  protected readonly lent = [0, 1, 2];
  private cuts: string[] = [];
  private picked = -1;

  constructor(owner: MenuOwner, private valid: () => boolean, private used: () => void = () => undefined) { super(owner); }

  private static slotOf(item: string): number { return /_banner$/.test(item) ? 0 : /_dye$/.test(item) ? 1 : /_banner_pattern$/.test(item) ? 2 : -1; }
  protected slotKind(i: number) { return i === 3 ? 'result' as const : 'normal' as const; }
  protected mayPlace(i: number, s: ItemStack): boolean { return i < 3 && LoomMenu.slotOf(s.item) === i; }
  protected quickMoveTargets(s: ItemStack): number[] | null { const i = LoomMenu.slotOf(s.item); return i < 0 ? null : [i]; }
  protected changed(i: number): void {
    if (i >= 3) return;
    const [banner, dye, sheet] = this.slots, was = this.cuts[this.picked];
    this.cuts = banner && dye ? loomChoices(sheet?.item ?? null).map((p) => p.id) : [];
    // A sheet has one pattern, which is picked at once; else what was picked stays while it can.
    this.picked = this.cuts.length === 1 ? 0 : this.cuts.indexOf(was ?? '');
    this.update();
  }
  private update(): void {
    const [banner, dye] = this.slots, id = this.cuts[this.picked];
    this.slots[3] = banner && dye && id && (banner.patterns?.length ?? 0) < MAX_LAYERS ? { ...copyStack(banner, 1), patterns: [...(banner.patterns ?? []), [id, dye.item.slice(11, -4)]] } : null;
  }
  choose(i: number): void { if (i >= 0 && i < this.cuts.length) { this.picked = i; this.update(); } }
  restore(s: MenuSnapshot): void { super.restore(s); this.cuts = [...(s.cuts ?? [])]; this.picked = s.picked ?? -1; }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    for (let i = 0; i < 2; i++) { const s = this.slots[i]; if (s && --s.count <= 0) this.slots[i] = null; }
    this.changed(0);
    this.owner.onCrafted?.(taken);
    this.used();
  }
  stillValid(): boolean { return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'loom', slots: this.slots.map((s) => (s ? copyStack(s) : null)), cuts: [...this.cuts], picked: this.picked }; }
}

/** A cartography table (vanilla CartographyTableMenu): paper makes a map bigger, a glass pane keeps it as it is, and an empty map takes a copy. */
export class CartographyMenu extends Menu {
  readonly kind = 'cartography' as const;
  readonly slots: (ItemStack | null)[] = [null, null, null];
  protected readonly lent = [0, 1];

  constructor(owner: MenuOwner, private valid: () => boolean, private about: (id: number) => { scale: number; locked: boolean } | null, private used: () => void = () => undefined) { super(owner); }

  private static slotOf(s: ItemStack): number { return s.map ? (s.map.turn ? -1 : 0) : /:(paper|map|glass_pane)$/.test(s.item) ? 1 : -1; }
  protected slotKind(i: number) { return i === 2 ? 'result' as const : 'normal' as const; }
  protected mayPlace(i: number, s: ItemStack): boolean { return i < 2 && CartographyMenu.slotOf(s) === i; }
  protected quickMoveTargets(s: ItemStack): number[] | null { const i = CartographyMenu.slotOf(s); return i < 0 ? null : [i]; }
  protected changed(i: number): void { if (i < 2) this.slots[2] = this.made(); }
  private made(): ItemStack | null {
    const [map, more] = this.slots, m = map?.map && this.about(map.map.id);
    if (!m || !more) return null;
    if (more.item === 'blockbound:map') return copyStack(map!, 2);
    if (m.locked) return null;
    if (more.item === 'blockbound:glass_pane') return { ...copyStack(map!, 1), map: { ...map!.map!, turn: 'lock' } };
    return more.item === 'blockbound:paper' && m.scale < MAX_SCALE ? { ...copyStack(map!, 1), map: { ...map!.map!, turn: 'grow' } } : null;
  }
  protected onTakeResult(_i: number, taken: ItemStack): void {
    for (let i = 0; i < 2; i++) { const s = this.slots[i]; if (s && --s.count <= 0) this.slots[i] = null; }
    this.changed(0);
    this.owner.onCrafted?.(taken);
    this.used();
  }
  /** (A map may still be on its way from the store when it is laid down.) */
  stillValid(): boolean { if (this.slots[0] && this.slots[1] && !this.slots[2]) this.slots[2] = this.made(); return this.valid(); }
  snapshot(): MenuSnapshot { return { id: this.id, kind: 'cartography', slots: this.slots.map((s) => (s ? copyStack(s) : null)) }; }
}

/** A brewing stand's slots: three bottles, the ingredient, the powder (vanilla BrewingStandMenu). */
export class BrewingMenu extends Menu {
  readonly kind = 'brewing' as const;

  constructor(owner: MenuOwner, readonly stand: BrewingStand, private valid: () => boolean) { super(owner); }

  get slots(): (ItemStack | null)[] { return this.stand.items; }
  protected slotKind() { return 'normal' as const; }
  protected slotMax(i: number): number { return i < BREW_INGREDIENT ? 1 : 64; }
  protected mayPlace(i: number, s: ItemStack): boolean {
    return i === BREW_FUEL ? s.item === BREWING_FUEL : i === BREW_INGREDIENT ? isIngredient(s.item) : isBottle(s.item);
  }
  protected quickMoveTargets(s: ItemStack): number[] | null {
    if (s.item === BREWING_FUEL) return [BREW_FUEL, BREW_INGREDIENT];
    return isIngredient(s.item) ? [BREW_INGREDIENT] : isBottle(s.item) ? [0, 1, 2] : null;
  }
  protected quickMoveBack(): 'end' { return 'end'; }
  protected changed(): void { this.stand.version++; }
  get version(): number { return this.stand.version; }
  restore(s: MenuSnapshot): void { super.restore(s); this.stand.fuel = (s.burn ?? 0) * FUEL_USES; this.stand.time = s.left ?? 0; }
  stillValid(): boolean { return !this.stand.removed && this.valid(); }
  snapshot(): MenuSnapshot {
    const b = this.stand;
    return { id: this.id, kind: 'brewing', slots: b.items.map((s) => (s ? copyStack(s) : null)), burn: b.fuel / FUEL_USES, cook: b.time ? 1 - b.time / BREW_TICKS : 0, ...(b.time ? { left: b.time } : {}) };
  }
}
