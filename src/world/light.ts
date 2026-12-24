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
 * are relit incrementally (vanilla-style removal then re-propagation BFS).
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

/** Growable queue of (x, y, z, level) entries. */
class Queue {
  x = new Int32Array(1024);
  y = new Int32Array(1024);
  z = new Int32Array(1024);
  l = new Uint8Array(1024);
  head = 0;
  tail = 0;
  push(x: number, y: number, z: number, l: number): void {
    if (this.tail === this.x.length) {
      if (this.head > 0) {
        this.x.copyWithin(0, this.head, this.tail); this.y.copyWithin(0, this.head, this.tail);
        this.z.copyWithin(0, this.head, this.tail); this.l.copyWithin(0, this.head, this.tail);
        this.tail -= this.head; this.head = 0;
      }
      if (this.tail === this.x.length) {
        const n = this.x.length * 2;
        const g = <T extends Int32Array | Uint8Array>(a: T, C: new (n: number) => T) => { const b = new C(n); b.set(a); return b; };
        this.x = g(this.x, Int32Array); this.y = g(this.y, Int32Array); this.z = g(this.z, Int32Array); this.l = g(this.l, Uint8Array);
      }
    }
    const t = this.tail++;
    this.x[t] = x; this.y[t] = y; this.z[t] = z; this.l[t] = l;
  }
  get empty(): boolean { return this.head === this.tail; }
  clear(): void { this.head = this.tail = 0; }
}

/**
 * Main-thread light updates across loaded chunks. Changed sections are
 * reported through `onSectionChanged` so the renderer can remesh them.
 */
export class LightEngine {
  private inc = new Queue();
  private dec = new Queue();
  private lastChunk: LightChunk | undefined;
  private changed = new Set<number>();
  /** Section keys (cx, sy, cz packed via `sectionKey`) touched by the last update. */
  onSectionsChanged: ((keys: Set<number>) => void) | null = null;

  /** Which lights there are: sky (true) and blocks. */
  private readonly kinds: boolean[];

  constructor(private world: LightWorld, private hasSky = true) { this.kinds = hasSky ? [true, false] : [false]; }

  private chunkAt(x: number, z: number): LightChunk | undefined {
    const cx = x >> 4, cz = z >> 4;
    const c = this.lastChunk;
    if (c && c.cx === cx && c.cz === cz) return c;
    const n = this.world.getChunk(cx, cz);
    if (n) this.lastChunk = n;
    return n;
  }

  /** Forget a cached chunk reference (call when a chunk is removed). */
  forget(): void { this.lastChunk = undefined; }

