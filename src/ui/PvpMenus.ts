import { ARENA_NAMES, ARENAS } from '../pvp/arena';
import { ARMORS, ARROW_AMOUNTS, BOT_LEVELS, DEFAULT_LAYOUT, DRINKS, ENCHANT_LEVELS, FOODS, GAP_AMOUNTS, HEAL_AMOUNTS, KNOCK_LEVELS, LONG_AMOUNTS, MACES, PEARL_AMOUNTS, PIECES, PRESETS, ROUNDS, SNOWBALL_AMOUNTS, SPLASHES, STRENGTH_AMOUNTS, TEAMS, TIERS, TOTEM_AMOUNTS, TIME_LIMITS, WEB_AMOUNTS, WIND_AMOUNTS, cleanLayout, cleanSetup, kitArmor, kitPieces, laidOut, placed, teamSizes, type KitLayout, type MatchSetup, type Piece, type Teams } from '../pvp/kit';
import { LEVEL_NAMES, type MatchView } from '../pvp/PvpSession';
import { DRILL_KINDS, DRILL_NAMES, DRILL_MODES, DRILL_SPEEDS, cleanDrill, type Drill, type DrillKind } from '../pvp/training';
import { ARMOR_SLOT_BASE, HOTBAR_SIZE, INVENTORY_SIZE, OFFHAND_SLOT } from '../inventory/Inventory';
import { getItem } from '../inventory/items';
import { itemIcon, stackHtml } from './icons';
import { esc, type Menus } from './Menus';
import { hotbarKeys } from './KeyBinds';
import { nameHtml, tooltipHtml } from './itemText';
import { enchantList } from '../inventory/enchantments';
import type { ItemStack } from '../inventory/Inventory';
import { tipFor } from './tip';
import { keyMap, keyName, keyOf } from '../input/bindings';

const KEY = 'blockbound.pvp';
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The last match set up here, and how the kit is laid out: remembered by the browser. */
export function loadPvp(): { setup: MatchSetup; layout: KitLayout; drill: Drill } {
  let o: { setup?: unknown; layout?: unknown; drill?: unknown } = {};
  try { o = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* start from the defaults */ }
  return { setup: cleanSetup(o.setup), layout: cleanLayout(o.layout), drill: cleanDrill(o.drill) };
}
function savePvp(setup: MatchSetup, layout: KitLayout, drill: Drill): void {
  try { localStorage.setItem(KEY, JSON.stringify({ setup, layout, drill })); } catch { /* storage full or refused: just not remembered */ }
}

type Choice<K extends keyof MatchSetup> = {
  key: K; label: string; values: readonly MatchSetup[K][];
  text(v: MatchSetup[K]): string;
  /** The item pictured, and whether it is greyed out. */
  icon(v: MatchSetup[K]): [item: string, off?: boolean];
  /** Shown but not to be changed while this is false. */
  when?(s: MatchSetup): boolean;
};
const onOff = [true, false] as const;
const tiered = (key: 'sword' | 'axe' | 'spear', label: string): Choice<'sword' | 'axe' | 'spear'> => ({ key, label, values: TIERS, text: (v) => (v === 'none' ? 'None' : v === 'wooden' ? 'Wood' : v === 'golden' ? 'Gold' : cap(v)), icon: (v) => [`${v === 'none' ? 'iron' : v}_${key}`, v === 'none'] });
const yes = (key: 'shield' | 'water' | 'lava' | 'bow' | 'crossbow' | 'flint', label: string, item: string): Choice<typeof key> => ({ key, label, values: onOff, text: (v) => (v ? 'ON' : 'OFF'), icon: (v) => [item, !v] });
const choice = <K extends keyof MatchSetup>(c: Choice<K>): Choice<keyof MatchSetup> => c as unknown as Choice<keyof MatchSetup>;

