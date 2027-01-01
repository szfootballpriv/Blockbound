import type { Box } from './moving';

/**
 * Walls that glide through the world without being blocks of it: for the
 * minigame in which one has to be where the hole is. Where one is at any tick
 * follows from a few numbers that whoever decides it (the server) makes up
 * beforehand and tells everybody once; every copy of the world then moves it
 * by itself, in step with the server's ticks.
 */

/** Which side it comes from: 0 north, 1 east, 2 south, 3 west. */
export type Side = 0 | 1 | 2 | 3;
export interface Glider {
  readonly id: number;
  readonly side: Side;
  /** Row by row from the floor up, a bit for every cell that is solid; the first bit is the one farthest to the west, or to the north. */
  readonly rows: readonly number[];
  /** Its way: tick, place, tick, place... The place is how far its middle is past the middle of the floor, the way it goes (so it begins below zero). */
  readonly way: readonly number[];
  /** From this tick on it has other holes. */
  readonly next?: { readonly at: number; readonly rows: readonly number[] };
  /** It swings round the floor to another side between these ticks. */
  readonly turn?: { readonly from: number; readonly to: number; readonly side: Side };
  /** How it looks (see PALETTES in mcc/walls.ts). */
  readonly look: number;
}

/** Which way a wall from this side goes. */
export const GO_X = [0, -1, 0, 1] as const, GO_Z = [1, 0, -1, 0] as const;
/** Half of how thick one is, and how wide a body is. */
export const THICK = 0.5;
const BODY = 0.3;

/** Where it is at a tick (in between as well); null: not there yet, or gone. */
export function placeAt(g: Glider, t: number): number | null {
  const w = g.way, n = w.length;
  if (t < w[0] || t > w[n - 2]) return null;
  for (let i = 2; i < n; i += 2) if (t <= w[i]) { const t0 = w[i - 2]; return w[i] === t0 ? w[i + 1] : w[i - 1] + (w[i + 1] - w[i - 1]) * (t - t0) / (w[i] - t0); }
  return w[n - 1];
}
export const rowsAt = (g: Glider, t: number): readonly number[] => (g.next && t >= g.next.at ? g.next.rows : g.rows);
/** From which side it comes at a tick; null: it is just swinging round, and touches nobody. */
export const sideAt = (g: Glider, t: number): Side | null => (!g.turn || t < g.turn.from ? g.side : t >= g.turn.to ? g.turn.side : null);

/** A body that walls push. */
export interface Pushed { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround?: boolean }

/** So far into a cell sideways (or its edge from above) one is helped round it, rather than pushed back. */
const EASE = 0.16, DUCK = 0.3;
export const LIFT = 0.36;

/** All of them in one world. */
export class Gliders {
  /** Each match has its own, round its own floor. */
  readonly fields = new Map<string, GliderField>();
  get size(): number { let n = 0; for (const f of this.fields.values()) n += f.all.length; return n; }
  /** Not looked at just now (by whoever looks at them in another way). */
  off = false;
  near(x: number, z: number): GliderField | null { for (const f of this.fields.values()) if (Math.abs(x - f.x) < 48 && Math.abs(z - f.z) < 48) return f; return null; }
  collide(box: Box, out: Box[]): void { if (this.off) return; for (const f of this.fields.values()) if (f.all.length && Math.abs(box.minX - f.x) < 48 && Math.abs(box.minZ - f.z) < 48) f.collide(box, out, f.tick); }
}

export class GliderField {
  all: readonly Glider[] = [];
  /** The tick its walls are at, and the one they were at before. */
  tick = 0;
  was = 0;
  /** On to that tick: back never, and not all at once (the line to the server may have stood still). */
  to(t: number): void { this.was = this.tick; if (t > this.tick || t < this.tick - 60) this.tick = t; if (this.tick - this.was > 60 || this.tick < this.was) this.was = this.tick; }
  /** `x`, `z`: the middle of the floor; `y`: what one stands on there; `half`: cells from the middle to the end of a wall. */
  constructor(readonly x: number, readonly y: number, readonly z: number, readonly half: number) {}

  /** What is solid of a wall within a box at a tick, in the world. */
  private *cells(g: Glider, t: number, box: Box): Generator<Box> {
    const d = placeAt(g, t), side = d === null ? null : sideAt(g, t);
    if (d === null || side === null) return;
    const alongZ = side % 2 === 0, sign = alongZ ? GO_Z[side] : GO_X[side], mid = (alongZ ? this.z : this.x) + sign * d;
    if ((alongZ ? box.minZ : box.minX) >= mid + THICK || (alongZ ? box.maxZ : box.maxX) <= mid - THICK) return;
    const rows = rowsAt(g, t), base = (alongZ ? this.x : this.z) - 0.5 - this.half, a0 = alongZ ? box.minX : box.minZ, a1 = alongZ ? box.maxX : box.maxZ;
    const i0 = Math.max(0, Math.floor(a0 - base)), i1 = Math.min(this.half * 2, Math.ceil(a1 - base) - 1), h0 = Math.max(0, Math.floor(box.minY - this.y)), h1 = Math.min(rows.length - 1, Math.ceil(box.maxY - this.y) - 1);
    for (let h = h0; h <= h1; h++) for (let i = i0; i <= i1; i++) {
      if (!(rows[h] >> i & 1)) continue;
      const c = alongZ ? { minX: base + i, maxX: base + i + 1, minZ: mid - THICK, maxZ: mid + THICK } : { minZ: base + i, maxZ: base + i + 1, minX: mid - THICK, maxX: mid + THICK };
      yield { ...c, minY: this.y + h, maxY: this.y + h + 1 };
    }
  }
  collide(box: Box, out: Box[], t: number): void { for (const g of this.all) for (const c of this.cells(g, t, box)) out.push(c); }

