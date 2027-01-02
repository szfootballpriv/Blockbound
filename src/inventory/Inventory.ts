import { isPainting, type PaintingId } from '../mobs/props';
import { cleanMap, type MapRef } from '../game/maps';
import { ARMOR_SLOTS, dyeable, getItem, isAmmo, wornOn } from './items';
import { cleanPatterns, cleanSherds, type BannerPatterns } from '../world/blockData';
import { TRIM_MATERIALS, TRIM_PATTERNS } from './trims';
import { POTIONS, type PotionId } from './potions';
import { cleanEnchants, sameEnchants, type Enchants } from './enchantments';
import type { SavedMob } from '../server/mobs/Mob';
import { bundleClick, cleanBundle, pointAt } from './bundles';
import { cleanRocket, cleanStar, type FireworkStar, type Rocket } from './endItems';
import { cleanBook, type Book } from './books';

export interface ItemStack {
  item: string;
  count: number;
  /** Durability used up (tools); missing = 0. */
  damage?: number;
  /** What a bucket with an animal in it remembers of it (a tadpole's age in ticks); missing = 0. */
  data?: number;
  /** A name given to it at an anvil. */
  name?: string;
  /** A crossbow drawn back with an arrow in it; one loaded for nothing in creative cannot be picked up again. */
  loaded?: Loaded;
  /** Enchantments on it, or kept in it (enchanted books); missing = none. */
  ench?: Enchants;
  /** Levels an anvil adds for the work already done on it (vanilla repair_cost); missing = 0. */
  prior?: number;
  /** A hive taken up with silk touch: its honey, and the bees at home. */
  hive?: { honey: number; bees: { bee: SavedMob; ticks: number; stay: number }[] };
  /** The patterns on a banner, from the bottom one up. */
  patterns?: BannerPatterns;
  /** What a piece of armor is trimmed with. */
  trim?: Trim;
  /** The colour leather was dyed (0xrrggbb); missing = as it comes. */
  dye?: number;
  /** The lodestone a compass points to. */
  lodestone?: LodestoneAt;
  /** What a decorated pot was made of, by side: 'brick' or the name of a sherd; missing = bricks. */
  sherds?: string[];
  /** Which map it is. */
  map?: MapRef;
  /** What is in a shulker box, 27 places; missing = nothing. Never changed in place. */
  contents?: (ItemStack | null)[];
  /** What is in a bundle, the last thing put in first; missing = nothing. Never changed in place. */
  bundle?: ItemStack[];
  /** Which of those is about to come out. Not kept, and no difference between two bundles. */
  chosen?: number;
  /** What the block it was picked from kept, for the one it becomes (vanilla block_entity_data). Never changed in place. */
  entity?: { type: string; [k: string]: unknown };
  /** How far a firework rocket flies and what it carries; missing = the plainest. */
  rocket?: Rocket;
  star?: FireworkStar;
  /** Which picture a painting will be; missing = whatever fits. */
  art?: PaintingId;
  /** Which state a debug stick turns, by block. Never changed in place. */
  stick?: Record<string, string>;
  /** What a book says; missing = nothing yet. Never changed in place. */
  book?: Book;
}
/** Places that were saved: what cannot be read is empty. */
export const loadStacks = (n: number, v: unknown): (ItemStack | null)[] => Array.from({ length: n }, (_, i) => { const s = (Array.isArray(v) ? v[i] : null) as ItemStack | null; return s && getItem(s.item) && s.count > 0 ? sanitize(s) : null; });
/** Places in a shulker box. */
export const BOX_SIZE = 27;
/** May it go into a shulker box (vanilla canFitInsideContainerItems: no box in a box)? */
export const fitsInBox = (item: string): boolean => !item.endsWith('shulker_box');
export interface Trim { pattern: string; material: string }
export interface LodestoneAt { x: number; y: number; z: number; dimension: string }
/** Fields that are a small thing of their own: alike when they say the same. */
const PARTS = ['patterns', 'trim', 'lodestone', 'sherds', 'map', 'contents', 'bundle', 'entity', 'rocket', 'star', 'stick'] as const;
const sameParts = (a: ItemStack, b: ItemStack): boolean => PARTS.every((k) => a[k] === b[k] || (!!a[k] && !!b[k] && JSON.stringify(a[k]) === JSON.stringify(b[k])));
export type Loaded = 'arrow' | 'free' | 'spectral' | 'freeSpectral' | 'rocket' | 'freeRocket' | `arrow:${PotionId}` | `free:${PotionId}`;
/** The potion the arrow in a crossbow was dipped in. */
export const loadedTip = (l: Loaded | undefined): PotionId | null => { const id = l?.split(':')[1]; return id && Object.hasOwn(POTIONS, id) ? id as PotionId : null; };
const LOADED: readonly Loaded[] = ['arrow', 'free', 'spectral', 'freeSpectral', 'rocket', 'freeRocket'];
/** The picture of a crossbow with something in it. */
export const loadedLook = (l: Loaded | undefined): string | null => (l ? (/rocket/i.test(l) ? 'crossbow_rocket' : 'crossbow_arrow') : null);

