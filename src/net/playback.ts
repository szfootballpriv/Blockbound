import { ANGLES, type MoveKind } from './moves';
import { MOVE_TICKS } from './wire';
import { moveBox, type BlockSource } from '../player/physics';

type Sample = number[]; // tick, x, y, z, angles
interface Track { kind: MoveKind; samples: Sample[]; shown: Sample | null; /** The place before the first of `samples`. */ before?: Sample; nudges?: Nudge[]; /** Which way the last push went, until they are where the news has them; and the news of the tick before. */ away?: [number, number]; news?: Sample }
/** What a push is told of whom it strikes: half as wide and as high as they are, and whether they were off the ground (then they rise and fall as they did). */
export interface Pushed { size: [number, number]; air: boolean }
/** A push shown before there is news of it; `path` from where they stood, which the news catches up with `late` ticks after it. */
export interface Nudge {
  path: number[][]; late: number; n: number;
  /** Falls to nothing when there was no push after all: by `undo` a tick. */
  weight: number; wrong: boolean; undo: number;
  /** Where they would be without it, and how they went on their own when it struck. */
  from: number[] | null; going: number[];
  /** For each of LATER: how badly the news so far goes with its being so much later than reckoned; and with there being none. */
  misfit: number[]; none: number;
  /** How much of the push the news has (ticks). */
  has: number;
  who: Pushed;
}
/** That long a push that never was takes to be undone at least (ticks), and so far they go back in a tick at most. */
const UNDO = 5, UNDO_STEP = 0.4;
/** Where a push was reckoned too far they come back no faster than this (blocks a tick), over and above how they go themselves. */
const BACK = 0.1;
/** So much later than reckoned (ticks) news of a push can come; which it is shows in its first ticks, FIT of them. */
const LATER = Array.from({ length: 21 }, (_, i) => i / 2 - 3), LATEST = LATER[LATER.length - 1], FIT = 4;
/** And so much sooner or later than that (ticks) it can be from one moment to the next. */
const UNEVEN = 2.5;
/** After a halt of theirs even so much (ticks); only believed of news that is right on the path but for the straight line between two places, when none of what lies nearer goes with it (blocks, squared). */
const HALTED = 8, ON_PATH = 0.006, ASTRAY = 0.008;

const DELAY = MOVE_TICKS + 1, MAX_JITTER = 8;
/**
 * Players: each step of theirs is told of as it is made, and shown by their
 * own clock. When the next is late they go on for up to AHEAD ticks as they
 * went; so that much unevenness (EVEN) needs no waiting for.
 */
const STEP_DELAY = 1.2, AHEAD = 1.5, EVEN = 0.8;
/** The quickest message is looked for among those of the last one to two of these (ticks). */
const WINDOW = 20;
/** How fast the host runs is told by this many of its last updates; longer gaps than this (ticks of ours to one of its) are a halt, not its pace. */
const PACED_BY = 60, HALT = 5;
/** So near to full speed it counts as that. */
const FULL = 0.93;

/** Between two angles, the short way round. */
function turn(a: number, b: number, f: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * f;
}

/** One coordinate of a path after `n` ticks, which may lie between two. */
function along(path: number[][], n: number, i: number): number {
  if (n <= 0) return 0;
  const a = Math.min(Math.floor(n), path.length), b = Math.min(a + 1, path.length), from = a ? path[a - 1][i] : 0;
  return from + (path[b - 1][i] - from) * (n - Math.floor(n));
}

/** Where in the push is the news by now? `news`: where they are by it. */
function reached(g: Nudge, news: Sample): number {
  const off = (m: number) => { let d = 0; for (let j = 0; j < 3; j += g.who.air ? 2 : 1) d += (news[j + 1] - g.from![j] - along(g.path, m, j)) ** 2; return d; };
  let best = 0;
  LATER.forEach((c, i) => {
    const m = g.n - g.late - c;
    if (m <= FIT) g.misfit[i] += off(m);
    // (Where two go equally well with it: the nearer to what was reckoned.)
    if (g.misfit[i] + 0.002 * c * c < g.misfit[best] + 0.002 * LATER[best] ** 2) best = i;
  });
  const last = g.n - g.late - LATEST;
  if (last < 1) g.none += off(0);
  // It should have come by now, and has not: there was no push after all.
  if (last > 0 && last <= 1 && g.none < g.misfit[best]) g.wrong = true;
  if (g.wrong) return g.has;
  const want = g.n - g.late - LATER[best];
  // Whoever was struck may have a page that stands still for a moment and then makes up for it: the news is as far as it looks, near where it should be.
  const look = (by: number, stray: number, least: number) => {
    let m = -1;
    for (let c = Math.max(g.has, want - by); c <= Math.min(g.path.length, Math.max(want, 0) + by); c += 0.25) {
      const d = off(c) + stray * (c - want) ** 2;
      if (d < least) { least = d; m = c; }
    }
    return { m, least };
  };
  const near = want > 0 ? look(UNEVEN, 0.002, Infinity) : { m: 0, least: off(g.has) };
  if (near.least > ASTRAY) {
    // Not there. Is it right on the path further off, after a longer halt, or much sooner than reckoned?
    const far = look(HALTED, 0, ON_PATH);
    if (far.m >= 0) return Math.max(g.has, far.m);
  }
  return want > 0 ? Math.max(g.has, Math.min(g.has + 3, near.least < Infinity ? near.m : want)) : g.has;
}