const CHOICES: Choice<keyof MatchSetup>[] = [
  choice<'level'>({ key: 'level', label: 'Difficulty', values: BOT_LEVELS, text: (v) => LEVEL_NAMES[v], icon: () => [''] }),
  choice<'teams'>({ key: 'teams', label: 'Teams', values: TEAMS, text: (v) => (v === '1v1' ? '1v1' : `${v} ${teamSizes(v)[0] > 1 ? '(with bots)' : '(you alone)'}`), icon: () => [''] }),
  choice<'arena'>({ key: 'arena', label: 'Arena', values: ARENAS, text: (v) => ARENA_NAMES[v], icon: (v) => [{ colosseum: 'stone_bricks', glade: 'grass_block', ruins: 'sandstone' }[v]] }),
  choice<'rounds'>({ key: 'rounds', label: 'Rounds', values: ROUNDS, text: (v) => `First to ${v}`, icon: () => [''] }),
  choice<'armor'>({ key: 'armor', label: 'Armor', values: ARMORS, text: (v) => ({ none: 'None', turtle: 'Turtle Shell', leather: 'Leather', copper: 'Copper', golden: 'Gold', chainmail: 'Chainmail', iron: 'Iron', diamond: 'Diamond', netherite: 'Netherite' })[v], icon: (v) => [v === 'none' ? 'iron_chestplate' : v === 'turtle' ? 'turtle_helmet' : `${v}_chestplate`, v === 'none'] }),
  choice(tiered('sword', 'Sword')),
  choice(tiered('axe', 'Axe')),
  choice(tiered('spear', 'Spear')),
  choice<'mace'>({ key: 'mace', label: 'Mace', values: MACES, text: (v) => ({ none: 'None', density: 'Density', breach: 'Breach', both: '2 maces (one each)' })[v], icon: (v) => ['mace', v === 'none'] }),
  choice<'pearls'>({ key: 'pearls', label: 'Ender Pearls', values: PEARL_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['ender_pearl', !v] }),
  choice<'totems'>({ key: 'totems', label: 'Totems', values: TOTEM_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['totem_of_undying', !v] }),
  choice<'winds'>({ key: 'winds', label: 'Wind Charges', values: WIND_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['wind_charge', !v] }),
  choice<'ench'>({ key: 'ench', label: 'Enchantments', values: ENCHANT_LEVELS, text: (v) => ({ none: 'None', light: 'Light', strong: 'Strong', max: 'Maximum', full: 'Full' })[v], icon: (v) => [v === 'none' ? 'book' : 'enchanted_book', v === 'none'], when: (s) => s.armor !== 'none' || s.sword !== 'none' || s.axe !== 'none' || s.spear !== 'none' || s.bow || s.crossbow || s.shield || s.flint }),
  choice<'knock'>({ key: 'knock', label: 'Sword Knockback', values: KNOCK_LEVELS, text: (v) => ['None', 'I', 'II'][v], icon: (v) => ['iron_sword', !v], when: (s) => s.sword !== 'none' }),
  choice(yes('shield', 'Shield', 'shield')),
  choice<'food'>({ key: 'food', label: 'Food', values: FOODS, text: (v) => ({ none: 'None', steak: 'Steak', gaps: 'Gold Apples' })[v], icon: (v) => [v === 'gaps' ? 'golden_apple' : 'cooked_beef', v === 'none'] }),
  choice<'gaps'>({ key: 'gaps', label: 'Golden Apples', values: GAP_AMOUNTS, text: (v) => `${v}`, icon: () => ['golden_apple'], when: (s) => s.food === 'gaps' }),
  choice(yes('bow', 'Bow', 'bow')),
  choice(yes('crossbow', 'Crossbow', 'crossbow')),
  choice<'arrows'>({ key: 'arrows', label: 'Arrows', values: ARROW_AMOUNTS, text: (v) => `${v}`, icon: () => ['arrow'], when: (s) => s.bow || s.crossbow }),
  choice<'snowballs'>({ key: 'snowballs', label: 'Snowballs', values: SNOWBALL_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['snowball', !v] }),
  choice<'webs'>({ key: 'webs', label: 'Cobwebs', values: WEB_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['cobweb', !v] }),
  choice(yes('water', 'Water Bucket', 'water_bucket')),
  choice(yes('lava', 'Lava Bucket', 'lava_bucket')),
  choice(yes('flint', 'Flint and Steel', 'flint_and_steel')),
  choice<'heals'>({ key: 'heals', label: 'Healing Potions', values: HEAL_AMOUNTS, text: (v) => (v ? `${v}` : 'None'), icon: (v) => ['splash_healing_potion', !v] }),
  choice<'drinks'>({ key: 'drinks', label: 'Drink Potions', values: DRINKS, text: (v) => ({ none: 'None', speed: 'Speed', strength: 'Strength', both: 'Both', all: 'Both + Fire' })[v], icon: (v) => [v === 'strength' ? 'strength_potion' : 'swiftness_potion', v === 'none'] }),
  choice<'splashes'>({ key: 'splashes', label: 'Throw Potions', values: SPLASHES, text: (v) => (v === 'all' ? 'All Three' : cap(v)), icon: (v) => [`splash_${v === 'none' || v === 'all' ? 'poison' : v}_potion`, v === 'none'] }),
  choice<'strengths'>({ key: 'strengths', label: 'Splash Strength', values: STRENGTH_AMOUNTS, text: (v) => (v ? `${v} (II 1:30)` : 'None'), icon: (v) => ['splash_strong_strength_potion', !v] }),
  choice<'speeds'>({ key: 'speeds', label: 'Splash Speed', values: LONG_AMOUNTS, text: (v) => (v ? `${v} (8:00)` : 'None'), icon: (v) => ['splash_long_swiftness_potion', !v] }),
  choice<'fires'>({ key: 'fires', label: 'Splash Fire Res.', values: LONG_AMOUNTS, text: (v) => (v ? `${v} (8:00)` : 'None'), icon: (v) => ['splash_long_fire_resistance_potion', !v] }),
  choice<'minutes'>({ key: 'minutes', label: 'Round Time', values: TIME_LIMITS, text: (v) => (v ? `${v} minutes` : 'No Limit'), icon: () => [''] }),
];

