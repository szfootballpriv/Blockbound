import { Book, MAX_PAGES, cleanPage, cleanTitle, pagesOf } from '../../inventory/books';
import { CommandError, Reader, bare } from '../../commands/reader';
import { plain, readValue, richOf, type Fill, type Value } from '../../commands/rich';
import { ENCHANTMENTS, cleanEnchants, type Enchants } from '../../inventory/enchantments';
import { BURSTS, cleanRocket, cleanStar, type Burst, type FireworkStar } from '../../inventory/endItems';
import { BOX_SIZE, cleanName, loadedTip, sanitize, type ItemStack, type Loaded } from '../../inventory/Inventory';
import { getItem } from '../../inventory/items';
import { POTION_IDS, potionItem, type PotionForm, type PotionId } from '../../inventory/potions';
import { TRIM_MATERIALS, TRIM_PATTERNS } from '../../inventory/trims';
import { isPainting } from '../../mobs/props';

/** Stacks as commands write them, `{id:"minecraft:stone",count:3,components:{..}}`: there and back. */

export type Nbt = { [k: string]: Value };
const isMap = (v: Value | undefined): v is Nbt => !!v && typeof v === 'object' && !Array.isArray(v);

/** A name as text, a component, or one written as JSON in quotes. */
export function plainText(v: Value, fill: Fill = { selector: (s) => s, score: () => '' }): string {
  if (typeof v === 'string' && /^\s*[{["]/.test(v)) { try { v = readValue(new Reader(v)); } catch { /* it is only text */ } }
  try { return richOf(v, fill).map((r) => r.s).join(''); } catch (e) { throw new CommandError((e as Error).message); }
}

export const POTION_FORMS: Record<string, PotionForm> = { potion: 'drink', splash_potion: 'splash', lingering_potion: 'lingering' };

const wrong = (k: string, v: Value | undefined): CommandError => new CommandError(`Malformed '${k}' component: '${typeof v === 'object' ? JSON.stringify(v) : String(v)}'`);
const whole = (k: string, v: Value | undefined, min = -Infinity, max = Infinity): number => { if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) throw wrong(k, v); return v as number; };
const enchants = (v: Value): Enchants => {
  const levels = isMap(v) ? (isMap(v.levels) ? v.levels : v) : {}, out: Record<string, number> = {};
  for (const [k, n] of Object.entries(levels)) {
    const id = bare(k);
    if (!ENCHANTMENTS.some((e) => e.id === id)) throw new CommandError(`Can't find element '${id}' of type 'enchantment'`);
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 255) throw new CommandError('Enchantment levels go from 1 to 255');
    out[id] = n as number;
  }
  return out as Enchants;
};
const list = (k: string, v: Value | undefined): Value[] => { if (!Array.isArray(v)) throw wrong(k, v); return v; };
const star = (k: string, v: Value | undefined): FireworkStar => {
  if (!isMap(v)) throw wrong(k, v);
  const s = cleanStar({ shape: bare(String(v.shape ?? 'small_ball')) as Burst, colours: v.colors, fades: v.fade_colors, trail: !!v.has_trail, twinkle: !!v.has_twinkle });
  if (!s) throw wrong(k, v);
  return s;
};
const starNbt = (s: FireworkStar): Nbt => ({ shape: s.shape, colors: [...s.colours], ...(s.fades ? { fade_colors: [...s.fades] } : {}), ...(s.trail ? { has_trail: true } : {}), ...(s.twinkle ? { has_twinkle: true } : {}) });
const inSlots = (k: string, v: Value): (ItemStack | null)[] => {
  const out: (ItemStack | null)[] = Array.from({ length: BOX_SIZE }, () => null);
  for (const o of list(k, v)) { if (!isMap(o)) throw wrong(k, v); out[whole(k, o.slot, 0, BOX_SIZE - 1)] = stackOf(o.item); }
  return out;
};

type Part = { put: (s: ItemStack, v: Value, k: string) => void; get?: (s: ItemStack) => Value | undefined };
const named: Part = { put: (s, v) => { const n = cleanName(plainText(v)); if (n) s.name = n; }, get: (s) => s.name };
const isBook = (s: ItemStack): boolean => s.item === 'blockbound:enchanted_book';
const enchanted = (book: boolean): Part => ({ put: (s, v) => { const e = cleanEnchants(enchants(v)); if (e) s.ench = { ...s.ench, ...e }; }, get: (s) => (s.ench && isBook(s) === book ? Object.fromEntries(Object.entries(s.ench).map(([k, n]) => [`minecraft:${k}`, n as number])) : undefined) });
/** What can be said of a stack (vanilla data components). Which are not of this game is said, not passed over. */
const PARTS: Record<string, Part> = {
  custom_name: named, item_name: { put: named.put },
  damage: { put: (s, v, k) => { const n = whole(k, v, 0); if (n) s.damage = n; else delete s.damage; }, get: (s) => s.damage || undefined },
  repair_cost: { put: (s, v, k) => { const n = whole(k, v, 0); if (n) s.prior = n; else delete s.prior; }, get: (s) => s.prior || undefined },
  enchantments: enchanted(false), stored_enchantments: enchanted(true),
  // (A potion is an item of its own here: makeItem sees to it.)
  potion_contents: { put: (_, v, k) => { throw wrong(k, v); }, get: (s) => { const d = getItem(s.item), id = d?.potion ?? d?.tip; return id ? { potion: `minecraft:${id}` } : undefined; } },
  dyed_color: { put: (s, v, k) => { s.dye = whole(k, isMap(v) ? v.rgb : v, 0, 0xffffff); }, get: (s) => s.dye },
  trim: {
    put: (s, v, k) => { const pattern = isMap(v) ? bare(String(v.pattern)) : '', material = isMap(v) ? bare(String(v.material)) : ''; if (!TRIM_PATTERNS[pattern] || !TRIM_MATERIALS[material]) throw wrong(k, v); s.trim = { pattern, material }; },
    get: (s) => s.trim && { pattern: `minecraft:${s.trim.pattern}`, material: `minecraft:${s.trim.material}` },
  },
  banner_patterns: { put: (s, v, k) => { s.patterns = list(k, v).map((o) => { if (!isMap(o)) throw wrong(k, v); return [bare(String(o.pattern)), String(o.color)]; }); }, get: (s) => s.patterns?.map(([pattern, color]) => ({ pattern: `minecraft:${pattern}`, color })) },
  lodestone_tracker: {
    put: (s, v, k) => { const t = isMap(v) && isMap(v.target) ? v.target : null, pos = list(k, t?.pos); if (pos.length !== 3) throw wrong(k, v); const [x, y, z] = pos.map((n) => whole(k, n)); s.lodestone = { x, y, z, dimension: `blockbound:${bare(String(t!.dimension ?? 'overworld'))}` }; },
    get: (s) => s.lodestone && { target: { pos: [s.lodestone.x, s.lodestone.y, s.lodestone.z], dimension: `minecraft:${bare(s.lodestone.dimension)}` }, tracked: true },
  },
  pot_decorations: { put: (s, v, k) => { const all = list(k, v).map((o) => bare(String(o)).replace(/_pottery_sherd$/, '')); while (all.length < 4) all.push('brick'); s.sherds = all.slice(0, 4); }, get: (s) => s.sherds?.map((o) => `minecraft:${o === 'brick' ? o : `${o}_pottery_sherd`}`) },
  map_id: { put: (s, v, k) => { s.map = { ...s.map, id: whole(k, v, 0) }; }, get: (s) => s.map?.id },
  container: { put: (s, v, k) => { s.contents = inSlots(k, v); }, get: (s) => s.contents?.flatMap((o, slot): Value[] => (o ? [{ slot, item: stackNbt(o) }] : [])) },
  fireworks: {
    put: (s, v, k) => { const r = isMap(v) && cleanRocket({ flight: v.flight_duration ?? 1, stars: (v.explosions === undefined ? [] : list(k, v.explosions)).map((o) => star(k, o)) }); if (!r) throw wrong(k, v); s.rocket = r; },
    get: (s) => s.rocket && { flight_duration: s.rocket.flight, explosions: (s.rocket.stars ?? []).map(starNbt) },
  },
  firework_explosion: { put: (s, v, k) => { s.star = star(k, v); }, get: (s) => s.star && starNbt(s.star) },
  charged_projectiles: {
    put: (s, v, k) => {
      const all = list(k, v).map((o) => stackOf(o));
      if (all.some((o) => !o)) throw wrong(k, v);
      const one = all[0]?.item, tip = one && getItem(one)?.tip;
      if (!one) delete s.loaded; else if (tip) s.loaded = `arrow:${tip}`; else if (one.endsWith(':arrow')) s.loaded = 'arrow'; else if (one.endsWith(':spectral_arrow')) s.loaded = 'spectral'; else if (one.endsWith(':firework_rocket')) s.loaded = 'rocket'; else throw wrong(k, v);
    },
    get: (s) => s.loaded && [stackNbt({ item: shotOf(s.loaded), count: 1 })],
  },
  writable_book_content: {
    put: (s, v, k) => { s.book = Book.of(list(k, isMap(v) ? v.pages ?? [] : v).slice(0, MAX_PAGES).map((p) => cleanPage(isMap(p) ? p.raw : p))); },
    get: (s) => (s.book && !s.book.signed ? { pages: pagesOf(s).map((p) => plain(p)) } : undefined),
  },
  written_book_content: {
    put: (s, v, k) => {
      if (!isMap(v)) throw wrong(k, v);
      const fill = { selector: (t: string) => t, score: () => '' }, raw = (o: Value | undefined): Value => (isMap(o) && o.raw !== undefined ? o.raw : o ?? '');
      const pages = list(k, v.pages ?? []).slice(0, MAX_PAGES).map((p) => { const r = richOf(raw(p), fill); return r.every((o) => Object.keys(o).length === 1) ? plain(r) : r; });
      s.book = Book.of(pages, { title: cleanTitle(raw(v.title)), author: cleanTitle(v.author), copy: whole(k, v.generation ?? 0, 0, 3) });
    },
    get: (s) => s.book?.signed && { title: s.book.signed.title, author: s.book.signed.author, generation: s.book.signed.copy, pages: pagesOf(s).map((p) => plain(p)) },
  },
  bundle_contents: { put: (s, v, k) => { s.bundle = list(k, v).map((o) => { const t = stackOf(o); if (!t) throw wrong(k, v); return t; }); }, get: (s) => s.bundle?.map(stackNbt) },
  debug_stick_state: {
    put: (s, v, k) => { if (!isMap(v)) throw wrong(k, v); s.stick = Object.fromEntries(Object.entries(v).map(([b, p]) => [bare(b), String(p)])); },
    get: (s) => s.stick && Object.fromEntries(Object.entries(s.stick).map(([b, p]) => [`minecraft:${b}`, p])),
  },
  'painting/variant': { put: (s, v, k) => { const p = bare(String(v)); if (!isPainting(p)) throw wrong(k, v); s.art = p; }, get: (s) => s.art && `minecraft:${s.art}` },
};
const shotOf = (l: Loaded): string => { const t = loadedTip(l); return t ? `blockbound:${t}_arrow` : /rocket/i.test(l) ? 'blockbound:firework_rocket' : /spectral/i.test(l) ? 'blockbound:spectral_arrow' : 'blockbound:arrow'; };
export const COMPONENTS: readonly string[] = Object.keys(PARTS).filter((k) => k !== 'item_name');
export const isComponent = (k: string): boolean => Object.hasOwn(PARTS, k);
export const burstNames: readonly string[] = BURSTS;

/** What is said of a stack beside what it is, by Java's names. */
export function componentsOf(s: ItemStack): Nbt {
  const out: Nbt = {};
  for (const [k, p] of Object.entries(PARTS)) { const v = p.get?.(s); if (v !== undefined) out[`minecraft:${k}`] = v; }
  return out;
}
/** What Java calls an item: potions and tipped arrows of all kinds go by one name there. */
export const javaItem = (item: string): string => { const d = getItem(item); return d?.potion ? (d.lingers ? 'lingering_potion' : d.splash ? 'splash_potion' : 'potion') : d?.tip ? 'tipped_arrow' : bare(item); };

/** An item by name, with what is said of it: those the game keeps as items of their own are found by it. */
export function makeItem(name: string, parts: [string, Value][]): ItemStack {
  const form = POTION_FORMS[name], tipped = name === 'tipped_arrow';
  if (form || tipped) {
    const p = parts.find(([k]) => k === 'potion_contents')?.[1], id = bare(String(p && typeof p === 'object' && !Array.isArray(p) ? p.potion ?? 'water' : p ?? 'water'));
    if (!POTION_IDS.includes(id as PotionId)) throw new CommandError(`Can't find element '${id}' of type 'potion'`);
    name = tipped ? (getItem(`blockbound:${id}_arrow`) ? `${id}_arrow` : 'arrow') : bare(potionItem(id as PotionId, form));
    parts = parts.filter(([k]) => k !== 'potion_contents');
  }
  if (!getItem(`blockbound:${name}`)) throw new CommandError(`Unknown item '${name}'`);
  const stack: ItemStack = { item: `blockbound:${name}`, count: 1 };
  for (const [k, v] of parts) { const p = PARTS[k]; if (!p) throw new CommandError(`Unknown item component '${k}'`); p.put(stack, v, k); }
  return sanitize(stack);
}

/** `{id:"minecraft:stone",count:3}` */
export function stackOf(v: Value | undefined): ItemStack | null {
  if (!isMap(v) || typeof v.id !== 'string') return null;
  const s = makeItem(bare(v.id), isMap(v.components) ? Object.entries(v.components).map(([k, w]) => [bare(k), w] as [string, Value]) : []);
  return sanitize({ ...s, count: Math.max(1, Math.min(99, Math.floor(Number(v.count ?? v.Count ?? 1)) || 1)) });
}
export function stackNbt(s: ItemStack): Nbt { const c = componentsOf(s); return { id: `minecraft:${javaItem(s.item)}`, count: s.count, ...(Object.keys(c).length ? { components: c } : {}) }; }
/** `[{Slot:0,id:..},..]` into so many slots. */
export function slotsOf(v: Value, size: number): (ItemStack | null)[] {
  const out: (ItemStack | null)[] = Array.from({ length: size }, () => null);
  if (!Array.isArray(v)) throw new CommandError('Items takes a list');
  v.forEach((o, i) => { const at = isMap(o) && typeof o.Slot === 'number' ? o.Slot : i, s = stackOf(o); if (!s || at < 0 || at >= size) throw new CommandError(`Invalid item in slot ${at}`); out[at] = s; });
  return out;
}
