import type { Hint, Proposal, Proposals } from '../../commands/tree';
import { CommandError, written, type Reader } from '../../commands/reader';
import { BODY_TYPES } from '../../mobs/defs';
import type { GameMode } from '../../game/protocol';
import { Being, THING_TYPES, beingsOf } from './beings';
import { javaPitch, javaYaw, type Source } from './source';

/** A range of numbers: `5`, `1..5`, `..5` or `5..`. */
export interface Span { min?: number; max?: number }
export const within = (s: Span, v: number): boolean => (s.min === undefined || v >= s.min) && (s.max === undefined || v <= s.max);
export function readSpan(r: Reader, whole: boolean): Span {
  const from = r.at, one = () => (r.peek() === '.' && r.peek(1) === '.' ? undefined : whole ? r.int() : r.float());
  if (!/[0-9.\-]/.test(r.peek())) throw r.error('Expected value or range of values');
  const min = one();
  if (r.peek() === '.' && r.peek(1) === '.') {
    r.skip(2);
    const max = /[0-9.\-]/.test(r.peek()) ? one() : undefined;
    if (min === undefined && max === undefined) { r.at = from; throw r.error('Expected value or range of values'); }
    if (min !== undefined && max !== undefined && min > max) { r.at = from; throw r.error('Min cannot be bigger than max'); }
    return { min, max };
  }
  return { min, max: min };
}

type Sort = 'nearest' | 'furthest' | 'random' | 'arbitrary';
type Test = (b: Being, s: Source) => boolean;
/** Who is meant: found out when the command runs. */
export interface Selector {
  /** Names a player rather than describing whom. */
  plain?: string;
  self: boolean;
  players: boolean;
  limit: number;
  sort: Sort;
  x?: number; y?: number; z?: number;
  dx?: number; dy?: number; dz?: number;
  distance?: Span;
  tests: Test[];
  /** Only the dimension it is asked in. */
  here: boolean;
}

export const ENTITY_TYPES: readonly string[] = [...new Set(['player', ...BODY_TYPES, ...THING_TYPES])];
/** Kinds that go by one name (vanilla entity type tags). */
const TYPE_TAGS: Record<string, (t: string) => boolean> = {
  arrows: (t) => t === 'arrow' || t === 'spectral_arrow',
  impact_projectiles: (t) => TYPE_TAGS.arrows(t) || /^(trident|snowball|egg|ender_pearl|splash_potion|lingering_potion|(small_|dragon_)?fireball|wither_skull|(breeze_)?wind_charge|firework_rocket)$/.test(t),
  skeletons: (t) => /^(skeleton|stray|bogged|parched|wither_skeleton|skeleton_horse)$/.test(t),
  zombies: (t) => /^(zombie|husk|frostbite|drowned|zombie_villager|zombified_piglin|zoglin|zombie_horse|zombie_nautilus|camel_husk)$/.test(t),
  undead: (t) => TYPE_TAGS.skeletons(t) || TYPE_TAGS.zombies(t) || t === 'phantom',
  minecarts: (t) => t.endsWith('minecart'),
  boats: (t) => /_(boat|raft)$/.test(t) || t === 'submarine',
  big_cats: (t) => /^(lion|tiger|leopard|cheetah|jaguar|snow_leopard)$/.test(t),
};
const KINDS = { p: 'Nearest player', a: 'All players', r: 'Random player', s: 'Current entity', e: 'All entities', n: 'Nearest entity' } as const;
const SORTS: readonly Sort[] = ['nearest', 'furthest', 'random', 'arbitrary'];
const MODES: readonly GameMode[] = ['survival', 'creative', 'adventure', 'spectator'] as unknown as GameMode[];
const OPTIONS: Record<string, string> = {
  name: 'Entity name', distance: 'Distance to entity', level: 'Experience level', x: 'x position', y: 'y position', z: 'z position',
  dx: 'Entities between x and x + dx', dy: 'Entities between y and y + dy', dz: 'Entities between z and z + dz', x_rotation: "Entity's x rotation", y_rotation: "Entity's y rotation",
  limit: 'Maximum number of entities to return', sort: 'Sort the entities', gamemode: 'Players with game mode', type: 'Entities of type', tag: 'Entities with tag', scores: 'Entities with scores',
};

