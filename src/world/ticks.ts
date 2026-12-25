/**
 * Scheduled block ticks (Java Edition "LevelTicks"): a block position is
 * scheduled to be updated after a delay in game ticks. Fluids use this to
 * flow one step at a time (water every 5 ticks, lava every 30).
 *
 * Ticks belong to the chunk they are in: when a chunk is unloaded its pending
 * ticks are taken out (and saved with it), and they are re-added on load.
 */
import { MIN_Y } from './constants';

export interface PendingTick {
  x: number;
  y: number;
  z: number;
  /** Ticks left until it fires (>= 1). */
  delay: number;
  /** Of a redstone component: which of those due in one tick goes first, -3 to 0 (vanilla TickPriority); `LOOK_AGAIN_RANK` for one that waits for the world about it. The others have none. */
  rank?: number;
}
export const LOOK_AGAIN_RANK = 1;

const OFF = 2 ** 21;
function posKey(x: number, y: number, z: number): number {
  return ((x + OFF) * 2 ** 22 + (z + OFF)) * 512 + (y - MIN_Y);
}

export class TickScheduler {
  /** Current game time in ticks. */
  time = 0;
  private buckets = new Map<number, number[]>(); // due time -> flat x,y,z triples
  private due = new Map<number, number>(); // pos key -> due time
  private count = 0;

  get size(): number {
    return this.count;
  }

  /** Schedule (x, y, z) to tick in `delay` ticks; keeps an earlier existing schedule. */
  schedule(x: number, y: number, z: number, delay: number): void {
    const k = posKey(x, y, z);
    const at = this.time + Math.max(1, Math.floor(delay));
    const existing = this.due.get(k);
    if (existing !== undefined && existing <= at) return;
    if (existing !== undefined) this.unlink(existing, x, y, z);
    else this.count++;
    this.due.set(k, at);
    let b = this.buckets.get(at);
    if (!b) this.buckets.set(at, b = []);
    b.push(x, y, z);
  }

  isScheduled(x: number, y: number, z: number): boolean {
    return this.due.has(posKey(x, y, z));
  }

  private unlink(at: number, x: number, y: number, z: number): void {
    const b = this.buckets.get(at);
    if (!b) return;
    for (let i = 0; i < b.length; i += 3) {
      if (b[i] === x && b[i + 1] === y && b[i + 2] === z) { b.splice(i, 3); break; }
    }
    if (b.length === 0) this.buckets.delete(at);
  }

  /**
   * Advance one tick and return the positions due now (flat x,y,z triples).
   * At most `limit` positions are returned; the rest move to the next tick.
   */
  advance(limit = 4096): number[] {
    this.time++;
    const b = this.buckets.get(this.time);
    if (!b) return [];
    this.buckets.delete(this.time);
    let out = b;
    if (b.length / 3 > limit) {
      out = b.slice(0, limit * 3);
      const rest = b.slice(limit * 3);
      const next = this.time + 1;
      const nb = this.buckets.get(next);
      if (nb) for (const v of rest) nb.push(v); else this.buckets.set(next, rest);
      for (let i = 0; i < rest.length; i += 3) this.due.set(posKey(rest[i], rest[i + 1], rest[i + 2]), next);
    }
    for (let i = 0; i < out.length; i += 3) this.due.delete(posKey(out[i], out[i + 1], out[i + 2]));
    this.count -= out.length / 3;
    return out;
  }

  /** Remove and return every pending tick inside chunk (cx, cz). */
  takeChunk(cx: number, cz: number): PendingTick[] {
    const out: PendingTick[] = [];
    for (const [at, b] of this.buckets) {
      for (let i = 0; i < b.length; i += 3) {
        const x = b[i], z = b[i + 2];
        if (x >> 4 !== cx || z >> 4 !== cz) continue;
        out.push({ x, y: b[i + 1], z, delay: at - this.time });
        this.due.delete(posKey(x, b[i + 1], z));
        b.splice(i, 3);
        i -= 3;
        this.count--;
      }
      if (b.length === 0) this.buckets.delete(at);
    }
    return out;
  }

  /** Pending ticks inside chunk (cx, cz) without removing them (for saving). */
  peekChunk(cx: number, cz: number): PendingTick[] {
    const out: PendingTick[] = [];
    for (const [at, b] of this.buckets) {
      for (let i = 0; i < b.length; i += 3) {
        if (b[i] >> 4 === cx && b[i + 2] >> 4 === cz) out.push({ x: b[i], y: b[i + 1], z: b[i + 2], delay: at - this.time });
      }
    }
    return out;
  }

  clear(): void {
    this.buckets.clear();
    this.due.clear();
    this.count = 0;
  }
}

/** A tick a redstone component asked for. */
export interface SignalTick { readonly x: number; readonly y: number; readonly z: number; readonly tag: number; at: number; readonly rank: number; readonly order: number; /** Another sort of component's, for the same place. */ next: SignalTick | null }