/**
 * Shows everyone else moving smoothly although their places arrive only now
 * and then, and not evenly: they are shown a moment in the past, between
 * two places that are known. The moment is as short as the connection
 * allows: it grows when messages come late, and shrinks again.
 *
 * A weak host now and then stands still and leaves out ticks for good. Its
 * clock is behind ever after, which must not be taken for lateness: so only
 * what came lately says how its clock stands to ours.
 *
 * A host that has too much to do gets fewer ticks done in a second than it
 * should. What happens in one of them then takes longer, and is shown over
 * that longer time: else everyone would run ahead, stand, and run again.
 */
export class Playback {
  private tracks = new Map<number, Track>();
  /** The server's tick, less our clock (in ticks), going by the quickest messages. */
  private offset: number | null = null;
  private jitter = 0;
  /** The quickest message of this stretch of time and of the one before, the same way. */
  private best = { now: -Infinity, before: -Infinity, since: 0 };
  /** The tick being shown. */
  private at: number | null = null;
  /** The host's ticks to one of ours (1 at full speed), and our clock going at that pace. */
  pace = 1;
  private time = 0;
  private timeAt: number | null = null;
  private gaps: [ours: number, its: number][] = [];
  private last: { k: number; t: number } | null = null;
  /** The blocks they move among: a push never shows anybody inside them. */
  world: (() => BlockSource) | null = null;
  /** What we ride is shown with as little delay as there can be. */
  direct: number | null = null;

  /** Players online, each by their own clock. */
  private people = new Map<number, Playback>();
  private idle = 0;

  constructor(private clock: () => number = () => performance.now() / 50, private step = MOVE_TICKS) {}

  /** A player who counts their own ticks: this is where they are in tick `k`. */
  meet(id: number, k: number, place: number[]): void {
    const p = new Playback(this.clock, 1);
    p.world = this.world;
    p.heard(k);
    p.add(id, 'player', k, place);
    this.people.set(id, p);
  }
  /** Their step `k`. */
  went(k: number, id: number, x: number, y: number, z: number, angles: number[]): void {
    const p = this.people.get(id);
    // (They had not taken a step yet when they came; or their count began anew.)
    if (p ? p.last && k < p.last.k - 200 : this.tracks.delete(id)) { this.meet(id, k, [x, y, z, ...angles]); return; }
    p?.heard(k);
    p?.sample(k, 'player', id, x, y, z, angles);
  }
  /** The tick of their own that a player is shown in. */
  showingOf(id: number): number | null { return this.people.get(id)?.at ?? null; }
  /** How long ago what is shown of somebody was (ticks). */
  delayOf(id: number): number { return (this.people.get(id) ?? this).delay; }
  has(id: number): boolean { return this.people.has(id); }

  /** A message of the server's tick `k` came in just now. */
  heard(k: number): void {
    const t = this.clock(), o = k - this.advance(t), b = this.best;
    this.idle = 0;
    this.measure(k, t);
    if (t - b.since > WINDOW) { b.before = t - b.since > WINDOW * 3 ? -Infinity : b.now; b.now = -Infinity; b.since = t; }
    b.now = Math.max(b.now, o);
    const best = Math.max(b.now, b.before);
    if (this.offset === null) this.offset = o;
    else if (this.at !== null && this.at > k + (this.step === 1 ? AHEAD * 2 : 0) && o < this.offset) {
      // Shown further than there is news of. Either the host stood still and goes on from here,
      // or the line did: then what was held up comes at once, and says so (below).
      this.at = k - this.step;
      this.offset = b.now = o;
      b.before = -Infinity;
    } else if (o > this.offset) { this.jitter = Math.max(this.jitter, o - this.offset); this.offset = o; }
    else if (best < this.offset) { this.jitter = Math.max(0, this.jitter - (this.offset - best)); this.offset = best; }
    this.jitter = Math.min(MAX_JITTER, Math.max(this.jitter, this.offset - o));
  }

