// (First: the files about mobs, which menus lead to, need each other in the order the server loads them.)
import '../server/GameServer';
import { SLOT_OUTSIDE, type ClientMessage, type FxKind, type GameMode, type MenuSnapshot } from '../game/protocol';
import { ARMOR_COUNT, ARMOR_SLOT_BASE, Inventory, OFFHAND_SLOT, copyStack, maxStack, sameItem, type InventorySnapshot, type ItemStack } from '../inventory/Inventory';
import { pointAt } from '../inventory/bundles';
import { recipeById } from '../inventory/recipeBook';
import { cartOf } from '../mobs/carts';
import { craftOf } from '../mobs/crafts';
import { LED_BY, MOBS, type MobType } from '../mobs/defs';
import type { Offer } from '../mobs/trades';
import { Furnace } from '../server/blockEntities';
import { BrewingStand } from '../server/brewingStand';
import { ChestMenu, CraftingMenu, FurnaceMenu, MerchantMenu, MountMenu, StonecutterMenu, type Menu, type MenuOwner } from '../server/menus';
import type { Mob } from '../server/mobs/Mob';
import { BeaconMenu, CrafterMenu } from '../server/restMenus';
import { AnvilMenu, BrewingMenu, CartographyMenu, EnchantingMenu, GrindstoneMenu, LoomMenu, SmithingMenu } from '../server/stationMenus';
import * as B from '../world/blocks';
import { lidFree } from '../world/boxLid';
import { fullCube } from '../world/rules';
import type { World } from '../world/World';

/** What the bag has to know of the game, and tells it. */
export interface BagHost {
  mode(): GameMode;
  /** The player's levels of experience. */
  levels(): number;
  /** What kind of mob one is: it says what fits on it. */
  mob(id: number): MobType | undefined;
  /** The mob, boat or cart they are on. */
  riding(): number | null;
  /** This is what the player has now, and the screen they are looking at. */
  bag(inv: InventorySnapshot): void;
  menu(menu: MenuSnapshot | null): void;
  /** Something fell or was thrown out of it. */
  threw(stack: ItemStack): void;
  /** A piece of armor was put on. */
  wore(item: string): void;
  /** An anvil or the like at (x, y, z) did its work. */
  worked(kind: FxKind, x: number, y: number, z: number): void;
}

/** What a player has and the screen they have open. */
interface Held {
  inv: Inventory;
  menu: Menu | null;
  /** What the server or the block says of the open menu: some of it nobody else can know. */
  base: MenuSnapshot | null;
  /** The block it belongs to, and what lies in blocks looked into on the way here. */
  at: string | null;
  kept: Map<string, MenuSnapshot>;
  levels: number;
  /** This is being done for the first time: it can be heard, and what it throws out falls. */
  fresh: boolean;
}
interface Act {
  /** Which of the counted messages it went out with. */
  n: number;
  do(h: Held): void;
  /** Two things the server does without a word of it: closing a screen, and choosing a slot of the hotbar. */
  shuts?: boolean;
  selects?: number;
  /** Picked up: the server does it when it sees them walk there, whatever else it has done. `landed`: what it says next has it. */
  key?: number;
  landed?: boolean;
}
/** What became of one slot (0-35, armor 36-39, offhand 40) when something was used. */
export interface SlotChange { slot: number; was: ItemStack | null; now: ItemStack | null }

const yes = () => true, nothing = () => undefined;
const at = (inv: Inventory, i: number): ItemStack | null => (i >= ARMOR_SLOT_BASE && i < ARMOR_SLOT_BASE + ARMOR_COUNT ? inv.armor[i - ARMOR_SLOT_BASE] : inv.at(i));
const put = (inv: Inventory, i: number, s: ItemStack | null): void => { if (i >= ARMOR_SLOT_BASE && i < ARMOR_SLOT_BASE + ARMOR_COUNT) inv.armor[i - ARMOR_SLOT_BASE] = s; else inv.put(i, s); };
const NO_OFFERS = [{ level: 0 }, { level: 0 }, { level: 0 }];
/** Screens that show what a block keeps for itself: what was in one when it was last seen is shown until the server says what is in it now. */
const KEEPS: ReadonlySet<string> = new Set(['chest', 'furnace', 'brewing', 'mount', 'crafter', 'beacon']);
/** So many blocks are remembered that way. */
const MEMORY = 64;
/** On these the inventory key opens theirs, not one's own (as far as can be told from here). */
const hasScreen = (type: MobType | undefined): boolean => !type || (!!MOBS[type].mount && !LED_BY[type] && type !== 'happy_ghast') || !!cartOf(type)?.hold || !!craftOf(type)?.hold;

