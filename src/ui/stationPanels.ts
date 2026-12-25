import { clothCanvas } from '../engine/cloth';
import { MAX_LAYERS } from '../inventory/bannerPatterns';
import { enchantName } from '../inventory/enchantments';
import { MAX_NAME } from '../inventory/Inventory';
import { TOO_EXPENSIVE } from '../inventory/stations';
import type { MenuSnapshot } from '../game/protocol';
import { RUNES, runeWords } from '../engine/runes';
import { arrowIcon, sprite } from './hudIcons';
import { itemIcon } from './icons';
import { nameOf } from './itemText';

/** The enchanting table's, anvil's and brewing stand's panels (vanilla EnchantmentScreen, AnvilScreen, BrewingStandScreen). */

const ORB = ['..KKKK..', '.KGLLGK.', 'KGLWLGGK', 'KLWWLGGK', 'KLLLGGDK', 'KGGGGDDK', '.KGGDDK.', '..KKKK..'];
const HAMMER = [
  '...........KK...', '..........KIIK..', '.........KIWIIK.', '........KIWIIDDK', '.........KIIDDDK', '........KBKDDDK.', '.......KBWK.KK..', '......KBWK......',
  '.....KBWK.......', '....KBWK........', '...KBWK.........', '..KBWK..........', '.KBWK...........', '.KBK............', '..K.............', '................',
];
const PLUS = ['....KKKKK....', '....KFFFK....', '....KFFFK....', '....KFFFK....', 'KKKKKFFFKKKKK', 'KFFFFFFFFFFFK', 'KFFFFFFFFFFFK', 'KFFFFFFFFFFFK', 'KKKKKFFFKKKKK', '....KFFFK....', '....KFFFK....', '....KFFFK....', '....KKKKK....'];
const orb = () => sprite('orb', ORB, { K: '#1d3a08', G: '#74d42e', L: '#b4f56a', W: '#f4ffd8', D: '#3f8f18' });
const hammer = () => sprite('hammer', HAMMER, { K: '#2a2a2a', I: '#9a9aa0', W: '#d4d4da', D: '#6a6a70', B: '#6b4522' });
const plus = () => sprite('plus', PLUS, { K: '#8b8b8b', F: '#8b8b8b' });

/** Writing in runes as a picture, white on nothing, four screen pixels to a dot. */
const runeCache = new Map<string, string>();
function runeLine(seed: number, colour: string): string {
  const key = `${seed}:${colour}`, hit = runeCache.get(key);
  if (hit) return hit;
  const words = runeWords(seed, 30), rows: number[][] = [[]];
  // Two short lines, broken between words.
  for (const w of words) { if (w < 0 && rows.length < 2 && rows[0].length > 9) { rows.push([]); continue; } if (rows[rows.length - 1].length < 14) rows[rows.length - 1].push(w); }
  const c = document.createElement('canvas');
  c.width = 14 * 6; c.height = 17;
  const g = c.getContext('2d')!;
  g.fillStyle = colour;
  rows.forEach((r, j) => r.forEach((n, i) => { if (n >= 0) RUNES[n].forEach((row, y) => [...row].forEach((k, x) => { if (k === '#') g.fillRect(i * 6 + x, j * 9 + y, 1, 1); })); }));
  const url = c.toDataURL();
  if (runeCache.size > 200) runeCache.clear();
  runeCache.set(key, url);
  return url;
}

export function enchantPanel(): string {
  const offer = (i: number) => `
    <button class="ench-offer" data-offer="${i}" data-testid="enchant-offer-${i}">
      <span class="ench-cost"><img src="${orb()}" alt=""><b>${i + 1}</b></span>
      <img class="ench-runes" alt="">
      <span class="ench-level"></span>
    </button>`;
  return `
    <div class="title">Enchant</div>
    <div class="ench-area" data-testid="enchanting">
      <div class="ench-left">
        <div class="ench-book" data-book></div>
        <div class="ench-slots">
          <div class="inv-slot" data-menu-slot="0" data-testid="enchant-item"></div>
          <div class="inv-slot lapis-slot" data-menu-slot="1" data-testid="enchant-lapis" style="--outline:url(${itemIcon('blockbound:lapis_lazuli')})"></div>
        </div>
      </div>
      <div class="ench-offers">${[0, 1, 2].map(offer).join('')}</div>
    </div>`;
}

/** Can offer `i` be taken now? */
export function offerOpen(m: MenuSnapshot, i: number, creative: boolean): boolean {
  const level = m.enchants?.[i]?.level ?? 0;
  return level > 0 && (creative || ((m.slots[1]?.count ?? 0) >= i + 1 && (m.have ?? 0) >= Math.max(level, i + 1)));
}

