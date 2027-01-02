import * as B from './blocks';
import { BLOCKS, BLOCK_COUNT, COLLISION, FLUID_KIND, HONEY_BLOCK, MOVING, RS_STATE, SLIME_BLOCK, rsBlock, type RsOf } from './blocks';
import { CHUNK_SIZE } from './constants';
import { IS_SHAPED, shapeBoxes, type Box6 } from './shapes';
import { DX, DY, DZ } from './signals';

/**
 * Blocks that a piston has on their way. The cell a block is going to holds
 * `moving_piston`; what it is, and how far it has come, is kept here, beside
 * the blocks of the world, on the server and in every copy of the world
 * (vanilla PistonMovingBlockEntity). A block takes two ticks for its way and
 * is set down in the third.
 */
export interface Moving {
  /** The cell it is going to; for the base of a piston that draws back, the one it is in. */
  readonly x: number; readonly y: number; readonly z: number;
  /** What it is. */
  readonly id: number;
  /** Which way the piston looks. */
  readonly dir: number;
  readonly extending: boolean;
  /** The head of a piston coming out, or the piston itself drawing its head back. */
  readonly source: boolean;
  /** All that one piston set going at once has the same number. */
  readonly group: number;
  /** How much of the way it has come, now and a tick ago (0 to 1). */
  now: number;
  was: number;
}

/** What a piston does to a block (vanilla PushReaction): it moves; it breaks; it stays, and the piston with it. */
export const MOVES = 0, BREAKS = 1, STAYS = 2;
export const REACTION = new Uint8Array(BLOCK_COUNT);
{
  const breaks = /^(\w+_leaves|persistent_\w+|cobweb|melon|(carved_)?pumpkin|jack_o_lantern)|_skull|shulker_box|^dragon_egg|(?<!piston)_head(_|$)|^turtle_egg|^tripwire/;
  // (Those that keep something of their own beside the world stay: vanilla moves no block entity.)
  const stays = /^(obsidian|crying_obsidian|respawn_anchor|lodestone|spawner|jukebox|beehive|bee_nest|lectern)|^((chipped|damaged)_)?anvil|^grindstone|^(\w+_)?campfire|_shelf(_|$)|^daylight_detector|^enchanting_table|^brewing_stand|^chiseled_bookshelf|_banner|_sign/;
  for (const b of BLOCKS) {
    const name = b.name.slice(11), rs = RS_STATE[b.id];
    const kept = !!b.menu && !/^(crafting|loom|smithing|stonecutter|shulker)$/.test(b.menu);
    if (b.id === B.AIR) continue;
    if (stays.test(name) || kept || b.hardness < 0 || b.survive === 'portal' || rs?.kind === 'head' || rs?.kind === 'moving') REACTION[b.id] = STAYS;
    else if (FLUID_KIND[b.id] || breaks.test(name) || (b.survive !== 'none' && !/^(rail|carpet|farmland)$/.test(b.survive))) REACTION[b.id] = BREAKS;
  }
}
/** Blocks that take along what they touch, and which of the two sorts they are. */
export const sticks = (id: number): boolean => id === SLIME_BLOCK || id === HONEY_BLOCK;
/** Do two blocks beside each other hold together? Slime and honey do not. */
export const holdTogether = (a: number, b: number): boolean => (sticks(a) || sticks(b)) && !(sticks(a) && sticks(b) && a !== b);

const pistonAt = (id: number): RsOf<'piston'> => RS_STATE[id] as RsOf<'piston'>;
/** The head that belongs to a piston, and the piston as it is with its head out. */
export const headOf = (id: number): number => { const { sticky, facing } = pistonAt(id); return rsBlock({ kind: 'head', sticky, facing }); };
export const openBase = (id: number): number => rsBlock({ ...pistonAt(id), extended: true });

/** Which way it goes. */
export const heading = (m: Moving): number => (m.extending ? m.dir : m.dir ^ 1);
/** Where it is, along the way its piston looks, from the cell it is entered for. */
export const offsetAt = (m: Moving, p: number): number => (m.extending ? p - 1 : 1 - p);

const NOTHING = (): number => B.AIR;
const BOXES: Box6[][] = [];
/** What of a block stops a body, by itself. */
export function boxesOf(id: number): Box6[] {
  return BOXES[id] ??= IS_SHAPED[id] ? shapeBoxes(id, NOTHING, true) : Number.isNaN(COLLISION[id * 6]) ? [] : [Array.from(COLLISION.subarray(id * 6, id * 6 + 6)) as Box6];
}
const SHORT: Box6[][] = [];
/** The head of a piston with its arm only as long as its own cell. */
const shortHead = (id: number): Box6[] => SHORT[id] ??= boxesOf(id).map((b) => b.map((v) => Math.max(0, Math.min(1, v))) as Box6);

/** The part of it that moves, as it is `p` along. */
function moved(m: Moving, p: number): Box6[] {
  if (!m.source) return boxesOf(m.id);
  const head = m.extending ? m.id : headOf(m.id);
  return m.extending !== 1 - p < 0.25 ? shortHead(head) : boxesOf(head);
}