/** The longest name (vanilla AnvilMenu.MAX_NAME_LENGTH), and a name as it may be written: no control characters, no spaces round it. */
export const MAX_NAME = 50;
export const cleanName = (s: unknown): string => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u00a7]/g, '').slice(0, MAX_NAME).trim() : '');

/** Can `b` merge into `a` (same item and same damage)? */
export function sameItem(a: ItemStack, b: ItemStack): boolean {
  return a.item === b.item && (a.damage ?? 0) === (b.damage ?? 0) && (a.data ?? 0) === (b.data ?? 0) && (a.name ?? '') === (b.name ?? '') && a.loaded === b.loaded
    && (a.prior ?? 0) === (b.prior ?? 0) && a.dye === b.dye && sameEnchants(a.ench, b.ench) && a.hive === b.hive && a.art === b.art && a.book?.id === b.book?.id && sameParts(a, b);
}

export function copyStack(s: ItemStack, count = s.count): ItemStack {
  const c: ItemStack = s.damage ? { item: s.item, count, damage: s.damage } : { item: s.item, count };
  if (s.data) c.data = s.data;
  if (s.name) c.name = s.name;
  if (s.loaded) c.loaded = s.loaded;
  if (s.ench) c.ench = { ...s.ench };
  if (s.prior) c.prior = s.prior;
  if (s.hive) c.hive = s.hive; // never changed in place, nor are these
  if (s.patterns) c.patterns = s.patterns;
  if (s.trim) c.trim = s.trim;
  if (s.dye !== undefined) c.dye = s.dye;
  if (s.lodestone) c.lodestone = s.lodestone;
  if (s.sherds) c.sherds = s.sherds;
  if (s.book) c.book = s.book;
  if (s.contents) c.contents = s.contents;
  if (s.bundle) c.bundle = s.bundle;
  if (s.chosen !== undefined) c.chosen = s.chosen;
  if (s.entity) c.entity = s.entity;
  if (s.rocket) c.rocket = s.rocket;
  if (s.star) c.star = s.star;
  if (s.map) c.map = { ...s.map };
  if (s.art) c.art = s.art;
  if (s.stick) c.stick = s.stick;
  return c;
}

export const HOTBAR_SIZE = 9;
export const MAIN_SIZE = 27;
export const INVENTORY_SIZE = HOTBAR_SIZE + MAIN_SIZE; // slots 0-8 hotbar, 9-35 main
/** Armor slots are addressed 36-39: head, chest, legs, feet. */
export const ARMOR_SLOT_BASE = INVENTORY_SIZE;
export const ARMOR_COUNT = 4;
/** The offhand slot (vanilla Inventory.SLOT_OFFHAND). */
export const OFFHAND_SLOT = ARMOR_SLOT_BASE + ARMOR_COUNT;
/** Which hand does something. */
export type Hand = 'main' | 'off';