  /** Would a body be in one of them at this tick, by more than `slack` all round? */
  within(x: number, y: number, z: number, height: number, t: number, slack: number): boolean {
    const r = BODY - slack, box = { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: y + Math.min(slack * 2, 0.4), maxY: y + height - Math.min(slack * 2, 0.4) };
    for (const g of this.all) for (const _ of this.cells(g, t, box)) { void _; return true; }
    return false;
  }
  /** Is there one a body could be touched by at a tick, or a moment before? How far it goes in a tick, or null. */
  beside(x: number, y: number, z: number, t: number, since = t - 1): number | null {
    if (y > this.y + 8 || y < this.y - 3) return null;
    let out: number | null = null;
    for (const g of this.all) for (const u of [t, since]) {
      const d = placeAt(g, u), side = d === null ? null : sideAt(g, u);
      if (d === null || side === null) continue;
      const along = side % 2 === 0 ? (z - this.z) * GO_Z[side] : (x - this.x) * GO_X[side], across = side % 2 === 0 ? x - this.x : z - this.z;
      if (Math.abs(along - d) < 1.7 && Math.abs(across) < this.half + 1.4) out = Math.max(out ?? 0, Math.abs((placeAt(g, t) ?? d) - (placeAt(g, since) ?? d)));
    }
    return out;
  }

  /**
   * The walls went on by a tick: whoever is in front of one goes with it.
   * `move` takes a body some way, as far as the world lets it. Small things
   * are forgiven: with a foot just below an edge one is lifted over it, and
   * with a shoulder in the frame of a hole one slips into it.
   */
  shove(b: Pushed, height: number, move: (b: Pushed, dx: number, dy: number, dz: number) => void): boolean {
    if (Math.abs(b.x - this.x) > this.half + 2 && Math.abs(b.z - this.z) > this.half + 2) return false;
    // (One may push them in front of another: then once more, until neither has them.)
    const by = this.pushed(b, height, move);
    if (by > 1) this.pushed(b, height, move);
    return by > 0;
  }
  private pushed(b: Pushed, height: number, move: (b: Pushed, dx: number, dy: number, dz: number) => void): number {
    const t = this.tick;
    let any = 0;
    for (const g of this.all) {
      const d = placeAt(g, t), side = d === null ? null : sideAt(g, t);
      if (d === null || side === null) continue;
      const before = placeAt(g, this.was) ?? d, alongZ = side % 2 === 0, sign = alongZ ? GO_Z[side] : GO_X[side];
      const along = () => (alongZ ? (b.z - this.z) : (b.x - this.x)) * sign, box = (): Box => ({ minX: b.x - BODY, maxX: b.x + BODY, minZ: b.z - BODY, maxZ: b.z + BODY, minY: b.y, maxY: b.y + height });
      if (Math.abs(along() - d) >= THICK + BODY - 1e-6) continue;
      const hit = [...this.cells(g, t, { ...box(), minY: b.y + 1e-4, maxY: b.y + height - 1e-4 })];
      if (!hit.length) continue;
      const top = Math.max(...hit.map((c) => c.maxY)), low = Math.min(...hit.map((c) => c.minY)), goes = d - before;
      // Over the edge of a sill, or under the edge of what is above.
      if (top - b.y <= LIFT && !this.solid(g, t, b, top - b.y + 1e-3, height)) { move(b, 0, top - b.y + 1e-3, 0); if (b.vy < 0) b.vy = 0; any++; continue; }
      if (b.y + height - low <= DUCK && !b.onGround && !this.solid(g, t, b, low - b.y - height - 1e-3, height)) { move(b, 0, low - b.y - height - 1e-3, 0); if (b.vy > 0) b.vy = 0; any++; continue; }
      // Into the hole beside which one stands.
      const a = alongZ ? 'x' : 'z', lo = Math.max(...hit.map((c) => (alongZ ? c.maxX : c.maxZ))) - (b[a] - BODY), hi = b[a] + BODY - Math.min(...hit.map((c) => (alongZ ? c.minX : c.minZ)));
      const aside = lo <= EASE && lo <= hi ? lo + 1e-3 : hi <= EASE ? -hi - 1e-3 : 0;
      if (aside) { const at = { ...b, [a]: b[a] + aside }; if (!this.solid(g, t, at, 0, height)) { if (alongZ) move(b, aside, 0, 0); else move(b, 0, 0, aside); any++; continue; } }
      // Ahead of it: it takes them along. Behind it: they are not to be drawn into it.
      const ahead = along() >= (goes < 0 ? d : before) ? 1 : -1, by = ahead > 0 ? d + THICK + BODY - along() : along() - (d - THICK - BODY), way = (ahead > 0 ? by : -by) * sign;
      if (by <= 0) continue;
      const much = Math.sign(way) * Math.min(Math.abs(way) + 1e-3, Math.max(0.5, Math.abs(goes) + 0.1));
      if (alongZ) { move(b, 0, 0, much); if (b.vz * much < 0) b.vz = 0; } else { move(b, much, 0, 0); if (b.vx * much < 0) b.vx = 0; }
      any++;
    }
    return any;
  }
  private solid(g: Glider, t: number, b: { x: number; y: number; z: number }, up: number, height: number): boolean {
    for (const _ of this.cells(g, t, { minX: b.x - BODY + 1e-4, maxX: b.x + BODY - 1e-4, minZ: b.z - BODY + 1e-4, maxZ: b.z + BODY - 1e-4, minY: b.y + up + 1e-4, maxY: b.y + up + height - 1e-4 })) { void _; return true; }
    return false;
  }
}
