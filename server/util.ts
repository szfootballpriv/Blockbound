import { randomBytes } from 'node:crypto';
import type { ErrorCode } from '../src/net/wire';

/** Something the player is told about, in words they can use. */
export class Refusal extends Error {
  constructor(readonly code: ErrorCode, message: string) { super(message); }
}
export const refuse = (code: ErrorCode, message: string): never => { throw new Refusal(code, message); };

export const newId = (): string => randomBytes(12).toString('base64url');

/** So many at once, and so many more each second. */
export class Bucket {
  private left: number;
  private at = Date.now();
  constructor(readonly burst: number, readonly perSecond: number) { this.left = burst; }
  take(n = 1): boolean {
    const now = Date.now();
    this.left = Math.min(this.burst, this.left + Math.max(0, now - this.at) / 1000 * this.perSecond);
    this.at = now;
    if (this.left < n) return false;
    this.left -= n;
    return true;
  }
  get full(): boolean { return this.left + (Date.now() - this.at) / 1000 * this.perSecond >= this.burst; }
}

/** A bucket for each name; those that have filled up again are forgotten. */
export class Buckets {
  private all = new Map<string, Bucket>();
  constructor(private burst: number, private perSecond: number) {}
  take(key: string, n = 1): boolean {
    let b = this.all.get(key);
    if (!b) {
      if (this.all.size > 5000) for (const [k, o] of this.all) if (o.full) this.all.delete(k);
      this.all.set(key, b = new Bucket(this.burst, this.perSecond));
    }
    return b.take(n);
  }
}

/** Text somebody typed: no control or invisible characters, single spaces, no longer than `max`. */
export function tidy(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const s = v.slice(0, max * 4).normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u00a7]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, max).join('');
}

export const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** `v` if it is one of these, else the first. */
export function oneOf<T extends string>(v: unknown, of: readonly T[], or: T): T { return of.includes(v as T) ? v as T : or; }