  private advance(t: number): number {
    if (this.timeAt !== null) this.time += (t - this.timeAt) * this.pace; else this.time = t;
    this.timeAt = t;
    return this.time;
  }

  private measure(k: number, t: number): void {
    const l = this.last;
    if (l && k <= l.k) return;
    this.last = { k, t };
    if (!l || (t - l.t) / (k - l.k) > HALT) return;
    this.gaps.push([t - l.t, k - l.k]);
    if (this.gaps.length > PACED_BY) this.gaps.shift();
    if (this.gaps.length < PACED_BY / 3) return;
    let ours = 0, its = 0;
    for (const [a, b] of this.gaps) { ours += a; its += b; }
    const now = its >= ours * FULL ? 1 : its / ours;
    this.pace += Math.max(-0.02, Math.min(0.02, now - this.pace));
  }

  /** Where something is that was not known before. */
  add(id: number, kind: MoveKind, k: number, place: number[]): void { this.tracks.set(id, { kind, samples: [[k, ...place]], shown: null }); }
  remove(id: number): void { this.tracks.delete(id); this.people.delete(id); }
  /** Nobody is where they were: another dimension. */
  clear(): void { this.tracks.clear(); this.people.clear(); this.direct = null; }

  sample(k: number, kind: MoveKind, id: number, x: number, y: number, z: number, angles: number[]): void {
    const t = this.tracks.get(id), s = [k, x, y, z, ...angles];
    if (!t || t.kind !== kind) { this.tracks.set(id, { kind, samples: [s], shown: null }); return; }
    const last = t.samples[t.samples.length - 1];
    if (last[0] >= k) { s[0] = last[0]; t.samples[t.samples.length - 1] = s; return; }
    // It stood still until the update before this one.
    if (last[0] < k - this.step) t.samples.push([k - this.step, ...last.slice(1)]);
    t.samples.push(s);
    if (t.samples.length > 40) t.samples.splice(0, t.samples.length - 40); // (a page in the background shows nothing)
  }

  /**
   * Someone has just been struck by us. News of where that throws them is
   * still `late` ticks away, so it is shown from what we reckon ourselves:
   * the way they go now, less the same once the news has it too. What is
   * left in the end is the news alone.
   */
  nudge(id: number, path: number[][], late: number, who: Pushed = { size: [0.3, 1.8], air: false }): Nudge | null {
    const p = this.people.get(id);
    if (p) return p.nudge(id, path, late, who);
    const t = this.tracks.get(id);
    if (!t || !path.length) return null;
    const g: Nudge = { path, late: Math.max(1, late), n: 0, weight: 1, wrong: false, undo: 0, from: null, going: [0, 0, 0], misfit: LATER.map(() => 0), none: 0, has: 0, who };
    const [x, , z] = path[path.length - 1], l = Math.hypot(x, z);
    if (l > 0.05) t.away = [x / l, z / l];
    (t.nudges ??= []).push(g);
    return g;
  }
  /** The server would have none of it. */
  unnudge(g: Nudge | null): void { if (g) g.wrong = true; }

  /** The server's tick that is shown. */
  get showing(): number | null { return this.at; }
  /** How many ticks in the past others are shown. */
  get delay(): number { return this.step === 1 ? STEP_DELAY + Math.max(0, this.jitter - EVEN) : DELAY + this.jitter; }

  /** The next step is late: the way they went last, on the level, as far as there is room. */
  private onward(t: Track, a: Sample, at: number): Sample {
    const b = t.before!, past = Math.min(AHEAD, at - a[0]), dx = a[1] - b[1], dz = a[3] - b[3];
    // (Only straight after the last one: whoever stands still is told of no more.)
    if (a[0] - b[0] !== 1 || past <= 0 || at - a[0] > AHEAD * 2 || Math.hypot(dx, dz) > 1.5 || !(dx || dz)) return a;
    const m = { x: a[1], y: a[2] + 1e-4, z: a[3], vx: 0, vy: 0, vz: 0, onGround: false, horizontalCollision: false };
    if (this.world) moveBox(m, 0.3, 1.8, this.world(), dx * past, 0, dz * past, false); else { m.x += dx * past; m.z += dz * past; }
    return [a[0], m.x, a[2], m.z, ...a.slice(4)];
  }