const turnWithin = (s: Span, v: number): boolean => {
  const wrap = (d: number) => { const w = ((d % 360) + 360) % 360; return w >= 180 ? w - 360 : w; }, lo = wrap(s.min ?? 0), hi = wrap(s.max ?? 359), a = wrap(v);
  return lo > hi ? a >= lo || a <= hi : a >= lo && a <= hi;
};

export function readSelector(r: Reader, source: Source): Selector {
  const from = r.at;
  if (r.peek() !== '@') {
    const name = r.string();
    if (!name) throw r.error('Invalid name or UUID', from);
    if (name.length > 32) { r.at = from; throw r.error('Invalid name or UUID'); }
    return { plain: name, self: false, players: true, limit: 1, sort: 'arbitrary', tests: [], here: false };
  }
  if (source.level < 2) throw r.error('Selector not allowed');
  r.skip();
  const kind = r.read();
  if (!Object.hasOwn(KINDS, kind)) { r.at = from; throw r.error(kind && kind !== ' ' ? `Unknown selector type '@${kind}'` : 'Missing selector type'); }
  const out: Selector = { self: kind === 's', players: kind === 'p' || kind === 'a' || kind === 'r', limit: 'aes'.includes(kind) ? (kind === 's' ? 1 : Infinity) : 1, sort: kind === 'p' || kind === 'n' ? 'nearest' : kind === 'r' ? 'random' : 'arbitrary', tests: [], here: false };
  if (kind === 'e' || kind === 'n') out.tests.push((b) => b.alive);
  if (r.peek() === '[') { r.skip(); options(r, out, kind); }
  return out;
}

