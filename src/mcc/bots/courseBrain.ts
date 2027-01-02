import type { BotClient, Player } from '../../bot/BotClient';
import type { BotLevel } from '../../pvp/kit';
import { MAIN, type ParkourWarrior } from '../games/parkourWarrior';
import type { Seat } from '../match';
import type { Step } from './ground';
import { waits } from './hands';
import { Legs, type WayOptions } from './legs';
import { LEARNS } from '../../bot/study';
import { FEET } from './skill';

/** How good a bot is at a course: on how many side ways it goes in a whole run (0.35: one in three goes on one), how hard a finish it dares, how long it looks before it goes on, how often a jump goes wrong, and how often it jumps along. */
const WITS: Record<BotLevel, { side: number; end: [number, number, number]; look: number; slips: number; bounds: number }> = {
  easy: { side: 0.1, end: [0.85, 0.15, 0], look: 34, slips: 0.2, bounds: 0 }, normal: { side: 0.35, end: [0.35, 0.5, 0.15], look: 18, slips: 0.1, bounds: 0.2 },
  hard: { side: 0.7, end: [0.1, 0.45, 0.45], look: 8, slips: 0.045, bounds: 0.6 }, expert: { side: 1.3, end: [0, 0.1, 0.9], look: 3, slips: 0.012, bounds: 0.9 },
};

