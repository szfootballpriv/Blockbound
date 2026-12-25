import { MAX_Y, MIN_Y, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO, WORLD_HEIGHT } from './constants';
import { LIGHT_EMISSION, LIGHT_OPACITY } from './blocks';

/**
 * Sky and block light, following Java Edition rules:
 *  - Light levels are 0-15 and stored as one byte per block: sky << 4 | block.
 *  - Light spreads to the six neighbours, losing max(1, opacity) per step.
 *    Blocks with opacity 15 stop it completely.
 *  - Sky light of 15 travels straight down through fully clear blocks (opacity 0)
 *    without losing anything, so open sky lights the ground at 15.
 *  - Light-emitting blocks (lava) are sources of block light.
 *
 * `computeChunkLight` lights one column on its own: it is pure and runs in the
 * generator workers. `LightEngine` (main thread) owns cross-chunk work: when a
 * column is added it is "stitched" to its loaded neighbours, and block changes
 * are relit incrementally (removal, then spreading again), many at once where
 * many change at once.
 *
 * Storage per section: a 4096-byte array, or null plus a uniform fill byte
 * (sections fully in sky light, or fully dark under ground, cost nothing).
 */

export const FULL_SKY = 0xf0;
const VOL = SECTIONS_PER_CHUNK * SECTION_VOLUME; // index (y<<8)|(z<<4)|x, y counted from the bottom of the column

export interface ChunkLight {
  light: (Uint8Array | null)[];
  fill: Uint8Array; // per section uniform value when light[si] is null
}

let skyBuf: Uint8Array | null = null;
let blkBuf: Uint8Array | null = null;
let opBuf: Uint8Array | null = null;
let queue: Int32Array | null = null;