/** What an offer says about itself (vanilla EnchantmentScreen.extractTooltipRenderState): one enchantment, and what it takes. */
export function offerTip(m: MenuSnapshot, i: number, creative: boolean): string {
  const o = m.enchants?.[i], have = m.have ?? 0, n = i + 1;
  if (!o?.level) return '';
  const lines = [o.id ? `<span class="clue">${enchantName(o.id, o.l ?? 1)} . . . ?</span>` : '<span class="clue">? ? ?</span>'];
  if (!creative) {
    if (have < o.level) lines.push(`<span class="curse">Level Requirement: ${o.level}</span>`);
    else lines.push(`<span class="${(m.slots[1]?.count ?? 0) >= n ? 'lore' : 'curse'}">${n} Lapis Lazuli</span>`, `<span class="lore">${n} Enchantment Level${n > 1 ? 's' : ''}</span>`);
  }
  return lines.join('\n');
}

export function renderEnchant(root: HTMLElement, m: MenuSnapshot, creative: boolean): void {
  root.querySelectorAll<HTMLElement>('[data-offer]').forEach((el, i) => {
    const level = m.enchants?.[i]?.level ?? 0, open = offerOpen(m, i, creative);
    el.classList.toggle('none', !level);
    el.classList.toggle('off', !open);
    el.toggleAttribute('disabled', !level);
    el.querySelector('.ench-level')!.textContent = level ? String(level) : '';
    const img = el.querySelector<HTMLImageElement>('.ench-runes')!;
    if (level) { const src = runeLine((m.runes ?? 0) * 3 + i + level * 100003, open ? '#5a4c3a' : '#33291f'); if (img.getAttribute('src') !== src) img.src = src; } else img.removeAttribute('src');
    el.setAttribute('aria-label', level ? `Offer ${i + 1}, level ${level}` : `Offer ${i + 1}: nothing`);
  });
}

export function anvilPanel(): string {
  return `
    <div class="title">Repair &amp; Name</div>
    <div class="anvil-area" data-testid="anvil">
      <img class="anvil-hammer" src="${hammer()}" alt="">
      <div class="anvil-main">
        <input class="anvil-name" type="text" maxlength="${MAX_NAME}" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="Name" data-testid="anvil-name" disabled>
        <div class="anvil-row">
          <div class="inv-slot" data-menu-slot="0" data-testid="anvil-a"></div>
          <img class="plus" src="${plus()}" alt="">
          <div class="inv-slot" data-menu-slot="1" data-testid="anvil-b"></div>
          <img class="arrow" src="${arrowIcon(false)}" alt="" data-anvil-arrow>
          <div class="inv-slot result" data-menu-slot="2" data-testid="anvil-output"></div>
        </div>
      </div>
    </div>
    <div class="anvil-cost" data-testid="anvil-cost" aria-live="polite"></div>`;
}

/** A smithing table (vanilla SmithingScreen): template, thing and material in, the better thing out, and what it looks like on you. */
export function smithingPanel(): string {
  const slot = (i: number, name: string, ...items: string[]) => `<div class="inv-slot smith-slot${items.length > 1 ? ' turns' : ''}" data-menu-slot="${i}" data-testid="smith-${name}" style="${items.map((item, k) => `--outline${k || ''}:url(${itemIcon(`blockbound:${item}`)})`).join(';')}"></div>`;
  return `
    <div class="smith-area" data-testid="smithing">
      <div class="smith-main">
        <div class="smith-head"><img class="anvil-hammer" src="${hammer()}" alt=""><div class="title">Upgrade Gear</div></div>
        <div class="anvil-row">
          ${slot(0, 'template', 'netherite_upgrade_smithing_template', 'rib_armor_trim_smithing_template', 'netherite_upgrade_smithing_template', 'snout_armor_trim_smithing_template')}${slot(1, 'base', 'diamond_sword', 'diamond_chestplate', 'diamond_pickaxe', 'diamond_boots')}${slot(2, 'material', 'netherite_ingot', 'gold_ingot', 'netherite_ingot', 'emerald')}
          <img class="arrow" src="${arrowIcon(false)}" alt="" data-smith-arrow>
          <div class="inv-slot result" data-menu-slot="3" data-testid="smith-output"></div>
        </div>
      </div>
      <div class="player-preview smith-preview" data-testid="smith-preview"><img alt=""></div>
    </div>`;
}

