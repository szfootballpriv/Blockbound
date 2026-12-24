import { sectionBottom } from '../../world/constants';
import type { World } from '../../world/World';
import type { Chunk } from '../../world/Chunk';
import { BLOCKS, BLOCK_COUNT } from '../../world/blocks';
import { jobAt } from '../../mobs/trades';

/**
 * Where the beds and work blocks are (vanilla PoiManager), chunk by chunk.
 * A chunk is looked through the first time a villager asks about it, a few
 * a question, and kept up to date from then on.
 */
export interface Place { x: number; y: number; z: number }

const WATCHED = new Uint8Array(BLOCK_COUNT);
for (const b of BLOCKS) if (b.bedPart === 'head' || jobAt(b.id)) WATCHED[b.id] = 1;
/** Chunks looked through for one question. */
const SCANS = 4;

export class Places {
  private readonly chunks = new Map<string, Place[]>();

  constructor(private world: World) {
    world.onChunkRemoved((c) => this.chunks.delete(`${c.cx},${c.cz}`));
    world.onBlockChanged((ch) => {
      if (!WATCHED[ch.prev] && !WATCHED[ch.id]) return;
      const list = this.chunks.get(`${ch.x >> 4},${ch.z >> 4}`);
      if (!list) return;
      const i = list.findIndex((p) => p.x === ch.x && p.y === ch.y && p.z === ch.z);
      if (WATCHED[ch.id]) { if (i < 0) list.push({ x: ch.x, y: ch.y, z: ch.z }); } else if (i >= 0) list.splice(i, 1);
    });
  }

  private static scan(c: Chunk): Place[] {
    const out: Place[] = [];
    c.sections.forEach((s, si) => {
      if (!s) return;
      for (let i = 0; i < s.length; i++) if (WATCHED[s[i]]) out.push({ x: c.cx * 16 + (i & 15), y: sectionBottom(si) + (i >> 8), z: c.cz * 16 + ((i >> 4) & 15) });
    });
    return out;
  }

  /** The places within `r` blocks whose block `accept` takes, nearest first. */
  near(x: number, y: number, z: number, r: number, accept: (block: number, p: Place) => boolean): Place[] {
    const out: { p: Place; d: number }[] = [], cx = Math.floor(x / 16), cz = Math.floor(z / 16), n = Math.ceil(r / 16);
    let scans = SCANS;
    // From the middle out, so the chunks near by are known first.
    for (let ring = 0; ring <= n; ring++) for (let dx = -ring; dx <= ring; dx++) for (let dz = -ring; dz <= ring; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
      const k = `${cx + dx},${cz + dz}`;
      let list = this.chunks.get(k);
      if (!list) {
        const c = scans > 0 ? this.world.getChunk(cx + dx, cz + dz) : undefined;
        if (!c) continue;
        scans--;
        this.chunks.set(k, list = Places.scan(c));
      }
      for (const p of list) {
        const d = (p.x + 0.5 - x) ** 2 + (p.y - y) ** 2 + (p.z + 0.5 - z) ** 2;
        if (d <= r * r && accept(this.world.getBlock(p.x, p.y, p.z), p)) out.push({ p, d });
      }
    }
    return out.sort((a, b) => a.d - b.d).map((o) => o.p);
  }
}