  private opacityAt(c: LightChunk, x: number, y: number, z: number): number {
    const s = c.sections[(y >> 4) + SECTION_ZERO];
    return s ? LIGHT_OPACITY[s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)]] : 0;
  }

  private get(c: LightChunk, x: number, y: number, z: number, sky: boolean): number {
    const si = (y >> 4) + SECTION_ZERO;
    const a = c.light[si];
    const v = a ? a[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : c.lightFill[si];
    return sky ? v >> 4 : v & 15;
  }

  private set(c: LightChunk, x: number, y: number, z: number, sky: boolean, l: number): void {
    const si = (y >> 4) + SECTION_ZERO;
    let a = c.light[si];
    if (!a) {
      a = new Uint8Array(SECTION_VOLUME).fill(c.lightFill[si]);
      c.light[si] = a;
    }
    const i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
    a[i] = sky ? (a[i] & 0x0f) | (l << 4) : (a[i] & 0xf0) | l;
    this.markChanged(c.cx, si, c.cz, x & 15, y & 15, z & 15);
  }

  private markChanged(cx: number, sy: number, cz: number, lx: number, ly: number, lz: number): void {
    const ch = this.changed;
    ch.add(sectionKey(cx, sy, cz));
    // The mesher samples a one-block border, so border cells also affect neighbours.
    if (lx === 0) ch.add(sectionKey(cx - 1, sy, cz)); else if (lx === 15) ch.add(sectionKey(cx + 1, sy, cz));
    if (lz === 0) ch.add(sectionKey(cx, sy, cz - 1)); else if (lz === 15) ch.add(sectionKey(cx, sy, cz + 1));
    if (ly === 0 && sy > 0) ch.add(sectionKey(cx, sy - 1, cz)); else if (ly === 15 && sy < SECTIONS_PER_CHUNK - 1) ch.add(sectionKey(cx, sy + 1, cz));
  }

  /** Read the packed light byte at world coordinates (full sky above the world, 0 when unloaded). */
  getPacked(x: number, y: number, z: number): number {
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
    this.lastChunk = undefined;
    for (const sky of this.kinds) {
      const q = this.inc;
      q.clear();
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
            if (la > lb + 1) q.push(chunk.cx * 16 + ax, y, chunk.cz * 16 + az, la);
            else if (lb > la + 1) q.push(n.cx * 16 + bx, y, n.cz * 16 + bz, lb);
          }
        }
      }
      this.propagate(sky);
    }
    this.flush();
  }

  /**
   * Relight after the block at (x, y, z) changed from `prev` to `id`.
   * Returns without work when neither opacity nor emission changed.
   */
  onBlockChanged(x: number, y: number, z: number, prev: number, id: number): void {
    if (LIGHT_OPACITY[prev] === LIGHT_OPACITY[id] && LIGHT_EMISSION[prev] === LIGHT_EMISSION[id]) return;
    const c = this.chunkAt(x, z);
    if (!c) return;
    for (const sky of this.kinds) {
      const old = this.get(c, x, y, z, sky);
      this.inc.clear();
      this.dec.clear();
      if (old > 0) {
        this.set(c, x, y, z, sky, 0);
        this.dec.push(x, y, z, old);
        this.unpropagate(sky);
      }
      // Re-seed the cell from its neighbours and its own emission.
      if (!sky && LIGHT_EMISSION[id] > 0) {
        this.set(c, x, y, z, false, LIGHT_EMISSION[id]);
        this.inc.push(x, y, z, LIGHT_EMISSION[id]);
      }
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (ny >= MAX_Y) {
          if (sky) this.inc.push(nx, ny, nz, 15); // virtual sky cell above the world
          continue;
        }
        if (ny < MIN_Y) continue;
        const nc = this.chunkAt(nx, nz);
        if (!nc) continue;
        const l = this.get(nc, nx, ny, nz, sky);
        if (l > 1 || (sky && l === 15)) this.inc.push(nx, ny, nz, l);
      }
      this.propagate(sky);
    }
    this.flush();
  }

  private flush(): void {
    if (this.changed.size === 0) return;
    const ch = this.changed;
    this.changed = new Set();
    this.onSectionsChanged?.(ch);
  }

  /** Increase pass: spread light from queued cells. */
  private propagate(sky: boolean): void {
    const q = this.inc;
    while (!q.empty) {
      const h = q.head++;
      const x = q.x[h], y = q.y[h], z = q.z[h];
      let l: number;
      if (y >= MAX_Y) l = 15;
      else {
        const c = this.chunkAt(x, z);
        if (!c) continue;
        l = this.get(c, x, y, z, sky);
      }
      if (l <= 1) continue;
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (ny < MIN_Y || ny >= MAX_Y) continue;
        const nc = this.chunkAt(nx, nz);
        if (!nc) continue;
        const o = this.opacityAt(nc, nx, ny, nz);
        if (o >= 15) continue;
        const nl = sky && d === 5 && l === 15 && o === 0 ? 15 : l - (o > 1 ? o : 1);
        if (nl > this.get(nc, nx, ny, nz, sky)) {
          this.set(nc, nx, ny, nz, sky, nl);
          q.push(nx, ny, nz, nl);
        }
      }
    }
    q.clear();
  }

  /** Removal pass: clear light that depended on removed cells, queue re-light frontier. */
  private unpropagate(sky: boolean): void {
    const q = this.dec;
    while (!q.empty) {
      const h = q.head++;
      const x = q.x[h], y = q.y[h], z = q.z[h], l = q.l[h];
      for (let d = 0; d < 6; d++) {
        const nx = x + DX[d], ny = y + DY[d], nz = z + DZ[d];
        if (ny < MIN_Y || ny >= MAX_Y) continue;
        const nc = this.chunkAt(nx, nz);
        if (!nc) continue;
        const nl = this.get(nc, nx, ny, nz, sky);
        if (nl === 0) continue;
        const dependent = nl < l || (sky && d === 5 && l === 15 && nl === 15);
        if (dependent) {
          // Emitters keep their own light.
          const e = sky ? 0 : LIGHT_EMISSION[blockAt(nc, nx, ny, nz)];
          this.set(nc, nx, ny, nz, sky, e);
          q.push(nx, ny, nz, nl);
          if (e > 0) this.inc.push(nx, ny, nz, e);
        } else {
          this.inc.push(nx, ny, nz, nl);
        }
      }
    }
    q.clear();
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
