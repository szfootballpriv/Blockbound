import { CommandError, Reader, bare, written } from '../../commands/reader';
import { readValue, richOf, type Fill, type Rich, type Value } from '../../commands/rich';
import type { Arg, Hint, Proposal, Proposals } from '../../commands/tree';
import type { SoundName } from '../../audio/names';
import { GAME_RULES, RULE_NAMES, ruleCalled, type RuleName } from '../../game/gamerules';
import type { GameMode } from '../../game/protocol';
import { ENCHANTMENTS, cleanEnchants, type EnchantId, type Enchants } from '../../inventory/enchantments';
import { cleanName, sanitize, type ItemStack } from '../../inventory/Inventory';
import { ITEMS, TAGS, getItem, type EffectId } from '../../inventory/items';
import { POTION_IDS, potionItem, type PotionForm, type PotionId } from '../../inventory/potions';
import { raycast } from '../../interaction/raycast';
import { BODY_TYPES, type MobType } from '../../mobs/defs';
import { EFFECT_IDS } from '../../mobs/effects';
import { BIOMES } from '../../world/biomes';
import { BLOCKS } from '../../world/blocks';
import { MAX_Y } from '../../world/constants';
import { blockLook, blockNames, blockWith, defaultBlock, propertiesOf } from '../../world/props';
import { SPAWNED_THINGS, type Being } from './beings';
import { find, proposeSelector, readSelector, readSpan, some, type Selector, type Span } from './selectors';
import { javaPitch, javaYaw, type Source } from './source';

export type A<T> = Arg<T, Source>;
const RAD = Math.PI / 180;

// --- Plain values -------------------------------------------------------------
export const int = (min?: number, max?: number, like: string[] = []): A<number> => ({ read: (r) => r.int(min, max), suggest: () => like });
export const float = (min?: number, max?: number, like: string[] = []): A<number> => ({ read: (r) => r.float(min, max), suggest: () => like });
export const bool: A<boolean> = { read: (r) => r.bool(), suggest: () => ['true', 'false'] };
export const word = (like?: (h: Hint<Source>) => Iterable<Proposal>): A<string> => ({ read: (r) => { const s = r.unquoted(); if (!s) throw r.error('Expected string'); return s; }, suggest: like });
export const text = (like?: (h: Hint<Source>) => Iterable<Proposal>): A<string> => ({ read: (r) => { const s = r.rest; if (!s) throw r.error('Expected string'); r.at = r.text.length; return s; }, suggest: like });
export const span = (whole: boolean): A<Span> => ({ read: (r) => readSpan(r, whole) });
/** One of a few words. */
export function one<T extends string>(all: readonly T[] | (() => readonly T[]), wrong: (s: string) => string): A<T> {
  const list = () => (typeof all === 'function' ? all() : all);
  return { read: (r) => { const at = r.at, s = bare(r.take(/[0-9A-Za-z_\-.:/+*]/)); if (!(list() as readonly string[]).includes(s)) { r.at = at; throw r.error(wrong(s)); } return s as T; }, suggest: list };
}
export const GAME_MODES: readonly GameMode[] = ['survival', 'creative', 'adventure', 'spectator'];
export const gamemode = one(GAME_MODES, (s) => `Unknown game mode: ${s}`);
export const effect = one<EffectId | 'instant_health' | 'instant_damage'>([...EFFECT_IDS, 'instant_health', 'instant_damage'], (s) => `Can't find element '${s}' of type 'mob_effect'`);
export const enchant = one<EnchantId>(ENCHANTMENTS.map((e) => e.id), (s) => `Can't find element '${s}' of type 'enchantment'`);
export const dimension: A<string> = one(['overworld', 'the_nether', 'the_end'], (s) => `Unknown dimension '${s}'`);
export const biome = one(BIOMES.map((b) => bare(b.name)), (s) => `Can't find element '${s}' of type 'worldgen/biome'`);
export const mobType = one<MobType | (typeof SPAWNED_THINGS)[number]>([...BODY_TYPES, ...SPAWNED_THINGS], (s) => `Can't find element '${s}' of type 'entity_type'`);
export const gamerule: A<RuleName> = { read: (r) => { const at = r.at, s = bare(r.take(/[0-9A-Za-z_:]/)), n = ruleCalled(s); if (!n) { r.at = at; throw r.error(`Unknown game rule '${s}'`); } return n; }, suggest: () => RULE_NAMES.map((n) => [n, GAME_RULES[n].tell] as [string, string]) };
export const COLOURS = ['black', 'dark_blue', 'dark_green', 'dark_aqua', 'dark_red', 'dark_purple', 'gold', 'gray', 'dark_gray', 'blue', 'green', 'aqua', 'red', 'light_purple', 'yellow', 'white'] as const;
export const sound: A<SoundName> = { read: (r) => r.id() as SoundName, suggest: (h) => h.source.commands.sounds() };
/** Ticks: `10`, `10s`, `1d`. */
export const time = (min = 0): A<number> => ({
  read: (r) => {
    const at = r.at, n = r.float(), u = r.unquoted(), k = ({ '': 1, t: 1, s: 20, d: 24000 } as Record<string, number>)[u];
    if (k === undefined) { r.at = at; throw r.error('Invalid unit'); }
    const v = Math.round(n * k);
    if (v < min) { r.at = at; throw r.error(`The tick count must not be less than ${min}, found ${v}`); }
    return v;
  },
  suggest: (h) => (/^\d+$/.test(h.rest) ? { at: h.rest.length, list: ['d', 's', 't'] } : []),
});
export const swizzle: A<string> = { read: (r) => { const at = r.at, s = r.unquoted(); if (!/^[xyz]{1,3}$/.test(s) || new Set(s).size !== s.length) { r.at = at; throw r.error('Invalid swizzle, expected combination of \'x\', \'y\' and \'z\''); } return s; }, suggest: () => ['x', 'xyz', 'xz', 'y', 'z'] };
export const anchor = one(['eyes', 'feet'] as const, (s) => `Invalid entity anchor position ${s}`);

