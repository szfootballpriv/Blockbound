import { ANGLES, type MoveKind } from './moves';
import { MOVE_TICKS } from './wire';

type Sample = number[]; // tick, x, y, z, angles
interface Track { kind: MoveKind; samples: Sample[]; shown: Sample | null }

const DELAY = MOVE_TICKS + 1, MAX_JITTER = 8;

/** Between two angles, the short way round. */
function turn(a: number, b: number, f: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * f;
}

/**
 * Shows everyone else moving smoothly although their places arrive only now
 * and then, and not evenly: they are shown a moment in the past, between
 * two places that are known. The moment is as short as the connection
 * allows: it grows when messages come late, and shrinks again.
 */
export class Playback {
  private tracks = new Map<number, Track>();
  /** The server's tick, less our clock (in ticks), going by the quickest messages. */
  private offset: number | null = null;
  private jitter = 0;
  /** The tick being shown. */
  private at: number | null = null;
  /** What we ride is shown with as little delay as there can be. */
  direct: number | null = null;

  constructor(private clock: () => number = () => performance.now() / 50) {}

  /** A message of the server's tick `k` came in just now. */
  heard(k: number): void {
    const o = k - this.clock();
    if (this.offset === null || o > this.offset || this.offset - o > 200) this.offset = o;
    this.jitter = Math.min(MAX_JITTER, Math.max(this.jitter, this.offset - o));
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

  /** How many ticks in the past others are shown. */
  get delay(): number { return DELAY + this.jitter; }

  /** Once a tick: everyone who is somewhere new, in the game's own form. */
  tick(): Record<MoveKind, number[]> {
    const out: Record<MoveKind, number[]> = { entity: [], mob: [], player: [] };
    if (this.offset === null) return out;
    this.offset -= 0.002; // clocks drift apart
    this.jitter *= 0.99;
    const goal = this.clock() + this.offset - this.delay;
    if (this.at === null || Math.abs(goal - this.at) > 15) this.at = goal;
    else this.at += 1 + Math.max(-0.25, Math.min(0.25, (goal - this.at - 1) * 0.1));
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
      const was = t.shown;
      if (was && now.every((v, i) => i === 0 || v === was[i])) continue;
      t.shown = now;
      out[t.kind].push(id);
      for (let i = 1; i < 4 + ANGLES[t.kind]; i++) out[t.kind].push(now[i]);
    }
    return out;
  }
}