export interface InventorySnapshot {
  slots: (ItemStack | null)[];
  /** Worn armor, head to feet (missing in saves from before armor). */
  armor?: (ItemStack | null)[];
  /** What the other hand holds (missing in saves from before it). */
  offhand?: ItemStack | null;
  selected: number;
  cursor: ItemStack | null;
  /**
   * Saves only: stacks that had nowhere to go when the player was saved (a
   * crafting grid's contents with the inventory and cursor full). They are
   * dropped at the player's feet when the player joins again, as closing the
   * grid would have done.
   */
  overflow?: ItemStack[];
}

export function maxStack(item: string): number {
  return getItem(item)?.maxStack ?? 64;
}

const clone = (s: ItemStack | null): ItemStack | null => (s ? copyStack(s) : null);

/** A valid copy of a stack from outside (saves, network): count and damage clamped. */
export function sanitize(s: ItemStack): ItemStack {
  const def = getItem(s.item)!;
  const count = Math.max(1, Math.min(Math.floor(s.count), def.maxStack));
  const damage = def.maxDamage > 0 ? Math.max(0, Math.min(def.maxDamage - 1, Math.floor(s.damage ?? 0))) : 0;
  const data = def.holds && Number.isFinite(s.data) ? Math.max(0, Math.floor(s.data!)) : 0;
  const name = cleanName(s.name);
  const ench = cleanEnchants(s.ench);
  const prior = Number.isFinite(s.prior) ? Math.max(0, Math.min(2147483647, Math.floor(s.prior!))) : 0;
  const hive = s.hive && Array.isArray(s.hive.bees) && /:(bee_nest|beehive)$/.test(s.item) ? { honey: Math.max(0, Math.min(5, Math.floor(s.hive.honey) || 0)), bees: s.hive.bees.filter((o) => o?.bee?.mob === 'bee').slice(0, 3) } : undefined;
  const loaded = def.loads && (LOADED.includes(s.loaded as Loaded) || (typeof s.loaded === 'string' && /^(arrow|free):/.test(s.loaded) && loadedTip(s.loaded))) ? s.loaded : undefined;
  const patterns = s.patterns && /_banner$/.test(s.item) ? cleanPatterns(s.patterns) : [];
  const trim = def.armor && def.armor.material !== 'elytra' && typeof s.trim?.pattern === 'string' && typeof s.trim.material === 'string' && Object.hasOwn(TRIM_PATTERNS, s.trim.pattern) && Object.hasOwn(TRIM_MATERIALS, s.trim.material) ? { pattern: s.trim.pattern, material: s.trim.material } : undefined;
  const at = s.lodestone, lodestone = s.item === 'blockbound:compass' && at && [at.x, at.y, at.z].every(Number.isInteger) && typeof at.dimension === 'string' ? { x: at.x, y: at.y, z: at.z, dimension: at.dimension.slice(0, 60) } : undefined;
  const sherds = s.sherds && s.item === 'blockbound:decorated_pot' ? cleanSherds(s.sherds) : undefined;
  const map = s.item === 'blockbound:filled_map' ? cleanMap(s.map) : undefined;
  const contents = Array.isArray(s.contents) && !fitsInBox(s.item) ? Array.from({ length: BOX_SIZE }, (_, i) => { const c = s.contents![i]; return c && typeof c.item === 'string' && getItem(c.item) && c.count > 0 && fitsInBox(c.item) ? sanitize(c) : null; }) : undefined;
  const bundle = def.use === 'pouch' ? cleanBundle(s.bundle, sanitize) : undefined;
  const flies = s.item === 'blockbound:firework_rocket' || /rocket/i.test(loaded ?? '') ? cleanRocket(s.rocket) : undefined, rocket = flies && (flies.flight > 1 || flies.stars) ? flies : undefined, star = s.item === 'blockbound:firework_star' ? cleanStar(s.star) : undefined;
  const book = s.book || s.item === 'blockbound:written_book' ? cleanBook(s.item, s.book) : undefined;
  const stick = def.use === 'debug' && s.stick && typeof s.stick === 'object' ? Object.fromEntries(Object.entries(s.stick).filter(([k, v]) => /^\w{1,60}$/.test(k) && typeof v === 'string' && /^\w{1,40}$/.test(v)).slice(0, 2000)) : undefined;
  const dye = dyeable(s.item) && Number.isInteger(s.dye) && s.dye! >= 0 && s.dye! <= 0xffffff ? s.dye : undefined;
  return { item: s.item, count, ...(s.item === 'blockbound:painting' && isPainting(s.art) ? { art: s.art } : {}), ...(stick && Object.keys(stick).length ? { stick } : {}), ...(book ? { book } : {}), ...(dye !== undefined ? { dye } : {}), ...(contents?.some((c) => c) ? { contents } : {}), ...(bundle ? { bundle } : {}), ...(def.block && typeof s.entity?.type === 'string' && JSON.stringify(s.entity).length < 30_000 ? { entity: s.entity } : {}), ...(rocket ? { rocket } : {}), ...(star ? { star } : {}), ...(map ? { map } : {}), ...(sherds ? { sherds } : {}), ...(patterns.length ? { patterns } : {}), ...(trim ? { trim } : {}), ...(lodestone ? { lodestone } : {}), ...(loaded ? { loaded } : {}), ...(name ? { name } : {}), ...(damage ? { damage } : {}), ...(data ? { data } : {}), ...(ench ? { ench } : {}), ...(prior ? { prior } : {}), ...(hive ? { hive } : {}) };
}

