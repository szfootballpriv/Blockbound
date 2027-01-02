import { beaconPowers } from './beacon';
import { BEACON, ST_STATE, BANNER_STATE, CAMPFIRE_STATE, DYE_COLOURS, IS_SHELF, JUKEBOX, SIGN_STATE } from './blocks';
import type { ItemStack } from '../inventory/Inventory';

/**
 * What a block knows beyond which block it is (vanilla block entity data):
 * the words on a sign, what lies on a shelf or a campfire, the patterns of a
 * banner, the disc in a jukebox. Kept by the server and shown by clients.
 */
export interface SignSide { lines: string[]; colour?: string; glow?: true }
export type BannerPatterns = [pattern: string, colour: string][];
export type BlockData =
  | { kind: 'sign'; front: SignSide; back: SignSide; waxed?: true }
  | { kind: 'shelf'; items: (ItemStack | null)[] }
  | { kind: 'campfire'; items: (ItemStack | null)[]; /** Ticks each has been over the fire. */ time: number[] }
  | { kind: 'banner'; patterns: BannerPatterns; name?: string }
  | { kind: 'jukebox'; disc: ItemStack | null }
  /** What a copper golem was called before it became a statue. */
  | { kind: 'statue'; name?: string }
  /** A decorated pot: what is in it, or what will be found in one of a structure (kept from clients), and the sherds it was made of. */
  | { kind: 'pot'; item: ItemStack | null; loot?: string; seed?: number; sherds?: string[] }
  /** Suspicious sand and gravel: what the brush will bring out (kept from clients). */
  | { kind: 'buried'; loot: string; seed: number }
  /** A trial spawner: its mob, and what only the server knows: those it counted (players), how many it has sent, when the next is due and when it goes on (game time), what it will give. */
  | { kind: 'trial'; mob: string; players: string[]; spawned: number; next: number; until: number; table: string }
  /** A vault: what it shows, and what only the server knows: who has had theirs, what is still to come out, when it goes on. */
  /** Sculk that hears or answers: ticks until it goes on, the tone it heard, the warning it gave (kept from clients). */
  | { kind: 'sculk'; until: number; heard: number; level: number }
  | { kind: 'vault'; show: string | null; given: string[]; out: ItemStack[]; until: number }
  /** A chiseled bookshelf (kept from clients: the block shows which places are taken): its six books, and the place last touched, -1 for none. */
  | { kind: 'books'; items: (ItemStack | null)[]; last: number }
  /** A crafter (kept from clients): its nine places, a bit for each that is switched off, and the ticks it still looks busy. */
  | { kind: 'crafter'; items: (ItemStack | null)[]; off: number; busy: number }
  /** A beacon: how many steps of its pyramid count (0: it is dark), and the powers it was given ('' for none). */
  | { kind: 'beacon'; levels: number; primary: string; secondary: string }
  /** A lectern (kept from clients: the block shows whether there is a book on it): the book, and the page it is open at. */
  | { kind: 'lectern'; book: ItemStack | null; page: number }
  /** A lightning rod: nothing, but lightning finds them by it (kept from clients). */
  | { kind: 'rod' };
/** A block's data as clients may have it: without what only the server knows. */
export function dataToShow(d: BlockData): BlockData {
  if (d.kind === 'trial') return { kind: 'trial', mob: d.mob, players: [], spawned: 0, next: 0, until: 0, table: '' };
  if (d.kind === 'vault') return { kind: 'vault', show: d.show, given: [], out: [], until: 0 };
  if (d.kind === 'beacon') return { kind: 'beacon', levels: d.levels, primary: '', secondary: '' };
  const out = structuredClone(d);
  // (What a book says never changes, and only the book itself knows how little of it clients are told.)
  if (out.kind === 'shelf' && d.kind === 'shelf') out.items.forEach((s, i) => { if (s?.book) s.book = d.items[i]!.book; });
  return out;
}
/** What only the server may know. */
export const SECRET: Partial<Record<BlockData['kind'], true>> = { pot: true, buried: true, sculk: true, books: true, crafter: true, rod: true, lectern: true };
export type DataKind = BlockData['kind'];