/**
 * The ticks of redstone components (vanilla LevelTicks for blocks; fluids and
 * the rest keep to the scheduler above). Whose tick it is counts: `tag` is
 * the sort of component (signals.ts, TICKER), so that what replaced one is
 * not woken by what it left behind. Of those due together the ones of higher
 * rank come first, and then the ones asked for first.
 */
export class SignalTicks {
  time = 0;
  private buckets = new Map<number, SignalTick[]>();
  /** By place: those still to come, and those due in this very tick whose turn has not come yet. */
  private waiting = new Map<number, SignalTick>();
  private due = new Map<number, SignalTick>();
  private count = 0;
  private asked = 0;

  get size(): number { return this.count; }

  private static find(in_: Map<number, SignalTick>, k: number, tag: number): SignalTick | null {
    let t = in_.get(k) ?? null;
    while (t && t.tag !== tag) t = t.next;
    return t;
  }
  private static drop(from: Map<number, SignalTick>, k: number, t: SignalTick): void {
    let c = from.get(k);
    if (c === t) { if (t.next) from.set(k, t.next); else from.delete(k); return; }
    while (c) { if (c.next === t) { c.next = t.next; return; } c = c.next!; }
  }

  /** Ask for a tick in `delay` ticks. One that this component has asked for already stays as it is. */
  schedule(x: number, y: number, z: number, tag: number, delay: number, rank = 0): void {
    const k = posKey(x, y, z);
    if (SignalTicks.find(this.waiting, k, tag)) return;
    const at = this.time + Math.max(1, Math.floor(delay)), t: SignalTick = { x, y, z, tag, at, rank, order: this.asked++, next: this.waiting.get(k) ?? null };
    this.waiting.set(k, t);
    const b = this.buckets.get(at);
    if (b) b.push(t); else this.buckets.set(at, [t]);
    this.count++;
  }
  /** Has it one to come (vanilla hasScheduledTick)? */
  has(x: number, y: number, z: number, tag: number): boolean { return SignalTicks.find(this.waiting, posKey(x, y, z), tag) !== null; }
  /** Is its turn still to come in this very tick (vanilla willTickThisTick)? */
  will(x: number, y: number, z: number, tag: number): boolean { return this.due.size > 0 && SignalTicks.find(this.due, posKey(x, y, z), tag) !== null; }

  /** One tick on: let each that is due have its turn. Those over `limit` wait for the next (vanilla: 65,536 a tick). */
  advance(run: (t: SignalTick) => void, limit = 65536): void {
    this.time++;
    const b = this.buckets.get(this.time);
    if (!b) return;
    this.buckets.delete(this.time);
    b.sort((p, q) => p.rank - q.rank || p.order - q.order);
    if (b.length > limit) {
      const rest = b.splice(limit), next = this.buckets.get(this.time + 1);
      for (const t of rest) t.at = this.time + 1;
      if (next) for (const v of rest) next.push(v); else this.buckets.set(this.time + 1, rest);
    }
    this.count -= b.length;
    for (const t of b) {
      const k = posKey(t.x, t.y, t.z);
      SignalTicks.drop(this.waiting, k, t);
      t.next = this.due.get(k) ?? null;
      this.due.set(k, t);
    }
    try {
      for (const t of b) { SignalTicks.drop(this.due, posKey(t.x, t.y, t.z), t); run(t); }
    } finally { this.due.clear(); }
  }

  /** Those inside a chunk, the soonest first; `remove`: and forget them. */
  ofChunk(cx: number, cz: number, remove: boolean, looksAgain: number): PendingTick[] {
    const found: SignalTick[] = [];
    for (const [at, b] of this.buckets) {
      let n = 0;
      for (const t of b) if (t.x >> 4 === cx && t.z >> 4 === cz) found.push(t); else if (remove) b[n++] = t;
      if (!remove || n === b.length) continue;
      b.length = n;
      if (!n) this.buckets.delete(at);
    }
    if (remove) { for (const t of found) SignalTicks.drop(this.waiting, posKey(t.x, t.y, t.z), t); this.count -= found.length; }
    return found.sort((p, q) => p.at - q.at || p.rank - q.rank || p.order - q.order).map((t) => ({ x: t.x, y: t.y, z: t.z, delay: t.at - this.time, rank: t.tag === looksAgain ? LOOK_AGAIN_RANK : t.rank }));
  }

  clear(): void { this.buckets.clear(); this.waiting.clear(); this.due.clear(); this.count = 0; }
}

/** Delay and rank of a tick in one number, as they are stored. What was stored before there were ranks reads as before. */
export const packTick = (t: PendingTick): number => Math.min(t.delay, 0xffffff) | (t.rank === undefined ? 0 : (t.rank + 4) << 24);
export function unpackTick(v: number): Pick<PendingTick, 'delay' | 'rank'> {
  const delay = Math.max(1, v & 0xffffff), rank = v >> 24;
  return rank > 0 ? { delay, rank: rank - 4 } : { delay };
}