const ABOUT: Record<Exclude<DrillKind, 'shield'>, string> = {
  mace: 'You fall from high up, and a bot comes towards you in the air, every time from another side. Hit it with your mace!',
  stun: 'The bot always shields, and its shield is up again 1 second after you break it. Fall on it: axe first, and the mace right after!',
  immortal: 'A bot that stands there and never dies. Try anything on it, and see how much damage every hit does.',
};
const ABOUT_KIT: Record<DrillKind, string> = {
  shield: 'You both wear plain diamond armor, with a diamond sword, a diamond axe and a shield.', mace: 'You both wear enchanted netherite, with a sword, an axe and two maces.',
  stun: 'You both wear enchanted netherite. You have an axe, a mace, wind charges and ender pearls.', immortal: 'You both have the kit you made for the PvP bot.',
};

/** The screens around a match: setting it up, laying out the kit, and how it ended. */
export class PvpMenus {
  setup: MatchSetup;
  layout: KitLayout;
  /** Shield training as it was last set up. */
  drill: Drill;

  constructor(private menus: Menus, private actions: { fight(setup: MatchSetup, layout: KitLayout): void; train(drill: Drill, layout: KitLayout): void; /** The kit has been laid out anew. */ laidOut(layout: KitLayout): void; click(): void }) {
    ({ setup: this.setup, layout: this.layout, drill: this.drill } = loadPvp());
  }

  private save(): void { savePvp(this.setup, this.layout, this.drill); }

