import type { GameServer, ServerPlayer } from '../server/GameServer';
import type { WorldRules } from '../server/pvp';
import { FLOOR, RADIUS, STARTS, inside } from './arena';
import { giveKit, type KitLayout, type MatchSetup } from './kit';

/**
 * A match in an arena: rounds between two players, first to so many. It is
 * the server's rule book while it lasts (what may be changed, when hits
 * count, what death means) and puts everything back before every round:
 * the arena block by block, both kits, health, hunger and effects.
 */
export type Phase = 'countdown' | 'fight' | 'over' | 'done';

export interface MatchState {
  phase: Phase;
  round: number;
  /** Rounds won, by player id. */
  score: Record<string, number>;
  /** Ticks left of the countdown, or of the round where it has a limit. */
  ticks: number | null;
  /** Who won the round just over (null: a draw), and the match. */
  winner: string | null;
  /** What ended the round. */
  message: string;
}

export const COUNTDOWN_TICKS = 60;
/** The winner may enjoy it this long before the next round. */
export const OVER_TICKS = 60;

const DROPPED = 40; // fallen this far under the floor: only a bug could do it, but nobody stays there

export class Match implements WorldRules {
  readonly keepInventory = true;
  readonly mayRespawn = false;
  state: MatchState = { phase: 'countdown', round: 0, score: {}, ticks: COUNTDOWN_TICKS, winner: null, message: '' };
  onChange: ((s: MatchState) => void) | null = null;
  /** Blocks changed since the round began, and what they were. */
  private changed = new Map<string, { x: number; y: number; z: number; was: number }>();
  private fallen: string[] = [];
  private timer = 0;
  /** Damage each player has dealt this match, for the result screen. */
  tally: Record<string, { hits: number; damage: number }> = {};

  constructor(private server: GameServer, readonly setup: MatchSetup, public layouts: Record<string, KitLayout>, public fighters: readonly [string, string]) {
    server.rules = this;
    server.sim.still = true;
    server.mobs.spawning = false;
    for (const f of fighters) { this.state.score[f] = 0; this.tally[f] = { hits: 0, damage: 0 }; }
    server.world.onBlockChanged((c) => {
      if (server.rules !== this) return;
      const k = `${c.x},${c.y},${c.z}`;
      if (!this.changed.has(k)) this.changed.set(k, { x: c.x, y: c.y, z: c.z, was: c.prev });
    }, true);
  }

  /** How many blocks differ from the untouched arena. */
  get changes(): number {
    let n = 0;
    for (const c of this.changed.values()) if (this.server.world.getBlock(c.x, c.y, c.z) !== c.was) n++;
    return n;
  }

  get frozen(): boolean { return this.state.phase === 'countdown'; }

  // --- The rules -------------------------------------------------------------

  hurts(p: ServerPlayer): boolean { return this.state.phase === 'fight' && !p.stats.dead; }
  /** Only what was put there this round comes away; the arena itself never does. */
  mayBreak(x: number, y: number, z: number): boolean {
    const c = this.changed.get(`${x},${y},${z}`);
    return !!c && c.was !== this.server.world.getBlock(x, y, z);
  }
  mayPlace(x: number, y: number, z: number): boolean { return this.state.phase === 'fight' && inside(x, y, z); }
  died(p: ServerPlayer, message: string): void {
    this.fallen.push(p.id);
    if (this.state.phase === 'fight') this.state.message = message;
  }
  struck(by: ServerPlayer, dealt: number): void {
    const t = this.tally[by.id];
    if (t) { t.hits++; t.damage += dealt; }
  }

  // --- The course of a match ----------------------------------------------------

  private get pair(): ServerPlayer[] { return this.fighters.map((id) => this.server.players.get(id)).filter((p): p is ServerPlayer => !!p); }
  other(id: string): string { return this.fighters[0] === id ? this.fighters[1] : this.fighters[0]; }

