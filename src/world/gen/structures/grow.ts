import type { Horizontal } from '../../blocks';
import type { Random } from '../random';
import type { Part } from './index';
import { Brush, Frame, meets, OPPOSITE, type Box, type Page } from './page';

/**
 * Halls that grow: a first piece, and at each of its ways out another one,
 * as long as there is room (vanilla StructurePiecesBuilder and jigsaws). A
 * piece is entered at (0, 0, 0) of its frame and goes on to the back.
 */
export interface Way { a: number; h: number; d: number; /** The way one leaves by, as the piece sees it: 'north' is straight on. */ to: Horizontal; /** Only pieces with this mark fit. */ kind?: string; /** What the whole is strung on: goes on before anything else does. */ lead?: boolean }
export interface Mold<T = undefined> {
  name: string; weight: number;
  /** At most so many of them. */
  most?: number;
  /** Not before so many steps from the start. */
  after?: number;
  marks?: string[];
  /** What it takes up: from left, bottom, front to right, top, back. */
  size: [a0: number, h0: number, d0: number, a1: number, h1: number, d1: number];
  ways: Way[];
  draw(b: Brush, g: Grown<T>, page: Page): void;
}
export interface Grown<T = undefined> { mold: Mold<T>; f: Frame; box: Box; /** Which of its ways out lead on. */ open: boolean[]; step: number; seed: number; with: T }
export interface Soil<T> { molds: readonly Mold<T>[]; r: Random; /** At most so many pieces, steps from the start and blocks from it. */ most: number; steps: number; reach: number; fits(b: Box): boolean; with: T; /** Free air between two pieces that do not belong together. */ gap?: number; /** What closes a way that found nothing better. */ last?: Mold<T>[] }

const near = (b: Box, g: number): Box => ({ x0: b.x0 - g, y0: b.y0 - g, z0: b.z0 - g, x1: b.x1 + g, y1: b.y1 + g, z1: b.z1 + g });
export function grow<T>(first: Mold<T>, at: Frame, s: Soil<T>): Grown<T>[] {
  const { r } = s, all: Grown<T>[] = [], count = new Map<string, number>(), seat = (m: Mold<T>, f: Frame): Box => f.box(...m.size);
  const add = (m: Mold<T>, f: Frame, step: number): Grown<T> => { const g = { mold: m, f, box: seat(m, f), open: m.ways.map(() => false), step, seed: r.nextUint(), with: s.with }; all.push(g); count.set(m.name, (count.get(m.name) ?? 0) + 1); return g; };
  const line: { from: Grown<T>; i: number }[] = [], ends = (g: Grown<T>) => { const n = g.mold.ways.map((_, i) => ({ from: g, i })); for (let i = n.length - 1; i > 0; i--) { const j = r.nextInt(i + 1); [n[i], n[j]] = [n[j], n[i]]; } line.push(...n); };
  ends(add(first, at, 0));
  const place = (from: Grown<T>, i: number, molds: readonly Mold<T>[]): boolean => {
    const w = from.mold.ways[i], [x, y, z] = from.f.at(w.a, w.h, w.d), on = from.f.way(w.to), f = new Frame(x, y, z, OPPOSITE[on], r.next() < 0.5);
    let left = molds.filter((m) => m.weight > 0 && (m.most === undefined || (count.get(m.name) ?? 0) < m.most) && (m.after ?? 0) <= from.step && (w.kind === undefined ? !m.marks : m.marks?.includes(w.kind)) && (m.name !== from.mold.name || m.weight > 9));
    while (left.length) {
      let roll = r.next() * left.reduce((n, m) => n + m.weight, 0), m = left[left.length - 1];
      for (const o of left) if ((roll -= o.weight) < 0) { m = o; break; }
      const box = seat(m, f), wide = near(box, s.gap ?? 0);
      if (Math.max(Math.abs((box.x0 + box.x1) / 2 - at.x), Math.abs((box.z0 + box.z1) / 2 - at.z)) <= s.reach && !all.some((o) => meets(o.box, o === from ? box : wide)) && s.fits(box)) { from.open[i] = true; ends(add(m, f, from.step + 1)); return true; }
      left = left.filter((o) => o !== m);
    }
    return false;
  };
  while (line.length && all.length < s.most) {
    // Mostly the oldest end first, so that it spreads to all sides.
    const lead = line.findIndex((e) => e.from.mold.ways[e.i].lead), { from, i } = line.splice(lead >= 0 ? lead : r.next() < 0.75 ? 0 : r.nextInt(line.length), 1)[0];
    if (from.step >= s.steps || !place(from, i, s.molds)) if (s.last) place(from, i, s.last);
  }
  if (s.last) for (const { from, i } of line) place(from, i, s.last);
  return all;
}
/** The pieces as parts of a plan. */
export const partsOf = <T>(all: Grown<T>[], loose = false): Part[] => all.map((g) => ({ name: g.mold.name, box: g.box, draw: (page) => g.mold.draw(new Brush(page, g.f), g, page), ...(loose ? { loose } : {}) }));