const KEEPS: Partial<Record<string, DataKind>> = {
  statue: 'statue', sensor: 'sculk', calibrated: 'sculk', shrieker: 'sculk', catalyst: 'sculk', trial_spawner: 'trial', vault: 'vault', decorated_pot: 'pot', suspicious: 'buried', books: 'books', crafter: 'crafter', rod: 'rod', lectern: 'lectern',
};
/** What a block of this kind keeps, or null. */
export function dataKind(id: number): DataKind | null {
  const st = ST_STATE[id];
  if (st) return KEEPS[st.kind] ?? null;
  return SIGN_STATE[id] ? 'sign' : IS_SHELF[id] ? 'shelf' : CAMPFIRE_STATE[id] ? 'campfire' : BANNER_STATE[id] ? 'banner' : id === JUKEBOX ? 'jukebox' : id === BEACON ? 'beacon' : null;
}
export function freshData(kind: DataKind): BlockData {
  switch (kind) {
    case 'sign': return { kind, front: { lines: ['', '', '', ''] }, back: { lines: ['', '', '', ''] } };
    case 'shelf': return { kind, items: [null, null, null] };
    case 'campfire': return { kind, items: [null, null, null, null], time: [0, 0, 0, 0] };
    case 'banner': return { kind, patterns: [] };
    case 'jukebox': return { kind, disc: null };
    case 'statue': return { kind };
    case 'pot': return { kind, item: null };
    case 'buried': return { kind, loot: '', seed: 0 };
    case 'trial': return { kind, mob: '', players: [], spawned: 0, next: 0, until: 0, table: '' };
    case 'vault': return { kind, show: null, given: [], out: [], until: 0 };
    case 'sculk': return { kind, until: 0, heard: 0, level: 0 };
    case 'books': return { kind, items: new Array<null>(6).fill(null), last: -1 };
    case 'crafter': return { kind, items: new Array<null>(9).fill(null), off: 0, busy: 0 };
    case 'rod': return { kind };
    case 'lectern': return { kind, book: null, page: 0 };
    case 'beacon': return { kind, levels: 0, primary: '', secondary: '' };
  }
}

/** Letters a line of a sign takes: what is too wide to draw is left off by the client that wrote it. */
export const SIGN_LINE = 60;
/** A line as it may be written: no control characters, no formatting codes. */
export const cleanLine = (s: unknown): string => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u00a7]/g, '').slice(0, SIGN_LINE) : '');
const cleanSide = (v: unknown): SignSide => {
  const s = (v ?? {}) as Partial<SignSide>;
  const out: SignSide = { lines: [0, 1, 2, 3].map((i) => cleanLine(Array.isArray(s.lines) ? s.lines[i] : '')) };
  if (typeof s.colour === 'string' && (DYE_COLOURS as readonly string[]).includes(s.colour) && s.colour !== 'black') out.colour = s.colour;
  if (s.glow) out.glow = true;
  return out;
};
export const cleanPatterns = (v: unknown): BannerPatterns => (Array.isArray(v) ? v.filter((p): p is [string, string] => Array.isArray(p) && typeof p[0] === 'string' && /^[a-z_]{1,40}$/.test(p[0]) && (DYE_COLOURS as readonly unknown[]).includes(p[1])).slice(0, 16).map(([p, c]) => [p, c]) : []);