/**
 * A player's things on a page far from its server: every click, key and
 * recipe is done here at once by the very rules the server has, and again on
 * top of whatever the server says meanwhile, until it says it has done them
 * too. So nothing is ever waited for, and nothing is ever two things at once:
 * what the server does not agree with is gone with its next word.
 */
export class Bag {
  private inv: InventorySnapshot = new Inventory().snapshot();
  private open: MenuSnapshot | null = null;
  /** After how many of the player's own actions these two were so. */
  private invN = 0;
  private openN = 0;
  /** What the player did that the server has yet to confirm, oldest first. */
  private acts: Act[] = [];
  private newest: Act | null = null;
  private stale = false;
  private shown = '';
  private shownMenu = 'null';
  /** What blocks held when last looked into, by place; and the place of the one that is open. */
  readonly seen = new Map<string, MenuSnapshot>();
  private place: { id: number; at: string } | null = null;
  /** The blocks clicked on for their screens, until the server has opened them. */
  private openers: { n: number; at: string }[] = [];

  constructor(private host: BagHost) {}

  // --- The server's word -------------------------------------------------------------

  /** What the server says is in it, after `n` of the player's own actions. */
  truth(inv: InventorySnapshot, n: number): void { this.acts = this.acts.filter((a) => !a.landed); this.inv = inv; this.invN = n; this.done(n); }

  /** What the block at `at` keeps, though its screen is not open. */
  peeked(at: string, menu: MenuSnapshot): void {
    if (!KEEPS.has(menu.kind) || this.place?.at === at || this.openers.some((o) => o.at === at)) return;
    this.remember(at, menu);
  }
  private remember(at: string, menu: MenuSnapshot): void {
    this.seen.delete(at);
    this.seen.set(at, menu);
    if (this.seen.size > MEMORY) this.seen.delete(this.seen.keys().next().value!);
  }

  menuTruth(menu: MenuSnapshot | null, n: number): void {
    if (menu && menu.id !== this.open?.id) {
      const opener = this.openers.filter((o) => o.n <= n).at(-1);
      this.place = opener ? { id: menu.id, at: opener.at } : null;
      this.openers = this.openers.filter((o) => o.n > n);
    }
    this.open = menu;
    this.openN = n;
    this.done(n);
    if (menu && this.place?.id === menu.id && KEEPS.has(menu.kind)) this.remember(this.place.at, menu);
  }

  /** The server has dealt with the first `n`: what it has said by now is what became of them. */
  done(n: number): void {
    this.stale = true;
    if (!this.acts.length || this.acts[0].n > n) return;
    for (const a of this.acts) {
      if (a.n > n) break;
      if (a.shuts && this.openN < a.n) { this.open = null; this.openN = a.n; }
      if (a.selects !== undefined && this.invN < a.n) this.inv = { ...this.inv, selected: a.selects };
    }
    this.acts = this.acts.filter((a) => a.n > n || a.key !== undefined);
  }

  /** Another dimension: whatever screen there was is gone. */
  leave(): void { this.open = null; this.acts = []; this.openers = []; this.seen.clear(); this.place = null; this.stale = true; }

  // --- The player's own doings ---------------------------------------------------------

  private act(n: number, what: (h: Held) => void, silent: Partial<Act> = {}): void {
    this.newest = { n, do: what, ...silent };
    this.acts.push(this.newest);
    this.stale = true;
  }