/** Light a single chunk column, treating everything outside it as dark. Without a sky only blocks give light. */
export function computeChunkLight(sections: (Uint16Array | null)[], hasSky = true): ChunkLight {
  skyBuf ??= new Uint8Array(VOL);
  blkBuf ??= new Uint8Array(VOL);
  opBuf ??= new Uint8Array(VOL);
  queue ??= new Int32Array(VOL * 2);
  const sky = skyBuf, blk = blkBuf, op = opBuf, q = queue;
  sky.fill(0);
  blk.fill(0);
  let top = -1;
  for (let si = SECTIONS_PER_CHUNK - 1; si >= 0; si--) if (sections[si]) { top = si; break; }
  const topY = (top + 1) * 16; // everything at or above is air and fully lit
  let qt = 0;
  // Opacity and emission.
  op.fill(0, 0, topY << 8);
  for (let si = 0; si <= top; si++) {
    const s = sections[si];
    if (!s) continue;
    const base = si * SECTION_VOLUME;
    for (let i = 0; i < SECTION_VOLUME; i++) {
      const id = s[i];
      if (id === 0) continue;
      op[base + i] = LIGHT_OPACITY[id];
      const e = LIGHT_EMISSION[id];
      if (e > 0) { blk[base + i] = e; q[qt++] = base + i; }
    }
  }
  // Block light BFS.
  bfs(blk, op, q, qt, false);
  // Sky: straight down from the top until the first non-clear block.
  if (hasSky) {
    const colTop = new Int16Array(256); // lowest y lit at 15 in each column
    for (let c = 0; c < 256; c++) {
      let y = topY - 1;
      while (y >= 0 && op[(y << 8) | c] === 0) { sky[(y << 8) | c] = 15; y--; }
      colTop[c] = y + 1;
    }
    sky.fill(15, topY << 8);
    // Seeds: 15-cells next to a darker column, and the bottom 15-cell of each column.
    qt = 0;
    for (let c = 0; c < 256; c++) {
      const x = c & 15, z = c >> 4;
      let hi = colTop[c];
      if (x > 0) hi = Math.max(hi, colTop[c - 1]);
      if (x < 15) hi = Math.max(hi, colTop[c + 1]);
      if (z > 0) hi = Math.max(hi, colTop[c - 16]);
      if (z < 15) hi = Math.max(hi, colTop[c + 16]);
      const lo = colTop[c];
      if (lo < WORLD_HEIGHT) q[qt++] = (lo << 8) | c; // lights the block below and its sides
      for (let y = lo + 1; y < hi; y++) q[qt++] = (y << 8) | c;
    }
    bfs(sky, op, q, qt, true);
  }
  // Pack into sections.
  const light: (Uint8Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
  const fill = new Uint8Array(SECTIONS_PER_CHUNK).fill(hasSky ? FULL_SKY : 0);
  for (let si = 0; si <= top; si++) {
    const base = si * SECTION_VOLUME;
    const first = (sky[base] << 4) | blk[base];
    let uniform = true;
    for (let i = 1; i < SECTION_VOLUME && uniform; i++) if (((sky[base + i] << 4) | blk[base + i]) !== first) uniform = false;
    if (uniform) { fill[si] = first; continue; }
    const a = new Uint8Array(SECTION_VOLUME);
    for (let i = 0; i < SECTION_VOLUME; i++) a[i] = (sky[base + i] << 4) | blk[base + i];
    light[si] = a;
  }
  return { light, fill };
}

function bfs(lv: Uint8Array, op: Uint8Array, q: Int32Array, qt: number, isSky: boolean): void {
  let qh = 0;
  const cap = q.length;
  while (qh !== qt) {
    const i = q[qh]; qh = qh + 1 === cap ? 0 : qh + 1;
    const l = lv[i];
    if (l <= 1) continue;
    const x = i & 15, z = (i >> 4) & 15, y = i >> 8;
    for (let d = 0; d < 6; d++) {
      let j: number;
      if (d === 0) { if (x === 15) continue; j = i + 1; }
      else if (d === 1) { if (x === 0) continue; j = i - 1; }
      else if (d === 2) { if (z === 15) continue; j = i + 16; }
      else if (d === 3) { if (z === 0) continue; j = i - 16; }
      else if (d === 4) { if (y === WORLD_HEIGHT - 1) continue; j = i + 256; }
      else { if (y === 0) continue; j = i - 256; }
      const o = op[j];
      if (o >= 15) continue;
      const nl = isSky && d === 5 && l === 15 && o === 0 ? 15 : l - (o > 1 ? o : 1);
      if (nl > lv[j]) {
        lv[j] = nl;
        q[qt] = j; qt = qt + 1 === cap ? 0 : qt + 1;
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Cross-chunk engine
// -----------------------------------------------------------------------------

/** Minimal view of a chunk column the engine needs. */
export interface LightChunk {
  readonly cx: number;
  readonly cz: number;
  readonly sections: (Uint16Array | null)[];
  readonly light: (Uint8Array | null)[];
  readonly lightFill: Uint8Array;
}

export interface LightWorld {
  getChunk(cx: number, cz: number): LightChunk | undefined;
}

const DX = [1, -1, 0, 0, 0, 0];
const DY = [0, 0, 0, 0, 1, -1];
const DZ = [0, 0, 1, -1, 0, 0];

/**
 * Cells waiting for their turn, kept by how bright they are. The brightest go
 * first, so that each cell is gone through once however many lights there are.
 */
class Buckets {
  readonly cells: Int32Array[] = Array.from({ length: 16 }, () => new Int32Array(96));
  readonly used = new Int32Array(16);
  push(l: number, x: number, y: number, z: number): void {
    const n = this.used[l];
    let a = this.cells[l];
    if (n === a.length) { const b = new Int32Array(n * 2); b.set(a); a = this.cells[l] = b; }
    a[n] = x; a[n + 1] = y; a[n + 2] = z;
    this.used[l] = n + 3;
  }
}

/** For a cell of a section: which neighbours' borders it is part of (1 west, 2 east, 4 north, 8 south, 16 below, 32 above); 64 is the section itself. */
const EDGES = new Uint8Array(SECTION_VOLUME);
for (let i = 0; i < SECTION_VOLUME; i++) {
  const x = i & 15, z = (i >> 4) & 15, y = i >> 8;
  EDGES[i] = 64 | (x === 0 ? 1 : 0) | (x === 15 ? 2 : 0) | (z === 0 ? 4 : 0) | (z === 15 ? 8 : 0) | (y === 0 ? 16 : 0) | (y === 15 ? 32 : 0);
}

/**
 * Main-thread light updates across loaded chunks. Changed sections are
 * reported through `onSectionChanged` so the renderer can remesh them.
 *
 * Between `hold` and `release` changed blocks are only written down, and all
 * of them are relit in one go: a wall of lamps that switches costs what its
 * light fills, not that times the lamps. Whoever asks for the light in the
 * meantime gets the right answer, for that settles what is written down first.
 */
export class LightEngine {
  private inc = new Buckets();
  private dec = new Buckets();
  /** The four chunks used last, by the lowest bit of their place: light goes to and fro over borders. */
  private near: (LightChunk | undefined)[] = [undefined, undefined, undefined, undefined];
  private changed = new Set<number>();
  /** Section keys (cx, sy, cz packed via `sectionKey`) touched by the last update. */
  onSectionsChanged: ((keys: Set<number>) => void) | null = null;
  private held = 0;
  /** Blocks changed since the last time things were settled: x, y, z and what was there. */
  private pending: number[] = [];

  constructor(private world: LightWorld, private hasSky = true) {}

  private chunkAt(x: number, z: number): LightChunk | undefined {
    const cx = x >> 4, cz = z >> 4, k = (cx & 1) | ((cz & 1) << 1), c = this.near[k];
    if (c && c.cx === cx && c.cz === cz) return c;
    const n = this.world.getChunk(cx, cz);
    if (n) this.near[k] = n;
    return n;
  }

  /** Forget the chunks used last (call when a chunk comes or goes). */
  forget(): void { this.near.fill(undefined); }

  private get(c: LightChunk, x: number, y: number, z: number, sky: boolean): number {
    const si = (y >> 4) + SECTION_ZERO;
    const a = c.light[si];
    const v = a ? a[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : c.lightFill[si];
    return sky ? v >> 4 : v & 15;
  }

  private set(c: LightChunk, x: number, y: number, z: number, sky: boolean, l: number): void {
    this.write(c, (y >> 4) + SECTION_ZERO, ((y & 15) << 8) | ((z & 15) << 4) | (x & 15), sky, l);
  }

  private write(c: LightChunk, si: number, i: number, sky: boolean, l: number): void {
    let a = c.light[si];
    if (!a) {
      a = new Uint8Array(SECTION_VOLUME).fill(c.lightFill[si]);
      c.light[si] = a;
    }
    a[i] = sky ? (a[i] & 0x0f) | (l << 4) : (a[i] & 0xf0) | l;
    // Which sections have changed. (The mesher samples a one-block border, so cells at the edge are part of the next one too.)
    const e = EDGES[i];
    if (c !== this.markChunk || si !== this.markSection) { this.markChunk = c; this.markSection = si; this.marked = 0; }
    if ((this.marked & e) === e) return;
    this.marked |= e;
    const ch = this.changed, { cx, cz } = c;
    ch.add(sectionKey(cx, si, cz));
    if (e & 1) ch.add(sectionKey(cx - 1, si, cz)); else if (e & 2) ch.add(sectionKey(cx + 1, si, cz));
    if (e & 4) ch.add(sectionKey(cx, si, cz - 1)); else if (e & 8) ch.add(sectionKey(cx, si, cz + 1));
    if (e & 16 && si > 0) ch.add(sectionKey(cx, si - 1, cz)); else if (e & 32 && si < SECTIONS_PER_CHUNK - 1) ch.add(sectionKey(cx, si + 1, cz));
  }
  private markChunk: LightChunk | null = null;
  private markSection = 0;
  private marked = 0;

  /** Read the packed light byte at world coordinates (full sky above the world, 0 when unloaded). */
  getPacked(x: number, y: number, z: number): number {
    if (this.pending.length > 0) this.settle();
    if (y >= MAX_Y) return this.hasSky ? FULL_SKY : 0;
    if (y < MIN_Y) return 0;
    const c = this.chunkAt(x, z);
    if (!c) return 0;
    const si = (y >> 4) + SECTION_ZERO;
    const a = c.light[si];
    return a ? a[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : c.lightFill[si];
  }

  /** Propagate light across the borders between `chunk` and its loaded neighbours. */
  stitch(chunk: LightChunk): void {
    this.settle();
    this.forget();
    const q = this.inc;
    for (let kind = this.hasSky ? 1 : 0; kind >= 0; kind--) {
      const sky = kind === 1;
      for (let d = 0; d < 4; d++) {
        const n = this.world.getChunk(chunk.cx + DX[d], chunk.cz + DZ[d]);
        if (!n) continue;
        const topA = topSection(chunk), topB = topSection(n);
        const maxY = Math.min(MAX_Y, MIN_Y + (Math.max(topA, topB) + 1) * 16);
        for (let y = MIN_Y; y < maxY; y++) {
          for (let t = 0; t < 16; t++) {
            // a: cell in `chunk` on side d; b: the facing cell in the neighbour.
            let ax: number, az: number, bx: number, bz: number;
            if (d === 0) { ax = 15; az = t; bx = 0; bz = t; }
            else if (d === 1) { ax = 0; az = t; bx = 15; bz = t; }
            else if (d === 2) { ax = t; az = 15; bx = t; bz = 0; }
            else { ax = t; az = 0; bx = t; bz = 15; }
            const la = this.get(chunk, ax, y, az, sky), lb = this.get(n, bx, y, bz, sky);
            if (la === lb) continue;
            if (la > lb + 1) q.push(la, chunk.cx * 16 + ax, y, chunk.cz * 16 + az);
            else if (lb > la + 1) q.push(lb, n.cx * 16 + bx, y, n.cz * 16 + bz);
          }
        }
      }
      this.propagate(sky);
    }
    this.report();
  }

  /** From here on changed blocks wait for `release` (or for somebody who asks). May be nested. */
  hold(): void { this.held++; }
  release(): void { if (--this.held === 0) this.settle(); }

  /**
   * Relight after the block at (x, y, z) changed from `prev` to `id`.
   * Returns without work when neither opacity nor emission changed.
   */
  onBlockChanged(x: number, y: number, z: number, prev: number, id: number): void {
    if (LIGHT_OPACITY[prev] === LIGHT_OPACITY[id] && LIGHT_EMISSION[prev] === LIGHT_EMISSION[id]) return;
    this.pending.push(x, y, z, prev);
    if (this.held === 0) this.settle();
  }

  /** Relight everything that has changed since the last time. */
  settle(): void {
    const p = this.pending;
    if (p.length === 0) return;
    this.pending = [];
    for (let kind = this.hasSky ? 1 : 0; kind >= 0; kind--) {
      const sky = kind === 1;
      // Darken first what was lit from or through the changed cells. (Written down twice, a cell is looked at twice: that does no harm.)
      for (let k = 0; k < p.length; k += 4) {
        const x = p[k], y = p[k + 1], z = p[k + 2], c = this.chunkAt(x, z);
        if (!c) continue;
        const id = blockAt(c, x, y, z), same = LIGHT_OPACITY[p[k + 3]] === LIGHT_OPACITY[id];
        if (same && sky) continue; // what shines is nothing to the sky
        const old = this.get(c, x, y, z, sky);
        // As dark to pass as before: its light only goes when it was its own, and it had more than it has now.
        if (old === 0 || (same && (LIGHT_EMISSION[id] >= old || LIGHT_EMISSION[p[k + 3]] < old))) continue;
        this.set(c, x, y, z, sky, 0);
        this.dec.push(old, x, y, z);
      }
      this.unpropagate(sky);
      // Then what they give themselves, and what comes in from beside them.
      for (let k = 0; k < p.length; k += 4) {
        const x = p[k], y = p[k + 1], z = p[k + 2], c = this.chunkAt(x, z);
        if (!c) continue;
        const id = blockAt(c, x, y, z);
        if (!sky) {
          const e = LIGHT_EMISSION[id];
          if (e > this.get(c, x, y, z, false)) { this.set(c, x, y, z, false, e); this.inc.push(e, x, y, z); }
        }
        if (LIGHT_OPACITY[p[k + 3]] === LIGHT_OPACITY[id] || LIGHT_OPACITY[id] >= 15) continue;
        for (let d = 0; d < 6; d++) {
          const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
          if (ny >= MAX_Y) { if (sky) this.inc.push(15, nx, ny, nz); continue; } // (the sky above the world)
          if (ny < MIN_Y) continue;
          const nc = this.chunkAt(nx, nz), l = nc ? this.get(nc, nx, ny, nz, sky) : 0;
          if (l > 1) this.inc.push(l, nx, ny, nz);
        }
      }
      this.propagate(sky);
    }
    this.report();
  }

  private report(): void {
    this.markChunk = null;
    if (this.changed.size === 0) return;
    const ch = this.changed;
    this.changed = new Set();
    this.onSectionsChanged?.(ch);
  }

  /** Increase pass: spread light from queued cells. */
  private propagate(sky: boolean): void {
    const q = this.inc;
    for (let l = 15; l > 1; l--) {
      // (More of the same brightness may come in on the way: sky light going down.)
      for (let h = 0; h < q.used[l]; h += 3) {
        const cells = q.cells[l], x = cells[h], y = cells[h + 1], z = cells[h + 2], c = this.chunkAt(x, z);
        if (!c) continue;
        const above = y >= MAX_Y, si = (y >> 4) + SECTION_ZERO, i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
        if (!above) {
          const a = c.light[si], v = a ? a[i] : c.lightFill[si];
          if ((sky ? v >> 4 : v & 15) !== l) continue; // brighter by now: it has had its turn
        }
        for (let d = above ? 5 : 0; d < 6; d++) {
          let nc: LightChunk | undefined = c, ns = si, j: number;
          if (d === 0) { if ((x & 15) < 15) j = i + 1; else { nc = this.chunkAt(x + 1, z); j = i - 15; } }
          else if (d === 1) { if ((x & 15) > 0) j = i - 1; else { nc = this.chunkAt(x - 1, z); j = i + 15; } }
          else if (d === 2) { if ((z & 15) < 15) j = i + 16; else { nc = this.chunkAt(x, z + 1); j = i - 240; } }
          else if (d === 3) { if ((z & 15) > 0) j = i - 16; else { nc = this.chunkAt(x, z - 1); j = i + 240; } }
          else if (d === 4) { if ((y & 15) < 15) j = i + 256; else { ns = si + 1; j = i - 3840; if (ns >= SECTIONS_PER_CHUNK) continue; } }
          else { if ((y & 15) > 0) j = i - 256; else { ns = si - 1; j = i + 3840; if (ns < 0) continue; } }
          if (!nc) continue;
          const s = nc.sections[ns], o = s ? LIGHT_OPACITY[s[j]] : 0;
          if (o >= 15) continue;
          const nl = sky && d === 5 && l === 15 && o === 0 ? 15 : l - (o > 1 ? o : 1), na = nc.light[ns], nv = na ? na[j] : nc.lightFill[ns];
          if (nl <= (sky ? nv >> 4 : nv & 15)) continue;
          this.write(nc, ns, j, sky, nl);
          if (nl > 1) q.push(nl, x + DX[d], y + DY[d], z + DZ[d]);
        }
      }
      q.used[l] = 0;
    }
    q.used[1] = 0;
  }

  /** Removal pass: clear light that depended on removed cells, queue re-light frontier. */
  private unpropagate(sky: boolean): void {
    const q = this.dec;
    for (let l = 15; l > 0; l--) {
      for (let h = 0; h < q.used[l]; h += 3) {
        const cells = q.cells[l], x = cells[h], y = cells[h + 1], z = cells[h + 2], c = this.chunkAt(x, z);
        if (!c) continue;
        const si = (y >> 4) + SECTION_ZERO, i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
        for (let d = 0; d < 6; d++) {
          let nc: LightChunk | undefined = c, ns = si, j: number;
          if (d === 0) { if ((x & 15) < 15) j = i + 1; else { nc = this.chunkAt(x + 1, z); j = i - 15; } }
          else if (d === 1) { if ((x & 15) > 0) j = i - 1; else { nc = this.chunkAt(x - 1, z); j = i + 15; } }
          else if (d === 2) { if ((z & 15) < 15) j = i + 16; else { nc = this.chunkAt(x, z + 1); j = i - 240; } }
          else if (d === 3) { if ((z & 15) > 0) j = i - 16; else { nc = this.chunkAt(x, z - 1); j = i + 240; } }
          else if (d === 4) { if ((y & 15) < 15) j = i + 256; else { ns = si + 1; j = i - 3840; if (ns >= SECTIONS_PER_CHUNK) continue; } }
          else { if ((y & 15) > 0) j = i - 256; else { ns = si - 1; j = i + 3840; if (ns < 0) continue; } }
          if (!nc) continue;
          const na = nc.light[ns], nv = na ? na[j] : nc.lightFill[ns], nl = sky ? nv >> 4 : nv & 15;
          if (nl === 0) continue;
          const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
          if (nl < l || (sky && d === 5 && l === 15 && nl === 15)) {
            // What shines keeps its own light; when that is all it had, nothing went.
            const s = nc.sections[ns], e = sky || !s ? 0 : LIGHT_EMISSION[s[j]];
            if (e < nl) { this.write(nc, ns, j, sky, e); q.push(nl, nx, ny, nz); }
            if (e > 1) this.inc.push(e, nx, ny, nz);
          } else if (nl > 1) this.inc.push(nl, nx, ny, nz);
        }
      }
      q.used[l] = 0;
    }
  }
}

function blockAt(c: LightChunk, x: number, y: number, z: number): number {
  const s = c.sections[(y >> 4) + SECTION_ZERO];
  return s ? s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : 0;
}

function topSection(c: LightChunk): number {
  for (let si = SECTIONS_PER_CHUNK - 1; si >= 0; si--) {
    if (c.sections[si] || c.light[si] || c.lightFill[si] !== FULL_SKY) return si;
  }
  return -1;
}

/** Same packing as ChunkRenderer keys: chunkKey * 32 + the place of the section in its chunk's list. */
export function sectionKey(cx: number, sy: number, cz: number): number {
  return ((cx + 0x200000) * 0x400000 + (cz + 0x200000)) * 32 + sy;
}
