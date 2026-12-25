import * as B from '../../blocks';
import type { Kind, Plan, Start } from './index';
import { lieOf, turnAt } from './ground';
import { Random } from '../random';
import { block, Brush, Frame, type Page } from './page';

/**
 * Ocean monuments: a stepped house of prismarine standing on the floor of the
 * deep sea and full of water, with two wings before it. Its inside is a maze
 * of rooms on three levels, another in every monument; an elder guardian
 * waits in each wing and under the roof, and gold lies walled in at the heart.
 */

const CELL = 8, HIGH = 6, X0 = -20, D0 = 14;
interface Cell { c: number; r: number; l: number }
/** The rooms of a level: five by five on the first two, three by three on the third. */
const inside = (c: number, r: number, l: number): boolean => l >= 0 && l < 3 && (l < 2 ? c >= 0 && c < 5 && r >= 0 && r < 5 : c >= 1 && c < 4 && r >= 1 && r < 4);
const key = (c: number, r: number, l: number): number => l * 100 + r * 10 + c;
const WAYS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
type Kindred = 'plain' | 'pillars' | 'sponge' | 'lamps' | 'fountain' | 'core' | 'elder' | 'gate' | 'arch';

function maze(r: Random): { doors: Set<string>; kinds: Map<number, Kindred> } {
  const doors = new Set<string>(), seen = new Set<number>([key(2, 0, 0)]), open: Cell[] = [{ c: 2, r: 0, l: 0 }], pass = (a: Cell, b: Cell) => { const p = key(a.c, a.r, a.l), q = key(b.c, b.r, b.l); doors.add(p < q ? `${p}-${q}` : `${q}-${p}`); };
  // The heart of the two lower levels is walled in, and nothing leads into it.
  const shut = (c: number, z: number, l: number) => c === 2 && z === 2 && l < 2;
  while (open.length) {
    const i = r.next() < 0.6 ? open.length - 1 : r.nextInt(open.length), at = open[i], ways = WAYS.map(([x, z, y]) => ({ c: at.c + x, r: at.r + z, l: at.l + y })).filter((n) => inside(n.c, n.r, n.l) && !shut(n.c, n.r, n.l) && !seen.has(key(n.c, n.r, n.l)));
    if (!ways.length) { open.splice(i, 1); continue; }
    const to = r.pick(ways);
    seen.add(key(to.c, to.r, to.l)); pass(at, to); open.push(to);
  }
  // Some ways more, so that it goes round.
  for (let i = 0; i < 16; i++) { const c = r.nextInt(5), z = r.nextInt(5), l = r.nextInt(2), [x, y, v] = r.pick(WAYS); if (inside(c + x, z + y, l + v) && !shut(c, z, l) && !shut(c + x, z + y, l + v)) pass({ c, r: z, l }, { c: c + x, r: z + y, l: l + v }); }
  const kinds = new Map<number, Kindred>(), all: Kindred[] = ['plain', 'pillars', 'lamps', 'fountain', 'arch', 'plain', 'pillars'];
  for (const k of seen) kinds.set(k, r.pick(all));
  kinds.set(key(2, 0, 0), 'gate'); kinds.set(key(2, 2, 2), 'elder');
  let sponges = 1 + r.nextInt(3);
  for (let i = 0; i < 40 && sponges > 0; i++) { const k = key(r.nextInt(5), 1 + r.nextInt(4), r.nextInt(2)); if (seen.has(k) && kinds.get(k) !== 'sponge') { kinds.set(k, 'sponge'); sponges--; } }
  return { doors, kinds };
}