  /** Something the player's own page can do to the bag by itself. */
  play(m: ClientMessage, n: number): void {
    if (this.host.mode() === 'spectator' && m.t !== 'selectSlot' && m.t !== 'closeInventory') return;
    switch (m.t) {
      case 'selectSlot': this.act(n, (h) => h.inv.select(m.slot), { selects: m.slot }); return;
      case 'swapHands': this.act(n, (h) => h.inv.swapHands()); return;
      case 'openInventory': {
        const on = this.host.riding(), at = on !== null && hasScreen(this.host.mob(on)) ? `mob ${on}` : null;
        if (at) this.openers.push({ n, at });
        this.act(n, (h) => {
          this.shut(h);
          const s = at ? h.kept.get(at) ?? this.seen.get(at) : { kind: 'inventory' as const, slots: [null, null, null, null, null] };
          if (s) this.show(h, { ...s, id: 0 }, at);
        });
        return;
      }
      case 'closeInventory': this.act(n, (h) => { this.shut(h); this.cursorBack(h); }, { shuts: true }); return;
      case 'inventoryClick': this.act(n, (h) => {
        if (h.menu) { h.menu.click(m.slot, m.button, m.shift); return; }
        if (h.base) return;
        if (m.slot !== SLOT_OUTSIDE) { h.inv.click(m.slot, m.button, m.shift); return; }
        const c = h.inv.cursor;
        if (!c) return;
        const k = m.button === 0 ? c.count : 1;
        this.fell(h, copyStack(c, k));
        h.inv.cursor = c.count > k ? copyStack(c, c.count - k) : null;
      }); return;
      case 'bundlePick': this.act(n, (h) => { if (h.menu) h.menu.point(m.slot, m.index); else if (!h.base) pointAt(h.inv.slots[m.slot] ?? null, m.index); }); return;
      case 'inventoryKey': this.act(n, (h) => { if (typeof m.to === 'number') h.menu?.swap(m.slot, m.to); else h.menu?.throwOut(m.slot, m.to === 'all'); }); return;
      // (What an enchanting table makes of something is the server's secret.)
      case 'menuButton': this.act(n, (h) => { if (h.menu?.kind !== 'enchanting') h.menu?.choose(m.index); }); return;
      case 'placeRecipe': this.act(n, (h) => { const r = recipeById.get(m.id); if (r && h.menu instanceof CraftingMenu) h.menu.placeRecipe(r, m.most); }); return;
      case 'anvilName': this.act(n, (h) => { if (h.menu instanceof AnvilMenu) h.menu.rename(m.name); }); return;
      case 'creativeSetSlot': if (this.host.mode() === 'creative') this.act(n, (h) => h.inv.setSlot(m.slot, m.stack)); return;
      case 'creativeSetCursor': if (this.host.mode() === 'creative') this.act(n, (h) => h.inv.setCursor(m.stack)); return;
      case 'drop': this.act(n, (h) => {
        const s = h.inv.selectedStack();
        if (!s) return;
        const k = m.all ? s.count : 1;
        this.fell(h, copyStack(s, k));
        h.inv.removeFromSlot(h.inv.selected, k);
      }); return;
    }
  }

  /** Middle click on a block that gives this item. */
  pick(item: string, n: number): void { this.act(n, (h) => h.inv.pick(item, this.host.mode() === 'creative')); }

  /** A click on a block with a screen: it opens, showing what was last seen in it. */
  look(screen: Screen, n: number): void {
    const { at, menu } = screen;
    this.openers.push({ n, at });
    this.act(n, (h) => {
      this.shut(h);
      const seen = h.kept.get(at) ?? this.seen.get(at);
      this.show(h, { ...(seen?.kind === menu.kind && seen.slots.length === menu.slots.length ? seen : menu), id: 0 }, at);
    });
  }

  /** Something was picked up, if all of it fits. */
  put(stack: ItemStack, key: number, n: number): boolean {
    if (this.now().inv.addStack(copyStack(stack)) > 0) return false;
    this.act(n, (h) => h.inv.addStack(copyStack(stack)), { key });
    return true;
  }
  landed(key: number): void { const a = this.acts.find((a) => a.key === key); if (a) a.landed = true; }
  back(key: number): void { this.acts = this.acts.filter((a) => a.key !== key); this.stale = true; }