function options(r: Reader, out: Selector, kind: string): void {
  const said = new Set<string>();
  let typed = false;
  r.spaces();
  while (!r.done && r.peek() !== ']') {
    r.spaces();
    const from = r.at, key = r.string();
    if (!Object.hasOwn(OPTIONS, key)) { r.at = from; throw r.error(`Unknown option '${key}'`); }
    const only = (ok: boolean) => { if (!ok) { r.at = from; throw r.error(`Option '${key}' isn't applicable here`); } };
    only(key === 'tag' || key === 'name' || key === 'type' || key === 'gamemode' || !said.has(key));
    said.add(key);
    r.spaces();
    if (r.peek() !== '=') { r.at = from; throw r.error(`Expected value for option '${key}'`); }
    r.skip(); r.spaces();
    const not = () => { if (r.peek() !== '!') return false; r.skip(); r.spaces(); return true; };
    switch (key) {
      case 'name': { const no = not(), n = r.string(); out.tests.push((b) => (b.name === n) !== no); break; }
      case 'distance': { const at = r.at, d = readSpan(r, false); if ((d.min ?? 0) < 0 || (d.max ?? 0) < 0) { r.at = at; throw r.error('Distance cannot be negative'); } out.distance = d; out.here = true; break; }
      case 'level': { const at = r.at, d = readSpan(r, true); if ((d.min ?? 0) < 0 || (d.max ?? 0) < 0) { r.at = at; throw r.error("Level shouldn't be negative"); } out.players = true; out.tests.push((b) => !!b.player && within(d, b.player.stats.xp.level)); break; }
      case 'x': case 'y': case 'z': case 'dx': case 'dy': case 'dz': out[key] = r.float(); out.here = true; break;
      case 'x_rotation': { const d = readSpan(r, false); out.tests.push((b) => turnWithin(d, javaPitch(b.pitch))); break; }
      case 'y_rotation': { const d = readSpan(r, false); out.tests.push((b) => turnWithin(d, javaYaw(b.yaw))); break; }
      case 'limit': { only(kind !== 's'); const at = r.at, n = r.int(); if (n < 1) { r.at = at; throw r.error('Limit must be at least 1'); } out.limit = n; break; }
      case 'sort': { only(kind !== 's'); const at = r.at, w = r.unquoted(); if (!SORTS.includes(w as Sort)) { r.at = at; throw r.error(`Invalid or unknown sort type '${w}'`); } out.sort = w as Sort; break; }
      case 'gamemode': { const no = not(), at = r.at, w = r.unquoted(); if (!MODES.includes(w as GameMode)) { r.at = at; throw r.error(`Invalid or unknown game mode '${w}'`); } out.players = true; out.tests.push((b) => !!b.player && (b.player.gameMode === w) !== no); break; }
      case 'type': {
        only(!'par'.includes(kind));
        const no = not(), at = r.at;
        if (r.peek() === '#') { r.skip(); const tag = r.id(), f = TYPE_TAGS[tag]; if (!f) { r.at = at; throw r.error(`Unknown tag '${tag}'`); } out.tests.push((b) => f(b.type) !== no); break; }
        only(no || !typed);
        const t = r.id();
        if (!ENTITY_TYPES.includes(t)) { r.at = at; throw r.error(`Invalid or unknown entity type '${t}'`); }
        if (!no) { typed = true; if (t === 'player') out.players = true; }
        out.tests.push((b) => (b.type === t) !== no);
        break;
      }
      case 'tag': { const no = not(), t = r.unquoted(); out.tests.push((b) => (t === '' ? b.tags.size === 0 : b.tags.has(t)) !== no); break; }
      case 'scores': {
        r.expect('{'); r.spaces();
        const want: [string, Span][] = [];
        while (!r.done && r.peek() !== '}') { r.spaces(); const o = r.unquoted(); r.spaces(); r.expect('='); r.spaces(); want.push([o, readSpan(r, true)]); r.spaces(); if (r.peek() === ',') r.skip(); }
        r.expect('}');
        out.tests.push((b, s) => want.every(([o, d]) => { const v = s.commands.scores.get(b.key, o); return v !== undefined && within(d, v); }));
        break;
      }
    }
    r.spaces();
    if (r.peek() === ',') { r.skip(); continue; }
    if (!r.done && r.peek() !== ']') throw r.error('Expected end of options');
  }
  if (r.done) throw r.error('Expected end of options');
  r.skip();
}

