import { Canvas, type Paint } from './Canvas';

/** What one stands on in Hole in the Wall. */
export const TOP = 80;

export interface Floor {
  /** Which pair of wall colours this map begins with (see PALETTES in mcc/walls.ts). */
  look: number;
  /** When a cell goes: 0 never, 1 to 4 with each time it gets faster; null: there is no floor there. */
  stage(x: number, z: number): number | null;
  top: Paint; under: Paint;
}
/** The platform in the air, up to eight blocks each way from the middle. Below it is nothing to stand on. */
export function platform(c: Canvas, f: Floor): void {
  c.mark('mid', 0, TOP, 0, { tag: String(f.look) });
  for (let z = -8; z <= 8; z++) for (let x = -8; x <= 8; x++) {
    const s = f.stage(x, z);
    if (s === null) continue;
    c.set(x, TOP - 1, z, f.top); c.set(x, TOP - 2, z, f.under);
    c.mark('cell', x, TOP, z, { of: s });
  }
}
/** Where those who are out look on from. */
export function seats(c: Canvas, x: number, y: number, z: number): void { c.mark('watch', x, y, z, { yaw: Math.atan2(x, z) }); }

/** The four sides walls come from: whatever is drawn is drawn once, as if to the north, and put on all four. `a`: across, `d`: how far out. */
export function sides(draw: (put: (a: number, y: number, d: number, p: Paint) => void, side: 0 | 1 | 2 | 3) => void, c: Canvas): void {
  for (const s of [0, 1, 2, 3] as const) draw((a, y, d, p) => { const [x, z] = s === 0 ? [a, -d] : s === 1 ? [d, a] : s === 2 ? [-a, d] : [-d, -a]; c.set(x, y, z, p); }, s);
}
export type Put = (a: number, y: number, d: number, p: Paint) => void;
/** A box in a side's own places. */
export function block(put: Put, a0: number, y0: number, d0: number, a1: number, y1: number, d1: number, p: Paint): void { for (let y = y0; y <= y1; y++) for (let d = d0; d <= d1; d++) for (let a = a0; a <= a1; a++) put(a, y, d, p); }

/** A line of blocks between two places. */
export function line(c: Canvas, a: readonly [number, number, number], b: readonly [number, number, number], p: Paint, r = 0): void {
  const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) * 1.3) || 1;
  for (let i = 0; i <= n; i++) { const x = Math.round(a[0] + (b[0] - a[0]) * i / n), y = Math.round(a[1] + (b[1] - a[1]) * i / n), z = Math.round(a[2] + (b[2] - a[2]) * i / n); if (r > 0) c.ball(x, y, z, r, p); else c.set(x, y, z, p); }
}
/** A picture of blocks that stands upright and looks at the middle; each letter a colour. */
export function sprite(c: Canvas, rows: readonly string[], colours: Record<string, string>, x: number, y: number, z: number, along: 'x' | 'z', size = 1): void {
  rows.forEach((row, r) => { for (let i = 0; i < row.length; i++) { const p = colours[row[i]]; if (!p) continue; for (let u = 0; u < size; u++) for (let v = 0; v < size; v++) { const o = Math.round((i - row.length / 2) * size) + u, h = y + (rows.length - 1 - r) * size + v; if (along === 'x') c.set(x + o, h, z, p); else c.set(x, h, z + o, p); } } });
}