  /** Something was used, and this is what it did to these slots. */
  change(all: SlotChange[], n: number): void {
    if (all.length) this.act(n, (h) => { for (const c of all) Bag.redo(h.inv, c); });
  }
  private static redo(inv: Inventory, c: SlotChange): void {
    const s = at(inv, c.slot);
    if (c.was && (!c.now || sameItem(c.was, c.now))) {
      // So many fewer or more of them, however many there are by now.
      if (!s || !sameItem(s, c.was)) return;
      const left = Math.min(maxStack(s.item), s.count + (c.now?.count ?? 0) - c.was.count);
      put(inv, c.slot, left > 0 ? copyStack(s, left) : null);
    } else if (c.was && c.now && s && s.item === c.was.item && c.now.item === s.item && s.count === c.was.count && s.count === c.now.count) {
      // A tool, bow or crossbow: as worn as the server has it, and that much more.
      const worn = Math.max(0, (s.damage ?? 0) + (c.now.damage ?? 0) - (c.was.damage ?? 0)), n = copyStack(c.now);
      if (worn) n.damage = worn; else delete n.damage;
      put(inv, c.slot, n);
    } else if (!c.was) {
      if (!s) put(inv, c.slot, copyStack(c.now!));
      else if (sameItem(s, c.now!)) put(inv, c.slot, copyStack(s, Math.min(maxStack(s.item), s.count + c.now!.count)));
    } else if (s && s.count === c.was.count && sameItem(s, c.was)) put(inv, c.slot, copyStack(c.now!));
  }

  // --- What comes of it all ------------------------------------------------------------

  /** The bag as it is with everything done to it so far. */
  private now(): Held {
    const h: Held = { inv: Inventory.from(this.inv), menu: null, base: null, at: null, kept: new Map(), levels: this.open?.have ?? this.host.levels(), fresh: false };
    if (this.open) this.show(h, this.open, this.place?.id === this.open.id ? this.place.at : null);
    for (const a of this.acts) {
      h.fresh = a === this.newest;
      try { a.do(h); } catch (e) { console.error('Something done in the inventory could not be shown at once:', e); }
    }
    this.newest = null;
    return h;
  }

  /** Tell the game, if there is anything new. */
  tell(): void {
    if (!this.stale) return;
    this.stale = false;
    const h = this.now(), inv = h.inv.snapshot(), menu = this.view(h), a = JSON.stringify(inv), b = JSON.stringify(menu);
    if (a !== this.shown) { this.shown = a; this.host.bag(inv); }
    if (b !== this.shownMenu) { this.shownMenu = b; this.host.menu(menu); }
  }

  private fell(h: Held, s: ItemStack): void { if (h.fresh) this.host.threw(s); }
  private cursorBack(h: Held): void {
    const c = h.inv.cursor, left = h.inv.returnCursor();
    if (c && left > 0) this.fell(h, copyStack(c, left));
  }
  /** (As GameServer.closeMenu.) */
  private shut(h: Held): void {
    if (h.menu && h.at !== null && KEEPS.has(h.menu.kind)) h.kept.set(h.at, this.view(h)!);
    if (h.menu) h.menu.close();
    if (h.base) this.cursorBack(h);
    h.menu = h.base = h.at = null;
  }
  private show(h: Held, s: MenuSnapshot, at: string | null = null): void {
    h.base = s;
    h.at = at;
    h.levels = s.have ?? h.levels;
    h.menu = this.build(h, s);
    h.menu?.restore(s);
  }

  private view(h: Held): MenuSnapshot | null {
    const { menu, base } = h;
    if (!menu || !base) return base;
    // (One opened here has a number of its own until the server's comes.)
    const s: MenuSnapshot = { ...menu.snapshot(), id: base.id || -1 };
    if (base.title !== undefined) s.title = base.title;
    if (s.kind === 'enchanting') {
      const [a, b] = [s.slots[0], base.slots[0]], same = a && b ? sameItem(a, b) : a === b;
      s.enchants = same ? base.enchants ?? NO_OFFERS : NO_OFFERS;
      s.runes = base.runes ?? 0;
    }
    return s;
  }