  /** Once a tick: everyone who is somewhere new, in the game's own form. */
  tick(): Record<MoveKind, number[]> {
    const out: Record<MoveKind, number[]> = { entity: [], mob: [], player: [] };
    for (const p of this.people.values()) out.player.push(...p.tick().player);
    if (this.offset === null) return out;
    // (Clocks drift apart; of someone who stands there is nothing to tell it by.)
    if (this.step > 1 || this.idle++ < WINDOW) this.offset -= 0.002;
    this.jitter *= 0.99;
    const goal = this.advance(this.clock()) + this.offset - this.delay;
    if (this.at === null || Math.abs(goal - this.at) > 15) this.at = goal;
    else this.at += this.pace * (1 + Math.max(-0.25, Math.min(0.25, (goal - this.at - this.pace) * 0.1)));
    for (const [id, t] of this.tracks) {
      const at = id === this.direct ? this.at + this.delay - DELAY + 1 : this.at, ss = t.samples;
      while (ss.length > 1 && ss[1][0] <= at) t.before = ss.shift();
      const a = ss[0], b = ss[1];
      if (a[0] > at) continue; // its first place is still to come
      let now = a;
      if (b) {
        const f = (at - a[0]) / (b[0] - a[0]);
        now = a.map((v, i) => (i < 4 ? v + (b[i] - v) * f : turn(v, b[i], f)));
      }
      const news = now;
      if (!b && this.step === 1 && t.before && !t.nudges && !t.away) now = this.onward(t, a, at);
      if (t.nudges) {
        now = news.slice();
        const all = t.nudges;
        t.nudges = all.filter((g, at) => {
          g.n++;
          if (g.wrong) t.away = undefined; // (undone at its own pace)
          if (g.wrong) g.weight -= g.undo ||= 1 / Math.max(UNDO, Math.hypot(along(g.path, g.n, 0), along(g.path, g.n, 2)) / UNDO_STEP);
          if (g.from) g.from = g.from.map((v, i) => v + g.going[i]);
          else { g.from = news.slice(1, 4); if (at) g.going = all[at - 1].going; else if (b) g.going = [1, 2, 3].map((i) => (b[i] - a[i]) / (b[0] - a[0])); }
          const had = g.has;
          g.has = reached(g, news);
          // What the news has of this push is none of the next one's.
          for (const later of all.slice(at + 1)) if (later.from) later.from = later.from.map((v, i) => v + along(g.path, g.has, i) - along(g.path, had, i));
          if (g.weight <= 0 || g.has >= g.path.length) return false;
          for (let i = 0; i < 3; i += g.who.air ? 2 : 1) now[i + 1] += (along(g.path, g.n, i) - along(g.path, g.has, i)) * g.weight;
          return true;
        });
        // What they do on their own (fall out of a jump, run at a wall) and the push may both lead down, or on: together they would end in the floor.
        if (this.world && all.length) {
          const [half, high] = all[0].who.size, b = { x: news[1], y: news[2] + 1e-4, z: news[3], vx: 0, vy: 0, vz: 0, onGround: false, horizontalCollision: false };
          moveBox(b, half, high, this.world(), now[1] - news[1], now[2] - news[2], now[3] - news[3], false);
          now[1] = b.x; now[2] = Math.max(b.y - 1e-4, Math.min(now[2], news[2])); now[3] = b.z;
        }
        if (!t.nudges.length) t.nudges = undefined;
      }
      if (t.away) {
        const [x, z] = t.away, s = t.shown, n = t.news ?? a, own = Math.max(0, -((news[1] - n[1]) * x + (news[3] - n[3]) * z));
        const over = s ? -((now[1] - s[1]) * x + (now[3] - s[3]) * z) - own - BACK : 0;
        if (over > 0) { now = now.slice(); now[1] += x * over; now[3] += z * over; } else if (!t.nudges) t.away = undefined;
        t.news = t.away && news;
      }
      const was = t.shown;
      if (was && now.every((v, i) => i === 0 || v === was[i])) continue;
      t.shown = now;
      out[t.kind].push(id);
      for (let i = 1; i < 4 + ANGLES[t.kind]; i++) out[t.kind].push(now[i]);
    }
    return out;
  }
}
