import { AIR, blockByName } from '../world/blocks';
import type { Zone } from './maps/Canvas';

/** Blocks that come and go: one sort is there from 0 on, the other from half of it on, each for `on` ticks; `warn`: so long before they go one sees it. */
export const BEAT = { every: 100, on: 66, warn: 16 } as const;
/** Gates: shut for so long out of every so many, one sort while the other is open. */
export const GATE = { every: 110, shut: 55 } as const;
const GLASS = ['orange_stained_glass', 'light_blue_stained_glass'];
/** What gates are made of, by their number: every second one is of the other sort. */
const BARS = ['iron_bars', 'iron_bars', 'magenta_stained_glass', 'lime_stained_glass'];
const idOf = (n: string): number => blockByName(`blockbound:${n}`)!.id;
const has = (q: Zone, x: number, y: number, z: number): boolean => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1 && z >= q.z0 && z <= q.z1;

export interface BeatWorld { getBlock(x: number, y: number, z: number): number }

/** Everything on a map that comes and goes by the clock: floors one has to be quick on, and gates one has to wait for. */
export class Beats {
  private floors: (Zone & { ids: number[] })[];
  private glass = GLASS.map(idOf);
  private bars = BARS.map(idOf);
  constructor(private world: BeatWorld, private set: (x: number, y: number, z: number, id: number) => void, floors: readonly Zone[], readonly gates: readonly Zone[] = []) {
    this.floors = floors.map((b) => { const ids: number[] = []; for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) ids.push(world.getBlock(x, b.y0, z)); return { ...b, ids }; });
  }
  get any(): boolean { return this.floors.length + this.gates.length > 0; }

  /** Is a sort of floor there at a time? For how many ticks more? */
  static left(of: number, t: number): number { const k = (t + (of ? BEAT.every / 2 : 0)) % BEAT.every; return k < BEAT.on ? BEAT.on - k : 0; }
  /** For how many ticks more is a gate open? 0: it is shut. */
  static open(of: number, t: number): number { const k = (t + (of & 1 ? GATE.shut : 0)) % GATE.every; return k >= GATE.shut ? GATE.every - k : 0; }

  /** Which sort of floor is at a place, or -1. */
  at(x: number, y: number, z: number): number { const b = this.floors.find((q) => has(q, x, y, z)); return b ? b.of ?? 0 : -1; }
  /** Which gate would be at a place, or -1. */
  gateAt(x: number, y: number, z: number): number { const b = this.gates.find((q) => has(q, x, y, z)); return b ? b.of ?? 0 : -1; }

  /** Once a tick. `inside`: is anybody in the way of a gate? It waits for them. */
  tick(t: number, inside: (q: Zone) => boolean = () => false): void {
    for (const b of this.floors) {
      const of = b.of ?? 0, left = Beats.left(of, t);
      if (left !== BEAT.on && left !== BEAT.warn && left !== 0) continue;
      let i = 0;
      for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) { const want = left === 0 ? AIR : left <= BEAT.warn ? this.glass[of] : b.ids[i]; i++; this.put(x, b.y0, z, want); }
    }
    for (const g of this.gates) {
      const of = g.of ?? 0, want = Beats.open(of, t) ? AIR : this.bars[of & 3];
      if (this.world.getBlock(g.x0, g.y0, g.z0) === want || (want !== AIR && inside(g))) continue;
      for (let y = g.y0; y <= g.y1; y++) for (let z = g.z0; z <= g.z1; z++) for (let x = g.x0; x <= g.x1; x++) this.put(x, y, z, want);
    }
  }
  private put(x: number, y: number, z: number, want: number): void { if (this.world.getBlock(x, y, z) !== want) this.set(x, y, z, want); }
}
