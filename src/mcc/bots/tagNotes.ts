import { LEARNS, Ways, clamp } from '../../bot/study';
import type { ParkourTag } from '../games/parkourTag';
import type { TeamId } from '../games';
import type { Seat } from '../match';

/** How a hunter goes about it: after them as it comes; to where they will be next; up high, from where one sees them all. */
export const HUNTS = ['after', 'before', 'high'] as const;
export type Hunt = (typeof HUNTS)[number];
/** How a runner does: laps round the arena; over the roofs; down between the houses; as far off as can be; where there are many ways on. */
export const RUNS = ['laps', 'roofs', 'low', 'far', 'ways'] as const;
export type Run = (typeof RUNS)[number];
/** So wide are the parts of an arena that are told apart. */
const PART = 7;

/**
 * What a side remembers from one round of a match to the next: where whom
 * they hunt likes to be and how soon each was caught, and where the hunter
 * of the others has been looking and catching. Told to each other, forgotten
 * when the match is over.
 */
export class TagNotes {
  private static all = new WeakMap<ParkourTag, Map<TeamId, TagNotes>>();
  static of(m: ParkourTag, team: TeamId): TagNotes {
    let t = TagNotes.all.get(m);
    if (!t) TagNotes.all.set(m, t = new Map());
    let n = t.get(team);
    if (!n) t.set(team, n = new TagNotes(m));
    return n;
  }
  readonly hunts = new Ways(HUNTS);
  readonly runs = new Ways(RUNS);
  /** By map: whom, and how often in which part. */
  private readonly lairs = new Map<string, Map<number, number>>();
  /** By map: where the hunter of the others goes, and where somebody was caught. */
  private readonly perils = new Map<string, Map<number, number>>();
  private readonly caught = new Map<string, number[]>();
  private round = 0;
  private constructor(private readonly match: ParkourTag) {}

  /** Nothing in the first round; some after that; all of it from the fourth on. */
  get sure(): number { return clamp((this.match.round - 1.4) / 2.4) * LEARNS[this.match.choice.level]; }

  /** A part of an arena, the same in both of them. */
  private part(x: number, z: number, arena: number): number { const c = this.match.marks('centre').find((o) => o.of === arena)!; return (Math.floor((x - c.x) / PART) + 64) * 256 + Math.floor((z - c.z) / PART) + 64; }
  private static add(m: Map<string, Map<number, number>>, key: string, part: number, n: number): void { let l = m.get(key); if (!l) m.set(key, l = new Map()); l.set(part, (l.get(part) ?? 0) + n); }
  private static share(m: Map<number, number> | undefined, part: number): number { if (!m?.size) return 0; let sum = 0; for (const v of m.values()) sum += v; return Math.min(1, (m.get(part) ?? 0) / sum * 8); }

  /** A hunter of this side sees a runner there. */
  sawRunner(s: Seat, x: number, z: number, arena: number): void { TagNotes.add(this.lairs, `${this.match.map}/${s.id}`, this.part(x, z, arena), 1); }
  /** A runner of this side sees the hunter there. */
  sawHunter(x: number, z: number, arena: number): void { TagNotes.add(this.perils, this.match.map, this.part(x, z, arena), 1); }
  /** One of this side was caught there. */
  lost(x: number, z: number, arena: number): void { TagNotes.add(this.perils, this.match.map, this.part(x, z, arena), 40); }

  /** How likely those who are still up are to be there, 0 to 1. */
  likely(left: readonly Seat[], x: number, z: number, arena: number): number { const p = this.part(x, z, arena); return left.reduce((n, s) => Math.max(n, TagNotes.share(this.lairs.get(`${this.match.map}/${s.id}`), p)), 0); }
  /** How dangerous it is there, 0 to 1. */
  peril(x: number, z: number, arena: number): number { return TagNotes.share(this.perils.get(this.match.map), this.part(x, z, arena)); }
  /** How easily somebody is caught, 0 to 1 (one not met yet: 0.5). */
  easy(s: Seat): number { const l = this.caught.get(s.id); return l?.length ? 1 - l.reduce((a, b) => a + b, 0) / l.length : 0.5; }

  /** The round is over (called by everybody of the side; the first one does it): who was caught when, as shares of the round. */
  settle(round: number, caught: ReadonlyMap<string, number>): void {
    if (this.round >= round) return;
    this.round = round;
    for (const [id, at] of caught) { const l = this.caught.get(id) ?? []; l.push(at); this.caught.set(id, l); }
  }
}