/**
 * Player inventory: 9 hotbar slots + 27 main slots plus the "cursor" stack
 * carried while the inventory screen is open (like vanilla, the server owns it).
 * All mutation logic lives here so a server can run it authoritatively.
 */
export class Inventory {
  slots: (ItemStack | null)[] = new Array(INVENTORY_SIZE).fill(null);
  /** Worn armor, head to feet (vanilla Inventory.armor; the HUD and damage read it). */
  armor: (ItemStack | null)[] = new Array(ARMOR_COUNT).fill(null);
  /** What the other hand holds (vanilla Inventory.offhand). */
  offhand: ItemStack | null = null;
  /** Loaded overflow stacks waiting to be dropped (see InventorySnapshot.overflow). */
  overflow: ItemStack[] = [];
  selected = 0;
  cursor: ItemStack | null = null;

  get(i: number): ItemStack | null {
    return this.slots[i] ?? null;
  }

  selectedStack(): ItemStack | null {
    return this.slots[this.selected];
  }

  /** The slot a hand holds its item in. */
  handSlot(hand: Hand): number {
    return hand === 'off' ? OFFHAND_SLOT : this.selected;
  }

  /** The stack in a player slot: 0-35, or the offhand. */
  at(i: number): ItemStack | null {
    return (i === OFFHAND_SLOT ? this.offhand : this.slots[i]) ?? null;
  }

  put(i: number, s: ItemStack | null): void {
    if (i === OFFHAND_SLOT) this.offhand = s;
    else if (i >= 0 && i < INVENTORY_SIZE) this.slots[i] = s;
  }

  /** The two hands trade what they hold (vanilla SWAP_ITEM_WITH_OFFHAND, the F key). */
  swapHands(): void {
    const s = this.slots[this.selected];
    this.slots[this.selected] = this.offhand;
    this.offhand = s;
  }

  /** The slot arrows are taken from: a hand first, then the lowest slot (vanilla Player.getProjectile); -1 without any. */
  ammoSlot(): number {
    if (isAmmo(this.offhand?.item)) return OFFHAND_SLOT;
    return this.slots.findIndex((s) => isAmmo(s?.item));
  }

  /** Where a crossbow in this hand finds a rocket: in the other hand only (vanilla getHeldProjectile); -1 without. */
  rocketSlot(hand: Hand): number { const at = hand === 'off' ? this.selected : OFFHAND_SLOT; return this.at(at)?.item === 'blockbound:firework_rocket' ? at : -1; }

  select(i: number): void {
    if (i >= 0 && i < HOTBAR_SIZE && Number.isInteger(i)) this.selected = i;
  }

  /** Adds items, hotbar first, merging stacks. Returns the count that did not fit. */
  add(item: string, count: number, damage = 0): number {
    return this.addStack({ item, count, damage: damage || undefined });
  }