/** Runs a course with the same legs as anybody: from one rest to the next, off into a side way where it trusts itself, and back to the last rest when it falls. */
export class CourseBrain implements Player {
  readonly legs: Legs;
  private was = '';
  private wait = 0;
  private since = 0;
  private lost = 0;
  private sides: boolean[];
  private end: number;
  private readonly w: (typeof WITS)[BotLevel];
  /** Where it has fallen so far, and how often: nobody makes the same mistake for ever. */
  private readonly sorry = new Map<string, number>();
  private falls = 0;
  private mood = -1;
  constructor(private match: ParkourWarrior, private seat: Seat, private level: BotLevel) {
    const w = this.w = WITS[level];
    this.legs = new Legs(match.ground, Math.max(w.slips, FEET[level].slips * 0.5)); this.legs.bounds = w.bounds; this.legs.holds = (a, b) => this.holdOn(a, b);
    // Most of the course is the main way: a side way or two, if any, and not the same for everybody.
    const many = Math.floor(w.side + Math.random()), of = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, many);
    this.sides = [0, 1, 2, 3, 4].map((i) => of.includes(i));
    const r = Math.random(); this.end = r < w.end[0] ? 0 : r < w.end[0] + w.end[1] ? 1 : 2;
  }
  renewed(): void { this.legs.reset(); this.wait = -1; }
  private get slips(): number { return Math.max(this.w.slips, FEET[this.level].slips * 0.5); }
  /**
   * At every rest: how do the real players get on? One that is well behind
   * them dares more, a side way or a harder finish; one that is well ahead
   * goes the sure way.
   */
  private look(at: number): void {
    const m = this.match, people = m.inIt.filter((s) => !s.bot && s !== this.seat && s.team !== this.seat.team);
    if (at === this.mood || at < 3 || !people.length) return;
    this.mood = at;
    const k = LEARNS[this.level], best = Math.max(...people.map((s) => s.score)), stage = Math.floor(at / 3);
    if (Math.random() > k) return;
    if (best > this.seat.score + 2) { if (stage < 5 && !this.sides.slice(stage).some(Boolean) && Math.random() < 0.5 && this.level !== 'easy') this.sides[stage] = true; if (this.end < 2 && Math.random() < 0.3 * k) this.end++; }
    else if (best < this.seat.score - 6 && this.end > 0 && Math.random() < 0.3) this.end--;
  }

  play(me: BotClient): void {
    const m = this.match, p = me.physics;
    me.input.releaseAll();
    if (m.phase !== 'play' || !this.seat.up) { this.was = ''; this.since = me.ticks; return; }
    if (this.legs.ground !== m.ground) { (this.legs as { ground: unknown }).ground = m.ground; this.legs.reset(); }
    const r = m.runOf(this.seat), at = m.places, where = `${m.map}/${r.at}/${r.side ? `${r.side.stage}.${r.side.got}` : r.end ?? ''}`;
    if (r.falls > this.falls) this.sorry.set(where, (this.sorry.get(where) ?? 0) + 1);
    this.falls = r.falls;
    this.legs.slips = this.slips * 0.72 ** Math.min(5, this.sorry.get(where) ?? 0);
    this.look(r.at);
    const key = `${r.at}/${r.side?.stage ?? ''}/${r.side?.got ?? ''}/${r.end ?? ''}`;
    if (key !== this.was) { this.was = key; this.since = me.ticks; this.wait = -1; }
    // A moment to look at what comes next.
    if (this.wait < 0) this.wait = me.ticks + Math.floor(this.w.look * (0.3 + Math.random()));
    let to = at.checks[Math.min(MAIN, r.at + 1)], low = m.home(r).low;
    if (r.side) {
      const n = r.side.got;
      if (n >= 3) return;
      // What it has not learnt, or cannot do: no more medals here.
      if (m.tricky(r.side.stage, n) || me.ticks - this.since > 900) { this.sides[r.side.stage] = false; if (me.ticks >= this.wait) m.used(this.seat, 'blockbound:paper'); return; }
      to = at.sides[r.side.stage * 4 + n + 1];
    } else if (r.at === MAIN) {
      if (r.end !== this.end) { to = at.ends[this.end]; low = Math.min(low, at.checks[MAIN].y - 4); }
      else { const [f] = m.marks('finish'); to = { ...f, x: f.x + (at.ends[this.end].x - at.checks[MAIN].x), z: f.z + (at.ends[this.end].z - at.checks[MAIN].z) }; if (!m.ground.under(to.x, to.y, to.z)) to = f; }
    } else if (r.at % 3 === 0 && this.sides[r.at / 3] && !this.crowd(r.at / 3) && !m.tricky(r.at / 3, 0) && !r.medals[r.at / 3] && m.timer > 3600) to = at.sides[(r.at / 3) * 4];
    if (waits(me, m, this.seat)) { this.spot[3] = me.ticks; this.since++; return; }
    if (me.ticks < this.wait) { this.spot[3] = me.ticks; const d = Math.atan2(-(to.x - p.x), -(to.z - p.z)); me.yaw = d; return; }
    // Somewhere it cannot get on from: back, as anybody would.
    if (me.ticks - this.since > 1500) { this.since = me.ticks; if (!r.side && r.at === MAIN) this.end = 0; m.used(this.seat, 'blockbound:feather'); return; }
    // (On a side way: not back by the main one.)
    const home = r.side ? at.zones.check[r.at] : null, o: WayOptions = { drop: 14, most: 3500, avoid: (s) => s.h < low || (!!home && s.x >= home.x0 && s.x <= home.x1 && s.z >= home.z0 && s.z <= home.z1) };
    const going = this.legs.go(me, to, o, 1.2);
    // Every way it knew went wrong: it tries them all again. Somewhere with no way on: back to the last rest.
    if (going !== 'stuck' && this.legs.reachable) this.lost = 0; else if (++this.lost === 30) this.legs.reset(); else if (this.lost > 50) { this.lost = 0; m.used(this.seat, 'blockbound:feather'); return; }
    // Caught on something: another try, and then back as well.
    if (Math.hypot(p.x - this.spot[0], p.y - this.spot[1], p.z - this.spot[2]) > 0.4) this.spot = [p.x, p.y, p.z, me.ticks];
    else if (me.ticks - this.spot[3] === 50) this.legs.reset();
    else if (me.ticks - this.spot[3] > 90) { this.spot[3] = me.ticks; m.used(this.seat, 'blockbound:feather'); return; }
    if (going === 'there') { me.yaw = Math.atan2(-(to.x - p.x), -(to.z - p.z)); if (me.ticks % 20 === 0) { me.input.forward = 1; } }
  }
  /** Another bot is on that side way already: one is enough. */
  private crowd(stage: number): boolean {
    const m = this.match;
    if (!m.seats.some((s) => s !== this.seat && s.bot && s.up && !s.quit && m.runOf(s).side?.stage === stage)) return false;
    this.sides[stage] = false;
    return true;
  }
  /** Blocks that come and go: off when the next one is there, and will be for long enough. (Once it runs it runs.) */
  private holdOn(from: Step, to: Step): boolean {
    const m = this.match, of = m.beatAt(to.x, Math.round(to.h) - 1, to.z), on = m.beatAt(from.x, Math.round(from.h) - 1, from.z);
    if (of < 0 || of === on) return false;
    const left = m.beatLeft(of);
    this.legs.short = on >= 0;
    if (left > 26 || (this.off === to.n && left > 12)) { this.off = to.n; return false; }
    this.off = -1;
    return true;
  }
  private off = -1;
  /** Where it was last seen to get on, and when. */
  private spot: [number, number, number, number] = [0, 0, 0, 0];
}