/** A loom (vanilla LoomScreen): banner, dye and sheet on the left, the patterns to pick from, and the banner as it will hang. */
export function loomPanel(): string {
  const slot = (i: number, name: string, item: string) => `<div class="inv-slot smith-slot" data-menu-slot="${i}" data-testid="loom-${name}" style="--outline:url(${itemIcon(`blockbound:${item}`)})"></div>`;
  return `
    <div class="title">Loom</div>
    <div class="loom-area" data-testid="loom">
      <div class="loom-in"><div>${slot(0, 'banner', 'white_banner')}${slot(1, 'dye', 'yellow_dye')}</div>${slot(2, 'sheet', 'flower_banner_pattern')}</div>
      <div class="cuts loom-cuts" data-weaves></div>
      <div class="loom-out"><canvas width="20" height="40" data-cloth aria-hidden="true"></canvas><div class="inv-slot result" data-menu-slot="3" data-testid="loom-output"></div></div>
    </div>`;
}
/** A cartography table (vanilla CartographyTableScreen): a map, what is done to it, and how it will be. */
export function chartPanel(): string {
  const slot = (i: number, name: string, item: string) => `<div class="inv-slot smith-slot" data-menu-slot="${i}" data-testid="chart-${name}" style="--outline:url(${itemIcon(`blockbound:${item}`)})"></div>`;
  return `
    <div class="title">Cartography Table</div>
    <div class="loom-area" data-testid="cartography">
      <div class="loom-in">${slot(0, 'map', 'filled_map')}${slot(1, 'more', 'paper')}</div>
      <canvas class="chart-view" width="284" height="284" data-chart aria-label="The map"></canvas>
      <img class="arrow" src="${arrowIcon(false)}" alt="">
      <div class="inv-slot result" data-menu-slot="2" data-testid="chart-output"></div>
    </div>`;
}
/** The map as it will be: by itself, small in the middle of a bigger sheet, twice, or under a lock. */
export function renderChart(root: HTMLElement, m: MenuSnapshot, picture: ((id: number) => HTMLCanvasElement) | undefined): void {
  const c = root.querySelector<HTMLCanvasElement>('[data-chart]')!, g = c.getContext('2d')!, map = m.slots[0]?.map, out = m.slots[2], N = c.width;
  g.clearRect(0, 0, N, N);
  if (!map || !picture) return;
  const img = picture(map.id);
  g.imageSmoothingEnabled = true;
  if (out?.map?.turn === 'grow') { g.drawImage(picture(-1), 0, 0, N, N); g.drawImage(img, N * 0.27, N * 0.27, N * 0.46, N * 0.46); }
  else if (out && !out.map?.turn) { g.drawImage(img, 0, 0, N * 0.8, N * 0.8); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 10; g.drawImage(img, N * 0.2, N * 0.2, N * 0.8, N * 0.8); g.shadowBlur = 0; }
  else g.drawImage(img, 0, 0, N, N);
  if (out?.map?.turn === 'lock') {
    // A small padlock in the corner.
    const u = N / 40, x = N - 11 * u, y = N - 13 * u, box = (c1: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c1; g.fillRect(x + a * u, y + b * u, w * u, h * u); };
    box('#2a2620', 1, 0, 6, 6); g.clearRect(x + 3 * u, y + 2 * u, 2 * u, 3 * u); box('#2a2620', 0, 4, 8, 7); box('#d9b04a', 1, 5, 6, 5); box('#2a2620', 3, 6, 2, 3);
  }
  // Something laid by it that does nothing to it.
  c.classList.toggle('barred', !!m.slots[1] && !out);
}
const weaves = new Map<string, string>();
/** The picture on a pattern's button: the pattern in white on dark cloth. */
export function weaveIcon(id: string): string {
  let src = weaves.get(id);
  if (!src) weaves.set(id, src = clothCanvas('gray', [[id, 'white']]).toDataURL());
  return src;
}
/** The cloth with everything on it, the layer to come included. */
export function renderLoom(root: HTMLElement, m: MenuSnapshot): void {
  const s = m.slots[3] ?? m.slots[0], c = root.querySelector<HTMLCanvasElement>('[data-cloth]')!, g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  if (s) g.drawImage(clothCanvas(s.item.slice(11, -7), s.patterns ?? []), 0, 0);
  // (vanilla: a banner that has no room for another layer.)
  c.classList.toggle('full', !!s && !m.slots[3] && (s.patterns?.length ?? 0) >= MAX_LAYERS);
}

/** A cross goes over the arrow when what is there makes nothing. */
export function renderSmithing(root: HTMLElement, m: MenuSnapshot): void {
  const [t, base, add, out] = m.slots;
  root.querySelector('[data-smith-arrow]')!.classList.toggle('barred', !!(t && base && add && !out));
}

export function bindAnvil(root: HTMLElement, rename: (name: string) => void, close: () => void): void {
  const input = root.querySelector<HTMLInputElement>('.anvil-name');
  if (!input) return;
  input.addEventListener('input', () => rename(input.value));
  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // letters must not close the screen or move the player
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') { input.blur(); close(); }
  });
}

