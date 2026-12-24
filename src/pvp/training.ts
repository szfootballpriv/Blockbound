import * as B from '../world/blocks';
import type { ServerPlayer } from '../server/GameServer';
import { ARENAS, FLOOR, RADIUS, STARTS, type ArenaId } from './arena';
import { DEFAULT_SETUP, giveKit, type MatchSetup } from './kit';
import { Match } from './match';

/**
 * Shield training: no rounds and nobody wins. The bot only holds up its
 * shield, all the time or on and off, and the player learns to knock it
 * aside with an axe. Whoever falls is back a moment later.
 */
export const DRILL_MODES = ['always', 'timing'] as const;
export const DRILL_SPEEDS = ['slow', 'medium', 'fast'] as const;
export interface Drill { mode: (typeof DRILL_MODES)[number]; /** How quickly the shield goes up and down (only for `timing`). */ speed: (typeof DRILL_SPEEDS)[number]; arena: ArenaId }
export const DEFAULT_DRILL: Drill = { mode: 'always', speed: 'slow', arena: 'colosseum' };

/** Ticks the shield stays up and down. (It takes hits from its sixth tick up, like every shield.) */
export const SHIELD_CYCLE: Record<Drill['speed'], { up: number; down: number }> = { slow: { up: 40, down: 30 }, medium: { up: 24, down: 20 }, fast: { up: 14, down: 12 } };

/** A stored choice, with anything missing or unknown put back to its default. */
export function cleanDrill(o: unknown): Drill {
  const s = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const one = <T>(list: readonly T[], v: unknown, or: T): T => (list.includes(v as T) ? (v as T) : or);
  return { mode: one(DRILL_MODES, s.mode, DEFAULT_DRILL.mode), speed: one(DRILL_SPEEDS, s.speed, DEFAULT_DRILL.speed), arena: one(ARENAS, s.arena, DEFAULT_DRILL.arena) };
}

/** What both have: plain diamond, a sword, an axe and a shield. */
export const drillSetup = (d: Drill): MatchSetup => ({ ...DEFAULT_SETUP, arena: d.arena, armor: 'diamond', sword: 'diamond', axe: 'diamond', shield: true, food: 'none', ench: 'none', rounds: 1, minutes: 0 });

/** Where they stand at first: the bot in front of the player. */
const POSTS = [STARTS[0], { ...STARTS[1], z: STARTS[0].z - 4 }] as const;
/** So long after falling one is back. */
const BACK_AFTER = 20;
/** How far in front of the player the bot comes back. */
const APART = 3;

/** How it is going. */
export interface DrillScore {
  /** Times the shield was knocked aside, how many of them in a row without hitting past it, and the most in a row. */
  disabled: number; streak: number; best: number;
  kills: number;
  /** The last thing that happened, and when (a count that goes up): for the screen to say. */
  word: string; good: boolean; words: number;
}

export class Training extends Match {
  readonly mayRespawn = false;
  drill: DrillScore = this.fresh();
  private back = new Map<string, number>();
  private clock = 0;
  /** How long the bot's shield has been up, as of the last tick. */
  private up = 0;

  private fresh(): DrillScore { return { disabled: 0, streak: 0, best: 0, kills: 0, word: '', good: true, words: 0 }; }
  private get you(): string { return this.sides[0][0]; }
  private get bot(): string { return this.sides[1][0]; }

  start(): void {
    this.blank();
    this.restore();
    this.back.clear();
    this.drill = this.fresh();
    for (const [i, id] of this.fighters.entries()) this.ready(id, POSTS[i]);
    this.server.hold(false);
    this.set({ phase: 'fight', round: 1, ticks: null, winner: null, message: '' });
  }

  private ready(id: string, at: { x: number; y: number; z: number; yaw: number }): void {
    const p = this.server.players.get(id);
    if (!p) return;
    giveKit(p.inventory, this.setup, this.layouts[id]);
    this.server.renew(p, at.x, at.y, at.z, at.yaw);
  }

  /** An axe on a raised shield knocks it aside; one that lands while it is down came at the wrong moment. */
  swung(by: ServerPlayer, at: ServerPlayer, axe: boolean, blocked: boolean): void {
    if (by.id !== this.you || at.id !== this.bot || !axe) return;
    const d = this.drill;
    if (blocked) {
      d.disabled++;
      d.best = Math.max(d.best, ++d.streak);
      // (How quick one was is worth telling only when it has just gone up.)
      this.say(`Shield disabled!${this.up <= 60 ? ` ${(this.up / 20).toFixed(2)} s after it went up` : ''}`, true);
    } else if ((at.cooldowns.get('blockbound:shield') ?? 0) <= this.server.tickCount && !at.stats.dead) {
      d.streak = 0;
      this.say(at.using ? 'Too soon: the shield was still going up' : 'Missed: the shield was down', false);
    }
  }
  private say(word: string, good: boolean): void { Object.assign(this.drill, { word, good, words: this.drill.words + 1 }); }

  died(p: ServerPlayer): void {
    if (p.id === this.bot) this.drill.kills++;
    this.back.set(p.id, BACK_AFTER);
  }

  tick(): void {
    this.keepIn();
    const bot = this.server.players.get(this.bot);
    this.up = bot?.using ? bot.using.ticks : 0;
    for (const [id, left] of this.back) {
      if (left > 0) { this.back.set(id, left - 1); continue; }
      this.back.delete(id);
      this.ready(id, id === this.bot ? this.place() : POSTS[0]);
    }
    // Nothing wears out for good: one can go on for as long as one likes.
    if (++this.clock % 40 === 0) for (const p of this.here(this.fighters)) {
      let worn = false;
      for (const s of [...p.inventory.slots, ...p.inventory.armor, p.inventory.offhand]) if (s?.damage) { delete s.damage; worn = true; }
      if (worn) this.server.markInv(p);
    }
  }

  /** A clear place in front of the player, or else to one side, for the bot to come back to. */
  private place(): { x: number; y: number; z: number; yaw: number } {
    const p = this.server.players.get(this.you), w = this.server.world;
    if (!p) return POSTS[1];
    const y = Math.max(FLOOR, Math.floor(p.y + 0.01)), empty = (x: number, h: number, z: number) => Number.isNaN(B.COLLISION[w.getBlock(Math.floor(x), h, Math.floor(z)) * 6]);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const yaw = p.yaw + turn, x = Math.floor(p.x - Math.sin(yaw) * APART) + 0.5, z = Math.floor(p.z - Math.cos(yaw) * APART) + 0.5;
      if (Math.hypot(x, z) < RADIUS - 1 && empty(x, y, z) && empty(x, y + 1, z) && !empty(x, y - 1, z)) return { x, y, z, yaw: Math.atan2(x - p.x, z - p.z) };
    }
    return POSTS[1];
  }
}