  /** The menu a snapshot was taken of, as far as it can be told from outside. */
  private build(h: Held, s: MenuSnapshot): Menu | null {
    const o: MenuOwner = {
      inventory: h.inv,
      drop: (x) => this.fell(h, copyStack(x)),
      creative: () => this.host.mode() === 'creative',
      levels: { have: () => h.levels, spend: (n) => { h.levels -= n; }, seed: () => 0, reseed: nothing },
      onArmorChanged: (_i, before, after) => { if (h.fresh && after && before?.item !== after.item) this.host.wore(after.item); },
    };
    const works = (kind: FxKind, up = 0.5) => () => { if (h.fresh && h.at) { const [x, y, z] = h.at.split(',').map(Number); this.host.worked(kind, x + 0.5, y + up, z + 0.5); } };
    switch (s.kind) {
      case 'inventory': return new CraftingMenu(o, 2);
      case 'crafting': return new CraftingMenu(o, 3);
      case 'chest': return new ChestMenu(o, [{ items: s.slots.map(() => null), version: 0, removed: false }], yes, nothing, s.title, s.picky);
      case 'furnace': return new FurnaceMenu(o, new Furnace(0, 0, 0, s.title === 'Smoker' ? 'smoker' : s.title === 'Blast Furnace' ? 'blast_furnace' : 'furnace'), yes);
      case 'stonecutter': return new StonecutterMenu(o, yes);
      case 'grindstone': return new GrindstoneMenu(o, yes, works('grind'));
      case 'smithing': return new SmithingMenu(o, yes, works('smith', 1));
      case 'loom': return new LoomMenu(o, yes, works('loom'));
      // (How big a map is and whether it is locked its owner's page does not know: what comes out is for the server to say.)
      case 'cartography': return new CartographyMenu(o, yes, () => null, works('chart'));
      case 'crafter': return new CrafterMenu(o, { data: { kind: 'crafter', items: s.slots.slice(0, 9).map(() => null), off: 0, busy: 0 }, version: 0 }, yes, nothing, () => !!s.on);
      case 'beacon': return new BeaconMenu(o, { data: { kind: 'beacon', levels: 0, primary: '', secondary: '' }, version: 0 }, yes, nothing);
      case 'anvil': return new AnvilMenu(o, yes, works('anvilUse'));
      case 'brewing': return new BrewingMenu(o, new BrewingStand(0, 0, 0), yes);
      case 'enchanting': return new EnchantingMenu(o, yes, () => s.power ?? 0, nothing);
      case 'mount': {
        const type = this.host.mob(s.mob ?? -1);
        if (!type || !MOBS[type].mount) return null;
        const chest = s.slots.length > 2 ? s.slots.slice(2).map(() => null) : null;
        return new MountMenu(o, { id: s.mob, alive: true, def: MOBS[type], extraVersion: 0, steed: { saddle: null, body: null, chest, version: 0 } } as unknown as Mob, yes);
      }
      case 'merchant': {
        const offers = (s.offers ?? []).map((x): Offer => ({ a: { ...x.a, count: x.base }, b: x.b, gives: x.gives, uses: 0, maxUses: x.soldOut ? 0 : x.left ?? 1, xp: 0, mult: 0, demand: 0, special: x.a.count - x.base }));
        const trader = { title: s.title ?? '', offers, level: s.level, progress: s.progress, version: 0, traded: nothing, left: nothing };
        return new MerchantMenu(o, () => trader, yes);
      }
      default: return null;
    }
  }
}