// --- Whom ---------------------------------------------------------------------
export interface Who { /** At least one, or it does not work. */ all(s: Source): Being[]; one(s: Source): Being; /** None is fine too. */ any(s: Source): Being[]; sel: Selector }
export function entities(o: { single?: boolean; players?: boolean } = {}): A<Who> {
  return {
    read: (r, source) => {
      const at = r.at, sel = readSelector(r, source), many = sel.limit > 1;
      if (o.single && many) { r.at = at; throw r.error(o.players ? 'Only one player is allowed, but the provided selector allows more than one' : 'Only one entity is allowed, but the provided selector allows more than one'); }
      if (o.players && !sel.players && !sel.self) { r.at = at; throw r.error('Only players may be affected by this command, but the provided selector includes entities'); }
      return {
        sel,
        all: (s) => some(sel, s, !!o.players),
        one: (s) => { const l = some(sel, s, !!o.players); if (l.length > 1) throw new CommandError(o.players ? 'Only one player is allowed, but the provided selector allows more than one' : 'Only one entity is allowed, but the provided selector allows more than one'); return l[0]; },
        any: (s) => find(sel, s).filter((b) => !o.players || b.player),
      };
    },
    suggest: (h) => proposeSelector(h, !!o.players),
  };
}
/** Names of players who need not be here. */
export const profile = (names: (s: Source) => Iterable<string>): A<Who | string> => ({
  read: (r, source) => { if (r.peek() === '@') return entities({ players: true }).read(r, source); const at = r.at, s = r.string(); if (!s) { r.at = at; throw r.error('Expected player name'); } return s; },
  suggest: (h) => (h.rest[0] === '@' ? proposeSelector(h, true) : { at: 0, list: [...names(h.source)].map(written) }),
});
/** Names that have scores: those a selector finds, any word, or `*` for all there are. */
export interface Holders { all(s: Source, wild?: () => string[]): { key: string; rich: Rich }[] }
export const holders = (many: boolean): A<Holders> => ({
  read: (r, source) => {
    if (r.peek() === '@') {
      const at = r.at, sel = readSelector(r, source);
      if (!many && sel.limit > 1) { r.at = at; throw r.error('Only one entity is allowed, but the provided selector allows more than one'); }
      return { all: (s) => some(sel, s, false).map((b) => ({ key: b.key, rich: b.rich })) };
    }
    const w = r.word();
    if (!w) throw r.error('Expected score holder');
    if (w === '*') return { all: (_, wild) => { const l = wild?.() ?? []; if (!l.length) throw new CommandError('No relevant score holders could be found'); return l.map((key) => ({ key, rich: [{ s: key }] })); } };
    return { all: (s) => [{ key: [...s.commands.everyone()].find((p) => p.name.toLowerCase() === w.toLowerCase())?.name ?? w, rich: [{ s: w }] }] };
  },
  suggest: (h) => proposeSelector(h, false, h.source.commands.scores.names()),
});
export const objective: A<string> = { read: (r) => { const s = r.unquoted(); if (!s) throw r.error('Expected objective'); return s; }, suggest: (h) => h.source.commands.scores.list().map((o) => o.name) };