function monument(s: Start): Plan | null {
  const front = turnAt(s.r.nextInt(4)), flat = new Frame(s.x, 0, s.z, front), foot = flat.box(-29, 0, 0, 29, 0, 57), lie = lieOf(s.land, foot, 8);
  // Deep water all round, as deep as it is high.
  if (lie.hi > 46 || !([[foot.x0, foot.z0], [foot.x1, foot.z0], [foot.x0, foot.z1], [foot.x1, foot.z1]] as const).every(([x, z]) => s.land.wet(x, z) && s.land.surface(x, z) < 48)) return null;
  const y = Math.max(34, Math.min(39, lie.mid + 2)), f = new Frame(s.x, y, s.z, front), { doors, kinds } = maze(s.r), through = (a: number, b: number) => doors.has(a < b ? `${a}-${b}` : `${b}-${a}`), box = f.box(-29, lie.lo - y - 1, 0, 29, 23, 57);
  const P = B.PRISMARINE, R = B.PRISMARINE_BRICKS, K = B.DARK_PRISMARINE, S = B.SEA_LANTERN, W = B.WATER;
  const draw = (page: Page) => {
    const b = new Brush(page, f);
    page.fill({ ...box, y0: y }, W);
    page.columns(box, (x, z) => { const top = page.top(x, z); if (top >= y) page.setTop(x, z, y - 1); });
    // The platform, on arches.
    b.fill(-29, 0, 0, 29, 0, 57, P).fill(-29, 1, 0, 29, 1, 0, R).fill(-29, 1, 57, 29, 1, 57, R).fill(-29, 1, 0, -29, 1, 57, R).fill(29, 1, 0, 29, 1, 57, R).fill(-3, 1, 0, 3, 1, 0, W);
    for (let a = -29; a <= 29; a++) for (let d = 0; d <= 57; d++) { const u = (a + 29) % 6, v = d % 6; if ((u < 2 || a > 27) && (v < 2 || d > 55)) b.pillar(a, -1, d, P, 24); else if (u < 2 || v < 2) b.put(a, -1, d, P); }
    for (let a = -26; a <= 26; a += 13) for (const d of [2, 55]) b.put(a, 1, d, R).put(a, 2, d, S);
    // The body: two levels of rooms, then one, then the lantern on top.
    b.fill(X0 - 1, 1, D0 - 1, X0 + 41, 1, D0 + 41, R);
    b.fill(X0, 1, D0, X0 + 40, 13, D0 + 40, P).fill(X0 + 8, 14, D0 + 8, X0 + 32, 19, D0 + 32, P).fill(X0 + 12, 20, D0 + 12, X0 + 28, 20, D0 + 28, R).fill(X0 + 16, 21, D0 + 16, X0 + 24, 21, D0 + 24, P).fill(X0 + 18, 22, D0 + 18, X0 + 22, 22, D0 + 22, R).put(0, 23, D0 + 20, S);
    // Ribs of brick over the walls, a dark band under each roof.
    for (let i = 0; i <= 5; i++) for (const [a, d] of [[X0 + i * 8, D0], [X0 + i * 8, D0 + 40], [X0, D0 + i * 8], [X0 + 40, D0 + i * 8]]) b.fill(a, 1, d, a, 13, d, R).put(a, 14, d, i % 5 ? R : S);
    b.walls(X0, 12, D0, X0 + 40, 12, D0 + 40, K).walls(X0 + 8, 18, D0 + 8, X0 + 32, 18, D0 + 32, K);
    for (let i = 1; i <= 4; i++) for (const [a, d] of [[X0 + i * 8, D0 + 8], [X0 + i * 8, D0 + 32], [X0 + 8, D0 + i * 8], [X0 + 32, D0 + i * 8]]) b.fill(a, 14, d, a, 19, d, R).put(a, 20, d, i === 1 || i === 4 ? S : R);
    // The rooms.
    for (let l = 0; l < 3; l++) for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      if (!inside(c, r, l)) continue;
      const a = X0 + c * CELL, d = D0 + r * CELL, h = 1 + l * HIGH, k = key(c, r, l), kind = kinds.get(k), where = f.box(a, h, d, a + 8, h + HIGH, d + 8);
      if (!kind || where.x0 > page.x0 + 15 || where.x1 < page.x0 || where.z0 > page.z0 + 15 || where.z1 < page.z0) continue;
      b.fill(a + 1, h + 1, d + 1, a + 7, h + 5, d + 7, W).fill(a + 1, h, d + 1, a + 7, h, d + 7, (x, yy, z) => { const [p, , q] = f.into(x, yy, z), m = Math.abs(p - a - 4), n = Math.abs(q - d - 4); return m === 3 && n === 3 ? K : (m + n) % 3 === 0 ? R : P; });
      if (inside(c + 1, r, l) && through(k, key(c + 1, r, l))) b.fill(a + 8, h + 1, d + 3, a + 8, h + 3, d + 5, W).fill(a + 8, h + 4, d + 3, a + 8, h + 4, d + 5, K);
      if (inside(c, r + 1, l) && through(k, key(c, r + 1, l))) b.fill(a + 3, h + 1, d + 8, a + 5, h + 3, d + 8, W).fill(a + 3, h + 4, d + 8, a + 5, h + 4, d + 8, K);
      if (inside(c - 1, r, l) && through(k, key(c - 1, r, l))) b.fill(a, h + 1, d + 3, a, h + 3, d + 5, W);
      if (inside(c, r - 1, l) && through(k, key(c, r - 1, l))) b.fill(a + 3, h + 1, d, a + 5, h + 3, d, W);
      if (l && through(k, key(c, r, l - 1))) b.fill(a + 3, h, d + 3, a + 5, h, d + 5, W);
      if (inside(c, r, l + 1) && through(k, key(c, r, l + 1))) b.fill(a + 3, h + HIGH, d + 3, a + 5, h + HIGH, d + 5, W);
      switch (kind) {
        case 'pillars': for (const p of [2, 6]) for (const q of [2, 6]) b.fill(a + p, h + 1, d + q, a + p, h + 5, d + q, R).put(a + p, h + 3, d + q, S); break;
        case 'sponge': b.fill(a + 1, h + 5, d + 1, a + 7, h + 5, d + 7, B.WET_SPONGE).fill(a + 3, h + 5, d + 3, a + 5, h + 5, d + 5, W); for (let i = 0; i < 9; i++) b.put(a + 1 + (i * 5 + r) % 7, h + 4, d + 1 + (i * 3 + c) % 7, B.WET_SPONGE); break;
        case 'lamps': for (const p of [1, 7]) for (const q of [1, 7]) b.put(a + p, h + 1, d + q, R).put(a + p, h + 2, d + q, S).put(a + p, h + 5, d + q, K); break;
        case 'fountain': b.put(a + 2, h + 1, d + 2, K).put(a + 6, h + 1, d + 6, K).put(a + 2, h + 1, d + 6, K).put(a + 6, h + 1, d + 2, K).put(a + 2, h + 2, d + 2, S).put(a + 6, h + 2, d + 6, S); break;
        case 'arch': for (const p of [1, 7]) b.fill(a + p, h + 1, d + 2, a + p, h + 5, d + 2, R).fill(a + p, h + 1, d + 6, a + p, h + 5, d + 6, R); b.fill(a + 1, h + 5, d + 2, a + 7, h + 5, d + 2, R).fill(a + 1, h + 5, d + 6, a + 7, h + 5, d + 6, R).put(a + 4, h + 5, d + 2, S).put(a + 4, h + 5, d + 6, S); break;
        case 'gate': b.fill(a + 2, h + 1, d, a + 6, h + 4, d, W).put(a + 1, h + 2, d + 4, S).put(a + 7, h + 2, d + 4, S); break;
        case 'elder': for (const p of [1, 7]) for (const q of [1, 7]) b.fill(a + p, h + 1, d + q, a + p, h + 5, d + q, K).put(a + p, h + 3, d + q, S); b.mob('elder_guardian', a + 4, h + 2, d + 4); break;
        default: if ((c + r) & 1) b.put(a + 4, h + 5, d + 1, S).put(a + 4, h + 5, d + 7, S);
      }
      if (kind !== 'elder' && kind !== 'gate' && page.chance(where.x0, h, where.z0, 7) < 0.35) b.mob('guardian', a + 4, h + 3, d + 4);
    }
    // The heart: gold in dark stone, and light about it.
    b.fill(-3, 2, D0 + 17, 3, 12, D0 + 23, W).fill(-2, 4, D0 + 18, 2, 8, D0 + 22, K).fill(-1, 5, D0 + 19, 1, 7, D0 + 21, id('gold_block')).put(0, 6, D0 + 20, S).fill(0, 1, D0 + 20, 0, 3, D0 + 20, R);
    for (const p of [-3, 3]) for (const q of [17, 23]) b.fill(p, 2, D0 + q, p, 12, D0 + q, R).put(p, 6, D0 + q, S);
    // The wings, joined to the front by a colonnade.
    for (const m of [-1, 1]) {
      const A = (a: number) => m * a, fill = (a0: number, h0: number, d0: number, a1: number, h1: number, d1: number, p: number) => b.fill(A(a0), h0, d0, A(a1), h1, d1, p);
      fill(9, 1, 3, 27, 9, 12, P); fill(10, 2, 4, 26, 8, 11, W); fill(11, 10, 4, 25, 10, 11, R); fill(14, 11, 6, 22, 11, 9, P); b.put(A(18), 12, 7, S);
      fill(9, 8, 3, 27, 8, 3, K); fill(27, 8, 3, 27, 8, 12, K); fill(9, 2, 6, 9, 5, 9, W); fill(18, 2, 12, 18, 2, 12, P);
      for (const a of [9, 15, 21, 27]) { fill(a, 1, 3, a, 9, 3, R); fill(a, 1, 12, a, 9, 12, R); b.put(A(a), 10, 3, S); }
      for (const a of [13, 23]) for (const d of [5, 10]) fill(a, 2, d, a, 8, d, R), b.put(A(a), 5, d, S);
      fill(21, 2, 12, 21, 13, 15, P); b.mob('elder_guardian', A(18), 4, 8);
      for (const d of [4, 9]) { fill(6, 1, d, 6, 7, d, R); b.put(A(6), 8, d, S); }
      b.mob('guardian', A(25), 6, 30);
    }
    b.fill(-7, 8, 9, 7, 8, 9, R).fill(-7, 8, 4, 7, 8, 4, R);
  };
  return { parts: [{ box, draw }], heart: [s.x, y + 8, s.z] };
}
const id = block;

export const MONUMENTS: Kind[] = [{ name: 'ocean_monument', spacing: 32, separation: 5, salt: 10387313, triangular: true, biomes: /^deep_.*ocean$/, reach: 64, lay: monument }];
