import { LEARNS, Study, Ways, clamp } from '../../bot/study';
import type { LastUp } from '../games/lastUp';
import type { TeamId } from '../games';
import type { Seat } from '../match';

/**
 * How somebody goes about a game of finding things and being the last one
 * up: first everything that is near; after the nearest others as soon as
 * there is something to fight with; to where the best things are; or out of
 * everybody's way until few are left.
 */
export const RAIDS = ['gear', 'rush', 'middle', 'wait'] as const;
export type Raid = (typeof RAIDS)[number];
/** What goes with each: what a better chest is worth in steps, what it takes to go after others (blade, pieces of armor), how far off they may be, and how near somebody has to come before it fights (added to what its level does). */
export const RAID: Readonly<Record<Raid, { tier: number; blade: number; worn: number; far: number; keen: number }>> = {
  gear: { tier: 4, blade: 9, worn: 2, far: 1, keen: 0 }, rush: { tier: 3, blade: 7, worn: 1, far: 1.5, keen: 4 }, middle: { tier: 10, blade: 9, worn: 2, far: 1, keen: 0 }, wait: { tier: 4, blade: 9, worn: 3, far: 0.5, keen: -2 },
};

/** What a side has found out in this match, and how its tries have turned out. */
export class RaidNotes {
  private static all = new WeakMap<LastUp, Map<TeamId, RaidNotes>>();
  static of(m: LastUp, team: TeamId): RaidNotes {
    let t = RaidNotes.all.get(m);
    if (!t) RaidNotes.all.set(m, t = new Map());
    let n = t.get(team);
    if (!n) t.set(team, n = new RaidNotes(m));
    return n;
  }
  readonly study: Study;
  readonly ways = new Ways(RAIDS);
  /** Rounds in which others were upon them in the first minute. */
  private raided = 0;
  private early = false;
  private round = 0;
  private constructor(private readonly match: LastUp) { this.study = new Study(match.rounds < 3); }

  private get wits(): number { return LEARNS[this.match.choice.level]; }
  get sure(): number { return clamp((this.match.round - 1.2) / 2) * this.wits; }
  /** Somebody of the others hit one of this side. */
  struck(): void { if (this.match.played < 50 * 20) this.early = true; }
  /** A round is over (the first of the side to say so does it). */
  settle(round: number): void { if (round <= this.round) return; this.round = round; this.study.round(); if (this.early) this.raided++; this.early = false; }

  /** Are they come after as soon as it begins, 0 to 1? */
  get hunted(): number { return this.round ? this.raided / this.round : 0; }
  choose(): Raid {
    const k = this.sure, h = this.hunted, w = (v: number) => 1 + (v - 1) * k;
    return this.ways.pick((r) => ({ gear: 1.5 * w(1 + h * 0.6), rush: 0.8 * w(1 + h * 0.7), middle: 0.9 * w(1 - h * 0.6), wait: 0.5 * w(1 + h * 0.4) })[r], this.wits);
  }
  /** How much somebody is to be feared, by how many they have put out: everybody can see that. 0 to 1. */
  threat(s: Seat | undefined): number { return s ? clamp(s.kills / 4) * this.wits : 0; }
}