export interface Box { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }
const place = (b: Box6, m: Moving, p: number): Box => {
  const o = offsetAt(m, p), x = m.x + DX[m.dir] * o, y = m.y + DY[m.dir] * o, z = m.z + DZ[m.dir] * o;
  return { minX: x + b[0], minY: y + b[1], minZ: z + b[2], maxX: x + b[3], maxY: y + b[4], maxZ: z + b[5] };
};
const meet = (a: Box, b: Box): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY && a.minZ < b.maxZ && a.maxZ > b.minZ;
/** What a box sweeps over going `by` one way. */
function swept(b: Box, d: number, by: number): Box {
  switch (d) {
    case 0: return { ...b, minY: b.minY - by, maxY: b.minY };
    case 1: return { ...b, minY: b.maxY, maxY: b.maxY + by };
    case 2: return { ...b, minZ: b.minZ - by, maxZ: b.minZ };
    case 3: return { ...b, minZ: b.maxZ, maxZ: b.maxZ + by };
    case 4: return { ...b, minX: b.minX - by, maxX: b.minX };
    default: return { ...b, minX: b.maxX, maxX: b.maxX + by };
  }
}
/** How far something in the way has to go to be out of a box that comes from behind it. */
const wayOut = (a: Box, d: number, of: Box): number => (d === 0 ? of.maxY - a.minY : d === 1 ? a.maxY - of.minY : d === 2 ? of.maxZ - a.minZ : d === 3 ? a.maxZ - of.minZ : d === 4 ? of.maxX - a.minX : a.maxX - of.minX);

/** What a block on its way does to a body that it touches. */
export interface Shove {
  /** Which way and how far. */
  dir: number; by: number;
  /** Slime throws it off: this fast, that way. */
  flung: boolean;
}

/** What a block does to a body, on its way from `p` on by `step`; null: nothing. The body as it stands before that. */
export function shoveOf(m: Moving, p: number, step: number, body: Box, grounded: boolean): Shove[] | null {
  const d = heading(m), boxes = moved(m, p);
  if (!boxes.length || step <= 0) return null;
  let out: Shove[] | null = null;
  const all = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  let by = 0;
  for (const b of boxes) {
    const at = place(b, m, p), front = swept(at, d, step);
    all.minX = Math.min(all.minX, at.minX, front.minX); all.minY = Math.min(all.minY, at.minY, front.minY); all.minZ = Math.min(all.minZ, at.minZ, front.minZ);
    all.maxX = Math.max(all.maxX, at.maxX, front.maxX); all.maxY = Math.max(all.maxY, at.maxY, front.maxY); all.maxZ = Math.max(all.maxZ, at.maxZ, front.maxZ);
    if (by < step && meet(front, body)) by = Math.max(by, wayOut(front, d, body));
  }
  if (meet(all, body)) {
    const flung = m.id === SLIME_BLOCK;
    if (by > 0 || flung) out = [{ dir: d, by: by > 0 ? Math.min(by, step) + 0.01 : 0, flung }];
    if (by > 0 && !m.extending && m.source) {
      // Nobody is to be left in the piston that shuts (vanilla fixEntityWithinPistonBase).
      const cell = { minX: m.x, minY: m.y, minZ: m.z, maxX: m.x + 1, maxY: m.y + 1, maxZ: m.z + 1 }, back = d ^ 1, k = out![0].by;
      const now = { minX: body.minX + DX[d] * k, minY: body.minY + DY[d] * k, minZ: body.minZ + DZ[d] * k, maxX: body.maxX + DX[d] * k, maxY: body.maxY + DY[d] * k, maxZ: body.maxZ + DZ[d] * k };
      if (meet(cell, now)) {
        const inside = { minX: Math.max(cell.minX, now.minX), minY: Math.max(cell.minY, now.minY), minZ: Math.max(cell.minZ, now.minZ), maxX: Math.min(cell.maxX, now.maxX), maxY: Math.min(cell.maxY, now.maxY), maxZ: Math.min(cell.maxZ, now.maxZ) };
        const whole = wayOut(cell, back, now) + 0.01, part = wayOut(cell, back, inside) + 0.01;
        if (Math.abs(whole - part) < 0.01) out!.push({ dir: back, by: Math.min(whole, step) + 0.01, flung: false });
      }
    }
  }
  // Honey takes along whoever stands on it (vanilla moveStuckEntities).
  if (m.id === HONEY_BLOCK && grounded && d > 1) {
    const o = offsetAt(m, p), x = m.x + DX[m.dir] * o, z = m.z + DZ[m.dir] * o, top = m.y + 15 / 16, cx = (body.minX + body.maxX) / 2, cz = (body.minZ + body.maxZ) / 2;
    if (body.minY < top + 0.5625 && body.maxY > top && cx >= x && cx <= x + 1 && cz >= z && cz <= z + 1 && body.minX < x + 1 && body.maxX > x) (out ??= []).push({ dir: d, by: step, flung: false });
  }
  return out;
}

