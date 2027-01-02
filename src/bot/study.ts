import type { BotLevel } from '../pvp/kit';
import { attackStrengthDelay } from '../inventory/items';
import type { Belief } from './senses';
import type { Skill } from './skill';

/**
 * What bots learn of those they play against in the course of one match, and
 * how they choose what to try next. Nothing of it outlives the match: in a
 * new one they know nobody again. They learn from what they saw and heard
 * themselves (or what one of their side saw, who tells the others), and all
 * it changes is what they do: never how quick they are, how well they aim,
 * or what their hits are worth.
 */

/** How somebody plays, as far as it shows: each from 0 (never) to 1 (all the time). */
export interface Style {
  /** Stands behind a raised shield when somebody is near. */
  guards: number;
  /** Is in the air when somebody is near: goes for criticals. */
  jumps: number;
  /** Aims from afar. */
  shoots: number;
  /** Comes straight in as soon as it begins. */
  rushes: number;
  /** Eats or drinks with somebody near by. */
  eats: number;
  /** Hits before the weapon is ready again. */
  spams: number;
  /** Has webs, lava, TNT and the like in hand. */
  tricks: number;
  /** Goes to one side while fighting, -1 left to 1 right as they see it. */
  side: number;
}

interface Notes { near: number; guard: number; air: number; eat: number; far: number; aim: number; side: number; swings: number; early: number; swung: number; trick: number; seen: number; start: number; run: number; bouts: number }
const blank = (): Notes => ({ near: 0, guard: 0, air: 0, eat: 0, far: 0, aim: 0, side: 0, swings: 0, early: 0, swung: -99, trick: 0, seen: 0, start: 0, run: 0, bouts: 0 });
/** Near enough to fight hand to hand. */
const NEAR = 5;
/** So much of a fight with somebody tells as much as a round with them (in a game of one long round). */
const BOUT = 320;
/** What somebody does in the first seconds shows whether they come straight in. */
const START = 110;
const TRICKS = /cobweb|lava_bucket|tnt$|flint_and_steel|creeper_spawn_egg|wind_charge/;
export const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** From `v` a part of the way to `to`. */
const toward = (v: number, to: number, k: number): number => v + (to - v) * clamp(k);

/** More of a habit: but what a level does not know how to do at all, it does not learn in the middle of a match. */
const more = (v: number, k: number): number => (v > 0 ? toward(v, 1, k) : 0);

/** How much of what there is to learn each level makes use of. */
export const LEARNS: Readonly<Record<BotLevel, number>> = { easy: 0.25, normal: 0.55, hard: 0.85, expert: 1 };

/** A side's picture of everybody it has met in this match. All of a side share one: they tell each other. */
export class Study {
  private readonly of = new Map<string, Notes>();
  private readonly seenAt = new Map<string, number>();
  /** `long`: a game of one long round, where a while of fighting tells as much as a round elsewhere. */
  constructor(readonly long = false) {}

  private notes(id: string): Notes { let n = this.of.get(id); if (!n) this.of.set(id, n = blank()); return n; }

  /** One look at somebody who is in view: once a tick for all of a side together. `since`: how long the round has been going on. */
  watch(id: string, b: Belief, gap: number, dx: number, dz: number, now: number, since: number): void {
    if (this.seenAt.get(id) === now) return;
    this.seenAt.set(id, now);
    const n = this.notes(id);
    n.seen++;
    if (TRICKS.test(b.main) || TRICKS.test(b.off)) n.trick++;
    if (gap < NEAR) {
      n.near++;
      if (b.shieldUp) n.guard++;
      if (!b.onGround) n.air++;
      if (b.eating) n.eat++;
      // To their own right, seen from where they look at us: (dx, dz) leads from us to them.
      const d = Math.hypot(dx, dz) || 1, across = (b.vx * dz - b.vz * dx) / d;
      if (Math.abs(across) > 0.05) n.side += Math.sign(across);
    } else if (gap < 30) {
      n.far++;
      if (b.drawing || b.loading || b.armed) n.aim++;
      if (since < START) { n.start++; n.run -= (b.vx * dx + b.vz * dz) / (Math.hypot(dx, dz) || 1); }
    }
  }
  /** They swung: soon after the last time, or when the weapon was ready? */
  swung(id: string, main: string, now: number): void {
    const n = this.notes(id), since = now - n.swung;
    if (since < 30) { n.swings++; if (since < attackStrengthDelay(main || null) * 0.72) n.early++; }
    n.swung = now;
  }
  /** A round is over: everybody there was something to be seen of has been met once more. */
  round(): void { for (const n of this.of.values()) { if (n.seen > 40) n.bouts++; n.seen = 0; } }

