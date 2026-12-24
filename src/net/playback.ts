import { ANGLES, type MoveKind } from './moves';
import { MOVE_TICKS } from './wire';

type Sample = number[]; // tick, x, y, z, angles
interface Track { kind: MoveKind; samples: Sample[]; shown: Sample | null; nudges?: Nudge[] }
/** A push shown before there is news of it; `path` from where they stood, which the news catches up with `late` ticks after it. */
interface Nudge { path: number[][]; late: number; n: number; /** Falls to nothing when there was no push after all. */ weight: number; wrong: boolean }
/** That long a push that never was takes to be undone (ticks). */
const UNDO = 5;

const DELAY = MOVE_TICKS + 1, MAX_JITTER = 8;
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
  /** What we ride is shown with as little delay as there can be. */
  direct: number | null = null;

  constructor(private clock: () => number = () => performance.now() / 50) {}

  /** A message of the server's tick `k` came in just now. */
  heard(k: number): void {
    const t = this.clock(), o = k - this.advance(t), b = this.best;
    this.measure(k, t);
    if (t - b.since > WINDOW) { b.before = t - b.since > WINDOW * 3 ? -Infinity : b.now; b.now = -Infinity; b.since = t; }
    b.now = Math.max(b.now, o);
    const best = Math.max(b.now, b.before);
    if (this.offset === null) this.offset = o;
    else if (this.at !== null && this.at > k && o < this.offset) {
      // Shown further than there is news of. Either the host stood still and goes on from here,
      // or the line did: then what was held up comes at once, and says so (below).
      this.at = k - MOVE_TICKS;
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
  remove(id: number): void { this.tracks.delete(id); }
  /** Nobody is where they were: another dimension. */
  clear(): void { this.tracks.clear(); this.direct = null; }

  sample(k: number, kind: MoveKind, id: number, x: number, y: number, z: number, angles: number[]): void {
    const t = this.tracks.get(id), s = [k, x, y, z, ...angles];
    if (!t || t.kind !== kind) { this.tracks.set(id, { kind, samples: [s], shown: null }); return; }
    const last = t.samples[t.samples.length - 1];
    if (last[0] >= k) { s[0] = last[0]; t.samples[t.samples.length - 1] = s; return; }
    // It stood still until the update before this one.
    if (last[0] < k - MOVE_TICKS) t.samples.push([k - MOVE_TICKS, ...last.slice(1)]);
    t.samples.push(s);
    if (t.samples.length > 40) t.samples.splice(0, t.samples.length - 40); // (a page in the background shows nothing)
  }

  /**
   * Someone has just been struck by us. News of where that throws them is
   * still `late` ticks away, so it is shown from what we reckon ourselves:
   * the way they go now, less the same once the news has it too. What is
   * left in the end is the news alone.
   */
  nudge(id: number, path: number[][], late: number): void {
    const t = this.tracks.get(id);
    if (t && path.length) (t.nudges ??= []).push({ path, late: Math.max(1, late), n: 0, weight: 1, wrong: false });
  }
  /** The server would have none of it: the first that may still be one. */
  unnudge(id: number): void { const g = this.tracks.get(id)?.nudges?.find((g) => !g.wrong); if (g) g.wrong = true; }

  /** How many ticks in the past others are shown. */
  get delay(): number { return DELAY + this.jitter; }

  /** Once a tick: everyone who is somewhere new, in the game's own form. */
  tick(): Record<MoveKind, number[]> {
    const out: Record<MoveKind, number[]> = { entity: [], mob: [], player: [] };
    if (this.offset === null) return out;
    this.offset -= 0.002; // clocks drift apart
    this.jitter *= 0.99;
    const goal = this.advance(this.clock()) + this.offset - this.delay;
    if (this.at === null || Math.abs(goal - this.at) > 15) this.at = goal;
    else this.at += this.pace * (1 + Math.max(-0.25, Math.min(0.25, (goal - this.at - this.pace) * 0.1)));
    for (const [id, t] of this.tracks) {
      const at = id === this.direct ? this.at + this.delay - DELAY + 1 : this.at, ss = t.samples;
      while (ss.length > 1 && ss[1][0] <= at) ss.shift();
      const a = ss[0], b = ss[1];
      if (a[0] > at) continue; // its first place is still to come
      let now = a;
      if (b) {
        const f = (at - a[0]) / (b[0] - a[0]);
        now = a.map((v, i) => (i < 4 ? v + (b[i] - v) * f : turn(v, b[i], f)));
      }
      if (t.nudges) {
        now = now.slice();
        t.nudges = t.nudges.filter((g) => {
          g.n++;
          if (g.wrong) g.weight -= 1 / UNDO;
          const m = g.n - g.late;
          if (g.weight <= 0 || m >= g.path.length) return false;
          for (let i = 0; i < 3; i++) now[i + 1] += (along(g.path, g.n, i) - along(g.path, m, i)) * g.weight;
          return true;
        });
        if (!t.nudges.length) t.nudges = undefined;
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