/** Everyone it means, nearest first or as it says. */
export function find(sel: Selector, s: Source): Being[] {
  if (sel.plain !== undefined) {
    const low = sel.plain.toLowerCase();
    for (const srv of s.commands.servers()) for (const p of srv.players.values()) if (p.name.toLowerCase() === low) return [new Being(srv, p)];
    // (A creature by the mark it is known by in lists.)
    if (sel.plain.startsWith('~')) for (const srv of s.commands.servers()) for (const m of srv.mobs.mobs.values()) if (m.uid === sel.plain) return [new Being(srv, m)];
    return [];
  }
  const x = sel.x ?? s.x, y = sel.y ?? s.y, z = sel.z ?? s.z, far = (b: Being) => (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2;
  const boxed = sel.dx !== undefined || sel.dy !== undefined || sel.dz !== undefined;
  const span = (at: number, d = 0): [number, number] => [Math.min(at, at + d), Math.max(at, at + d) + 1], [x0, x1] = span(x, sel.dx), [y0, y1] = span(y, sel.dy), [z0, z1] = span(z, sel.dz);
  const fits = (b: Being) => (!sel.distance || within(sel.distance, Math.sqrt(far(b))))
    && (!boxed || (b.x + b.width / 2 > x0 && b.x - b.width / 2 < x1 && b.y + b.height > y0 && b.y < y1 && b.z + b.width / 2 > z0 && b.z - b.width / 2 < z1))
    && sel.tests.every((t) => t(b, s));
  if (sel.self) return s.being && !s.being.gone && fits(s.being) && (!sel.players || s.being.player) ? [s.being] : [];
  const out: Being[] = [];
  for (const srv of sel.here ? [s.server] : s.commands.servers()) {
    if (sel.players) { for (const p of srv.players.values()) { const b = new Being(srv, p); if (fits(b)) out.push(b); } } else for (const b of beingsOf(srv)) if (fits(b)) out.push(b);
    if (sel.sort === 'arbitrary' && out.length >= sel.limit) break;
  }
  if (sel.sort === 'random') for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(s.server.rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  else if (sel.sort !== 'arbitrary') { const k = sel.sort === 'nearest' ? 1 : -1; out.sort((a, b) => k * (far(a) - far(b))); }
  return out.length > sel.limit ? out.slice(0, sel.limit) : out;
}
/** Those it means, at least one. */
export function some(sel: Selector, s: Source, players: boolean): Being[] {
  const all = find(sel, s).filter((b) => !players || b.player);
  if (!all.length) throw new CommandError(players ? 'No player was found' : 'No entity was found');
  return all;
}

/** What may follow in a selector that is being written. */
export function proposeSelector(h: Hint<Source>, players: boolean, more: Iterable<Proposal> = []): Proposals {
  const { rest, source } = h, names = [...source.commands.servers()].flatMap((s) => [...s.players.values()].map((p) => written(p.name))), open = rest.indexOf('[');
  if (rest[0] !== '@' || source.level < 2) return { at: 0, list: [...names, ...more, ...(source.level >= 2 && rest === '' ? kinds(players) : [])] };
  if (open < 0) return rest.length === 2 && Object.hasOwn(KINDS, rest[1]) ? { at: 2, list: ['['] } : { at: 0, list: kinds(players) };
  // The last option there is: what is behind its last comma, outside of any braces.
  let at = open + 1, deep = 0, quote = '';
  for (let i = open + 1; i < rest.length; i++) {
    const c = rest[i];
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c; else if (c === '{') deep++; else if (c === '}') deep--; else if (c === ',' && !deep) at = i + 1; else if (c === ']' && !deep) return { at: 0, list: [] };
  }
  const part = rest.slice(at), eq = part.indexOf('=');
  if (eq < 0) {
    const had = new Set([...rest.slice(open + 1, at).matchAll(/([a-z_]+)=/g)].map((m) => m[1]));
    return { at, list: [...Object.entries(OPTIONS).filter(([k]) => !had.has(k) || k === 'tag' || k === 'type').map(([k, tip]) => [`${k}=`, tip] as [string, string]), ...(part === '' && at === open + 1 ? [']'] : [])] };
  }
  const key = part.slice(0, eq).trim(), value = part.slice(eq + 1), no = value[0] === '!' ? 1 : 0, vat = at + eq + 1 + no;
  const list: string[] = key === 'type' ? [...ENTITY_TYPES, ...Object.keys(TYPE_TAGS).map((t) => `#${t}`)] : key === 'sort' ? [...SORTS] : key === 'gamemode' ? [...MODES] : key === 'name' ? names : key === 'tag' ? source.commands.knownTags() : key === 'scores' && !value ? ['{'] : [];
  const typed = value.slice(no);
  // Done with that one?
  if (typed && (list.includes(typed) || /^[-\d.]*\d\.*$/.test(typed) || (key === 'scores' && typed.endsWith('}')))) return { at: rest.length, list: [',', ']'], all: true };
  return { at: vat, list };
}
const kinds = (players: boolean): [string, string][] => (Object.entries(KINDS) as [string, string][]).filter(([k]) => !players || (k !== 'e' && k !== 'n')).map(([k, tip]) => [`@${k}`, tip]);
