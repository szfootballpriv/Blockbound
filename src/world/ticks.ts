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
}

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
      if (nb) nb.push(...rest); else this.buckets.set(next, rest);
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