// --- Where --------------------------------------------------------------------
interface Along { v: number; from: 'world' | 'here' | 'look' }
export interface Place { at(s: Source): { x: number; y: number; z: number }; /** Which of them are `~`. */ near: [boolean, boolean, boolean] }
function along(r: Reader, whole: boolean, middle: boolean): Along {
  const c = r.peek();
  if (r.done || c === ' ') throw r.error(whole ? 'Expected a block position' : 'Expected a coordinate');
  if (c === '^' || c === '~') { r.skip(); return { from: c === '^' ? 'look' : 'here', v: r.done || r.peek() === ' ' ? 0 : r.float() }; }
  const at = r.at, v = whole ? r.int() : r.float();
  return { from: 'world', v: middle && !r.text.slice(at, r.at).includes('.') ? v + 0.5 : v };
}
function three(r: Reader, whole: boolean, middle: boolean): Place {
  const from = r.at, a: Along[] = [];
  for (let i = 0; i < 3; i++) {
    if (i) { if (r.peek() !== ' ' || !r.can(2)) { r.at = from; throw r.error('Incomplete (expected 3 coordinates)', r.text.length); } r.skip(); }
    const at = r.at, one = along(r, whole, middle && i !== 1);
    if (a.length && (one.from === 'look') !== (a[0].from === 'look')) { r.at = at; throw r.error('Cannot mix world & local coordinates (everything must either use ^ or not)'); }
    a.push(one);
  }
  return {
    near: [a[0].from !== 'world', a[1].from !== 'world', a[2].from !== 'world'],
    at: (s) => {
      if (a[0].from !== 'look') { const of = (i: number, base: number) => (a[i].from === 'here' ? base + a[i].v : a[i].v); return { x: of(0, s.x), y: of(1, s.y), z: of(2, s.z) }; }
      const eye = s.eyes ? s.being?.eyes ?? 0 : 0;
      return local(s, a[0].v, a[1].v, a[2].v, eye);
    },
  };
}
/** So far left, up and forward of the way it looks (vanilla LocalCoordinates). */
export function local(s: Source, left: number, up: number, ahead: number, eye = 0): { x: number; y: number; z: number } {
  const yaw = (javaYaw(s.yaw) + 90) * RAD, pitch = -javaPitch(s.pitch) * RAD, over = (-javaPitch(s.pitch) + 90) * RAD, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = [cy * Math.cos(pitch), Math.sin(pitch), sy * Math.cos(pitch)], u = [cy * Math.cos(over), Math.sin(over), sy * Math.cos(over)];
  const l = [-(f[1] * u[2] - f[2] * u[1]), -(f[2] * u[0] - f[0] * u[2]), -(f[0] * u[1] - f[1] * u[0])], on = (i: number) => f[i] * ahead + u[i] * up + l[i] * left;
  return { x: s.x + on(0), y: s.y + eye + on(1), z: s.z + on(2) };
}
/** The block the player looks at, to be offered as coordinates. */
function looked(s: Source): { x: number; y: number; z: number; hx: number; hy: number; hz: number } | null {
  const p = s.being?.player;
  if (!p) return null;
  const cp = Math.cos(p.pitch), d = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp], y = p.y + s.being!.eyes, h = raycast(s.server.world, p.x, y, p.z, d[0], d[1], d[2], 20);
  return h && { x: h.x, y: h.y, z: h.z, hx: p.x + d[0] * h.distance, hy: y + d[1] * h.distance, hz: p.z + d[2] * h.distance };
}
function proposePlace(h: Hint<Source>, whole: boolean, n: 2 | 3 = 3): Proposals {
  const said = h.rest.split(' '), i = Math.min(said.length, n) - 1, at = h.rest.length - said[said.length - 1].length;
  if (said.length > n) return { at: 0, list: [] };
  if (said[0][0] === '^' && n === 3) return { at, list: said[i] ? [] : ['^'] };
  const b = looked(h.source), all = b && (whole ? [b.x, b.y, b.z].map(String) : [b.hx, b.hy, b.hz].map((v) => v.toFixed(2))), use = all && (n === 2 ? [all[0], all[2]] : all);
  const list: Proposal[] = said[i] ? (use && use[i].startsWith(said[i]) ? [use.slice(i).join(' ')] : []) : [...(use ? [use.slice(i).join(' ')] : []), Array(n - i).fill('~').join(' '), ...(i === 0 && n === 3 ? ['^ ^ ^'] : [])];
  return { at, list };
}
export const vec3 = (middle = true): A<Place> => ({ read: (r) => three(r, false, middle), suggest: (h) => proposePlace(h, false) });
export const vec2: A<Place> = {
  read: (r) => {
    const at = r.at, x = along(r, false, true);
    if (r.peek() !== ' ') { r.at = at; throw r.error('Incomplete (expected 2 coordinates)', r.text.length); }
    r.skip();
    const z = along(r, false, true);
    return { near: [x.from !== 'world', true, z.from !== 'world'], at: (s) => ({ x: x.from === 'world' ? x.v : s.x + x.v, y: s.y, z: z.from === 'world' ? z.v : s.z + z.v }) };
  }, suggest: (h) => proposePlace(h, false, 2),
};
export interface Cell { x: number; y: number; z: number }
export interface CellAt { /** The cell, which has to be there. */ at(s: Source): Cell; /** Anywhere it can be written of. */ loose(s: Source): Cell }
export const blockPos: A<CellAt> = {
  read: (r) => {
    const p = three(r, true, false), cell = (s: Source) => { const v = p.at(s); return { x: Math.floor(v.x), y: Math.floor(v.y), z: Math.floor(v.z) }; };
    return {
      loose: cell,
      at: (s) => {
        const c = cell(s);
        if (Math.abs(c.x) > 3e7 || Math.abs(c.z) > 3e7) throw new CommandError('That position is out of this world!');
        if (!s.server.world.isLoadedAt(c.x, c.z)) throw new CommandError('That position is not loaded');
        if (c.y < s.server.world.minY || c.y >= MAX_Y) throw new CommandError('That position is out of this world!');
        return c;
      },
    };
  },
  suggest: (h) => proposePlace(h, true),
};
/** Yaw and pitch in Java's degrees. */
export interface Turn { at(s: Source): { yaw: number; pitch: number } }
const degree = (r: Reader): { v: number; near: boolean } => { if (r.peek() === '~') { r.skip(); return { near: true, v: r.done || r.peek() === ' ' ? 0 : r.float() }; } if (r.peek() === '^' || r.done) throw r.error('Expected an angle'); return { near: false, v: r.float() }; };
export const rotation: A<Turn> = {
  read: (r) => { const at = r.at, yaw = degree(r); if (r.peek() !== ' ') { r.at = at; throw r.error('Incomplete (expected 2 coordinates)', r.text.length); } r.skip(); const pitch = degree(r); return { at: (s) => ({ yaw: yaw.v + (yaw.near ? javaYaw(s.yaw) : 0), pitch: pitch.v + (pitch.near ? javaPitch(s.pitch) : 0) }) }; },
  suggest: (h) => (h.rest === '' ? ['~ ~'] : []),
};
export const angle: A<Turn> = { read: (r) => { const yaw = degree(r); return { at: (s) => ({ yaw: yaw.v + (yaw.near ? javaYaw(s.yaw) : 0), pitch: 0 }) }; }, suggest: (h) => (h.rest === '' ? ['~'] : []) };