  /** How well they are known, 0 to 1: nothing after one round, something after two, all there is after four. */
  sure(id: string): number { const n = this.of.get(id); return n ? clamp(((this.long ? n.near / BOUT : n.bouts) - 1) / 3) : 0; }
  style(id: string): Style {
    const n = this.of.get(id) ?? blank(), near = Math.max(40, n.near), all = Math.max(60, n.near + n.far);
    return {
      guards: clamp(n.guard / near * 1.6), jumps: clamp(n.air / near * 1.5), eats: clamp(n.eat / near * 3), shoots: clamp(n.aim / Math.max(60, n.far) * 1.8), rushes: n.start < 20 ? 0 : clamp(n.run / n.start / 0.2),
      spams: n.swings < 8 ? 0 : clamp(n.early / n.swings * 1.3), tricks: clamp(n.trick / all * 4), side: Math.max(-1, Math.min(1, n.side / near * 1.6)),
    };
  }
}

// --- Trying things -----------------------------------------------------------------------------

/**
 * A few ways to go about something, and how each has turned out so far. In
 * every match some are liked better than others from the start, so no two
 * matches begin alike; then it is what has worked that counts, and what has
 * not been tried yet.
 */
export class Ways<T extends string> {
  private readonly taste = new Map<T, number>();
  private readonly tried = new Map<T, { n: number; sum: number }>();
  now: T;
  /** What was done before, the newest last. */
  readonly past: T[] = [];
  constructor(readonly all: readonly T[], private readonly rand: () => number = Math.random) {
    for (const t of all) this.taste.set(t, 0.45 + rand() * 1.1);
    this.now = all[0];
  }
  /** What it is worth on the whole: -1 (always lost) to 1. */
  worth(t: T): number { const r = this.tried.get(t); return r ? r.sum / (r.n + 0.6) : 0; }
  count(t: T): number { return this.tried.get(t)?.n ?? 0; }
  /** Choose: `fit` says how well each goes with what is known (1: no matter; 0: not now), `wits` how much it goes by how things went (0 to 1). */
  pick(fit: (t: T) => number, wits: number): T {
    const last = this.past.at(-1), before = this.past.at(-2), fell = last !== undefined && this.worth(last) < 0;
    const weights = this.all.map((t) => {
      const f = fit(t);
      if (f <= 0) return 0;
      let w = this.taste.get(t)! * f * Math.exp(this.worth(t) * 1.7 * wits);
      // Something new, once in a while; and not the same again when it has just gone wrong, nor three times running.
      if (!this.tried.has(t) && this.past.length) w *= 1 + 0.5 * wits;
      if (t === last && fell) w *= 1 - 0.8 * wits;
      if (t === last && t === before) w *= 0.45;
      return w;
    });
    let r = this.rand() * weights.reduce((a, b) => a + b, 0), k = 0;
    while (k < weights.length - 1 && (r -= weights[k]) > 0) k++;
    if (!weights[k]) k = Math.max(0, weights.findIndex((w) => w > 0));
    this.now = this.all[k];
    this.past.push(this.now);
    return this.now;
  }
  /** How it turned out: -1 to 1. */
  result(score: number, t: T = this.now): void { const r = this.tried.get(t) ?? { n: 0, sum: 0 }; r.n++; r.sum += Math.max(-1, Math.min(1, score)); this.tried.set(t, r); }
}

/**
 * How a single fighter means to fight: as it comes; always at them, one
 * running hit after the other and hardly a jump; waiting for their blow, and
 * eating in time; for the heavy hits; from afar; with what is in the bag; or
 * from above. (What each is good against was measured: tools/adapt.tool.ts.)
 */
export const TACTICS = ['even', 'press', 'counter', 'heavy', 'afar', 'tricks', 'above'] as const;
export type Tactic = (typeof TACTICS)[number];

/**
 * The habits that go with a tactic: a part of the way from what it does
 * anyway, the better the player the farther; and only a little of it at
 * first, all of it once it knows whom it is up against (`sure`, 0 to 1).
 */