  /** Adds a stack (keeping its damage), hotbar first. Returns the count that did not fit. */
  addStack(stack: ItemStack): number {
    let count = stack.count;
    if (!getItem(stack.item) || count <= 0) return count;
    const max = maxStack(stack.item);
    // The offhand tops up its own kind first (vanilla getSlotWithRemainingSpace).
    const off = this.offhand;
    if (off && sameItem(off, stack) && off.count < max) {
      const n = Math.min(max - off.count, count);
      off.count += n;
      count -= n;
    }
    for (let i = 0; i < INVENTORY_SIZE && count > 0; i++) {
      const s = this.slots[i];
      if (s && sameItem(s, stack) && s.count < max) {
        const n = Math.min(max - s.count, count);
        s.count += n;
        count -= n;
      }
    }
    for (let i = 0; i < INVENTORY_SIZE && count > 0; i++) {
      if (!this.slots[i]) {
        const n = Math.min(max, count);
        this.slots[i] = copyStack(stack, n);
        count -= n;
      }
    }
    return count;
  }

  /** How many of `stack` would fit (without changing anything). */
  roomFor(stack: ItemStack): number {
    const max = maxStack(stack.item);
    let room = this.offhand && sameItem(this.offhand, stack) ? Math.max(0, max - this.offhand.count) : 0;
    for (const s of this.slots) room += !s ? max : sameItem(s, stack) ? Math.max(0, max - s.count) : 0;
    return room;
  }