  /** Begin, or begin again with the score at nothing. */
  start(): void {
    this.state.round = 0;
    for (const f of this.fighters) { this.state.score[f] = 0; this.tally[f] = { hits: 0, damage: 0 }; }
    this.nextRound();
  }

  /** Other fighters take their turn in the same arena. */
  between(fighters: readonly [string, string], layouts: Record<string, KitLayout>): void {
    this.fighters = fighters;
    this.layouts = layouts;
    this.state.score = {};
    this.tally = {};
    this.start();
  }

  /** Put everything back, and both fighters at their ends. */
  private nextRound(): void {
    // First what lies in an open crafting grid, which goes back to its owner: nobody keeps things from the last round.
    for (const p of this.pair) this.server.closeMenu(p, false);
    this.restore();
    this.fallen = [];
    this.state.round++;
    // Swap ends every round.
    this.pair.forEach((p) => {
      const i = (this.fighters.indexOf(p.id) + this.state.round + 1) % 2, at = STARTS[i];
      giveKit(p.inventory, this.setup, this.layouts[p.id]);
      this.server.renew(p, at.x, at.y, at.z, at.yaw);
    });
    this.timer = COUNTDOWN_TICKS;
    this.set({ phase: 'countdown', ticks: this.timer, winner: null, message: '' });
    this.server.hold(true);
  }

  /** The arena as it was: every changed block, and nothing left lying or flying about. */
  restore(): void {
    const w = this.server.world;
    // Until nothing differs: putting one block back may set its neighbours
    // going (lava meeting water turns to stone), which is noted like any
    // other change and put right in its turn.
    for (let pass = 0, left = 1; left > 0 && pass < 30; pass++) {
      left = 0;
      for (const c of this.changed.values()) if (w.getBlock(c.x, c.y, c.z) !== c.was) { left++; this.server.setQuietly(c.x, c.y, c.z, c.was); }
      w.ticks.clear();
    }
    this.changed.clear();
    for (const e of [...this.server.entities.all()]) this.server.entities.remove(e);
  }

  /** Once a server tick, after everything else. */
  tick(): void {
    const s = this.state;
    if (s.phase === 'countdown') {
      if (--this.timer <= 0) { this.server.hold(false); this.timer = this.setup.minutes * 1200; this.set({ phase: 'fight', ticks: this.setup.minutes ? this.timer : null }); }
      else { s.ticks = this.timer; if (this.timer % 20 === 0) this.onChange?.(s); }
      return;
    }
    if (s.phase === 'fight') {
      for (const p of this.pair) if (p.y < FLOOR - DROPPED || Math.hypot(p.x, p.z) > RADIUS + 3) this.server.teleport(p, STARTS[0].x, STARTS[0].y, STARTS[0].z);
      if (this.fallen.length) {
        const up = this.fighters.filter((f) => !this.fallen.includes(f));
        this.endRound(up.length === 1 ? up[0] : null);
      } else if (this.setup.minutes) {
        s.ticks = --this.timer;
        if (this.timer <= 0) {
          // Time: whoever has more health left takes it.
          const [a, b] = this.pair, left = (p: ServerPlayer) => p.stats.health + p.stats.absorption;
          s.message = 'Time is up';
          this.endRound(!a || !b || Math.abs(left(a) - left(b)) < 0.01 ? null : left(a) > left(b) ? a.id : b.id);
        } else if (this.timer % 20 === 0) this.onChange?.(s);
      }
      return;
    }
    if (s.phase === 'over' && --this.timer <= 0) this.nextRound();
  }

  private endRound(winner: string | null): void {
    const s = this.state;
    if (winner) s.score[winner]++;
    this.timer = OVER_TICKS;
    this.set({ phase: winner && s.score[winner] >= this.setup.rounds ? 'done' : 'over', winner, ticks: null });
  }

  private set(change: Partial<MatchState>): void {
    Object.assign(this.state, change);
    this.onChange?.(this.state);
  }
}
