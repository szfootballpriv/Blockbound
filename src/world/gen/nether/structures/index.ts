import * as BIO from '../../../biomes';
import { hashInts, Random } from '../../random';
import { drawBastion, layBastion } from './bastion';
import { holds, meets, type Box, type Sheet } from './draw';
import { drawFortress, layFortress, type Part } from './fortress';

/**
 * Where the great structures of the Nether stand (vanilla structure set
 * "nether_complexes": one in every 27 by 27 chunks, at least 4 from the next,
 * two fortresses to three bastions; no bastions in the basalt deltas). All of
 * it follows from the seed alone: the chunk workers draw from it, and the
 * server asks it what lives where.
 */
const SPACING = 27, ROOM = SPACING - 4, SALT = 30084232;
export interface Placed { kind: 'fortress' | 'bastion'; box: Box; parts: Part[] }
/** How many chunks a structure may reach from the one it starts in. */
const REACH = 9;

export class NetherStructures {
  private readonly regions = new Map<string, Placed>();
  constructor(readonly seed: number, private readonly biomeAt: (x: number, z: number) => number) {}

  private start(rx: number, rz: number): { kind: Placed['kind']; x: number; z: number; r: Random } {
    const r = new Random(hashInts(this.seed, rx, rz, SALT)), x = (rx * SPACING + r.nextInt(ROOM)) * 16 + 8, z = (rz * SPACING + r.nextInt(ROOM)) * 16 + 8;
    return { x, z, kind: r.nextInt(5) < 2 || this.biomeAt(x, z) === BIO.BASALT_DELTAS ? 'fortress' : 'bastion', r };
  }
  /** The one of a region of 27 by 27 chunks. */
  region(rx: number, rz: number): Placed {
    const key = `${rx},${rz}`;
    let p = this.regions.get(key);
    if (!p) {
      const s = this.start(rx, rz), taken: Box[] = [];
      // A fortress goes around the bastions next to it.
      if (s.kind === 'fortress') for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if ((dx || dz) && this.start(rx + dx, rz + dz).kind === 'bastion') { const { box: b } = this.region(rx + dx, rz + dz); taken.push({ ...b, x0: b.x0 - 8, z0: b.z0 - 8, x1: b.x1 + 8, z1: b.z1 + 8 }); }
      const parts = s.kind === 'fortress' ? layFortress(s.x, s.z, s.r, taken) : layBastion(s.x, s.z, s.r), of = (f: (b: Box) => number, m: (...n: number[]) => number) => m(...parts.map((q) => f(q.box)));
      p = { kind: s.kind, parts, box: { x0: of((b) => b.x0, Math.min), y0: of((b) => b.y0, Math.min), z0: of((b) => b.z0, Math.min), x1: of((b) => b.x1, Math.max), y1: of((b) => b.y1, Math.max), z1: of((b) => b.z1, Math.max) } };
      if (this.regions.size > 64) this.regions.delete(this.regions.keys().next().value!);
      this.regions.set(key, p);
    }
    return p;
  }
  /** All that could have something in a chunk. */
  /** A world without structures. */
  none = false;
  near(cx: number, cz: number): Placed[] {
    if (this.none) return [];
    const out: Placed[] = [], lo = (c: number) => Math.floor((c - REACH) / SPACING), hi = (c: number) => Math.floor((c + REACH) / SPACING), here: Box = { x0: cx * 16, x1: cx * 16 + 15, z0: cz * 16, z1: cz * 16 + 15, y0: 0, y1: 127 };
    for (let rz = lo(cz); rz <= hi(cz); rz++) for (let rx = lo(cx); rx <= hi(cx); rx++) { const p = this.region(rx, rz); if (meets(p.box, here)) out.push(p); }
    return out;
  }
  /** Draw what belongs into a chunk; false when there is nothing. */
  draw(sheet: Sheet): boolean {
    const here: Box = { x0: sheet.cx * 16, x1: sheet.cx * 16 + 15, z0: sheet.cz * 16, z1: sheet.cz * 16 + 15, y0: 0, y1: 127 };
    const parts = this.near(sheet.cx, sheet.cz).flatMap((p) => p.parts.filter((q) => meets(q.box, here)).map((q) => ({ q, draw: p.kind === 'fortress' ? drawFortress : drawBastion })));
    // All that goes down to the ground first, so that the legs of a bridge never stand in the way of what runs below it.
    for (const footing of [true, false]) { sheet.footing = footing; for (const { q, draw } of parts) draw(q, sheet); }
    return parts.length > 0;
  }
  /** Is this in a fortress: inside one of its pieces, or at least within its bounds? */
  fortress(x: number, y: number, z: number): 'inside' | 'around' | null {
    for (const p of this.near(x >> 4, z >> 4)) if (p.kind === 'fortress' && holds(p.box, x, y, z)) return p.parts.some((q) => holds(q.box, x, y, z)) ? 'inside' : 'around';
    return null;
  }
}