export function withTactic(s: Skill, t: Tactic, learns: number, sure: number): Skill {
  const k = (0.12 + 0.48 * learns) * (0.3 + 0.7 * sure), o: Skill = { ...s }, up = (...f: Habit[]) => { for (const q of f) o[q] = more(o[q], k); };
  switch (t) {
    case 'press': up('sprintHit', 'wTap', 'pearls', 'strafe'); o.crit = toward(o.crit, Math.min(o.crit, 0.2), sure * learns); break;
    case 'counter': up('dodge', 'shield', 'strafe', 'sTap'); o.healAt = toward(o.healAt, 14, k); o.crit = toward(o.crit, Math.min(o.crit, 0.35), sure * learns * 0.8); break;
    case 'heavy': up('crit', 'strafe', 'swap'); break;
    case 'afar': up('bow', 'sidestep', 'dodge'); break;
    case 'tricks': up('tricks', 'potions', 'footwork'); break;
    case 'above': up('mace', 'spear', 'pearls'); break;
  }
  return o;
}
type Habit = 'strafe' | 'sprintHit' | 'wTap' | 'sTap' | 'crit' | 'jumpReset' | 'dodge' | 'shield' | 'axeWary' | 'spear' | 'mace' | 'pearls' | 'swap' | 'bow' | 'tricks' | 'potions' | 'footwork' | 'sidestep';

/** What it does otherwise against somebody it knows: `k` how well it knows them and how much it makes of it, 0 to 1. */
export function against(s: Skill, y: Style, k: number): Skill {
  if (k <= 0) return s;
  const o: Skill = { ...s }, up = (f: Habit, much: number) => { o[f] = more(o[f], k * much); };
  // Always behind the shield: the axe comes out at once.
  if (y.guards > 0.15) { const soon = 2 + (1 - y.guards) * 8; if (s.axeSwap === Infinity) { if (k * y.guards > 0.12) o.axeSwap = 24; } else o.axeSwap = Math.min(s.axeSwap, toward(s.axeSwap, soon, k)); }
  // Always jumping: step back as they come down, and have the shield up.
  up('dodge', y.jumps * 0.7 + y.spams * 0.5); up('sTap', y.jumps * 0.5); up('jumpReset', y.jumps * 0.5); up('shield', y.jumps * 0.45 + y.shoots * 0.5 + y.spams * 0.4);
  // Shoots from afar: out of the line of it, and quickly over to them.
  up('sidestep', y.shoots * 0.9); up('pearls', y.shoots * 0.6 + y.eats * 0.5); up('strafe', y.shoots * 0.3); up('sprintHit', y.eats * 0.5);
  // Comes at once: something in the way.
  up('tricks', y.rushes * 0.5); up('footwork', y.tricks * 0.8);
  // Whoever keeps eating is not left alone to do it.
  if (y.eats > 0.3) up('bow', y.eats * 0.3);
  // One who stands and waits, comes running, shoots or eats is beaten by keeping at them, not by jumping about; and by eating in time oneself.
  const plain = Math.max(y.guards, y.rushes, y.shoots, y.eats, y.spams);
  if (plain > 0.25) { o.crit = toward(o.crit, Math.min(o.crit, 0.25), k * plain * 0.8); up('strafe', plain * 0.6); o.healAt = toward(o.healAt, Math.max(o.healAt, 13), k * Math.max(y.guards, y.rushes, y.shoots)); }
  // Goes the same way round every time: one knows where they will be.
  o.foresight = toward(o.foresight, 1, k * Math.abs(y.side) * 0.5);
  return o;
}

/** How well a tactic goes with what somebody does. */
export function suits(t: Tactic, y: Style, k: number): number {
  const w = (v: number) => 1 + (v - 1) * k;
  switch (t) {
    case 'press': return w(1 + y.shoots * 1.6 + y.eats * 1.3 + y.rushes * 0.9 + y.guards * 1.2);
    case 'counter': return w(1 + y.rushes * 0.9 + y.jumps * 1.1 + y.spams * 1.3 - y.shoots * 0.7);
    case 'heavy': return w(1 + y.spams * 0.5 - y.guards * 0.7 - y.jumps * 0.2);
    case 'afar': return w(1 - y.rushes * 0.4 - y.guards * 0.8 + y.tricks * 0.4);
    case 'tricks': return w(1 + y.rushes * 0.8 + y.jumps * 0.3);
    case 'above': return w(1 + y.guards * 0.6);
    default: return 1;
  }
}