/** The screen of a block: empty; the place its contents are remembered by; and where its lid creaks, if it has one. */
export interface Screen { at: string; menu: MenuSnapshot; lid?: { kind: 'chest' | 'barrel' | 'shulker_box' | 'ender_chest'; x: number; y: number; z: number } }
/** The screen a click on a block opens; null if it opens none here. */
export function screenOf(world: World, x: number, y: number, z: number): Screen | null {
  const id = world.getBlock(x, y, z), kind = B.getBlock(id).menu;
  const slots = (n: number): (ItemStack | null)[] => new Array(n).fill(null);
  const of = (m: Omit<MenuSnapshot, 'id'>, lid?: 'chest' | 'barrel' | 'shulker_box' | 'ender_chest', cells: [number, number][] = [[x, z]]): Screen => {
    const mid = (k: 0 | 1) => cells.reduce((n, c) => n + c[k], 0) / cells.length + 0.5;
    return { at: `${cells[0][0]},${y},${cells[0][1]}`, menu: { id: 0, ...m }, ...(lid ? { lid: { kind: lid, x: mid(0), y: y + 0.5, z: mid(1) } } : {}) };
  };
  switch (kind) {
    case 'crafting': return of({ kind, slots: slots(10) });
    case 'chest': {
      const cells = B.chestCells(world, x, y, z);
      // vanilla: not while a full block keeps the lid shut.
      if (cells.some(([cx, cz]) => { const above = world.getBlock(cx, y + 1, cz); return B.IS_SOLID[above] && B.IS_OPAQUE[above]; })) return null;
      return of({ kind, slots: slots(27 * cells.length) }, 'chest', cells);
    }
    case 'ender_chest': return fullCube(world.getBlock(x, y + 1, z)) ? null : of({ kind: 'chest', title: 'Ender Chest', slots: slots(27) }, 'ender_chest');
    case 'crafter': return of({ kind, slots: slots(10), off: 0, on: B.stOf(id, 'crafter')?.triggered === true });
    case 'beacon': return of({ kind, slots: slots(1), level: 0, powers: ['', ''] });
    case 'barrel': return of({ kind: 'chest', title: 'Barrel', slots: slots(27) }, 'barrel');
    case 'shulker': return lidFree(world, x, y, z, id) ? of({ kind: 'chest', title: 'Shulker Box', picky: true, slots: slots(27) }, 'shulker_box') : null;
    case 'hopper': return of({ kind: 'chest', title: 'Item Hopper', slots: slots(5) });
    case 'dispenser': return of({ kind: 'chest', title: B.RS_STATE[id]!.kind === 'dropper' ? 'Dropper' : 'Dispenser', slots: slots(9) });
    case 'furnace': { const f = B.furnaceKind(id); return of({ kind, ...(f === 'furnace' ? {} : { title: f === 'smoker' ? 'Smoker' : 'Blast Furnace' }), slots: slots(3), burn: 0, cook: 0 }); }
    case 'stonecutter': return of({ kind, slots: slots(2), cuts: [], picked: -1 });
    case 'grindstone': case 'anvil': return of({ kind, slots: slots(3), ...(kind === 'anvil' ? { cost: 0, name: '' } : {}) });
    case 'smithing': return of({ kind, slots: slots(4) });
    case 'cartography': return of({ kind, slots: slots(3) });
    case 'loom': return of({ kind, slots: slots(4), cuts: [], picked: -1 });
    case 'brewing': return of({ kind, slots: slots(5), burn: 0, cook: 0 });
    case 'enchanting': return of({ kind, slots: slots(2), power: 0, enchants: NO_OFFERS, runes: 0 });
    default: return null;
  }
}

/** What is different between two states of a bag. */
export function changesBetween(a: InventorySnapshot, b: InventorySnapshot): SlotChange[] {
  const out: SlotChange[] = [], look = (slot: number, was: ItemStack | null, now: ItemStack | null) => {
    if (was === now || (was && now && was.count === now.count && sameItem(was, now))) return;
    out.push({ slot, was: was && copyStack(was), now: now && copyStack(now) });
  };
  b.slots.forEach((s, i) => look(i, a.slots[i], s));
  b.armor?.forEach((s, i) => look(ARMOR_SLOT_BASE + i, a.armor?.[i] ?? null, s));
  look(OFFHAND_SLOT, a.offhand ?? null, b.offhand ?? null);
  return out;
}
