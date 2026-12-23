import * as B from '../../../blocks';
import type { Horizontal } from '../../../blocks';
import type { Random } from '../../random';
import { hashInts } from '../../random';
import { boxOf, from, meets, turned, Pen, type Box, type Door, type Sheet, type Way } from './draw';

/**
 * Nether fortresses (vanilla NetherFortressPieces): bridges on pillars that
 * fork and end broken off, and from one gate house a castle of corridors,
 * balconies, stairs, wart gardens. Every piece goes on from the doors of the
 * one before, by weight, as long as it finds room. A door is three blocks
 * wide; its height is the level one walks on, two blocks of floor below it.
 */
const N = B.NETHER_BRICKS, F = B.NETHER_BRICK_FENCE;
interface Kind {
  weight: number; most: number; twice?: boolean;
  /** Its box, seen from the door: half its width, how far below and above the walking level, and how deep. */
  half: number; low: number; high: number; deep: number;
  /** Doors on: [way, along the way, across it, up], and whether what follows belongs to the castle. */
  doors: [way: Way, along: number, across: number, up: number, castle: boolean][];
  draw(p: Pen, seed: number): void;
}

const arch = (p: Pen, long: number) => {
  p.fill(-2, -2, 0, 2, -1, long - 1, N);
  p.fill(-1, 0, 0, 1, 2, long - 1, B.AIR);
  for (const a of [-2, 2]) p.fill(a, 0, 0, a, 0, long - 1, N);
};
/** The four legs and arches of a crossing or bridge: a run of 19 with pillars at both ends. */
const legs = (p: Pen, half = 2) => {
  for (const [d0, d1, e0, e1, q0, q1] of [[0, 5, 0, 3, 0, 2], [13, 18, 15, 18, 16, 18]]) {
    p.fill(-half, -3, d0, half, -3, d1, N);
    p.fill(-half, -5, e0, half, -4, e1, N);
    p.pillar(-half, q0, half, q1, -6, N);
  }
};
/** Bars in a wall: from h 1 to 2 at these depths on both sides. */
const bars = (p: Pen, a: number, ds: number[], lo = 1, hi = 2) => { for (const d of ds) for (const s of [-a, a]) p.fill(s, lo, d, s, hi, d, F); };
/** Floor, walls and roof of the great halls. */
const hall = (p: Pen) => {
  p.fill(-6, -2, 0, 6, -1, 12, N);
  p.fill(-6, 0, 0, 6, 8, 12, B.AIR);
  for (const s of [-1, 1]) p.fill(s * 5, 0, 0, s * 6, 7, 12, N);
  for (const [d0, d1] of [[0, 1], [11, 12]]) { for (const s of [-1, 1]) p.fill(s * 2, 0, d0, s * 4, 7, d1, N); p.fill(-1, 4, d0, 1, 7, d1, N); }
  p.fill(-4, 6, 2, 4, 7, 10, N);
  p.fill(-1, 3, 0, 1, 3, 0, F);
  for (let i = -5; i <= 5; i += 2) for (const e of [0, 12]) {
    p.fill(i, 5, e, i, 6, e, F);
    const w = e === 0 ? -6 : 6;
    p.fill(w, 5, i + 6, w, 6, i + 6, F);
    p.put(i, 8, e, N); p.put(w, 8, i + 6, N);
    if (i < 5) { p.put(i + 1, 8, e, F); p.put(w, 8, i + 7, F); }
  }
  for (const a of [-6, 6]) for (const d of [0, 12]) p.put(a, 8, d, F);
  bars(p, 5, [3, 5, 7, 9], 2, 3);
  p.fill(-2, -3, 0, 2, -3, 12, N); p.fill(-6, -3, 4, 6, -3, 8, N);
  for (const [d0, d1] of [[0, 3], [9, 12]]) { p.fill(-2, -5, d0, 2, -4, d1, N); p.fill(d0 - 6, -5, 4, d1 - 6, -4, 8, N); }
  for (const [d0, d1] of [[0, 2], [10, 12]]) { p.pillar(-2, d0, 2, d1, -6, N); p.pillar(d0 - 6, 4, d1 - 6, 8, -6, N); }
};
/** Floor, room and roof of the castle's narrow ways. */
const passage = (p: Pen) => {
  p.fill(-2, -2, 0, 2, -1, 4, N);
  p.fill(-2, 0, 0, 2, 3, 4, B.AIR);
  p.fill(-2, 4, 0, 2, 4, 4, N);
  p.pillar(-2, 0, 2, 4, -3, N);
};
const turn = (side: 1 | -1): Kind => ({
  weight: 5, most: 10, half: 2, low: 2, high: 4, deep: 5, doors: [[side > 0 ? 'right' : 'left', 2, 0, 0, true]],
  draw(p, seed) {
    passage(p);
    p.fill(-2 * side, 0, 0, -2 * side, 3, 4, N);
    p.fill(2 * side, 0, 0, 2 * side, 3, 0, N);
    p.fill(-2, 0, 4, 2, 3, 4, N);
    for (const d of [1, 3]) p.fill(-2 * side, 1, d, -2 * side, 2, d, F);
    for (const a of [-1, 1]) p.fill(a, 1, 4, a, 2, 4, F);
    if (seed % 3 === 0) p.chest(-side, 0, 3, 'back', 'nether_bridge', seed);
  },
});