  /** Removes up to `count` items from a slot. Returns the removed amount. */
  removeFromSlot(i: number, count: number): number {
    const s = this.at(i);
    if (!s) return 0;
    const n = Math.min(count, s.count);
    s.count -= n;
    if (s.count <= 0) this.put(i, null);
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
    if (!Number.isInteger(slot) || slot < 0 || slot >= INVENTORY_SIZE) return;
    const s = this.slots[slot];
    if (shift) {
      pointAt(s, -1);
      if (!s) return;
      const toHotbar = slot >= HOTBAR_SIZE;
      const [from, to] = toHotbar ? [0, HOTBAR_SIZE] : [HOTBAR_SIZE, INVENTORY_SIZE];
      const max = maxStack(s.item);
      for (let i = from; i < to && s.count > 0; i++) {
        const t = this.slots[i];
        if (t && sameItem(t, s) && t.count < max) {
          const n = Math.min(max - t.count, s.count);
          t.count += n; s.count -= n;
        }
      }
      for (let i = from; i < to && s.count > 0; i++) {
        if (!this.slots[i]) { this.slots[i] = copyStack(s); s.count = 0; }
      }
      if (s.count <= 0) this.slots[slot] = null;
      return;
    }
    const c = this.cursor, b = bundleClick(c, s, button);
    if (b) { this.cursor = b.c; this.slots[slot] = b.s; return; }
    if (button === 0) {
      if (!c) { pointAt(s, -1); this.cursor = s; this.slots[slot] = null; return; }
      if (!s) { this.slots[slot] = c; this.cursor = null; return; }
      if (sameItem(s, c)) {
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
      this.cursor = copyStack(s, take);
      s.count -= take;
      if (s.count <= 0) this.slots[slot] = null;
      return;
    }
    if (!s) { this.slots[slot] = copyStack(c, 1); c.count--; }
    else if (sameItem(s, c) && s.count < maxStack(s.item)) { s.count++; c.count--; }
    else { this.slots[slot] = c; this.cursor = s; return; }
    if (c.count <= 0) this.cursor = null;
  }

  /** Returns the carried stack to the inventory (when the screen closes). */
  returnCursor(): number {
    if (!this.cursor) return 0;
    const left = this.addStack(this.cursor);
    this.cursor = null;
    return left;
  }

  /**
   * Middle click on a block: the hotbar slot that has its item is chosen; in
   * creative one comes out of nowhere, else it comes to hand from farther
   * down (vanilla handlePickItemFromBlock).
   */
  /** `like`: it has to be just that one, with all it holds. */
  pick(item: string, creative: boolean, like?: ItemStack): void {
    const found = like ? this.slots.findIndex((s) => s && sameItem(s, like)) : this.findSlot(item);
    if (found >= 0 && found < HOTBAR_SIZE) this.select(found);
    else if (creative) {
      let slot = this.selectedStack() ? this.slots.findIndex((s, i) => i < HOTBAR_SIZE && !s) : this.selected;
      if (slot < 0) slot = this.selected;
      this.setSlot(slot, like ?? { item, count: 1 });
      this.select(slot);
    } else if (found >= HOTBAR_SIZE) [this.slots[this.selected], this.slots[found]] = [this.slots[found], this.slots[this.selected]];
  }

  /** Creative mode: directly set a slot (validated item id). What one wears and the other hand can only be emptied this way. */
  setSlot(slot: number, stack: ItemStack | null): void {
    if (!Number.isInteger(slot) || slot < 0 || slot > OFFHAND_SLOT) return;
    if (slot >= INVENTORY_SIZE) { if (!stack) { if (slot === OFFHAND_SLOT) this.offhand = null; else this.armor[slot - ARMOR_SLOT_BASE] = null; } return; }
    if (stack && (!getItem(stack.item) || stack.count <= 0)) return;
    this.slots[slot] = stack ? sanitize(stack) : null;
  }

  setCursor(stack: ItemStack | null): void {
    this.cursor = stack && getItem(stack.item) && stack.count > 0 ? sanitize(stack) : null;
  }

  /** Total armor points and toughness of what is worn (vanilla armor and armor_toughness attributes). */
  armorValue(): { defense: number; toughness: number } {
    let defense = 0, toughness = 0;
    for (const s of this.armor) {
      const a = s ? getItem(s.item)?.armor : undefined;
      if (a) { defense += a.defense; toughness += a.toughness; }
    }
    return { defense, toughness };
  }

  snapshot(): InventorySnapshot {
    const snap: InventorySnapshot = { slots: this.slots.map(clone), selected: this.selected, cursor: clone(this.cursor), armor: this.armor.map(clone), offhand: clone(this.offhand) };
    if (this.overflow.length) snap.overflow = this.overflow.map((s) => copyStack(s));
    return snap;
  }

  /** Just what a snapshot says, which is known to be right (`load` is for what could be anything). */
  static from(snap: InventorySnapshot): Inventory {
    const inv = new Inventory();
    snap.slots.forEach((s, i) => { inv.slots[i] = clone(s); });
    snap.armor?.forEach((s, i) => { inv.armor[i] = clone(s); });
    inv.offhand = clone(snap.offhand ?? null);
    inv.cursor = clone(snap.cursor);
    inv.selected = snap.selected;
    return inv;
  }

  load(snap: Partial<InventorySnapshot> | undefined): void {
    this.slots = new Array(INVENTORY_SIZE).fill(null);
    this.armor = new Array(ARMOR_COUNT).fill(null);
    this.offhand = null;
    if (!snap) return;
    if (snap.offhand && getItem(snap.offhand.item) && snap.offhand.count > 0) this.offhand = sanitize(snap.offhand);
    (snap.slots ?? []).forEach((s, i) => {
      if (i < INVENTORY_SIZE && s && getItem(s.item) && s.count > 0) this.slots[i] = sanitize(s);
    });
    this.armor = new Array(ARMOR_COUNT).fill(null);
    (snap.armor ?? []).forEach((s, i) => {
      // Only a piece made for that slot may be worn there.
      if (i < ARMOR_COUNT && s && wornOn(s.item) === ARMOR_SLOTS[i] && s.count > 0) this.armor[i] = sanitize(s);
    });
    this.selected = Math.max(0, Math.min(HOTBAR_SIZE - 1, snap.selected ?? 0));
    const c = snap.cursor;
    this.cursor = c && getItem(c.item) && c.count > 0 ? sanitize(c) : null;
    this.overflow = (Array.isArray(snap.overflow) ? snap.overflow : []).filter((s) => s && getItem(s.item) && s.count > 0).map(sanitize);
  }
}
