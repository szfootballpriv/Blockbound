import { RS_STATE, rsBlock } from '../../world/blocks';
import { CONDUCTS, DX, DZ, KIND, POWER_IN, WIRE, WIRE_SIDES, bestSignal, type SignalReader } from '../../world/signals';

/** A piece of dust while the power in a net of it is worked out. */
interface Node { x: number; y: number; z: number; id: number; was: number; now: number }
export interface Changed { x: number; y: number; z: number; id: number }

const OFF = 2 ** 21;
const keyOf = (x: number, y: number, z: number): number => ((x + OFF) * 2 ** 22 + (z + OFF)) * 512 + (y + 64);
/** The block for dust with this much power, lying as `id` does. */
const LYING = [false, true].map((dot) => Array.from({ length: 16 }, (_, power) => rsBlock({ kind: 'wire', power, dot })));
export const wireWith = (id: number, power: number): number => LYING[(RS_STATE[id] as { dot: boolean }).dot ? 1 : 0][power];

/**
 * How much power each piece of dust in a net has: what reaches it from
 * anything that is not dust, or one less than the most of the dust it hears
 * (vanilla RedStoneWireBlock.calculateTargetStrength). Vanilla lets every
 * piece work it out from its neighbours over and over until nothing moves;
 * the outcome is the same when it is worked out for the whole net at once,
 * the way light is: first all that hung on what changed goes dark, then
 * what is left flows back in, from the strongest down. Each piece changes
 * once at most, so a big net costs what its size does.
 */
export class Dust {
  private nodes = new Map<number, Node>();
  private readonly levels: Node[][] = Array.from({ length: 16 }, () => []);
  /** Pieces looked at so far, for measuring. */
  visited = 0;

  constructor(private w: SignalReader) {}

  /** What became different when the dust at a place is worked out anew. The world is not touched. `keeps`: dust at the edge of the loaded world, which may hear more than can be seen. */
  settle(x: number, y: number, z: number, keeps: (x: number, z: number) => boolean): Changed[] {
    const start = this.at(x, y, z);
    if (!start) return [];
    const want = this.target(start);
    if (want === start.now || (want < start.now && keeps(x, z))) { this.nodes.clear(); return []; }
    if (want > start.now) this.levels[want].push(start);
    else {
      const dark: [Node, number][] = [[start, start.now]];
      start.now = 0;
      for (let i = 0; i < dark.length; i++) {
        const [n, had] = dark[i];
        this.around(n, true, (f) => { if (f.now > 0 && f.now < had) { dark.push([f, f.now]); f.now = 0; } });
      }
      for (const [n] of dark) { const t = this.target(n); if (t > 0) this.levels[t].push(n); }
    }
    for (let l = 15; l > 0; l--) {
      const at = this.levels[l];
      for (const n of at) {
        if (n.now >= l) continue;
        n.now = l;
        if (l > 1) this.around(n, true, (f) => { if (f.now < l - 1) this.levels[l - 1].push(f); });
      }
      at.length = 0;
    }
    const out: Changed[] = [];
    for (const n of this.nodes.values()) if (n.now !== n.was) out.push({ x: n.x, y: n.y, z: n.z, id: wireWith(n.id, n.now) });
    this.visited += this.nodes.size;
    this.nodes.clear();
    return out;
  }

  private at(x: number, y: number, z: number): Node | null {
    const k = keyOf(x, y, z);
    let n = this.nodes.get(k);
    if (n) return n;
    const id = this.w.getBlock(x, y, z);
    if (KIND[id] !== WIRE) return null;
    this.nodes.set(k, n = { x, y, z, id, was: POWER_IN[id], now: POWER_IN[id] });
    return n;
  }

  private target(n: Node): number {
    let best = bestSignal(this.w, n.x, n.y, n.z, false);
    if (best < 15) this.around(n, false, (f) => { if (f.now - 1 > best) best = f.now - 1; });
    return best;
  }

  /**
   * The dust that hears this one (`out`), or that this one hears. Beside it
   * they hear each other; up a block and down it both do too, but only where
   * nothing that conducts lies over the lower one, and what the upper one
   * lies on has to conduct for the lower one to hear it: dust on glass or on
   * a slab takes power from below and gives none back.
   */
  private around(n: Node, out: boolean, each: (f: Node) => void): void {
    const { x, y, z } = n, w = this.w, open = !CONDUCTS[w.getBlock(x, y + 1, z)], ground = out && CONDUCTS[w.getBlock(x, y - 1, z)] === 1;
    for (const d of WIRE_SIDES) {
      const nx = x + DX[d], nz = z + DZ[d], solid = CONDUCTS[w.getBlock(nx, y, nz)] === 1;
      const beside = solid ? null : this.at(nx, y, nz);
      if (beside) each(beside);
      const up = open && (out || solid) ? this.at(nx, y + 1, nz) : null;
      if (up) each(up);
      const down = !solid && (!out || ground) ? this.at(nx, y - 1, nz) : null;
      if (down) each(down);
    }
  }
}
