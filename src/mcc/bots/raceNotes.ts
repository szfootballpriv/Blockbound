import { Ways } from '../../bot/study';
import type { MccMatch } from '../match';

/** How somebody runs a race: as they can; taking chances; with their elbows; or out of everybody's way. */
export const RACES = ['even', 'bold', 'rough', 'clean'] as const;
export type Race = (typeof RACES)[number];

/**
 * What everybody in a race can see and remembers from one round of a match
 * to the next: which way those who were first took on each map, on which
 * ways people fell, and who shoves others.
 */
export class RaceNotes {
  private static all = new WeakMap<MccMatch, RaceNotes>();
  static of(m: MccMatch): RaceNotes { let n = RaceNotes.all.get(m); if (!n) RaceNotes.all.set(m, n = new RaceNotes()); return n; }
  private readonly lanes = new Map<string, { n: number; sum: number }>();
  private readonly shoves = new Map<string, number>();
  private readonly marked = new Set<string>();

  /** Somebody got over by this way, `good` from -1 (last, or never) to 1 (first). Once a round for each of them. */
  took(map: string, lane: number, who: string, round: number, good: number): void {
    const k = `${round}/${who}`;
    if (lane < 0 || this.marked.has(k)) return;
    this.marked.add(k);
    const o = this.lanes.get(`${map}/${lane}`) ?? { n: 0, sum: 0 };
    o.n++; o.sum += good; this.lanes.set(`${map}/${lane}`, o);
  }
  /** What is known of a way: -1 to 1, 0 if nothing. */
  worth(map: string, lane: number): number { const o = this.lanes.get(`${map}/${lane}`); return o ? o.sum / (o.n + 1) : 0; }
  shoved(by: string): void { this.shoves.set(by, (this.shoves.get(by) ?? 0) + 1); }
  /** How often somebody does that to others, 0 to 1. */
  rude(id: string): number { return Math.min(1, (this.shoves.get(id) ?? 0) / 4); }
}
/** One runner's own tries, from round to round. */
export const raceWays = (): Ways<Race> => new Ways(RACES);
