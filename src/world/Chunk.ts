import {
  CHUNK_SIZE, COLUMN_AREA, MAX_Y, MIN_Y, SECTIONS_PER_CHUNK, SECTION_SIZE, SECTION_VOLUME, SECTION_ZERO,
  columnIndex, sectionIndex,
} from './constants';
import type { Remains as Left } from './gen/structures/page';
import { AIR, IS_OPAQUE } from './blocks';
import { computeChunkLight, type ChunkLight } from './light';
import type { PendingTick } from './ticks';
import { RANDOM_TICKING } from './restless';

/** Entities and block entities travel with chunks as plain JSON-safe data (see server/). */
export interface SavedEntityData { kind: string; [k: string]: unknown }
export interface SavedBlockEntityData { type: string; x: number; y: number; z: number; [k: string]: unknown }

/**
 * A chunk column: 16 x 16 blocks from MIN_Y to MAX_Y, split into 16^3 sections,
 * the lowest first.
 * Sections that are entirely air are stored as `null` to save memory.
 *
 * Block values are numeric runtime ids (Uint16 leaves room for block states).
 */
export class Chunk {
  readonly cx: number;
  readonly cz: number;
  readonly sections: (Uint16Array | null)[];
  /** Number of non-air blocks in each section (for fast empty checks). */
  readonly sectionCounts: Uint16Array;
  /**
   * Per column: y of the highest opaque block + 1 (MIN_Y when the column has none).
   * Used for sky light and spawn finding.
   */
  readonly heightmap: Int16Array;
  readonly biomes: Uint8Array;
  /** Packed light per section (sky << 4 | block); null = uniform `lightFill[si]`. See world/light.ts. */
  readonly light: (Uint8Array | null)[];
  readonly lightFill: Uint8Array;
  /** Scheduled block ticks waiting for this chunk to be (re)loaded; see world/ticks.ts. */
  pendingTicks: PendingTick[] | null = null;
  /**
   * Entities stored with the chunk: filled from storage before the chunk is
   * added (the server takes them), or by the server before saving/unloading.
   */
  entities: SavedEntityData[] | null = null;
  /** The stored copy of this chunk holds entities (so an empty list must be saved too). */
  hasSavedEntities = false;
  /** Block entities (furnaces), handled like `entities`. */
  blockEntities: SavedBlockEntityData[] | null = null;
  /** Those who live in a structure here; they come with the chunk when it is new. */
  born: Left['mobs'] | null = null;
  /** Per section: has there been a block in it that takes random ticks (0 or 1)? The others need none. */
  readonly restless = new Uint8Array(SECTIONS_PER_CHUNK);
  /** Read from a save made before the world went below y 0: what is under it is still to be put there (see world/deepen.ts). */
  shallow = false;
  /** Changed since last save. */
  dirty = false;
  /** Has ever been changed from generated state (therefore lives in storage). */
  modified = false;

  /**
   * `light` is the column's own light from computeChunkLight (computed here
   * when omitted). It is stitched to neighbours when added to a World.
   * `hasSky`: false in a dimension the sky does not light.
   */
  constructor(cx: number, cz: number, sections?: (Uint16Array | null)[], biomes?: Uint8Array, light?: ChunkLight, readonly hasSky = true) {
    this.cx = cx;
    this.cz = cz;
    this.sections = sections ?? new Array(SECTIONS_PER_CHUNK).fill(null);
    this.sectionCounts = new Uint16Array(SECTIONS_PER_CHUNK);
    this.heightmap = new Int16Array(COLUMN_AREA);
    this.biomes = biomes ?? new Uint8Array(COLUMN_AREA);
    this.recount();
    this.recomputeHeightmap();
    const l = light ?? computeChunkLight(this.sections, hasSky);
    this.light = l.light;
    this.lightFill = l.fill;
  }

  /** Recompute this column's light from scratch (ignores neighbours). */
  relight(): void {
    const l = computeChunkLight(this.sections, this.hasSky);
    for (let si = 0; si < SECTIONS_PER_CHUNK; si++) { this.light[si] = l.light[si]; this.lightFill[si] = l.fill[si]; }
  }

  /** Packed light byte (sky << 4 | block) at local coordinates. */
  getLight(x: number, y: number, z: number): number {
    if (y >= MAX_Y) return this.hasSky ? 0xf0 : 0;
    if (y < MIN_Y) return 0;
    const si = (y >> 4) + SECTION_ZERO, a = this.light[si];
    return a ? a[sectionIndex(x, y & 15, z)] : this.lightFill[si];
  }