const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Every block on its way in one world. */
export class MovingBlocks {
  private all = new Map<string, Moving>();
  /** By chunk, to find those near a body when there are many. */
  private byChunk = new Map<number, Set<Moving>>();
  private groups = 0;
  /** While something is moved by a block that goes this way, those that go the same way do not stop it. */
  skip = -1;
  /** One is gone, though it had not come to its end yet. */
  left: ((m: Moving) => void) | null = null;

  get size(): number { return this.all.size; }
  [Symbol.iterator](): IterableIterator<Moving> { return this.all.values(); }
  at(x: number, y: number, z: number): Moving | undefined { return this.all.get(at(x, y, z)); }
  newGroup(): number { return ++this.groups; }

  private static chunk(x: number, z: number): number { return (Math.floor(x / CHUNK_SIZE) + 2 ** 20) * 2 ** 22 + Math.floor(z / CHUNK_SIZE) + 2 ** 20; }
  add(m: Omit<Moving, 'now' | 'was'>, now = 0): Moving {
    const e: Moving = { ...m, now, was: now }, k = at(m.x, m.y, m.z), old = this.all.get(k), c = MovingBlocks.chunk(m.x, m.z);
    if (old) this.byChunk.get(c)?.delete(old);
    this.all.set(k, e);
    const s = this.byChunk.get(c);
    if (s) s.add(e); else this.byChunk.set(c, new Set([e]));
    return e;
  }
  drop(m: Moving): void {
    const k = at(m.x, m.y, m.z), c = MovingBlocks.chunk(m.x, m.z), s = this.byChunk.get(c);
    if (this.all.get(k) !== m) return;
    this.all.delete(k);
    if (s?.delete(m) && !s.size) this.byChunk.delete(c);
  }
  /** A tick further, where no server says when they are there: it sets the block then. */
  step(): void { for (const m of this.all.values()) { m.was = m.now; m.now = Math.min(1, m.now + 0.5); } }
  /** Something else is in its cell now. */
  overwritten(x: number, y: number, z: number): void {
    const m = this.all.get(at(x, y, z));
    if (m) { this.drop(m); this.left?.(m); }
  }
  inChunk(cx: number, cz: number): Moving[] { return [...this.byChunk.get(MovingBlocks.chunk(cx * CHUNK_SIZE, cz * CHUNK_SIZE)) ?? []]; }
  clear(): void { this.all.clear(); this.byChunk.clear(); }

  /** Those that may touch a box. */
  *near(box: Box): Generator<Moving> {
    const reach = 1.5, ok = (m: Moving): boolean => m.x + 1 + reach > box.minX && m.x - reach < box.maxX && m.y + 1 + reach > box.minY && m.y - reach < box.maxY && m.z + 1 + reach > box.minZ && m.z - reach < box.maxZ;
    if (this.all.size <= 16) { for (const m of this.all.values()) if (ok(m)) yield m; return; }
    const x1 = Math.floor((box.maxX + reach) / CHUNK_SIZE), z1 = Math.floor((box.maxZ + reach) / CHUNK_SIZE);
    for (let cx = Math.floor((box.minX - reach - 1) / CHUNK_SIZE); cx <= x1; cx++) for (let cz = Math.floor((box.minZ - reach - 1) / CHUNK_SIZE); cz <= z1; cz++) {
      const s = this.byChunk.get((cx + 2 ** 20) * 2 ** 22 + cz + 2 ** 20);
      if (s) for (const m of s) if (ok(m)) yield m;
    }
  }
  /** What of them stops a body, within a box. */
  collide(box: Box, out: Box[]): void {
    for (const m of this.near(box)) {
      if (m.source && !m.extending) for (const b of boxesOf(openBase(m.id))) { const c = { minX: m.x + b[0], minY: m.y + b[1], minZ: m.z + b[2], maxX: m.x + b[3], maxY: m.y + b[4], maxZ: m.z + b[5] }; if (meet(c, box)) out.push(c); }
      if (m.now < 1 && heading(m) === this.skip) continue;
      for (const b of moved(m, m.now)) { const c = place(b, m, m.now); if (meet(c, box)) out.push(c); }
    }
  }
}

/** One of them in numbers, for the way to the players: x, y, z, block, how. */
export const packMoving = (m: Moving): number[] => [m.x, m.y, m.z, m.id, m.dir | (m.extending ? 8 : 0) | (m.source ? 16 : 0)];
export function unpackMoving(d: readonly number[], i: number, group: number): Omit<Moving, 'now' | 'was'> | null {
  const [x, y, z, id, how] = d.slice(i, i + 5), dir = how & 7;
  if (dir > 5 || !BLOCKS[id] || id === MOVING) return null;
  return { x, y, z, id, dir, extending: (how & 8) !== 0, source: (how & 16) !== 0, group };
}

/** And as it is stored with its chunk. */
export interface SavedMoving { type: 'moving'; x: number; y: number; z: number; block: string; dir: number; extending: boolean; source: boolean; progress: number }
export const saveMoving = (m: Moving): SavedMoving => ({ type: 'moving', x: m.x, y: m.y, z: m.z, block: BLOCKS[m.id].name, dir: m.dir, extending: m.extending, source: m.source, progress: m.now });
