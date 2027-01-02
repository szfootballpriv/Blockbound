import { bannerPattern } from '../inventory/bannerPatterns';
import { ENCHANTED_BOOK, ENCHANTMENTS, enchantList } from '../inventory/enchantments';
import { tooltipHtml } from './itemText';
import { placeTip } from './tip';
import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';
import { ARMOR_COUNT, ARMOR_SLOT_BASE, HOTBAR_SIZE, INVENTORY_SIZE, OFFHAND_SLOT } from '../inventory/Inventory';
import { PAINTING_IDS, PLACEABLE, type PaintingId } from '../mobs/props';
import { ARMOR_SLOTS, creativeItems, getItem } from '../inventory/items';
import { readHotbars } from '../inventory/savedHotbars';
import { CREATIVE_TABS, creativeRank, creativeTabs, type CreativeTab } from '../inventory/creativeTabs';
import { isBundle, nextChoice, shownIn } from '../inventory/bundles';
import { WheelSteps } from '../input/wheel';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type GameMode, type MenuSnapshot } from '../game/protocol';
import { itemIcon, stackHtml } from './icons';
import { arrowIcon, flameIcon } from './hudIcons';
import { armorSlotOutline, playerDoll } from './playerDoll';
import { PlayerPreview } from './PlayerPreview';
import type { Outfit } from '../net/wire';
import type { Skin } from '../skin/skin';
import { MountPreview, type MountLook } from './MountPreview';
import type { ChunkUniforms } from '../engine/materials';
import { MOBS } from '../mobs/defs';
import { LEVEL_NAMES } from '../mobs/trades';
import { EffectsList } from './effectsView';
import type { ActiveEffect } from '../game/activeEffects';
import { BookPreview } from './BookPreview';
import { RecipeBook, type Ghost } from './RecipeBook';
import type { BindId } from '../input/bindings';
import { chartPanel, renderChart, loomPanel, renderLoom, weaveIcon, anvilPanel, bindAnvil, brewingPanel, renderSmithing, smithingPanel, enchantPanel, offerTip, renderAnvil, renderBrewing, renderEnchant } from './stationPanels';
import { BeaconChoice, beaconPanel, crafterPanel, renderCrafter } from './restPanels';

export interface InventoryActions {
  /** The recipe book: a recipe to lay out in the grid, and whether it is open and shows only what can be made. */
  placeRecipe(id: string, most: boolean): void;
  bookPrefs(): { open: boolean; makeable: boolean };
  setBookPrefs(p: { open?: boolean; makeable?: boolean }): void;
  click(slot: number, button: 0 | 1, shift: boolean): void;
  creativeTake(stack: ItemStack, button: 0 | 1, shift: boolean): void;
  /** A key over a slot (see the inventoryKey message). */
  key(slot: number, to: number | 'one' | 'all'): void;
  /** One of the things in a bundle is pointed at (-1: none), and how far a wheel goes. */
  bundle(slot: number, index: number): void;
  scroll(): number;
  /** The same over something of the creative list: a stack of it goes to that hotbar slot. */
  creativeKey(stack: ItemStack, to: number): void;
  /** What is held goes; or, on one's own page with Shift, everything one has (vanilla). */
  creativeTrash(all: boolean): void;
  /** Keep the hotbar as the one of this number, or bring that one back; and the key that keeps one (null: touch). */
  hotbar(row: number, load: boolean): void;
  hotbarKeys(): string | null;
  /** A stonecutter's pattern or a trader's offer was picked. */
  button(index: number): void;
  /** A name was written at an anvil. */
  rename(name: string): void;
  close(): void;
}

/** The creative page that shows one's own things (vanilla's Survival Inventory tab). */
const MINE = 'mine';
/** And the one with the hotbars one has kept. */
const KEPT = 'hotbars';
const LIST_HINT = 'Click an item to pick it up, then a hotbar or armor slot to place it. Shift-click sends it to the hotbar.', OWN_HINT = 'Everything you have. Shift-click moves an item between the hotbar and the rest. Shift-click the bin to clear it all.';

/** Touch: holding a slot this long acts as a right click (split a stack / place one). */
const LONG_PRESS_MS = 400;

/** A tooltip as plain text, for screen readers. */
const plain = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Inventory and container screens. Survival shows the 2x2 crafting grid,
 * the 27 main slots and the hotbar; the crafting table adds a 3x3 grid and
 * the furnace its input, fuel and output with flame and arrow gauges.
 * Creative shows a searchable palette plus the hotbar. Every click goes to
 * the server, which replies with updated snapshots (vanilla click rules).
 */
export class InventoryScreen {
  readonly root: HTMLDivElement;
  private cursorEl: HTMLDivElement;
  private tooltip: HTMLDivElement;
  private tipTouch = false;
  private tipTimer = 0;
  private snap: InventorySnapshot | null = null;
  private menu: MenuSnapshot | null = null;
  private mode: GameMode = 'survival';
  private search = '';
  private mouseX = 0;
  private mouseY = 0;
  /** The 3D player beside the armor slots (created on first use). */
  private preview: PlayerPreview | null = null;
  /** Pictures of the maps one has been shown. */
  mapPicture: ((id: number) => HTMLCanvasElement) | undefined;
  mapsChanged(): void { if (this.menu?.kind === 'cartography' && this.root.querySelector('[data-chart]')) renderChart(this.root, this.menu, this.mapPicture); }
  /** What the player looks like. */
  look: () => { outfit: Outfit | null; skin: Skin | null; hide?: number } = () => ({ outfit: null, skin: null });
  /** The mount whose gear is shown (vanilla HorseInventoryScreen). */
  private mountPreview: MountPreview | null = null;
  /** The book on the enchanting screen. */
  private book: BookPreview | null = null;
  /** What lies in an anvil's first slot, to notice when it changes. */
  private onAnvil = '';
  /** Where item pictures come from for what the player beside the slots holds. */
  uniforms: ChunkUniforms | null = null;
  mountLook: (id: number) => MountLook | null = () => null;
  /** Status effects and their time left, beside the player's own inventory. */
  private readonly effects = new EffectsList();
  get listsEffects(): boolean { return this.isOpen && (this.layout === 'inventory' || this.layout === 'creative'); }
  setEffects(list: readonly ActiveEffect[]): void { if (this.listsEffects) this.effects.update(list); }

