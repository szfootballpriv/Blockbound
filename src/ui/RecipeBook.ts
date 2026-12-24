import type { InventorySnapshot, ItemStack } from '../inventory/Inventory';
import { type CraftingRecipe } from '../inventory/recipes';
import { RECIPE_GROUPS, RECIPE_TABS, type RecipeGroup, type RecipeTab, choose, ingredientsOf, layOut, optionsOf, stockOf } from '../inventory/recipeBook';
import { getItem } from '../inventory/items';
import { bookIcon, funnelIcon, lensIcon, pageArrow } from './hudIcons';
import { itemIcon } from './icons';

/** What the book is told and tells. */
export interface BookHost {
  /** Open beside the grid, and only what can be made: kept with the settings. */
  prefs(): { open: boolean; makeable: boolean };
  setPrefs(p: { open?: boolean; makeable?: boolean }): void;
  /** Lay it out in the grid; `most`: as often as it goes. */
  place(r: CraftingRecipe, most: boolean): void;
  tip(html: string, touch?: boolean): void;
  /** It was opened or closed. */
  toggled(): void;
  /** The faint picture of what goes where, or null when it is over. */
  ghost(g: Ghost | null): void;
  close(): void;
}

/** What is still to be put into the grid: by slot of the menu, 0 what comes out. */
export type Ghost = Map<number, string>;

const PAGE = 20;
const TURN = 1500; // (vanilla: 30 ticks for each of several recipes, or things that will do)
const LONG_PRESS_MS = 400;
const TAB: Record<RecipeTab, [string, string[]]> = {
  all: ['Everything', ['compass']], equipment: ['Equipment', ['iron_axe', 'golden_sword']], building: ['Building Blocks', ['bricks']],
  misc: ['Miscellaneous', ['lava_bucket', 'apple']], redstone: ['Redstone', ['redstone']],
};
const icon = (id: string): string => `<img src="${itemIcon(id.includes(':') ? id : `blockbound:${id}`)}" alt="">`;
const nameOf = (r: CraftingRecipe): string => getItem(r.result.item)!.displayName;

/**
 * The recipe book beside a crafting grid (vanilla RecipeBookComponent): every
 * recipe that fits the grid, those that can be made from what is carried on
 * plain slots, the others on red ones. A click lays a recipe out; what is
 * missing shows faintly where it belongs.
 */
export class RecipeBook {
  readonly root = document.createElement('div');
  /** The green book that opens and closes it. */
  readonly button = document.createElement('button');
  private tab: RecipeTab = 'all';
  private search = '';
  private page = 0;
  private size = 3;
  private can = new Set<CraftingRecipe>();
  private stock = '';
  private choice: RecipeGroup | null = null;
  private asked: CraftingRecipe | null = null;
  private timer = 0;
  private turn = 0;
  private narrow = false;

  constructor(private host: BookHost) {
    this.root.className = 'recipe-book';
    this.root.dataset.testid = 'recipe-book';
    this.button.className = 'recipe-toggle';
    this.button.dataset.testid = 'recipe-toggle';
    this.button.title = 'Recipe Book';
    this.button.innerHTML = `<img src="${bookIcon()}" alt="Recipe Book">`;
    this.button.addEventListener('click', () => { this.host.setPrefs({ open: !this.open }); this.host.toggled(); });
  }

  get open(): boolean { return this.host.prefs().open; }