/** The four sides of a decorated pot: 'brick' or the name of a sherd; undefined when they are all bricks. */
export const cleanSherds = (v: unknown): string[] | undefined => (Array.isArray(v) && v.length === 4 && v.every((s) => typeof s === 'string' && /^[a-z_]{1,24}$/.test(s)) && v.some((s) => s !== 'brick') ? (v as string[]).slice() : undefined);

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length <= 80).slice(-128) : []);
const whole = (v: unknown): number => (Number.isFinite(v) ? Math.max(0, Math.floor(v as number)) : 0);
/** Data out of a save, put right; `stack` makes a stack valid or null. */
export function loadData(kind: DataKind, v: unknown, stack: (s: unknown) => ItemStack | null): BlockData {
  const d = (v ?? {}) as Record<string, unknown>, items = (n: number) => Array.from({ length: n }, (_, i) => stack((d.items as unknown[] | undefined)?.[i]));
  switch (kind) {
    case 'sign': return { kind, front: cleanSide(d.front), back: cleanSide(d.back), ...(d.waxed ? { waxed: true as const } : {}) };
    case 'shelf': return { kind, items: items(3) };
    case 'campfire': return { kind, items: items(4), time: [0, 1, 2, 3].map((i) => { const t = (d.time as unknown[] | undefined)?.[i]; return Number.isFinite(t) ? Math.max(0, Math.min(600, Math.floor(t as number))) : 0; }) };
    case 'banner': return { kind, patterns: cleanPatterns(d.patterns), ...(typeof d.name === 'string' && d.name ? { name: d.name.slice(0, 50) } : {}) };
    case 'jukebox': return { kind, disc: stack(d.disc) };
    case 'statue': return { kind, ...(typeof d.name === 'string' && d.name ? { name: d.name.slice(0, 50) } : {}) };
    case 'pot': return { kind, item: stack(d.item), ...(typeof d.loot === 'string' && d.loot ? { loot: d.loot.slice(0, 80), seed: Number(d.seed) | 0 } : {}), ...(cleanSherds(d.sherds) ? { sherds: cleanSherds(d.sherds)! } : {}) };
    case 'trial': return { kind, mob: typeof d.mob === 'string' && /^[a-z_]{0,40}$/.test(d.mob) ? d.mob : '', players: ids(d.players), spawned: whole(d.spawned), next: whole(d.next), until: whole(d.until), table: typeof d.table === 'string' ? d.table.slice(0, 80) : '' };
    case 'sculk': return { kind, until: whole(d.until), heard: Math.min(15, whole(d.heard)), level: Math.min(4, whole(d.level)) };
    case 'vault': return { kind, show: null, given: ids(d.given), out: (Array.isArray(d.out) ? d.out.slice(0, 32).map(stack) : []).filter((s): s is ItemStack => !!s), until: whole(d.until) };
    case 'rod': return { kind };
    case 'lectern': return { kind, book: stack(d.book), page: Math.min(99, whole(d.page)) };
    case 'books': return { kind, items: items(6), last: Number.isInteger(d.last) && (d.last as number) >= 0 && (d.last as number) < 6 ? d.last as number : -1 };
    case 'crafter': return { kind, items: items(9), off: whole(d.off) & 511, busy: Math.min(6, whole(d.busy)) };
    case 'beacon': return { kind, levels: Math.min(4, whole(d.levels)), ...beaconPowers(Math.min(4, whole(d.levels)), d.primary, d.secondary) };
    case 'buried': return { kind, loot: typeof d.loot === 'string' ? d.loot.slice(0, 80) : '', seed: Number(d.seed) | 0 };
  }
}

/** Is there anything written on this side? */
export const written = (s: SignSide): boolean => s.lines.some((l) => l !== '');
/** Does someone at (px, pz) see the front of a sign turned `turn` sixteenths (vanilla SignBlockEntity.isFacingFrontText)? */
export function seesFront(turn: number, x: number, z: number, px: number, pz: number): boolean {
  const a = turn * Math.PI / 8;
  return -Math.sin(a) * (px - x - 0.5) + Math.cos(a) * (pz - z - 0.5) >= 0;
}
/** The place on a shelf that was clicked, 0 to 2 from the left as one looks at it; `across` is how far along the face, seen from the front. */
export const shelfSlot = (across: number): number => Math.max(0, Math.min(2, Math.floor(across * 3)));
/** How far from the left a point on the front of a block is, for someone who looks at that face. */
export function acrossOf(face: number, atX: number, atZ: number): number {
  return face === 0 ? 1 - atZ : face === 1 ? atZ : face === 4 ? atX : face === 5 ? 1 - atX : 0.5;
}