/** `was` is what lay in the first slot before: its name fills the field when something else takes its place. */
export function renderAnvil(root: HTMLElement, m: MenuSnapshot, was: string, creative: boolean): string {
  const input = root.querySelector<HTMLInputElement>('.anvil-name')!, line = root.querySelector<HTMLElement>('.anvil-cost')!, a = m.slots[0];
  const key = a ? JSON.stringify([a.item, a.name, a.damage, a.ench, a.prior]) : '';
  if (key !== was) { input.value = a ? nameOf(a) : ''; input.disabled = !a; if (!a) input.blur(); }
  const cost = m.cost ?? 0, much = cost >= TOO_EXPENSIVE && !creative, poor = !creative && (m.have ?? 0) < cost;
  line.textContent = !cost ? '' : much ? 'Too Expensive!' : m.slots[2] ? `Enchantment Cost: ${cost}` : '';
  line.classList.toggle('no', much || poor);
  root.querySelector('[data-anvil-arrow]')!.classList.toggle('barred', !!(m.slots[0] && m.slots[1] && !m.slots[2]));
  return key;
}

// The pipes from the ingredient to the bottles, the arrow beside them and the bubbles, drawn as text is: a letter a pixel.
const PIPES = [
  ...Array<string>(4).fill('...........................KK.............................'),
  '...........................KK.............................', '...........................KK.............................',
  ...Array<string>(3).fill('........KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK........'),
  ...Array<string>(7).fill('........KK.................KK...................KK........'),
];
const DROP = [
  ...Array<string>(22).fill('...FFF...'), 'FFFFFFFFF', '.FFFFFFF.', '..FFFFF..', '...FFF...', '....F....', '.........',
];
const BUBBLES = [
  '......WW....', '.....W..W...', '..W..W..W...', '......WW....', '............', '...WWW......', '..W...W.....', '..W...W..W..', '..W...W.....', '...WWW......', '........WW..', '.......W..W.', '.......W..W.', '..WW....WW..', '.W..W.......',
  '.W..W.......', '..WW...WWW..', '......W...W.', '......W...W.', '......W...W.', '.W.....WWW..', '............', '...WWWW.....', '..W....W....', '..W....W..W.', '..W....W....', '..W....W....', '...WWWW.....', '............',
];
/** How high the bubbles stand from one moment to the next (vanilla BUBBLELENGTHS). */
const BUBBLE_HEIGHTS = [29, 24, 20, 16, 11, 6, 0];

export function brewingPanel(): string {
  const bottle = (i: number) => `<div class="inv-slot brew-bottle b${i}" data-menu-slot="${i}" data-testid="brew-bottle-${i}" style="--outline:url(${itemIcon('blockbound:glass_bottle')})"></div>`;
  return `
    <div class="title">Brewing Stand</div>
    <div class="brew-area" data-testid="brewing">
      <div class="inv-slot brew-fuel" data-menu-slot="4" data-testid="brew-fuel" style="--outline:url(${itemIcon('blockbound:blaze_powder')})"></div>
      <div class="brew-gauge" data-testid="brew-gauge"><i data-fuel></i></div>
      <div class="brew-bubbles"><i data-bubbles><img src="${sprite('brew-bubbles', BUBBLES, { W: '#ffffff' })}" alt=""></i></div>
      <img class="brew-pipes" src="${sprite('brew-pipes', PIPES, { K: '#8b8b8b' })}" alt="">
      <div class="inv-slot brew-ingredient" data-menu-slot="3" data-testid="brew-ingredient"></div>
      <div class="brew-arrow"><img src="${sprite('brew-arrow', DROP, { F: '#8b8b8b' })}" alt=""><i data-drop><img src="${sprite('brew-arrow-lit', DROP, { F: '#ffffff' })}" alt=""></i></div>
      ${[0, 1, 2].map(bottle).join('')}
    </div>`;
}

export function renderBrewing(root: HTMLElement, m: MenuSnapshot): void {
  const px = (sel: string, side: 'width' | 'height', n: number) => { root.querySelector<HTMLElement>(sel)!.style[side] = `calc(${n} * var(--px))`; };
  px('[data-fuel]', 'width', Math.ceil(18 * (m.burn ?? 0)));
  px('[data-drop]', 'height', m.left ? Math.floor(28 * (m.cook ?? 0)) : 0);
  px('[data-bubbles]', 'height', m.left ? BUBBLE_HEIGHTS[Math.floor(m.left / 2) % 7] : 0);
  // An empty place shows what belongs there.
  for (const i of [0, 1, 2, 4]) root.querySelector(`[data-menu-slot="${i}"]`)!.classList.toggle('empty', !m.slots[i]);
}