  /** Put into a freshly built screen with a grid of `size`; `narrow`: there is room only for one of the two. */
  mount(size: number, narrow: boolean): void {
    if (size !== this.size) { this.size = size; this.page = 0; }
    this.narrow = narrow;
    this.stock = '';
    this.choice = null;
    this.root.innerHTML = `
      <div class="recipe-tabs">${RECIPE_TABS.map((t) => `<button class="recipe-tab" data-tab="${t}">${TAB[t][1].map(icon).join('')}</button>`).join('')}</div>
      <div class="recipe-page">
        <div class="recipe-top">
          <img class="lens" src="${lensIcon()}" alt="">
          <input class="recipe-search" type="text" maxlength="50" placeholder="Search..." aria-label="Search recipes" spellcheck="false" autocomplete="off">
          <button class="recipe-filter" data-testid="recipe-filter"></button>
        </div>
        <div class="recipe-list" data-testid="recipe-list"></div><p class="recipe-none"></p>
        <div class="recipe-foot"><button data-turn="-1" aria-label="Previous page"><img src="${pageArrow(false)}" alt=""></button><span></span><button data-turn="1" aria-label="Next page"><img src="${pageArrow(true)}" alt=""></button></div>
        <div class="recipe-choice hidden" data-testid="recipe-choice"></div>
      </div>`;
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tab]')) {
      const t = b.dataset.tab as RecipeTab;
      b.addEventListener('click', () => { this.tab = t; this.page = 0; this.choice = null; this.draw(); });
      this.explain(b, () => TAB[t][0]);
    }
    const search = q<HTMLInputElement>('.recipe-search');
    search.value = this.search;
    search.addEventListener('input', () => { this.search = search.value.trim().toLowerCase(); this.page = 0; this.choice = null; this.draw(); });
    search.addEventListener('keydown', (e) => {
      e.stopPropagation(); // typing "e" must not close the screen
      if (e.key === 'Escape') { search.blur(); this.host.close(); } else if (e.key === 'Enter') search.blur();
    });
    const filter = q('.recipe-filter');
    filter.addEventListener('click', () => { this.host.setPrefs({ makeable: !this.host.prefs().makeable }); this.page = 0; this.choice = null; this.draw(); this.host.tip(this.filterText()); });
    this.explain(filter, () => this.filterText());
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-turn]')) b.addEventListener('click', () => this.leaf(Number(b.dataset.turn)));
    q('.recipe-list').append(...this.cells.map((c) => c.el));
    q('.recipe-list').addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 3) this.leaf(Math.sign(e.deltaY)); }, { passive: false });
    // A click beside the choice of several recipes puts it away.
    this.root.onmousedown = (e) => { if (this.choice && !(e.target as HTMLElement).closest('.recipe-choice')) { this.choice = null; this.draw(); } };
  }
  private touchedAt = -1e9;
  private get touch(): boolean { return performance.now() - this.touchedAt < 2000; }

  /** What the player carries, with what lies in the grid. */
  update(snap: InventorySnapshot, grid: readonly (ItemStack | null)[]): void {
    const stock = stockOf(snap.slots, grid), key = [...stock].sort(([a], [b]) => (a < b ? -1 : 1)).join();
    if (!this.open || key === this.stock) return;
    this.stock = key;
    this.can = new Set(RECIPE_GROUPS.flatMap((g) => g.recipes.filter((r) => choose(ingredientsOf(r), stock))));
    this.draw();
  }

  /** The faint picture goes: a slot was clicked, or the screen closed. */
  forget(): void {
    if (!this.asked) return;
    this.asked = null;
    this.host.ghost(null);
  }

  stop(): void { clearInterval(this.timer); this.timer = 0; this.asked = null; this.choice = null; }

  private filterText(): string { return this.host.prefs().makeable ? 'Showing Craftable' : 'Showing All'; }
  private leaf(by: number): void { this.page += by; this.choice = null; this.draw(); }

  /** The recipes of a group that fit here and are to be shown, those that can be made first. */
  private shown(g: RecipeGroup): CraftingRecipe[] {
    const fit = g.recipes.filter((r) => layOut(r, this.size)), can = fit.filter((r) => this.can.has(r));
    return this.host.prefs().makeable ? can : [...can, ...fit.filter((r) => !this.can.has(r))];
  }

  private draw(): void {
    if (!this.open) return;
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    const groups = RECIPE_GROUPS.filter((g) => (this.tab === 'all' || g.tab === this.tab) && (!this.search || g.words.includes(this.search)))
      .map((g) => ({ g, list: this.shown(g) })).filter((x) => x.list.length);
    const pages = Math.max(1, Math.ceil(groups.length / PAGE));
    this.page = Math.max(0, Math.min(pages - 1, this.page));
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const filter = q('.recipe-filter'), on = this.host.prefs().makeable;
    filter.classList.toggle('on', on);
    filter.setAttribute('aria-label', this.filterText());
    filter.innerHTML = `<img src="${funnelIcon(on)}" alt="">`;
    this.cells.forEach((c, i) => {
      const at = groups[this.page * PAGE + i], can = at?.list.filter((r) => this.can.has(r)) ?? [];
      c.group = at?.g ?? null;
      c.cycle = can.length ? can : at?.list ?? [];
      c.many = (at?.list.length ?? 0) > 1;
      c.el.className = `recipe${can.length ? '' : ' cannot'}${c.many ? ' many' : ''}${at ? '' : ' hidden'}`;
      this.face(c);
    });
    q('.recipe-none').textContent = groups.length ? '' : this.search || !on ? 'Nothing found' : 'Nothing can be made yet';
    q('.recipe-foot span').textContent = pages > 1 ? `${this.page + 1}/${pages}` : '';
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-turn]')) b.classList.toggle('gone', b.dataset.turn === '-1' ? this.page === 0 : this.page >= pages - 1);
    this.drawChoice(q('.recipe-choice'));
    if (!this.timer) this.timer = window.setInterval(() => this.tick(), TURN);
  }
  /** The places on a page. They stay while what is on them changes, so that no click goes astray. */
  private readonly cells = Array.from({ length: PAGE }, () => {
    const el = document.createElement('button'), c = { el, group: null as RecipeGroup | null, cycle: [] as CraftingRecipe[], many: false };
    const now = () => c.cycle[this.turn % c.cycle.length];
    this.press(el, (e) => { if (c.group) this.ask(now(), e.shiftKey); }, () => { if (c.many) { this.choice = c.group; this.draw(); } },
      () => (c.group ? nameOf(now()) + (c.many ? `\n<span class="more">${this.touch ? 'Hold' : 'Right Click'} for More</span>` : '') : ''), () => c.many);
    return c;
  });
  private face(c: { el: HTMLElement; cycle: CraftingRecipe[] }): void {
    const r = c.cycle[this.turn % c.cycle.length];
    if (!r) { delete c.el.dataset.recipe; c.el.removeAttribute('aria-label'); c.el.innerHTML = ''; return; }
    if (c.el.dataset.recipe === r.id) return;
    c.el.dataset.recipe = r.id;
    c.el.setAttribute('aria-label', nameOf(r));
    c.el.innerHTML = icon(r.result.item);
  }

  private tick(): void {
    if (!this.root.isConnected && !this.asked) { clearInterval(this.timer); this.timer = 0; return; }
    this.turn++;
    for (const c of this.cells) this.face(c);
    this.show();
  }

  /** Several recipes for one place in the book, side by side with what they take (vanilla OverlayRecipeComponent). */
  private drawChoice(box: HTMLElement): void {
    const recipes = this.choice ? this.shown(this.choice) : [];
    box.classList.toggle('hidden', !recipes.length);
    box.innerHTML = '';
    box.style.setProperty('--cols', String(Math.min(recipes.length, recipes.length > 16 ? 5 : 4)));
    for (const r of recipes) {
      const el = document.createElement('button');
      el.className = `recipe small${this.can.has(r) ? '' : ' cannot'}`;
      el.dataset.recipe = r.id;
      el.setAttribute('aria-label', nameOf(r));
      el.innerHTML = layOut(r, 3)!.map(([i, ing]) => `<i style="--x:${i % 3};--y:${Math.floor(i / 3)}">${icon(optionsOf(ing)[0])}</i>`).join('');
      this.press(el, (e) => { this.choice = null; this.ask(r, e.shiftKey); this.draw(); }, () => undefined, () => nameOf(r), () => false);
      box.appendChild(el);
    }
  }

  private ask(r: CraftingRecipe, most: boolean): void {
    this.forget();
    this.host.place(r, most);
    if (!this.can.has(r)) { this.asked = r; this.show(); }
    // Where only one of the two has room, the grid comes back (vanilla).
    if (this.narrow) { this.host.setPrefs({ open: false }); this.host.toggled(); }
  }

  /** What the recipe asked for wants, and where. */
  private show(): void {
    if (!this.asked) return;
    const g: Ghost = new Map([[0, this.asked.result.item]]);
    for (const [i, ing] of layOut(this.asked, this.size) ?? []) { const o = optionsOf(ing); g.set(1 + i, o[this.turn % o.length]); }
    this.host.ghost(g);
  }

  /** A click, a right click (on a touch screen: held down), and what it is. */
  private press(el: HTMLElement, click: (e: MouseEvent) => void, more: () => void, tip: () => string, several: () => boolean): void {
    let timer = 0, held = false;
    el.addEventListener('click', (e) => { if (held) held = false; else click(e); });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.button === 2) { e.stopPropagation(); more(); } });
    el.addEventListener('touchstart', () => { held = false; timer = window.setTimeout(() => { held = true; if (several()) { this.host.tip(''); more(); } else this.host.tip(tip(), true); }, LONG_PRESS_MS); }, { passive: true });
    for (const t of ['touchend', 'touchmove', 'touchcancel'] as const) el.addEventListener(t, (e) => { clearTimeout(timer); if (held && t === 'touchend') { e.preventDefault(); held = false; setTimeout(() => this.host.tip(''), 1500); } }, { passive: false });
    this.explain(el, tip);
  }

  private explain(el: HTMLElement, tip: () => string): void {
    // (After a tap the browser plays a mouse too: that one says nothing.)
    el.addEventListener('touchstart', () => { this.touchedAt = performance.now(); }, { passive: true });
    el.addEventListener('mouseenter', () => { if (!this.touch) this.host.tip(tip()); });
    el.addEventListener('mouseleave', () => { if (!this.touch) this.host.tip(''); });
  }
}
