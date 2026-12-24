import { AIR } from '../blocks';
import { CHUNK_SIZE, COLUMN_AREA, MAX_Y, MIN_Y, SECTIONS_PER_CHUNK, SECTION_VOLUME, SECTION_ZERO, sectionIndex } from '../constants';
import { mix32 } from './random';

export function hash4(a: number, b: number, c: number, d: number): number {
  let h = mix32(a ^ 0x9e3779b9);
  h = mix32(h ^ Math.imul(b | 0, 0x85ebca6b));
  h = mix32(h ^ Math.imul(c | 0, 0xc2b2ae35));
  return mix32(h ^ Math.imul(d | 0, 0x27d4eb2f));
}
export function hashF(a: number, b: number, c: number, d: number): number {
  return hash4(a, b, c, d) / 4294967296;
}

/** Mutable chunk being generated. */
export class ProtoChunk {
  readonly sections: (Uint16Array | null)[] = new Array(SECTIONS_PER_CHUNK).fill(null);
  readonly biomes = new Uint8Array(COLUMN_AREA);
  readonly fluidTicks: number[] = [];
  constructor(readonly cx: number, readonly cz: number) {}

  get(x: number, y: number, z: number): number {
    if (y < MIN_Y || y >= MAX_Y) return AIR;
    const s = this.sections[(y >> 4) + SECTION_ZERO];
    return s ? s[sectionIndex(x, y & 15, z)] : AIR;
  }

  set(x: number, y: number, z: number, id: number): void {
    if (y < MIN_Y || y >= MAX_Y) return;
    let s = this.sections[(y >> 4) + SECTION_ZERO];
    if (!s) {
      if (id === AIR) return;
      s = this.sections[(y >> 4) + SECTION_ZERO] = new Uint16Array(SECTION_VOLUME);
    }
    s[sectionIndex(x, y & 15, z)] = id;
  }

  /** Get using world coordinates; outside the chunk returns -1. */
  getWorld(wx: number, y: number, wz: number): number {
    const lx = wx - this.cx * CHUNK_SIZE, lz = wz - this.cz * CHUNK_SIZE;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return -1;
    return this.get(lx, y, lz);
  }

  /** Set using world coordinates, ignoring positions outside this chunk. */
  setWorld(wx: number, y: number, wz: number, id: number, replace: (prev: number) => boolean): void {
    const lx = wx - this.cx * CHUNK_SIZE, lz = wz - this.cz * CHUNK_SIZE;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < MIN_Y || y >= MAX_Y) return;
    if (replace(this.get(lx, y, lz))) this.set(lx, y, lz, id);
  }
}