// --- Blocks ---------------------------------------------------------------------
/** A block to put somewhere, and what it is to hold. */
export interface BlockIs { id: number; data?: { [k: string]: Value } }
/** Blocks to look for. */
export interface BlockTest { fits(id: number): boolean; data?: { [k: string]: Value }; title: string }
const named = (...ids: RegExp[]) => { const set = new Set(BLOCKS.filter((b) => ids.some((re) => re.test(blockLook(b.id).name))).map((b) => b.id)); return (id: number) => set.has(id); };
const BLOCK_TAGS: Record<string, (id: number) => boolean> = {
  planks: named(/_planks$/), logs: named(/_(log|wood|stem|hyphae)$/), leaves: named(/_leaves$/), wool: named(/_wool$/), wool_carpets: named(/_carpet$/), slabs: named(/_slab$/), stairs: named(/_stairs$/), walls: named(/_wall$/),
  fences: named(/_fence$/), fence_gates: named(/_fence_gate$/), doors: named(/_door$/), trapdoors: named(/_trapdoor$/), buttons: named(/_button$/), pressure_plates: named(/_pressure_plate$/), beds: named(/_bed$/), signs: named(/_sign$/),
  banners: named(/_banner$/), rails: named(/^(\w+_)?rail$/), sand: named(/^(red_)?sand$/), dirt: named(/^(dirt|grass_block|podzol|coarse_dirt|mycelium|rooted_dirt)$/), saplings: named(/_sapling$/), crops: named(/^(wheat|carrots|potatoes|beetroots|\w+_stem)$/),
  flowers: named(/^(dandelion|poppy|blue_orchid|allium|azure_bluet|\w+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|lilac|rose_bush|peony)$/), fire: named(/^(soul_)?fire$/), campfires: named(/campfire$/), cauldrons: named(/cauldron$/), anvil: named(/anvil$/),
  coal_ores: named(/coal_ore$/), iron_ores: named(/iron_ore$/), copper_ores: named(/copper_ore$/), gold_ores: named(/gold_ore$/), redstone_ores: named(/redstone_ore$/), lapis_ores: named(/lapis_ore$/), diamond_ores: named(/diamond_ore$/), emerald_ores: named(/emerald_ore$/),
  ice: named(/ice$/), base_stone_overworld: named(/^(stone|granite|diorite|andesite|tuff|deepslate)$/), terracotta: named(/terracotta$/), air: (id) => id === 0,
};
const names = [...blockNames()].sort();
function readProps(r: Reader, name: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (r.peek() !== '[') return out;
  r.skip(); r.spaces();
  const may = name ? propertiesOf(name) : null;
  while (!r.done && r.peek() !== ']') {
    r.spaces();
    const at = r.at, k = r.string();
    if (may && !may.has(k)) { r.at = at; throw r.error(`Block ${name} does not have property '${k}'`); }
    if (Object.hasOwn(out, k)) { r.at = at; throw r.error(`Property '${k}' can only be set once for block ${name}`); }
    r.spaces();
    if (r.peek() !== '=') throw r.error(`Expected value for property '${k}' on block ${name}`);
    r.skip(); r.spaces();
    const vat = r.at, v = r.string();
    if (may && !may.get(k)!.includes(v)) { r.at = vat; throw r.error(`Block ${name} does not accept '${v}' for ${k} property`); }
    out[k] = v;
    r.spaces();
    if (r.peek() === ',') { r.skip(); continue; }
    if (r.peek() !== ']') throw r.error('Expected closing ] for block state properties');
  }
  r.expect(']', 'Expected closing ] for block state properties');
  return out;
}
/** `{Command:"..."}` right behind. */
function data(r: Reader): { [k: string]: Value } | undefined { return r.peek() === '{' ? readValue(r) as { [k: string]: Value } : undefined; }
function proposeBlock(h: Hint<Source>, tags: boolean): Proposals {
  const m = h.rest.match(/^([^[{]*)\[([^\]]*)$/);
  if (!m) return { at: 0, list: tags ? [...names, ...Object.keys(BLOCK_TAGS).map((t) => `#${t}`)] : names };
  const props = propertiesOf(bare(m[1])), part = m[2].slice(m[2].lastIndexOf(',') + 1), eq = part.indexOf('='), at = h.rest.length - part.length;
  if (eq < 0) { const had = new Set([...m[2].matchAll(/(\w+)=/g)].map((v) => v[1])); return { at, list: [...props.keys()].filter((k) => !had.has(k)).map((k) => `${k}=`) }; }
  const all = props.get(part.slice(0, eq)) ?? [], v = part.slice(eq + 1);
  return all.includes(v) ? { at: h.rest.length, list: [',', ']'], all: true } : { at: at + eq + 1, list: all };
}
export const block: A<BlockIs> = {
  read: (r) => {
    const at = r.at;
    if (r.peek() === '#') throw r.error("Tags aren't allowed here, only actual blocks");
    const name = r.id('Expected a block'), usual = defaultBlock(name);
    if (usual === undefined) { r.at = at; throw r.error(`Unknown block type '${name}'`); }
    const props = readProps(r, name), id = blockWith(name, props);
    if (id === undefined) { r.at = at; throw r.error(`There is no ${name} like that`); }
    const d = data(r);
    return { id, ...(d ? { data: d } : {}) };
  },
  suggest: (h) => proposeBlock(h, false),
};
export const blockTest: A<BlockTest> = {
  read: (r) => {
    const at = r.at;
    if (r.peek() === '#') {
      r.skip();
      const tag = r.id(), f = BLOCK_TAGS[tag];
      if (!f) { r.at = at; throw r.error(`Unknown block tag '${tag}'`); }
      const props = Object.entries(readProps(r, null)), d = data(r);
      return { title: `#${tag}`, fits: (id) => f(id) && props.every(([k, v]) => blockLook(id).props[k] === v), ...(d ? { data: d } : {}) };
    }
    const name = r.id('Expected a block');
    if (defaultBlock(name) === undefined) { r.at = at; throw r.error(`Unknown block type '${name}'`); }
    const props = Object.entries(readProps(r, name)), d = data(r);
    return { title: name, fits: (id) => { const l = blockLook(id); return l.name === name && props.every(([k, v]) => l.props[k] === v); }, ...(d ? { data: d } : {}) };
  },
  suggest: (h) => proposeBlock(h, true),
};

// --- Items ----------------------------------------------------------------------
const itemNames = [...ITEMS.keys()].map(bare).sort();
const POTION_FORMS: Record<string, PotionForm> = { potion: 'drink', splash_potion: 'splash', lingering_potion: 'lingering' };
const COMPONENTS = ['custom_name', 'damage', 'enchantments', 'potion_contents', 'repair_cost', 'stored_enchantments'] as const;
export interface ItemIs { stack: ItemStack }
export interface ItemTest { fits(s: ItemStack): boolean; title: string }
const enchants = (v: Value): Enchants => {
  const m = v as { [k: string]: Value }, levels = m && typeof m === 'object' && !Array.isArray(m) ? (m.levels ?? m) as { [k: string]: Value } : {};
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(levels)) { const id = bare(k); if (!ENCHANTMENTS.some((e) => e.id === id)) throw new CommandError(`Can't find element '${id}' of type 'enchantment'`); if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 255) throw new CommandError('Enchantment levels go from 1 to 255'); out[id] = n as number; }
  return out as Enchants;
};
/** What a component says, put on a stack; which are not of this game is said, not passed over. */
function component(stack: ItemStack, key: string, v: Value): void {
  switch (key) {
    case 'damage': if (!Number.isInteger(v) || (v as number) < 0) throw new CommandError(`Malformed 'damage' component: '${String(v)}'`); if (v) stack.damage = v as number; break;
    case 'repair_cost': if (Number.isInteger(v) && (v as number) > 0) stack.prior = v as number; break;
    case 'enchantments': case 'stored_enchantments': { const e = cleanEnchants(enchants(v)); if (e) stack.ench = { ...stack.ench, ...e }; break; }
    case 'custom_name': case 'item_name': { const n = cleanName(plainText(v)); if (n) stack.name = n; break; }
    default: throw new CommandError(`Unknown item component '${key}'`);
  }
}
/** A name as text, a component, or one written as JSON in quotes. */
export function plainText(v: Value, fill: Fill = { selector: (s) => s, score: () => '' }): string {
  if (typeof v === 'string' && /^\s*[{["]/.test(v)) { try { v = readValue(new Reader(v)); } catch { /* it is only text */ } }
  try { return richOf(v, fill).map((r) => r.s).join(''); } catch (e) { throw new CommandError((e as Error).message); }
}
/** An item by name, with what is said of it: those the game keeps as items of their own are found by it. */
export function makeItem(name: string, parts: [string, Value][]): ItemStack {
  const form = POTION_FORMS[name];
  if (form) {
    const p = parts.find(([k]) => k === 'potion_contents')?.[1], id = bare(String(p && typeof p === 'object' && !Array.isArray(p) ? p.potion ?? 'water' : p ?? 'water'));
    if (!POTION_IDS.includes(id as PotionId)) throw new CommandError(`Can't find element '${id}' of type 'potion'`);
    name = bare(potionItem(id as PotionId, form));
    parts = parts.filter(([k]) => k !== 'potion_contents');
  }
  if (!getItem(`blockbound:${name}`)) throw new CommandError(`Unknown item '${name}'`);
  const stack: ItemStack = { item: `blockbound:${name}`, count: 1 };
  for (const [k, v] of parts) component(stack, k, v);
  return sanitize(stack);
}
function readParts(r: Reader): [string, Value][] {
  const out: [string, Value][] = [];
  if (r.peek() !== '[') return out;
  r.skip(); r.spaces();
  while (!r.done && r.peek() !== ']') {
    r.spaces();
    const at = r.at, k = r.id('Expected item component');
    if (!(COMPONENTS as readonly string[]).includes(k) && k !== 'item_name') { r.at = at; throw r.error(`Unknown item component '${k}'`); }
    r.spaces();
    if (r.peek() !== '=') { r.at = at; throw r.error(`Expected value for component '${k}'`); }
    r.skip();
    out.push([k, readValue(r)]);
    r.spaces();
    if (r.peek() === ',') { r.skip(); continue; }
    if (r.peek() !== ']') throw r.error('Expected closing ] for item components');
  }
  r.expect(']', 'Expected closing ] for item components');
  return out;
}
function proposeItem(h: Hint<Source>, tags: boolean): Proposals {
  const m = h.rest.match(/^([^[]*)\[(.*)$/);
  if (!m) return { at: 0, list: tags ? ['*', ...Object.keys(POTION_FORMS), ...itemNames, ...Object.keys(TAGS).map((t) => `#${t}`)] : [...Object.keys(POTION_FORMS), ...itemNames] };
  const part = m[2].slice(m[2].lastIndexOf(',') + 1), eq = part.indexOf('='), at = h.rest.length - part.length;
  if (/[{["']/.test(m[2].replace(/\{[^{}]*\}|"[^"]*"/g, ''))) return { at: 0, list: [] };
  if (eq < 0) return { at, list: COMPONENTS.filter((c) => c !== 'potion_contents' || Object.hasOwn(POTION_FORMS, bare(m[1]))).map((c) => `${c}=`) };
  const key = part.slice(0, eq), from = at + eq + 1;
  return key === 'potion_contents' ? { at: from, list: POTION_IDS } : key.endsWith('enchantments') ? { at: from, list: ENCHANTMENTS.map((e) => `{${e.id}:${e.max}}`) } : key === 'custom_name' && part.slice(eq + 1) === '' ? { at: from, list: ['"'] } : { at: 0, list: [] };
}
/** Read something and say where it went wrong, if it does further in. */
function at<T>(r: Reader, from: number, f: () => T): T { try { return f(); } catch (e) { if (e instanceof CommandError && e.input === undefined) { r.at = from; throw r.error(e.message); } throw e; } }
export const item: A<ItemIs> = {
  read: (r) => { const from = r.at, name = r.id('Expected an item'); if (!Object.hasOwn(POTION_FORMS, name) && !getItem(`blockbound:${name}`)) { r.at = from; throw r.error(`Unknown item '${name}'`); } const parts = readParts(r); return { stack: at(r, from, () => makeItem(name, parts)) }; },
  suggest: (h) => proposeItem(h, false),
};
export const itemTest: A<ItemTest> = {
  read: (r) => {
    const from = r.at;
    if (r.peek() === '*') { r.skip(); return { title: '*', fits: () => true }; }
    if (r.peek() === '#') { r.skip(); const tag = r.id(), all = TAGS[tag]; if (!all) { r.at = from; throw r.error(`Unknown item tag '${tag}'`); } return { title: `#${tag}`, fits: (s) => all.includes(s.item) }; }
    const name = r.id('Expected an item');
    if (!Object.hasOwn(POTION_FORMS, name) && !getItem(`blockbound:${name}`)) { r.at = from; throw r.error(`Unknown item '${name}'`); }
    const parts = readParts(r), form = POTION_FORMS[name];
    if (form && !parts.some(([k]) => k === 'potion_contents')) { const all = new Set(POTION_IDS.map((p) => potionItem(p, form))); return { title: name, fits: (s) => all.has(s.item) }; }
    const like = at(r, from, () => makeItem(name, parts));
    return { title: name, fits: (s) => s.item === like.item && (like.name === undefined || s.name === like.name) && (like.damage === undefined || s.damage === like.damage) && Object.entries(like.ench ?? {}).every(([k, v]) => (s.ench as Record<string, number> | undefined)?.[k] === v) };
  },
  suggest: (h) => proposeItem(h, true),
};

// --- Words ------------------------------------------------------------------------
/** Everything to the end, with those a selector in it finds by name (vanilla MessageArgument). */
export const message: A<(s: Source) => Rich> = {
  read: (r, source) => {
    const text = r.rest, parts: (string | Selector)[] = [];
    if (!text) throw r.error('Expected a message');
    let from = r.at;
    if (source.level >= 2) while (!r.done) {
      if (r.peek() !== '@' || !/[parsen]/.test(r.peek(1))) { r.skip(); continue; }
      const start = r.at;
      try { const sel = readSelector(r, source); if (start > from) parts.push(r.text.slice(from, start)); parts.push(sel); from = r.at; } catch (e) { if (!(e instanceof CommandError)) throw e; if (/Unknown selector|Missing/.test(e.message)) r.at = start + 1; else throw e; }
    }
    r.at = r.text.length;
    if (from < r.text.length) parts.push(r.text.slice(from));
    return (s) => parts.flatMap((p) => (typeof p === 'string' ? [{ s: p }] : listed(find(p, s).map((b) => b.rich))));
  },
};
/** `a, b, c` */
export const listed = (all: Rich[]): Rich => all.flatMap((r, i) => (i ? [{ s: ', ', c: '#AAAAAA' }, ...r] : r));
/** A text component. */
export const component_: A<(s: Source) => Rich> = {
  read: (r) => {
    const from = r.at, v = readValue(r);
    at(r, from, () => { try { richOf(v, { selector: () => '', score: () => '' }); } catch (e) { throw new CommandError(`Invalid chat component: ${(e as Error).message}`); } });
    return (s) => richOf(v, s.commands.fill(s));
  },
  suggest: (h) => (h.rest === '' ? ['"', '{"text":"'] : []),
};
export const compound: A<{ [k: string]: Value }> = { read: (r) => { if (r.peek() !== '{') throw r.error("Expected '{'"); return readValue(r) as { [k: string]: Value }; }, suggest: (h) => (h.rest === '' ? ['{'] : []) };