  /** `server`: choosing for an arena on a server, where players fight each other. */
  setupScreen(server?: { setup?: MatchSetup; done(s: MatchSetup): void; back?(): void }): void {
    // What a server plays with is its own: the match set up here against the bot stays as it was.
    let setup = server?.setup ? cleanSetup(server.setup) : this.setup;
    const keep = () => { if (!server) { this.setup = setup; this.save(); } };
    const el = this.menus.show(`
      <h2>${server ? 'Arena &amp; Kit' : 'PvP Bot'}</h2>
      <div class="pvp-presets" data-testid="pvp-presets"><span class="mc-text">Kits:</span>${PRESETS.map((p, i) => `<button class="btn" data-preset="${i}">${esc(p.name)}</button>${!server && p.name === 'Everything' ? '<button class="btn train" data-action="train">Shield Training</button>' : ''}`).join('')}</div>
      ${server ? '' : `<div class="pvp-presets" data-testid="pvp-drills"><span class="mc-text">Practice:</span>${DRILL_KINDS.filter((k) => k !== 'shield').map((k) => `<button class="btn train" data-drill="${k}">${DRILL_NAMES[k]}</button>`).join('')}</div>`}
      <div class="pvp-grid" data-testid="pvp-grid">${CHOICES.map((c, i) => `<button class="btn pvp-opt" data-choice="${i}" data-key="${c.key}"><span class="pic"></span><span class="lbl">${esc(c.label)}</span><span class="val"></span></button>`).join('')}</div>
      <div class="hint mc-text pvp-hint">${server ? `Both fighters get this kit.${server.back ? ' The match going on starts anew with it.' : ''}` : 'Every bot gets the same kit as you.'} Health comes back by itself while you are well fed.</div>
      <div class="btn-row pvp-row">
        <button class="btn" data-action="kit">Edit Kit...</button>
        <button class="btn go" data-action="fight">${server ? 'Done' : 'Fight!'}</button>
        <button class="btn" data-action="back">Back</button>
      </div>`, { outside: true, id: 'pvp-setup' });
    if (server) for (const s of ['[data-key=level]', '[data-key=teams]', ...(server.back ? [] : ['[data-action=back]'])]) el.querySelector(s)!.remove();
    const draw = () => {
      CHOICES.forEach((c, i) => {
        const b = el.querySelector<HTMLButtonElement>(`[data-choice="${i}"]`), v = setup[c.key], [item, off] = c.icon(v);
        if (!b) return;
        b.querySelector('.val')!.textContent = c.text(v);
        b.disabled = !!c.when && !c.when(setup);
        const pic = b.querySelector<HTMLElement>('.pic')!;
        pic.className = `pic ${off ? 'off' : ''} ${c.key === 'level' ? `level ${v}` : c.key === 'minutes' ? 'clock' : c.key === 'rounds' ? 'cup' : c.key === 'teams' ? 'heads' : ''}`;
        pic.innerHTML = item ? `<img src="${itemIcon(`blockbound:${item}`)}" alt="">` : c.key === 'level' ? '<i></i><i></i><i></i><i></i>' : c.key === 'rounds' ? `<b>${v}</b>` : c.key === 'teams' ? teamSizes(v as Teams).map((n) => `<span>${'<i></i>'.repeat(n)}</span>`).join('') : '<i></i>';
      });
      PRESETS.forEach((p, i) => el.querySelector(`[data-preset="${i}"]`)!.classList.toggle('chosen', (Object.keys(p.gear) as (keyof typeof p.gear)[]).every((k) => setup[k] === p.gear[k])));
    };
    // What a choice gives, with everything on it, while the pointer is over it.
    const tip = tipFor(el);
    const about = (k: keyof MatchSetup): string => {
      const p = kitPieces(setup);
      if (k === 'armor') return kitArmor(setup).filter((x): x is ItemStack => !!x).map((x) => [nameHtml(x), ...enchantList(x.ench).map((e) => `<span class="lore">${esc(e.name)}</span>`)].join('\n')).join('\n\n');
      const piece = k === 'ench' || k === 'knock' ? p.sword ?? p.axe ?? p.spear ?? p.bow ?? p.crossbow : k === 'sword' || k === 'axe' || k === 'spear' || k === 'bow' || k === 'crossbow' || k === 'shield' || k === 'heals' || k === 'strengths' || k === 'speeds' || k === 'fires' || k === 'food' ? p[k] : undefined;
      return tooltipHtml(piece);
    };
    const cycle = (c: Choice<keyof MatchSetup>, by: number) => {
      const n = c.values.length, i = c.values.indexOf(setup[c.key]);
      setup = { ...setup, [c.key]: c.values[(i + by + n) % n] };
      keep();
      draw();
    };
    CHOICES.forEach((c, i) => {
      const b = el.querySelector<HTMLButtonElement>(`[data-choice="${i}"]`);
      if (!b) return;
      b.addEventListener('click', (e) => { cycle(c, e.shiftKey ? -1 : 1); if (pointed) tip(about(c.key), pointed); });
      let pointed: PointerEvent | null = null;
      for (const t of ['pointerenter', 'pointermove'] as const) b.addEventListener(t, (e) => { if (e.pointerType === 'mouse') tip(about(c.key), pointed = e); });
      b.addEventListener('pointerleave', (e) => { pointed = null; tip('', e); });
      // Right click goes back one.
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (b.disabled) return; this.actions.click(); cycle(c, -1); });
    });
    PRESETS.forEach((p, i) => el.querySelector(`[data-preset="${i}"]`)!.addEventListener('click', () => { setup = { ...setup, ...p.gear }; keep(); draw(); }));
    el.querySelector('[data-action=kit]')!.addEventListener('click', () => this.kitScreen(server && { setup, done: () => this.setupScreen({ ...server, setup }) }));
    if (server) {
      el.querySelector('[data-action=fight]')!.addEventListener('click', () => server.done(setup));
      if (server.back) el.querySelector('[data-action=back]')!.addEventListener('click', server.back);
      draw();
      return;
    }
    el.querySelector('[data-action=fight]')!.addEventListener('click', () => { this.save(); this.actions.fight(setup, this.layout); });
    el.querySelector('[data-action=train]')!.addEventListener('click', () => this.trainScreen());
    for (const b of el.querySelectorAll<HTMLElement>('[data-drill]')) b.addEventListener('click', () => this.trainScreen(b.dataset.drill as DrillKind));
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.menus.mainMenu());
    draw();
  }

  /** Training: with a shield which way it is held, how quickly it goes up and down, and where; the others only where. */
  trainScreen(kind: DrillKind = 'shield'): void {
    this.drill = cleanDrill({ ...this.drill, kind });
    type Key = 'mode' | 'speed' | 'arena';
    const shield = kind === 'shield', rows: { key: Key; label: string; values: readonly string[]; text(v: string): string; item(v: string): string }[] = [
      { key: 'mode', label: 'Training', values: DRILL_MODES, text: (v) => (v === 'always' ? 'Always Shielding' : 'Shield Timing'), item: () => 'shield' },
      { key: 'speed', label: 'Shield Speed', values: DRILL_SPEEDS, text: cap, item: () => 'clock' },
      { key: 'arena', label: 'Arena', values: ARENAS, text: (v) => ARENA_NAMES[v as Drill['arena']], item: (v) => ({ colosseum: 'stone_bricks', glade: 'grass_block', ruins: 'sandstone' })[v]! },
    ];
    if (!shield) rows.splice(0, 2);
    const el = this.menus.show(`
      <h2>${DRILL_NAMES[kind]}</h2>
      <div class="pvp-grid train-grid${shield ? '' : ' one'}" data-testid="train-grid">${rows.map((r) => `<button class="btn pvp-opt" data-key="${r.key}"><span class="pic"></span><span class="lbl">${r.label}</span><span class="val"></span></button>`).join('')}</div>
      <div class="mc-text train-about" data-testid="train-about"></div>
      <div class="hint mc-text pvp-hint">${ABOUT_KIT[kind]}<br>${kind === 'immortal' ? 'It never hits you and never dies. What you use up comes back.' : kind === 'mace' ? 'Falling does not hurt you. Hit or miss, a moment later you are back at the top.' : 'The bot never hits you. There are no rounds: if it falls, it is back at once.'}</div>
      <div class="btn-row pvp-row"><button class="btn go" data-action="start">Start Training</button><button class="btn" data-action="back">Back</button></div>`, { outside: true, id: 'pvp-train' });
    const draw = () => {
      for (const r of rows) {
        const b = el.querySelector<HTMLButtonElement>(`[data-key=${r.key}]`)!, v = this.drill[r.key], item = r.item(v);
        b.querySelector('.val')!.textContent = r.text(v);
        b.disabled = r.key === 'speed' && this.drill.mode === 'always';
        const pic = b.querySelector<HTMLElement>('.pic')!;
        pic.className = `pic ${item === 'clock' ? 'clock' : ''}`;
        pic.innerHTML = item === 'clock' ? '<i></i>' : `<img src="${itemIcon(`blockbound:${item}`)}" alt="">`;
      }
      el.querySelector('.train-about')!.textContent = !shield ? ABOUT[kind] : this.drill.mode === 'always' ? 'The bot holds its shield up all the time. Knock it aside with your axe!' : 'The bot raises and lowers its shield. Hit it with your axe while it is up!';
    };
    const cycle = (r: (typeof rows)[number], by: number) => {
      const n = r.values.length;
      this.drill = cleanDrill({ ...this.drill, [r.key]: r.values[(r.values.indexOf(this.drill[r.key]) + by + n) % n] });
      this.save();
      draw();
    };
    for (const r of rows) {
      const b = el.querySelector<HTMLButtonElement>(`[data-key=${r.key}]`)!;
      b.addEventListener('click', (e) => cycle(r, e.shiftKey ? -1 : 1));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (b.disabled) return; this.actions.click(); cycle(r, -1); });
    }
    el.querySelector('[data-action=start]')!.addEventListener('click', () => { this.save(); this.actions.train(this.drill, this.layout); });
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.setupScreen());
    draw();
  }

  /**
   * The kit in an inventory: take a thing and put it where it should be every round.
   * `server`: the kit of an arena on a server; `change` is there for whoever may say what is in it.
   */
  kitScreen(server?: { setup: MatchSetup; done(): void; /** Playing on it right now. */ live?: boolean; change?(): void }): void {
    const setup = server ? cleanSetup(server.setup) : this.setup;
    const slot = (i: number, extra = '') => `<div class="inv-slot ${extra}" data-slot="${i}"></div>`, range = (a: number, b: number) => Array.from({ length: b - a }, (_, k) => slot(a + k)).join('');
    const el = this.menus.show(`
      <h2>Edit Kit</h2>
      <div class="inventory-panel kit-panel" data-testid="kit-editor">
        <div class="kit-worn">${[0, 1, 2, 3].map((i) => slot(ARMOR_SLOT_BASE + i, 'worn')).join('')}<div class="kit-off">${slot(OFFHAND_SLOT)}</div><div class="kit-name"></div></div>
        <div class="grid">${range(HOTBAR_SIZE, INVENTORY_SIZE)}</div>
        <div class="grid">${range(0, HOTBAR_SIZE)}</div>
      </div>
      <div class="hint mc-text pvp-hint">Click a thing, then the slot it belongs in. Or point at it and press ${hotbarKeys(this.menus.keys)}, or ${esc(keyName(keyOf(this.menus.keys, 'swapHands')))} for the other hand.<br>You start every round with your kit like this${server?.live ? ', from the next one on' : ''}.</div>
      <div class="btn-row ${server?.change ? 'pvp-row' : ''}">${server?.change ? '<button class="btn half" data-action="change">Change Items...</button>' : ''}<button class="btn half" data-action="reset">Reset</button><button class="btn half" data-action="done">Done</button></div>`, { outside: true, id: 'pvp-kit' });
    const pieces = kitPieces(setup), armor = kitArmor(setup), name = el.querySelector<HTMLElement>('.kit-name')!;
    const ghost = document.createElement('div');
    ghost.className = 'cursor-stack hidden';
    el.appendChild(ghost);
    let held: Piece | null = null, over = -1;
    // What the kit has comes first where an absent piece keeps the same slot.
    const where = () => placed(pieces, this.layout);
    const at = (i: number): Piece | undefined => { const w = where(); return PIECES.find((p) => w[p] === i && pieces[p]) ?? PIECES.find((p) => w[p] === i); };
    const shown = (i: number) => { const p = at(i); return p && p !== held && pieces[p] ? pieces[p] : rest(i); };
    /** More of the same in the slots left over: these find their own place. */
    const rest = (i: number) => { const l = laidOut(setup, this.layout); return l.extra.has(i) ? l.slots[i] : null; };
    const draw = () => {
      for (const s of el.querySelectorAll<HTMLElement>('[data-slot]')) {
        const i = Number(s.dataset.slot);
        s.innerHTML = stackHtml(i >= ARMOR_SLOT_BASE && i < OFFHAND_SLOT ? armor[i - ARMOR_SLOT_BASE] : shown(i));
        s.classList.toggle('extra', i < INVENTORY_SIZE && !!rest(i));
        s.classList.toggle('from', held !== null && where()[held] === i);
      }
      ghost.classList.toggle('hidden', held === null);
      if (held) ghost.innerHTML = stackHtml(pieces[held] ?? null);
    };
    /** A piece to a slot; whatever was there goes where it came from. */
    const move = (p: Piece, to: number) => {
      const w = where(), from = w[p], out = { ...this.layout, [p]: to };
      for (const o of PIECES) if (o !== p && w[o] === to) out[o] = from;
      this.layout = cleanLayout(out);
      this.save();
      this.actions.laidOut(this.layout);
    };
    const tip = tipFor(el), lying = (i: number) => (i >= ARMOR_SLOT_BASE && i < OFFHAND_SLOT ? armor[i - ARMOR_SLOT_BASE] : i >= 0 ? shown(i) : null);
    const label = (i: number) => {
      const st = held ? pieces[held] : lying(i);
      name.textContent = st ? getItem(st.item)?.displayName ?? '' : i === OFFHAND_SLOT ? 'Offhand' : '';
    };
    const follow = (e: PointerEvent) => { ghost.style.left = `${e.clientX}px`; ghost.style.top = `${e.clientY}px`; };
    el.addEventListener('pointermove', follow);
    for (const s of el.querySelectorAll<HTMLElement>('[data-slot]')) {
      const i = Number(s.dataset.slot);
      s.addEventListener('pointerenter', (e) => { over = i; label(i); tip(held ? '' : tooltipHtml(lying(i)), e); });
      s.addEventListener('pointermove', (e) => tip(held && e.pointerType === 'mouse' ? '' : tooltipHtml(held ? pieces[held] : lying(i)), e));
      s.addEventListener('pointerleave', (e) => { over = -1; label(-1); if (e.pointerType === 'mouse') tip('', e); });
      s.addEventListener('pointerdown', (e) => {
        follow(e);
        // (A finger cannot point without pressing: what it touches says what it is.)
        tip(e.pointerType === 'mouse' ? '' : tooltipHtml(lying(i)), e);
        if (s.classList.contains('worn')) return;
        const p = at(i);
        if (held) { move(held, i); held = null; } else if (p && pieces[p]) held = p;
        label(i);
        draw();
      });
    }
    const key = (e: KeyboardEvent) => {
      if (!el.isConnected) { window.removeEventListener('keydown', key, true); return; }
      const to = keyMap(this.menus.keys).get(e.code)?.map((a) => (a === 'swapHands' ? OFFHAND_SLOT : a.startsWith('hotbar') ? Number(a.slice(6)) - 1 : -1)).find((n) => n >= 0) ?? -1;
      const p = over >= 0 ? at(over) : undefined;
      if (to < 0 || to > OFFHAND_SLOT || (to > 8 && to !== OFFHAND_SLOT) || !p || !pieces[p] || held) return;
      e.preventDefault();
      move(p, to);
      draw();
    };
    window.addEventListener('keydown', key, true);
    el.querySelector('[data-action=reset]')!.addEventListener('click', () => { held = null; this.layout = { ...DEFAULT_LAYOUT }; this.save(); this.actions.laidOut(this.layout); draw(); });
    el.querySelector('[data-action=done]')!.addEventListener('click', () => (server ? server.done() : this.setupScreen()));
    el.querySelector('[data-action=change]')?.addEventListener('click', () => server!.change!());
    draw();
  }

  resultScreen(v: MatchView, tally: { you: { hits: number; damage: number }; bot: { hits: number; damage: number } }, arena: string, act: { rematch(): void; setup(): void; leave(): void }): void {
    const won = v.state.winner === 'local', hearts = (n: number) => (n / 2).toFixed(1);
    const row = (label: string, a: string, b: string) => `<tr><td>${a}</td><th>${label}</th><td>${b}</td></tr>`;
    const el = this.menus.show(`
      <h1 class="pvp-result ${won ? 'won' : 'lost'}" data-testid="pvp-result">${won ? 'Victory!' : 'Defeat'}</h1>
      <div class="mc-text pvp-against">${won ? 'You beat' : 'You lost to'} ${v.foes?.length ? `${v.foes.length + 1} ${esc(v.bot.name.replace(/ \d+$/, 's'))}` : `the ${esc(v.bot.name)}`} in the ${esc(arena)}</div>
      <div class="pvp-score mc-text" data-testid="pvp-final">${v.you.score} - ${v.bot.score}</div>
      <table class="pvp-table mc-text"><tr><td>${v.mates?.length ? 'Your team' : 'You'}</td><th></th><td>${v.foes?.length ? 'Bots' : 'Bot'}</td></tr>
        ${row('Hits landed', String(tally.you.hits), String(tally.bot.hits))}
        ${row('Hearts of damage', hearts(tally.you.damage), hearts(tally.bot.damage))}</table>
      <button class="btn" data-action="rematch">Rematch</button>
      <button class="btn" data-action="setup">Change Setup</button>
      <button class="btn" data-action="leave">Back to Title</button>`, { dim: true, id: 'pvp-result' });
    for (const k of ['rematch', 'setup', 'leave'] as const) el.querySelector(`[data-action=${k}]`)!.addEventListener('click', () => act[k]());
  }
}