  /** Local coordinates: x,z in [0,16), y in [MIN_Y,MAX_Y). */
  get(x: number, y: number, z: number): number {
    if (y < MIN_Y || y >= MAX_Y) return AIR;
    const s = this.sections[(y >> 4) + SECTION_ZERO];
    return s ? s[sectionIndex(x, y & 15, z)] : AIR;
  }

  /** Returns the previous block id. */
  set(x: number, y: number, z: number, id: number): number {
    if (y < MIN_Y || y >= MAX_Y) return AIR;
    const si = (y >> 4) + SECTION_ZERO;
    let s = this.sections[si];
    if (!s) {
      if (id === AIR) return AIR;
      s = new Uint16Array(SECTION_VOLUME);
      this.sections[si] = s;
    }
    const idx = sectionIndex(x, y & 15, z);
    const prev = s[idx];
    if (prev === id) return prev;
    s[idx] = id;
    if (RANDOM_TICKING[id]) this.restless[si] = 1;
    if (prev === AIR) this.sectionCounts[si]++;
    else if (id === AIR) this.sectionCounts[si]--;
    if (this.sectionCounts[si] === 0) this.sections[si] = null;
    this.updateHeight(x, y, z, id);
    return prev;
  }

  getHeight(x: number, z: number): number {
    return this.heightmap[columnIndex(x, z)];
  }

  getBiome(x: number, z: number): number {
    return this.biomes[columnIndex(x, z)];
  }

  private updateHeight(x: number, y: number, z: number, id: number): void {
    const ci = columnIndex(x, z);
    const h = this.heightmap[ci];
    if (IS_OPAQUE[id]) {
      if (y + 1 > h) this.heightmap[ci] = y + 1;
    } else if (y + 1 === h) {
      // Removed the top opaque block: scan down for the next one.
      let ny = y - 1;
      while (ny >= MIN_Y && !IS_OPAQUE[this.get(x, ny, z)]) ny--;
      this.heightmap[ci] = ny + 1;
    }
  }

  recount(): void {
    for (let si = 0; si < SECTIONS_PER_CHUNK; si++) {
      const s = this.sections[si];
      let n = 0, restless = 0;
      if (s) for (let i = 0; i < SECTION_VOLUME; i++) if (s[i] !== AIR) { n++; restless |= RANDOM_TICKING[s[i]]; }
      this.restless[si] = restless;
      this.sectionCounts[si] = n;
      if (n === 0) this.sections[si] = null;
    }
  }

  recomputeHeightmap(): void {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        let y = MAX_Y - 1;
        // Skip empty sections quickly.
        while (y >= MIN_Y) {
          const s = this.sections[(y >> 4) + SECTION_ZERO];
          if (!s) { y = (y & ~15) - 1; continue; }
          if (IS_OPAQUE[s[sectionIndex(x, y & 15, z)]]) break;
          y--;
        }
        this.heightmap[columnIndex(x, z)] = y + 1;
      }
    }
  }

  isSectionEmpty(si: number): boolean {
    return this.sections[si] === null;
  }

  /** Highest non-empty section index, or -1. */
  topSection(): number {
    for (let si = SECTIONS_PER_CHUNK - 1; si >= 0; si--) if (this.sections[si]) return si;
    return -1;
  }

  /** Approximate memory footprint in bytes. */
  byteSize(): number {
    let n = this.heightmap.byteLength + this.biomes.byteLength + this.sectionCounts.byteLength + this.lightFill.byteLength;
    for (const s of this.sections) if (s) n += s.byteLength;
    for (const l of this.light) if (l) n += l.byteLength;
    return n;
  }
}

export const SECTION_HEIGHT = SECTION_SIZE;

/** A new chunk keeps what the generator left in it: water and lava about to flow, and what a structure holds. */
export function settle(c: Chunk, fluidTicks?: ArrayLike<number>, left?: Left): void {
  if (fluidTicks?.length) c.pendingTicks = Array.from(fluidTicks, (p) => ({ x: c.cx * 16 + (p & 15), y: p >> 8, z: c.cz * 16 + ((p >> 4) & 15), delay: 1 + (p % 7) }));
  if (left?.blockEntities.length) c.blockEntities = left.blockEntities as unknown as SavedBlockEntityData[];
  if (left?.mobs.length) c.born = left.mobs;
}