export const KINDS = {
  straight: { weight: 30, most: 0, twice: true, half: 2, low: 5, high: 4, deep: 19, doors: [['on', 0, 0, 0, false]], draw(p) {
    arch(p, 19);
    legs(p);
    bars(p, 2, [1, 17], -4, -1); bars(p, 2, [4, 14], -2, -1);
  } },
  crossing: { weight: 10, most: 4, half: 9, low: 5, high: 4, deep: 19, doors: [['on', 0, 0, 0, false], ['left', 9, 0, 0, false], ['right', 9, 0, 0, false]], draw(p) {
    const side = new Pen(p.sheet, { ...p.door, ...xz(from(p.door, -9, 0, 9)), facing: turned(p.door.facing, 'right') });
    // Two bridges through each other: floors first, then the walls, open where they meet.
    for (const q of [p, side]) { q.fill(-2, -2, 0, 2, -1, 18, N); legs(q); }
    for (const q of [p, side]) for (const a of [-2, 2]) for (const [d0, d1] of [[0, 7], [11, 18]]) q.fill(a, 0, d0, a, 0, d1, N);
    for (const q of [p, side]) q.fill(-1, 0, 0, 1, 2, 18, B.AIR);
  } },
  room: { weight: 10, most: 4, half: 3, low: 2, high: 6, deep: 7, doors: [['on', 0, 0, 0, false], ['left', 3, 0, 0, false], ['right', 3, 0, 0, false]], draw(p) {
    p.fill(-3, -2, 0, 3, -1, 6, N);
    p.fill(-3, 0, 0, 3, 5, 6, B.AIR);
    for (const s of [-1, 1]) for (const [d, e] of [[0, 1], [6, 5]]) { p.fill(s * 2, 0, d, s * 3, 4, d, N); p.fill(s * 3, 0, d, s * 3, 4, e, N); }
    for (const d of [0, 6]) { p.fill(-1, 4, d, 1, 4, d, N); p.fill(-1, 3, d, 1, 3, d, F); }
    for (const a of [-3, 3]) { p.fill(a, 4, 2, a, 4, 4, N); p.fill(a, 3, 2, a, 3, 4, F); }
    p.pillar(-3, 0, 3, 6, -3, N);
  } },
  stairs: { weight: 10, most: 3, half: 3, low: 2, high: 8, deep: 7, doors: [['right', 3, 0, 6, false]], draw(p) {
    p.fill(-3, -2, 0, 3, -1, 6, N);
    p.fill(-3, 0, 0, 3, 8, 6, B.AIR);
    for (const s of [-1, 1]) { p.fill(s * 2, 0, 0, s * 3, 6, 0, N); p.fill(s * 3, 0, 1, s * 3, 6, 6, N); }
    p.fill(-2, 0, 6, 2, 6, 6, N);
    p.fill(-3, 1, 2, -3, 3, 4, F);
    for (const d of [2, 4]) p.fill(3, 1, d, 3, 3, d, F);
    // Up along the back wall, then forward onto the floor above.
    for (let i = 0; i < 5; i++) { if (i) p.fill(2 - i, 0, 5, 2 - i, i - 1, 5, N); p.stairs(2 - i, i, 5, 2 - i, i, 5, 'nether_brick', 'left'); }
    p.fill(-2, 5, 1, 2, 5, 4, N);
    p.fill(3, 6, 2, 3, 6, 4, B.AIR);
    p.fill(-1, 4, 0, 1, 6, 0, N);
    p.fill(-1, 3, 0, 1, 3, 0, F);
    p.pillar(-3, 0, 3, 6, -3, N);
  } },
  throne: { weight: 5, most: 2, half: 3, low: 2, high: 6, deep: 9, doors: [], draw(p) {
    p.fill(-3, 0, 0, 3, 5, 7, B.AIR);
    p.fill(-2, -2, 0, 2, -1, 7, N);
    for (let i = 0; i < 3; i++) { p.fill(-2, i, i + 1, 2, i, 7, N); p.stairs(-1, i, i + 1, 1, i, i + 1, 'nether_brick', 'on'); }
    for (const s of [-1, 1]) { p.fill(s * 2, 0, 0, s * 2, 2, 2, N); p.fill(s * 2, 3, 2, s * 2, 3, 3, N); p.fill(s * 3, 3, 3, s * 3, 3, 8, N); p.put(s * 2, 4, 3, F); p.fill(s * 3, 4, 3, s * 3, 4, 8, F); }
    p.fill(-2, 3, 8, 2, 3, 8, N);
    p.fill(-2, 4, 8, 2, 4, 8, F);
    p.fill(-1, 5, 8, 1, 5, 8, F);
    p.spawner(0, 3, 5, 'blaze');
    p.pillar(-3, 0, 3, 6, -3, N);
  } },
  entrance: { weight: 5, most: 1, half: 6, low: 5, high: 8, deep: 13, doors: [['on', 0, 0, 0, true]], draw(p) {
    hall(p);
    // A well of lava in the middle.
    p.fill(-1, 0, 5, 1, 0, 7, N);
    p.fill(0, -4, 6, 0, -1, 6, B.LAVA);
    p.put(0, -5, 6, N);
    p.put(0, 0, 6, B.LAVA);
  } },
  corridor: { weight: 25, most: 0, twice: true, half: 2, low: 2, high: 4, deep: 5, doors: [['on', 0, 0, 0, true]], draw(p) {
    passage(p);
    for (const a of [-2, 2]) p.fill(a, 0, 0, a, 3, 4, N);
    bars(p, 2, [1, 3]);
  } },
  fork: { weight: 15, most: 5, half: 2, low: 2, high: 4, deep: 5, doors: [['on', 0, 0, 0, true], ['left', 2, 0, 0, true], ['right', 2, 0, 0, true]], draw(p) {
    passage(p);
    for (const a of [-2, 2]) for (const d of [0, 4]) p.fill(a, 0, d, a, 3, d, N);
  } },
  right: turn(1), left: turn(-1),
  descent: { weight: 10, most: 3, twice: true, half: 2, low: 9, high: 4, deep: 10, doors: [['on', 0, 0, -7, true]], draw(p) {
    for (let i = 0; i < 10; i++) {
      const k = Math.max(1, 7 - i) - 9, top = Math.min(Math.max(k + 14, 14 - i), 13) - 9;
      p.fill(-2, -9, i, 2, k, i, N);
      p.fill(-1, k + 1, i, 1, top - 1, i, B.AIR);
      if (i <= 6) p.stairs(-1, k + 1, i, 1, k + 1, i, 'nether_brick', 'back');
      p.fill(-2, top, i, 2, top, i, N);
      for (const a of [-2, 2]) p.fill(a, k + 1, i, a, top - 1, i, N);
      if (i % 2 === 0) bars(p, 2, [i], k + 2, k + 3);
    }
    p.pillar(-2, 0, 2, 9, -10, N);
  } },
  balcony: { weight: 7, most: 2, half: 4, low: 2, high: 4, deep: 9, doors: [['left', 2, 0, 0, true], ['right', 2, 0, 0, true]], draw(p) {
    p.fill(-4, -2, 0, 4, -1, 8, N);
    p.fill(-4, 0, 0, 4, 3, 8, B.AIR);
    p.fill(-4, 4, 0, 4, 4, 5, N);
    for (const s of [-1, 1]) {
      p.fill(s * 2, 0, 0, s * 4, 3, 0, N);
      p.fill(s * 3, 1, 0, s * 3, 2, 0, F);
      p.fill(s * 4, 0, 4, s * 4, 3, 5, N);
      p.fill(s * 2, 0, 5, s * 3, 3, 5, N);
      p.fill(s * 3, 1, 5, s * 3, 2, 5, F);
      p.fill(s * 4, 0, 6, s * 4, 0, 8, N); p.fill(s * 4, 1, 6, s * 4, 1, 8, F);
    }
    p.fill(-3, 0, 8, 3, 0, 8, N); p.fill(-3, 1, 8, 3, 1, 8, F);
    p.pillar(-4, 0, 4, 5, -3, N);
  } },
  garden: { weight: 5, most: 2, half: 6, low: 5, high: 8, deep: 13, doors: [['on', 0, 0, 0, true], ['on', 0, 0, 7, true]], draw(p, seed) {
    hall(p);
    // The flight up the middle, through the roof and out over the way on.
    for (let i = 0; i <= 6; i++) {
      p.stairs(-1, i, i + 4, 1, i, i + 4, 'nether_brick', 'on');
      if (i >= 1 && i <= 4) p.fill(-1, 0, i + 4, 1, i - 1, i + 4, N); else if (i > 4) p.fill(-1, 3, i + 4, 1, i - 1, i + 4, N);
      if (i >= 1) p.fill(-1, i + 1, i + 4, 1, i + 4, i + 4, B.AIR);
    }
    p.stairs(-1, 7, 11, 1, 7, 11, 'nether_brick', 'on');
    p.fill(-1, 8, 11, 1, 8, 12, B.AIR);
    for (const s of [-1, 1]) {
      p.fill(s * 1, 1, 7, s * 1, 1, 7, N);
      p.fill(s * 3, 0, 2, s * 4, 0, 3, N); p.fill(s * 3, 0, 9, s * 4, 0, 10, N); p.fill(s * 4, 0, 4, s * 4, 0, 8, N);
      p.fill(s * 2, -1, 4, s * 3, -1, 8, B.SOUL_SAND);
      p.fill(s * 2, 0, 4, s * 3, 0, 8, (x, y, z) => B.NETHER_WART[hashInts(seed, x, y, z) % 4]);
    }
  } },
  end: { weight: 0, most: 0, half: 2, low: 5, high: 4, deep: 8, doors: [], draw(p, seed) {
    // Broken off, each course where it held.
    const h = (...k: number[]) => hashInts(seed, ...k);
    for (let a = -2; a <= 2; a++) {
      for (const u of [-2, -1]) p.fill(a, u, 0, a, u, h(a, u) % 8, N);
      p.fill(a, -3, 0, a, -3, h(a, 3) % 5, N);
      for (const u of [-5, -4]) p.fill(a, u, 0, a, u, h(a, u) % 3, N);
    }
    for (const a of [-2, 2]) p.fill(a, 0, 0, a, 0, h(a, 9) % 8, N);
  } },
} satisfies Record<string, Kind>;
export type PieceKind = keyof typeof KINDS;
const xz = ([x, , z]: [number, number, number]) => ({ x, z });