  /** The recipe book beside a crafting grid, and what of a recipe is still to be put there. */
  private readonly recipes = new RecipeBook({
    prefs: () => this.actions.bookPrefs(),
    setPrefs: (p) => this.actions.setBookPrefs(p),
    place: (r, most) => this.actions.placeRecipe(r.id, most),
    tip: (html, touch) => this.showTip(html, touch),
    toggled: () => { this.showTip(''); this.render(); },
    ghost: (g) => { this.ghost = g; if (this.isOpen) this.renderSlots(); },
    close: () => this.actions.close(),
  });
  private ghost: Ghost | null = null;
  /** The grid's size where there is a recipe book: 2, 3, or 0. */
  private get gridSize(): 0 | 2 | 3 { return this.layout === 'inventory' ? 2 : this.layout === 'crafting' ? 3 : 0; }

  /** Layout currently built ('creative', or the menu kind). */
  private layout = '';
  /** The page of the creative inventory one is on; it stays when it is closed. */
  private page: CreativeTab | typeof MINE | typeof KEPT = 'all';

  constructor(parent: HTMLElement, private actions: InventoryActions) {
    this.root = document.createElement('div');
    this.root.className = 'screen dim hidden';
    this.root.dataset.testid = 'inventory-screen';
    parent.appendChild(this.root);
    this.cursorEl = document.createElement('div');
    this.cursorEl.className = 'cursor-stack hidden';
    parent.appendChild(this.cursorEl);
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'tooltip hidden';
    parent.appendChild(this.tooltip);
    const track = (x: number, y: number) => {
      this.mouseX = x; this.mouseY = y;
      this.cursorEl.style.left = `${x}px`;
      this.cursorEl.style.top = `${y}px`;
      this.placeTip();
    };
    this.root.addEventListener('pointermove', (e) => track(e.clientX, e.clientY));
    this.root.addEventListener('pointerdown', (e) => track(e.clientX, e.clientY));
    // Over a bundle the wheel goes along what is in it, and the last thing pointed at comes out (vanilla BundleMouseActions).
    this.root.addEventListener('wheel', (e) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>('.inv-slot[data-slot]'), slot = Number(el?.dataset.slot), s = el && this.stackAt(slot);
      if (!isBundle(s) || !s.bundle) return;
      e.preventDefault();
      const n = this.wheel.steps(e, this.actions.scroll());
      if (n) this.actions.bundle(slot, nextChoice(s.chosen, n, s.bundle.length));
    }, { passive: false });
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => { if (this.isOpen && this.gridSize && this.actions.bookPrefs().open && this.narrow() !== this.wasNarrow) this.render(); });
    // A click on the dim background outside the panel throws the carried stack (vanilla slot -999).
    this.root.addEventListener('mousedown', (e) => {
      if (e.target !== this.root) return;
      e.preventDefault();
      if (this.snap?.cursor && (e.button === 0 || e.button === 2)) this.actions.click(SLOT_OUTSIDE, e.button === 2 ? 1 : 0, false);
    });
    this.root.addEventListener('touchend', (e) => {
      if (e.target !== this.root || !this.snap?.cursor) return;
      e.preventDefault();
      this.actions.click(SLOT_OUTSIDE, 0, false);
    });
  }

  private readonly wheel = new WheelSteps();
  /** What lies in the slot of that number. */
  private stackAt(n: number): ItemStack | null {
    const s = this.snap;
    return (n >= MENU_SLOT_BASE ? this.menu?.slots[n - MENU_SLOT_BASE] : n === OFFHAND_SLOT ? s?.offhand : n >= ARMOR_SLOT_BASE ? s?.armor?.[n - ARMOR_SLOT_BASE] : s?.slots[n]) ?? null;
  }
  /** The slot that says what it holds, for as long as it is pointed at. */
  private tipOf: (() => string) | null = null;

  /** Show a tooltip beside the pointer (HTML; '' hides it). */
  private showTip(html: string, touch = false): void {
    this.tipTouch = touch;
    if (this.tooltip.innerHTML !== html) this.tooltip.innerHTML = html;
    this.tooltip.classList.toggle('hidden', !html);
    if (html) this.placeTip();
  }

  /** Beside the pointer, or above the finger, and never off the screen. */
  private placeTip(): void {
    if (this.tooltip.classList.contains('hidden')) return;
    placeTip(this.tooltip, this.mouseX, this.mouseY, this.tipTouch);
  }

  get isOpen(): boolean {
    return !this.root.classList.contains('hidden');
  }

  open(mode: GameMode, snap: InventorySnapshot, menu: MenuSnapshot | null): void {
    this.mode = mode;
    this.snap = snap;
    this.menu = menu;
    this.search = '';
    this.layout = '';
    this.root.classList.remove('hidden');
    this.render();
  }

  close(): void {
    this.preview?.unmount();
    this.mountPreview?.unmount();
    this.book?.unmount();
    this.recipes.stop();
    this.ghost = null;
    this.tipOf = null;
    this.root.classList.add('hidden');
    this.cursorEl.classList.add('hidden');
    this.tooltip.classList.add('hidden');
    this.menu = null;
  }

  update(snap: InventorySnapshot): void {
    this.snap = snap;
    if (this.isOpen) this.renderSlots();
  }

  setMenu(menu: MenuSnapshot | null): void {
    this.menu = menu;
    if (!this.isOpen) return;
    if (this.layoutKey() !== this.layout) this.render();
    else this.renderSlots();
  }

  /** Is there room only for the recipe book or for the grid (vanilla: under 379 pixels)? */
  private narrow(): boolean {
    const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
    return window.innerWidth / px < 372;
  }
  private wasNarrow = false;

  private beacon: BeaconChoice | null = null;

  private layoutKey(): string {
    const k = this.menu?.kind ?? 'inventory';
    if (k === 'chest') return `chest${this.menu!.slots.length}`;
    if (k === 'merchant') return `merchant${this.menu!.id}`;
    if (k === 'mount') return `mount${this.menu!.mob}:${this.menu!.slots.length}`;
    return this.mode === 'creative' && k === 'inventory' ? 'creative' : k;
  }

  private render(): void {
    if (this.layout !== this.layoutKey()) { this.recipes.stop(); this.ghost = null; }
    this.layout = this.layoutKey();
    const L = this.layout;
    const playerGrids = `
      <div class="title">Inventory</div>
      <div class="grid" data-main></div>
      <div class="grid" data-hotbar></div>`;
    let top = '';
    if (L === 'inventory') {
      // Vanilla InventoryScreen: armor down the left, the player beside it, the 2x2 grid on the right.
      top = `
        <div class="inv-top">
          <div class="armor-col" data-testid="armor-slots"></div>
          <div class="player-preview" data-testid="player-preview"><img alt=""></div>
          <div class="off-col"></div>
          <div class="craft-col">
            <div class="title">Crafting</div>
            <div class="craft-area small" data-testid="crafting-2x2">
              <div class="craft-grid g2" data-menu-grid="1-4"></div>
              <img class="arrow" src="${arrowIcon(false, true)}" alt="">
              <div class="inv-slot result" data-menu-slot="0" data-testid="craft-result"></div>
            </div>
            <div data-book-button></div>
          </div>
        </div>`;
    } else if (L === 'crafting') {
      top = `
        <div class="title">Crafting</div>
        <div class="craft-area" data-testid="crafting-3x3">
          <div data-book-button></div>
          <div class="craft-grid g3" data-menu-grid="1-9"></div>
          <img class="arrow" src="${arrowIcon(false)}" alt="">
          <div class="inv-slot result" data-menu-slot="0" data-testid="craft-result"></div>
        </div>`;
    } else if (L.startsWith('mount')) {
      const id = this.menu!.mob ?? -1, type = this.mountLook(id)?.type, d = type ? MOBS[type] : null;
      const slot = (i: number, name: string) => `<div class="inv-slot ${name}-slot" data-menu-slot="${i}" data-testid="mount-${name}" style="--outline:url(${itemIcon(name === 'saddle' ? 'blockbound:saddle' : d?.mount?.armor === 'carpet' ? 'blockbound:white_carpet' : d?.mount?.armor === 'nautilus' ? 'blockbound:iron_nautilus_armor' : 'blockbound:iron_horse_armor')})"></div>`;
      top = `
        <div class="title">${d?.displayName ?? 'Mount'}</div>
        <div class="inv-top mount-top" data-testid="mount-menu">
          <div class="mount-gear">${d?.mount?.saddle ? slot(0, 'saddle') : ''}${d?.mount?.armor ? slot(1, 'body') : ''}</div>
          <div class="player-preview mount-preview live" data-testid="mount-preview"></div>
          ${this.menu!.slots.length > 2 ? `<div class="craft-grid mount-chest" style="--cols:${(this.menu!.slots.length - 2) / 3}" data-menu-grid="2-${this.menu!.slots.length - 1}" data-testid="mount-chest"></div>` : ''}
        </div>`;
    } else if (L.startsWith('chest')) {
      const n = this.menu!.slots.length;
      top = `
        <div class="title">${esc(this.menu!.title ?? (n > 27 ? 'Large Chest' : 'Chest'))}</div>
        <div class="grid chest-grid${n < 27 ? ' box-grid' : ''}"${n < 27 ? ` style="--cols:${n === 9 ? 3 : n}"` : ''} data-menu-grid="0-${n - 1}" data-testid="chest"></div>`;
    } else if (L === 'furnace') {
      top = `
        <div class="title">${this.menu!.title ?? 'Furnace'}</div>
        <div class="furnace-area" data-testid="furnace">
          <div class="furnace-col">
            <div class="inv-slot" data-menu-slot="0" data-testid="furnace-input"></div>
            <div class="gauge flame"><img src="${flameIcon(false)}" alt=""><div class="fill" data-flame><img src="${flameIcon(true)}" alt=""></div></div>
            <div class="inv-slot" data-menu-slot="1" data-testid="furnace-fuel"></div>
          </div>
          <div class="gauge arrow-gauge"><img src="${arrowIcon(false)}" alt=""><div class="fill" data-arrow><img src="${arrowIcon(true)}" alt=""></div></div>
          <div class="inv-slot result" data-menu-slot="2" data-testid="furnace-output"></div>
        </div>`;
    } else if (L === 'stonecutter') {
      top = `
        <div class="title">Stonecutter</div>
        <div class="cutter-area" data-testid="stonecutter">
          <div class="inv-slot" data-menu-slot="0" data-testid="cutter-input"></div>
          <div class="cuts" data-cuts></div>
          <div class="inv-slot result" data-menu-slot="1" data-testid="cutter-output"></div>
        </div>`;
    } else if (L === 'grindstone') {
      top = `
        <div class="title">Repair &amp; Disenchant</div>
        <div class="grind-area" data-testid="grindstone">
          <div class="grind-col"><div class="inv-slot" data-menu-slot="0"></div><div class="inv-slot" data-menu-slot="1"></div></div>
          <img class="arrow" src="${arrowIcon(false)}" alt="">
          <div class="inv-slot result" data-menu-slot="2" data-testid="grind-output"></div>
        </div>`;
    } else if (L === 'enchanting') top = enchantPanel();
    else if (L === 'brewing') top = brewingPanel();
    else if (L === 'smithing') top = smithingPanel();
    else if (L === 'loom') top = loomPanel();
    else if (L === 'crafter') top = crafterPanel();
    else if (L === 'beacon') top = beaconPanel();
    else if (L === 'cartography') top = chartPanel();
    else if (L === 'anvil') { top = anvilPanel(); this.onAnvil = '-'; }
    else if (L.startsWith('merchant')) {
      top = `
        <div class="title" data-merchant-title></div>
        <div class="trade-level" data-level><i></i></div>
        <div class="trade-area" data-testid="merchant">
          <div class="offers" data-offers></div>
          <div class="grind-col"><div class="inv-slot" data-menu-slot="0" data-testid="trade-a"></div><div class="inv-slot" data-menu-slot="1" data-testid="trade-b"></div></div>
          <img class="arrow" src="${arrowIcon(false, true)}" alt="">
          <div class="inv-slot result" data-menu-slot="2" data-testid="trade-output"></div>
        </div>`;
    }
    const creative = L === 'creative';
    this.root.innerHTML = `
      ${creative ? `<div class="with-tabs">${this.creativeTabs()}` : ''}<div class="inventory-panel" data-layout="${L}">
        ${creative ? `
          <div class="title" data-page>Creative Inventory</div>
          <input class="inv-search" type="text" placeholder="Search..." aria-label="Search items">
          <div class="grid palette" data-palette></div>
          <div class="own-top" data-own-top></div>
          <div class="grid" data-own></div>
          <div class="title" style="margin-top:calc(5*var(--px))" data-hotbar-title>Hotbar</div>
          <div class="grid" data-hotbar></div>
          <div class="creative-bottom">
            <div class="armor-col armor-row" data-testid="armor-slots"></div>
            <div class="inv-slot trash" data-trash title="Destroy Item"></div>
          </div>
        ` : `${top}${playerGrids}`}
        <div class="inv-hint" data-hint${this.menu?.kind === 'beacon' ? ' hidden' : ''}>${creative ? LIST_HINT : 'Left-click: take/place stack. Right-click (or hold on touch): split/place one. Shift-click: move. Click outside to drop.'}</div>
        <button class="btn inv-close" data-close>Done</button>
      </div>${creative ? '</div>' : ''}`;
    const size = this.gridSize;
    if (size) {
      // The recipe book stands to the left of the panel, or for a while in its place.
      const row = document.createElement('div'), open = this.recipes.open;
      this.wasNarrow = this.narrow();
      row.className = `with-book${open ? ' open' : ''}${this.wasNarrow ? ' narrow' : ''}`;
      this.root.appendChild(row);
      if (open) row.appendChild(this.recipes.root);
      row.appendChild(this.root.querySelector('.inventory-panel')!);
      this.recipes.mount(size, this.wasNarrow);
      (open && this.wasNarrow ? this.recipes.root.querySelector('.recipe-foot')! : this.root.querySelector('[data-book-button]')!).appendChild(this.recipes.button);
    }
    if (creative || L === 'inventory') this.root.appendChild(this.effects.root);
    this.root.querySelector('[data-close]')!.addEventListener('click', () => this.actions.close());
    this.beacon = L === 'beacon' ? new BeaconChoice(this.root, { button: (i) => this.actions.button(i), close: () => this.actions.close(), tip: (t) => { if (t) this.showTip(t); else this.tooltip.classList.add('hidden'); } }) : null;
    const search = this.root.querySelector<HTMLInputElement>('.inv-search');
    if (search) {
      search.addEventListener('input', () => { this.search = search.value.toLowerCase(); if (this.search) this.page = 'all'; this.renderPalette(); });
      for (const b of this.root.querySelectorAll<HTMLElement>('[data-creative]')) b.addEventListener('click', () => { this.page = b.dataset.creative as CreativeTab | typeof MINE | typeof KEPT; this.search = search.value = ''; this.renderPalette(); });
      search.addEventListener('keydown', (e) => {
        e.stopPropagation(); // typing "e" must not close the screen
        if (e.key === 'Escape') { search.blur(); this.actions.close(); }
      });
    }
    bindAnvil(this.root, (name) => this.actions.rename(name), () => this.actions.close());
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-offer]')) {
      const i = Number(el.dataset.offer), tip = () => (this.menu ? offerTip(this.menu, i, this.mode === 'creative') : '');
      el.addEventListener('click', () => { this.actions.button(i); });
      el.addEventListener('mouseenter', () => { if (!this.tipTouch || this.tooltip.classList.contains('hidden')) this.showTip(tip()); });
      el.addEventListener('mouseleave', () => this.tooltip.classList.add('hidden'));
      this.tipOnHold(el, tip);
    }
    const trash = this.root.querySelector('[data-trash]');
    trash?.addEventListener('mousedown', (e) => { e.preventDefault(); this.actions.creativeTrash(this.page === MINE && (e as MouseEvent).shiftKey); });
    // Menu slots (crafting grid, result, furnace).
    for (const g of this.root.querySelectorAll<HTMLElement>('[data-menu-grid]')) {
      const [from, to] = g.dataset.menuGrid!.split('-').map(Number);
      for (let i = from; i <= to; i++) {
        const el = document.createElement('div');
        el.className = 'inv-slot';
        el.dataset.menuSlot = String(i);
        g.appendChild(el);
      }
    }
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-menu-slot]')) {
      const i = Number(el.dataset.menuSlot);
      el.dataset.slot = String(MENU_SLOT_BASE + i);
      this.bindSlot(el, (b, shift) => { this.recipes.forget(); this.actions.click(MENU_SLOT_BASE + i, b, shift); }, () => tooltipHtml(this.menu?.slots[i] ?? this.ghostStack(i)));
    }
    const armorCol = this.root.querySelector<HTMLElement>('.armor-col');
    if (armorCol) {
      for (let i = 0; i < ARMOR_COUNT; i++) {
        const el = document.createElement('div');
        el.className = 'inv-slot armor-slot';
        el.dataset.slot = String(ARMOR_SLOT_BASE + i);
        el.dataset.armor = ARMOR_SLOTS[i];
        el.style.setProperty('--outline', `url(${armorSlotOutline(ARMOR_SLOTS[i])})`);
        this.bindSlot(el, (b, shift) => this.actions.click(ARMOR_SLOT_BASE + i, b, shift), () => tooltipHtml(this.snap?.armor?.[i]));
        armorCol.appendChild(el);
      }
      const off = document.createElement('div');
      off.className = 'inv-slot armor-slot off-slot';
      off.dataset.slot = String(OFFHAND_SLOT);
      off.dataset.testid = 'offhand-slot';
      off.style.setProperty('--outline', `url(${armorSlotOutline('offhand')})`);
      this.bindSlot(off, (b, shift) => this.actions.click(OFFHAND_SLOT, b, shift), () => tooltipHtml(this.snap?.offhand));
      (this.root.querySelector('.off-col') ?? armorCol).appendChild(off);
    }
    if (creative) this.renderPalette(); else this.renderSlots();
  }

  /** Keys of the game while this is open: over a slot they move its stack (vanilla's hotbar, offhand and drop keys). True if the key is used up. */
  onKeys(acts: readonly BindId[], ctrl: boolean): boolean {
    if (!this.isOpen || acts.includes('inventory') || acts.includes('debug')) return false;
    const el = document.elementFromPoint(this.mouseX, this.mouseY)?.closest<HTMLElement>('.inv-slot');
    if (el && this.root.contains(el) && !this.snap?.cursor) for (const a of acts) {
      const to = a === 'drop' ? (ctrl ? 'all' : 'one') : a === 'swapHands' ? OFFHAND_SLOT : a.startsWith('hotbar') ? Number(a.slice(6)) - 1 : null;
      if (to === null) continue;
      const listed = this.palette.get(el);
      if (listed) { if (typeof to === 'number' && to < HOTBAR_SIZE) this.actions.creativeKey(listed, to); } else if (el.dataset.slot) { if (el.dataset.menuSlot) this.recipes.forget(); this.actions.key(Number(el.dataset.slot), to); }
    }
    return true;
  }
  private palette = new WeakMap<HTMLElement, ItemStack>();

  private bindSlot(el: HTMLElement, onClick: (button: 0 | 1, shift: boolean) => void, name: () => string): void {
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (e.button === 0 || e.button === 2) onClick(e.button === 2 ? 1 : 0, e.shiftKey);
    });
    let pressAt = 0;
    let timer: number | null = null;
    /** Touch: a bundle held down; sliding the finger goes along what is in it, and letting go takes that out. */
    let choosing: { x: number; y: number; at: number } | null = null;
    const slot = Number(el.dataset.slot ?? NaN), pouch = () => { const s = this.snap?.cursor ? null : this.stackAt(slot); return isBundle(s) && s.bundle ? s.bundle.length : 0; };
    el.addEventListener('touchmove', (e) => {
      const t = e.changedTouches[0], n = shownIn(pouch());
      if (!choosing || !t || !n) return;
      const px = parseFloat(getComputedStyle(el).height) || 36, at = Math.max(0, Math.min(n - 1, Math.round((t.clientX - choosing.x) / px) + 4 * Math.round((t.clientY - choosing.y) / px)));
      if (at !== choosing.at) { choosing.at = at; this.actions.bundle(slot, at); }
    }, { passive: true });
    el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      pressAt = performance.now();
      const t = e.changedTouches[0];
      if (t) { this.mouseX = t.clientX; this.mouseY = t.clientY; }
      // What is under the finger says what it is, until a moment after it lifts.
      clearTimeout(this.tipTimer);
      this.showTip(name(), true);
      this.tipOf = name;
      choosing = null;
      // Long press = right click, fired while still holding so the result is visible at once.
      timer = window.setTimeout(() => {
        timer = null; pressAt = -1;
        if (pouch()) { choosing = { x: this.mouseX, y: this.mouseY, at: 0 }; this.actions.bundle(slot, 0); } else onClick(1, false);
      }, LONG_PRESS_MS);
    }, { passive: false });
    el.addEventListener('touchend', (e) => {
      e.preventDefault();
      if (timer !== null) { clearTimeout(timer); timer = null; }
      const t = e.changedTouches[0];
      if (t) { this.mouseX = t.clientX; this.mouseY = t.clientY; this.cursorEl.style.left = `${t.clientX}px`; this.cursorEl.style.top = `${t.clientY}px`; }
      this.tipTimer = window.setTimeout(() => this.tooltip.classList.add('hidden'), 900);
      if (pressAt >= 0 || choosing) onClick(choosing ? 1 : 0, false);
      choosing = null;
    }, { passive: false });
    el.addEventListener('mouseenter', () => {
      this.showTip(name());
      this.tipOf = name;
    });
    el.addEventListener('mouseleave', () => {
      this.tooltip.classList.add('hidden');
      this.tipOf = null;
      if (this.stackAt(slot)?.chosen !== undefined) this.actions.bundle(slot, -1);
    });
  }

  /** Touch: a button held down says what it would do, and does not do it. */
  private tipOnHold(el: HTMLElement, tip: () => string): void {
    let timer = 0, told = false;
    el.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      if (t) { this.mouseX = t.clientX; this.mouseY = t.clientY; }
      clearTimeout(this.tipTimer);
      told = false;
      timer = window.setTimeout(() => { told = true; this.showTip(tip(), true); }, LONG_PRESS_MS);
    }, { passive: true });
    el.addEventListener('touchend', (e) => {
      clearTimeout(timer);
      if (told) { e.preventDefault(); this.tipTimer = window.setTimeout(() => this.tooltip.classList.add('hidden'), 1500); }
    }, { passive: false });
  }

  /** Buttons to choose one of several things by (kept as they are while nothing about them changed). */
  private choices(box: HTMLElement | null, html: string[], cls: string, picked: number | undefined, name: (i: number) => string, off: (i: number) => boolean = () => false): void {
    if (!box) return;
    while (box.children.length > html.length) box.lastElementChild!.remove();
    html.forEach((h, i) => {
      let el = box.children[i] as HTMLElement | undefined;
      if (!el) {
        el = document.createElement('button');
        el.className = cls;
        // A click, not a press: on a touch screen the list scrolls under the finger.
        el.addEventListener('click', () => this.actions.button(i));
        el.addEventListener('mouseleave', () => this.tooltip.classList.add('hidden'));
        box.appendChild(el);
      }
      el.onmouseenter = () => this.showTip(name(i));
      if (el.dataset.html !== h) { el.dataset.html = h; el.innerHTML = h; }
      el.classList.toggle('picked', i === picked);
      el.classList.toggle('off', off(i));
      el.setAttribute('aria-label', plain(name(i)));
    });
  }

  /** A trader's list (vanilla MerchantScreen): costs on the left, goods on the right, a struck price where it has changed. */
  private renderTrades(m: MenuSnapshot): void {
    const offers = m.offers ?? [];
    this.root.querySelector('[data-merchant-title]')!.textContent = m.level ? `${m.title} - ${LEVEL_NAMES[m.level]}` : m.title ?? '';
    const bar = this.root.querySelector<HTMLElement>('[data-level]')!;
    bar.classList.toggle('hidden', !m.level || m.level >= 5);
    (bar.firstElementChild as HTMLElement).style.width = `${Math.round((m.progress ?? 0) * 100)}%`;
    const goods = (s: ItemStack | null) => `<span class="good">${s ? stackHtml(s) : ''}</span>`;
    const line = (s: ItemStack) => `${s.count} ${getItem(s.item)?.displayName ?? s.item}`;
    this.choices(this.root.querySelector('[data-offers]'), offers.map((o) => {
      const was = o.base !== o.a.count ? `<s>${o.base}</s>` : '';
      return `${was}<span class="good">${stackHtml(o.a)}</span>${goods(o.b)}<span class="to">${o.soldOut ? '&#x2715;' : '&#x25B6;'}</span>${goods(o.gives)}`;
    }), 'offer', m.picked, (i) => {
      const o = offers[i];
      return `${line(o.a)}${o.b ? ` + ${line(o.b)}` : ''}\nfor ${line(o.gives)}${o.soldOut ? '\nSold out for now' : ''}`;
    }, (i) => offers[i].soldOut);
  }

  private renderPalette(): void {
    const pal = this.root.querySelector<HTMLDivElement>('[data-palette]');
    if (!pal) return;
    pal.innerHTML = '';
    this.showOwn(this.page === MINE);
    if (this.page === MINE) return;
    pal.classList.toggle('kept', this.page === KEPT);
    if (this.page === KEPT) { this.renderKept(pal); return; }
    // Every enchantment has its book, at its highest level; a search finds the others too (vanilla's ingredients and search tabs).
    const books = ENCHANTMENTS.flatMap((e) => Array.from({ length: this.search ? e.max : 1 }, (_, i): ItemStack => ({ item: ENCHANTED_BOOK, count: 1, ench: { [e.id]: this.search ? i + 1 : e.max } })));
    // (vanilla: after the plain painting one for each that hangs somewhere, and with what operators have those that do not.)
    const art = (on: (p: PaintingId) => boolean): ItemStack[] => PAINTING_IDS.filter(on).map((p) => ({ item: 'blockbound:painting', count: 1, art: p })), still = (p: PaintingId) => PLACEABLE.includes(p);
    const all: ItemStack[] = [...creativeItems().flatMap((i): ItemStack[] => [{ item: i.id, count: 1 }, ...(i.id === 'blockbound:painting' && this.page !== 'all' ? art(still) : [])]), ...books, ...(this.page === 'operator' ? art((p) => !still(p)) : [])];
    const page = this.page, on = this.listOf(page, all);
    this.root.querySelector('[data-page]')!.textContent = page === 'all' ? 'Creative Inventory' : CREATIVE_TABS[page][0];
    pal.scrollTop = 0;
    const words = (s: ItemStack) => [getItem(s.item)!.displayName, ...enchantList(s.ench).map((e) => e.name)].join(' ').toLowerCase();
    for (const s of on) {
      if (this.search && !words(s).includes(this.search)) continue;
      const el = document.createElement('div');
      el.className = 'inv-slot';
      el.dataset.item = s.item;
      el.innerHTML = stackHtml(s);
      el.querySelector('img')!.removeAttribute('data-item'); // the slot itself says what it is
      this.bindSlot(el, (b, shift) => this.actions.creativeTake(s, b, shift), () => tooltipHtml(s));
      this.palette.set(el, s);
      pal.appendChild(el);
    }
  }

  /** The hotbars one has kept (vanilla's Saved Hotbars tab): each with its number, and paper where there is none yet. */
  private renderKept(pal: HTMLElement): void {
    this.root.querySelector('[data-page]')!.textContent = 'Saved Hotbars';
    const key = this.actions.hotbarKeys();
    readHotbars().forEach((bar, row) => {
      const head = document.createElement('div'), empty = bar.every((s) => !s);
      head.className = 'kept-head';
      head.innerHTML = `<span class="mc-text">Hotbar ${row + 1}</span><button class="btn" data-keep="${row}">Save</button><button class="btn" data-load="${row}"${empty ? ' disabled' : ''}>Load</button>`;
      head.querySelector('[data-keep]')!.addEventListener('click', () => this.actions.hotbar(row, false));
      head.querySelector('[data-load]')!.addEventListener('click', () => this.actions.hotbar(row, true));
      pal.appendChild(head);
      bar.forEach((s, i) => {
        const el = document.createElement('div');
        el.className = 'inv-slot';
        if (s) {
          el.innerHTML = stackHtml(s);
          this.bindSlot(el, (b, shift) => this.actions.creativeTake(s, b, shift), () => tooltipHtml(s));
          this.palette.set(el, s);
        } else if (empty && i === row) {
          el.innerHTML = stackHtml({ item: 'blockbound:paper', count: 1 });
          el.classList.add('none-yet');
          this.bindSlot(el, () => this.actions.hotbar(row, false), () => `<div>${esc(key ? `Save your hotbar here with ${key} + ${row + 1}` : 'Tap to save your hotbar here')}</div>`);
        }
        pal.appendChild(el);
      });
    });
  }
  /** What the open page shows is another now. */
  redrawPage(): void { const pal = this.root.querySelector<HTMLElement>('[data-palette]'), at = pal?.scrollTop ?? 0; this.renderPalette(); if (pal) pal.scrollTop = at; }

  /**
   * One's own things in place of the list: the armor about the figure, what
   * the other hand holds, and all that is carried. The armor slots are the
   * same ones that stand in a row beneath the lists.
   */
  private showOwn(own: boolean): void {
    const panel = this.root.querySelector<HTMLElement>('.inventory-panel')!, top = panel.querySelector<HTMLElement>('[data-own-top]')!, main = panel.querySelector<HTMLElement>('[data-own]')!;
    const armor = panel.querySelector<HTMLElement>('.armor-col')!, trash = panel.querySelector<HTMLElement>('[data-trash]')!, row = panel.querySelector<HTMLElement>('.creative-bottom')!;
    panel.classList.toggle('own', own);
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-creative]')) b.classList.toggle('on', b.dataset.creative === this.page);
    armor.classList.toggle('armor-row', !own);
    panel.querySelector('[data-hint]')!.textContent = own ? OWN_HINT : LIST_HINT;
    if (own && !top.firstChild) {
      panel.querySelector('[data-page]')!.textContent = 'Your Inventory';
      const figure = document.createElement('div');
      figure.className = 'player-preview'; figure.dataset.testid = 'player-preview'; figure.innerHTML = '<img alt="">';
      top.append(armor, figure, trash);
      main.dataset.main = '';
    } else if (!own && top.firstChild) {
      this.preview?.unmount();
      row.append(armor, trash);
      top.textContent = main.textContent = '';
      delete main.dataset.main;
    }
    this.renderSlots();
  }

  /** What is on a page of the creative inventory, in its order. */
  private listOf(page: CreativeTab, all: ItemStack[]): ItemStack[] {
    if (page === 'all') return all;
    const list = all.filter((s) => (s.item === ENCHANTED_BOOK ? page === 'ingredients' : s.art && !PLACEABLE.includes(s.art) ? page === 'operator' : creativeTabs(s.item).includes(page)));
    return list.sort((a, b) => creativeRank(page, a.item) - creativeRank(page, b.item));
  }
  /** The tabs at both sides of the creative inventory. */
  private creativeTabs(): string {
    const tabs = Object.keys(CREATIVE_TABS) as CreativeTab[], half = tabs.length / 2, own = `<button class="recipe-tab own-tab" data-creative="${MINE}" title="Your Inventory" aria-label="Your Inventory"><img src="${itemIcon('blockbound:chest')}" alt=""></button>`, kept = `<button class="recipe-tab" data-creative="${KEPT}" title="Saved Hotbars" aria-label="Saved Hotbars"><img src="${itemIcon('blockbound:bookshelf')}" alt=""></button>`;
    return [tabs.slice(0, half), tabs.slice(half)].map((side, i) => `<div class="creative-tabs ${i ? 'right' : 'left'}">${side.map((t) => `<button class="recipe-tab" data-creative="${t}" title="${CREATIVE_TABS[t][0].replace('&', '&amp;')}" aria-label="${CREATIVE_TABS[t][0].replace('&', '&amp;')}">${stackHtml({ item: `blockbound:${CREATIVE_TABS[t][1]}`, count: 1 })}</button>`).join('')}${i ? own : kept}</div>`).join('');
  }

  /** What a recipe wants in this slot of the grid. */
  private ghostStack(i: number): ItemStack | null { const item = this.ghost?.get(i); return item ? { item, count: 1 } : null; }

  private renderSlots(): void {
    const snap = this.snap;
    if (!snap) return;
    const fill = (container: HTMLElement | null, from: number, to: number) => {
      if (!container) return;
      if (container.children.length !== to - from) {
        container.innerHTML = '';
        for (let i = from; i < to; i++) {
          const el = document.createElement('div');
          el.className = 'inv-slot';
          el.dataset.slot = String(i);
          this.bindSlot(el, (b, shift) => this.actions.click(i, b, shift), () => tooltipHtml(this.snap?.slots[i]));
          container.appendChild(el);
        }
      }
      for (let i = from; i < to; i++) (container.children[i - from] as HTMLElement).innerHTML = stackHtml(snap.slots[i]);
    };
    fill(this.root.querySelector('[data-main]'), HOTBAR_SIZE, INVENTORY_SIZE);
    fill(this.root.querySelector('[data-hotbar]'), 0, HOTBAR_SIZE);
    const armor = snap.armor ?? [];
    for (const el of this.root.querySelectorAll<HTMLElement>('.armor-slot')) {
      const n = Number(el.dataset.slot), s = (n === OFFHAND_SLOT ? snap.offhand : armor[n - ARMOR_SLOT_BASE]) ?? null;
      el.innerHTML = stackHtml(s);
      el.classList.toggle('empty', !s);
    }
    const host = this.root.querySelector<HTMLElement>('[data-testid=player-preview], [data-testid=smith-preview]');
    if (host) {
      // At a smithing table: with what comes out of it on, or in hand.
      const made = this.menu?.kind === 'smithing' ? this.menu.slots[3] : null, on = made ? ARMOR_SLOTS.indexOf(getItem(made.item)?.armor?.slot as never) : -1;
      const armor = made && on >= 0 ? ARMOR_SLOTS.map((_, i) => (i === on ? made : snap.armor?.[i] ?? null)) : snap.armor ?? [];
      this.preview ??= new PlayerPreview(this.uniforms);
      if (this.preview.ok) {
        const { outfit, skin, hide } = this.look();
        this.preview.setLook(outfit, skin, hide);
        this.preview.setArmor(armor);
        this.preview.setHeld(made && on < 0 ? made : snap.slots[snap.selected], snap.offhand ?? null);
        this.preview.mount(host);
        host.classList.add('live');
      } else {
        // No WebGL for a second canvas: a flat picture of the player instead.
        const doll = host.querySelector('img')!;
        const src = playerDoll(armor);
        if (doll.getAttribute('src') !== src) doll.src = src;
      }
    }
    const stall = this.root.querySelector<HTMLElement>('[data-testid=mount-preview]');
    if (stall) {
      this.mountPreview ??= new MountPreview(() => (this.menu?.mob !== undefined ? this.mountLook(this.menu.mob) : null));
      this.mountPreview.mount(stall);
    }
    const m = this.menu;
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-menu-slot]')) {
      const i = Number(el.dataset.menuSlot);
      const faint = m?.slots[i] ? null : this.ghostStack(i);
      el.classList.toggle('empty', !m?.slots[i]);
      el.classList.toggle('ghost', !!faint);
      el.innerHTML = stackHtml(m?.slots[i] ?? faint);
    }
    if (this.gridSize && m) this.recipes.update(snap, m.slots.slice(1));
    if (m?.kind === 'stonecutter') {
      this.choices(this.root.querySelector('[data-cuts]'), (m.cuts ?? []).map((id) => `<img src="${itemIcon(id)}" alt="">`), 'cut', m.picked, (i) => tooltipHtml({ item: m.cuts![i], count: 1 }));
    }
    if (m?.kind === 'loom') {
      renderLoom(this.root, m);
      this.choices(this.root.querySelector('[data-weaves]'), (m.cuts ?? []).map((id) => `<img src="${weaveIcon(id)}" alt="">`), 'cut weave', m.picked, (i) => bannerPattern(m.cuts![i])!.name);
    }
    if (m?.kind === 'cartography') renderChart(this.root, m, this.mapPicture);
    if (m?.kind === 'merchant') this.renderTrades(m);
    if (m?.kind === 'enchanting') {
      renderEnchant(this.root, m, this.mode === 'creative');
      this.book ??= new BookPreview();
      const s = m.slots[0];
      this.book.show(this.root.querySelector<HTMLElement>('[data-book]')!, s ? JSON.stringify(s) : '', !!m.enchants?.some((e) => e.level > 0));
    }
    if (m?.kind === 'anvil') this.onAnvil = renderAnvil(this.root, m, this.onAnvil, this.mode === 'creative');
    if (m?.kind === 'brewing') renderBrewing(this.root, m);
    if (m?.kind === 'smithing') renderSmithing(this.root, m);
    if (m?.kind === 'crafter') renderCrafter(this.root, m);
    if (m?.kind === 'beacon') this.beacon?.update(m);
    if (m?.kind === 'furnace') {
      const flame = this.root.querySelector<HTMLElement>('[data-flame]');
      const arrow = this.root.querySelector<HTMLElement>('[data-arrow]');
      // Flame burns down from the top; the arrow fills left to right (vanilla gauges, in whole pixels).
      if (flame) flame.style.height = `${(Math.ceil(Math.min(1, m.burn ?? 0) * 14) / 14) * 100}%`;
      if (arrow) arrow.style.width = `${(Math.ceil(Math.min(1, m.cook ?? 0) * 22) / 22) * 100}%`;
    }
    if (snap.cursor) {
      this.cursorEl.innerHTML = stackHtml(snap.cursor);
      this.cursorEl.style.left = `${this.mouseX}px`;
      this.cursorEl.style.top = `${this.mouseY}px`;
      this.cursorEl.classList.remove('hidden');
    } else this.cursorEl.classList.add('hidden');
    // (A bundle one points at has something else in it now.)
    if (this.tipOf && !this.tooltip.classList.contains('hidden')) this.showTip(this.tipOf(), this.tipTouch);
  }
}
