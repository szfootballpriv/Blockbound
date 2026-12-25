import type { ChunkLight } from '../light';
import type { HauntPlace } from './structures/haunts';
import type { Remains as Left } from './structures/page';
/** Result of generating one chunk column (transferable between threads). */
export interface GeneratedChunk {
  cx: number;
  cz: number;
  sections: (Uint16Array | null)[];
  biomes: Uint8Array;
  /**
   * Fluid blocks that must be ticked once the chunk is loaded (springs that
   * flow into waterfalls). Packed local positions: (y << 8) | (z << 4) | x.
   */
  fluidTicks?: Int32Array;
  /** Chests, spawners and inhabitants of structures, for the server to bring to life when the chunk is first added. */
  left?: Left;
  /** Column light, filled in by the worker after generation (see world/light.ts). */
  light?: ChunkLight;
}

/**
 * Common interface for every dimension's generator. Future dimensions
 * (nether, end, flat, void) implement this and register in DIMENSIONS.
 */
export interface ChunkGenerator {
  readonly seed: number;
  readonly id: string;
  /** Generator algorithm version (saved per world so old worlds stay seamless). */
  readonly version: number;
  generate(cx: number, cz: number): GeneratedChunk;
  /** For worlds that ended at y 0 when they were made: what goes below, for chunks that were stored then (world/deepen.ts). */
  under?(cx: number, cz: number): GeneratedChunk;
  /** Structures that have a say in who comes by itself, in a field (structures/haunts.ts). */
  haunts?(fx: number, fz: number): HauntPlace[];
  /** Approximate spawn column (x, z) near the origin. */
  findSpawnColumn(): { x: number; z: number };
}