const BRIDGES: PieceKind[] = ['straight', 'crossing', 'room', 'stairs', 'throne', 'entrance'];
const CASTLE: PieceKind[] = ['corridor', 'fork', 'right', 'left', 'descent', 'balcony', 'garden'];
const REACH = 112, DEPTH = 30;

export interface Part { kind: string; door: Door; box: Box; seed: number }
export const boxFor = (k: PieceKind, o: Door): Box => { const t: Kind = KINDS[k]; return boxOf(o, -t.half, -t.low, 0, t.half, t.high, t.deep - 1); };

/** Lay one out around a crossing at (x, z). `taken`: where something else stands already. */
export function layFortress(x: number, z: number, r: Random, taken: readonly Box[]): Part[] {
  const facing = (['north', 'east', 'south', 'west'] as const)[r.nextInt(4)], y0 = 64;
  const parts: Part[] = [], placed: Partial<Record<PieceKind, number>> = {};
  let last: PieceKind | null = null;
  const add = (kind: PieceKind, door: Door, depth: number): (Part & { depth: number }) | null => {
    const box = boxFor(kind, door);
    // (Fortresses are moved up or down as a whole afterwards, so what is taken counts at any height.)
    if (box.y0 <= 10 || parts.some((p) => meets(p.box, box)) || taken.some((t) => meets(t, { ...box, y0: t.y0, y1: t.y1 }))) return null;
    const part = { kind, door, box, seed: r.nextUint(), depth };
    parts.push(part);
    return part;
  };
  const next = (door: Door, castle: boolean, depth: number): (Part & { depth: number }) | null => {
    const near = Math.abs(door.x - x) <= REACH && Math.abs(door.z - z) <= REACH;
    if (near && depth <= DEPTH) {
      const pool = (castle ? CASTLE : BRIDGES).filter((k) => !KINDS[k].most || (placed[k] ?? 0) < KINDS[k].most);
      const total = pool.reduce((n, k) => n + KINDS[k].weight, 0);
      for (let tries = 0; tries < 5 && total > 0; tries++) {
        let roll = r.nextInt(total);
        const kind = pool.find((k) => (roll -= KINDS[k].weight) < 0)!;
        if (kind === last && !(KINDS[kind] as Kind).twice) break;
        const part = add(kind, door, depth);
        if (part) { placed[kind] = (placed[kind] ?? 0) + 1; last = kind; return part; }
      }
    }
    return add('end', door, depth);
  };
  // Doors that wait to be gone through, taken at random.
  const open = [add('crossing', { x, y: y0, z, facing }, 0)!];
  while (open.length) {
    const p = open.splice(r.nextInt(open.length), 1)[0], t: Kind = KINDS[p.kind as PieceKind];
    for (const [way, along, , up, castle] of t.doors) {
      const [a, d] = way === 'on' ? [0, t.deep] : [way === 'left' ? -t.half - 1 : t.half + 1, along];
      const [dx, dy, dz] = from(p.door, a, up, d);
      const child = next({ x: dx, y: dy, z: dz, facing: turned(p.door.facing, way) }, p.kind === 'balcony' ? r.nextInt(8) > 0 : castle, p.depth + 1);
      if (child) open.push(child);
    }
  }
  // Between 48 and 70 (vanilla moveInsideHeights).
  const low = Math.min(...parts.map((p) => p.box.y0)), high = Math.max(...parts.map((p) => p.box.y1)), room = 70 - 48 + 1 - (high - low + 1);
  const move = (room > 1 ? 48 + r.nextInt(room) : 48) - low;
  return parts.map(({ kind, door, box, seed }) => ({ kind, seed, door: { ...door, y: door.y + move }, box: { ...box, y0: box.y0 + move, y1: box.y1 + move } }));
}

export function drawFortress(p: Part, sheet: Sheet): void { KINDS[p.kind as PieceKind].draw(new Pen(sheet, p.door), p.seed); }
export type { Horizontal };
