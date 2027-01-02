import type { GameServer, ServerPlayer } from '../server/GameServer';
import type { WorldRules } from '../server/pvp';
import { FLOOR, RADIUS, STARTS, inside, placeIn } from './arena';
import { giveKit, type KitLayout, type MatchSetup } from './kit';

/**
 * A match in an arena: rounds between two players, or two sides of up to
 * three, first to so many. A side is out once all of it has fallen. It is
 * the server's rule book while it lasts (what may be changed, when hits
 * count, what death means) and puts everything back before every round:
 * the arena block by block, both kits, health, hunger and effects.
 */
export type Phase = 'countdown' | 'fight' | 'over' | 'done';

export interface MatchState {
  phase: Phase;
  round: number;
  /** Rounds won, by player id: of a side, by its first. */
  score: Record<string, number>;
  /** Ticks left of the countdown, or of the round where it has a limit. */
  ticks: number | null;
  /** Who won the round just over (null: a draw), and the match: of a side, its first. */
  winner: string | null;
  /** What ended the round. */
  message: string;
}

export const COUNTDOWN_TICKS = 60;
/** The winner may enjoy it this long before the next round. */
export const OVER_TICKS = 60;

/** Whoever fell early watches the rest from up here. */
const WATCH_UP = 9;
/** So long after falling. */
const WATCH_AFTER = 30;
const DROPPED = 40; // fallen this far under the floor: only a bug could do it, but nobody stays there

export class Match implements WorldRules {
  readonly keepInventory = true;
  readonly mayRespawn = false;
  state: MatchState = { phase: 'countdown', round: 0, score: {}, ticks: COUNTDOWN_TICKS, winner: null, message: '' };
  onChange: ((s: MatchState) => void) | null = null;
  /** Blocks changed since the round began, and what they were. */
  protected changed = new Map<string, { x: number; y: number; z: number; was: number }>();
  private fallen: string[] = [];
  /** Which place in the row of a side the first round begins with. */
  private readonly shift = Math.floor(Math.random() * 6);
  private timer = 0;
  /** Damage each player has dealt this match, for the result screen. */
  tally: Record<string, { hits: number; damage: number }> = {};

  /** Who gets to watch from the air once they are out, by player id. */
  watchers: ReadonlySet<string> = new Set();
  private watchIn = new Map<string, number>();

  /** Both sides, by player id. */
  sides: readonly [readonly string[], readonly string[]];

  /** `sides`: two players, or two sides of them. */
  constructor(protected server: GameServer, readonly setup: MatchSetup, public layouts: Record<string, KitLayout>, sides: readonly [string | readonly string[], string | readonly string[]]) {
    this.sides = [[sides[0]].flat(), [sides[1]].flat()];
    server.rules = this;
    server.sim.still = true;
    server.mobs.spawning = false;
    this.blank();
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
    if (this.watchers.has(p.id)) this.watchIn.set(p.id, WATCH_AFTER);
    if (this.state.phase === 'fight') this.state.message = message;
  }
  struck(by: ServerPlayer, dealt: number): void {
    const t = this.tally[by.id];
    if (t) { t.hits++; t.damage += dealt; }
  }

  // --- The course of a match ----------------------------------------------------

  /** Everyone in it, side by side. */
  get fighters(): string[] { return this.sides.flat(); }
  protected here(ids: readonly string[]): ServerPlayer[] { return ids.map((id) => this.server.players.get(id)).filter((p): p is ServerPlayer => !!p); }
  /** The first of the other side. */
  other(id: string): string { return this.sides[this.sides[0].includes(id) ? 1 : 0][0]; }
  allied(a: string, b: string): boolean { return this.sides.some((s) => s.includes(a) && s.includes(b)); }
  /** Fallen in this round, while the others go on? */
  isOut(id: string): boolean { return this.fallen.includes(id); }
  protected blank(): void {
    this.state.score = Object.fromEntries(this.sides.map((s) => [s[0], 0]));
    this.tally = Object.fromEntries(this.fighters.map((f) => [f, { hits: 0, damage: 0 }]));
  }

  /** Begin, or begin again with the score at nothing. */
  start(): void {
    this.state.round = 0;
    this.blank();
    this.nextRound();
  }

  /** Other fighters take their turn in the same arena. */
  between(fighters: readonly [string, string], layouts: Record<string, KitLayout>): void {
    this.sides = [[fighters[0]], [fighters[1]]];
    this.layouts = layouts;
    this.start();
  }

  /** Put everything back, and both fighters at their ends. */
  private nextRound(): void {
    // First what lies in an open crafting grid, which goes back to its owner: nobody keeps things from the last round.
    for (const p of this.here(this.fighters)) this.server.closeMenu(p, false);
    this.restore();
    this.fallen = [];
    this.watchIn.clear();
    this.state.round++;
    // Swap ends every round.
    this.sides.forEach((side, k) => side.forEach((id, i) => {
      const p = this.server.players.get(id), at = placeIn((k + this.state.round + 1) % 2, i, side.length, this.state.round + this.shift);
      if (!p) return;
      // (Whoever fell early has been watching.)
      if (p.gameMode === 'spectator') this.server.setGameMode(p, 'survival');
      giveKit(p.inventory, this.setup, this.layouts[id]);
      this.server.renew(p, at.x, at.y, at.z, at.yaw);
    }));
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
      w.signals.clear();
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
      this.keepIn();
      const up = this.sides.filter((side) => side.some((id) => !this.fallen.includes(id)));
      if (up.length < 2) { this.endRound(up.length ? up[0][0] : null); return; }
      for (const [id, left] of this.watchIn) if (left > 0) this.watchIn.set(id, left - 1); else { this.watchIn.delete(id); this.watch(id); }
      if (this.setup.minutes) {
        s.ticks = --this.timer;
        if (this.timer <= 0) {
          // Time: whichever side has more health left takes it.
          const [a, b] = this.sides.map((side) => this.here(side).reduce((n, p) => n + (p.stats.dead || this.fallen.includes(p.id) ? 0 : p.stats.health + p.stats.absorption), 0));
          s.message = 'Time is up';
          this.endRound(Math.abs(a - b) < 0.01 ? null : this.sides[a > b ? 0 : 1][0]);
        } else if (this.timer % 20 === 0) this.onChange?.(s);
      }
      return;
    }
    if (s.phase === 'over' && --this.timer <= 0) this.nextRound();
  }

  /** Nobody stays outside the arena, however they got there. */
  protected keepIn(): void {
    for (const p of this.here(this.fighters)) if (p.y < FLOOR - DROPPED || Math.hypot(p.x, p.z) > RADIUS + 3) this.server.teleport(p, STARTS[0].x, STARTS[0].y + (p.gameMode === 'spectator' ? WATCH_UP : 0), STARTS[0].z);
  }

  /** Out, but the others of the side fight on: up into the air, to look on. */
  private watch(id: string): void {
    const p = this.server.players.get(id);
    if (!p) return;
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    this.server.renew(p, p.x, Math.max(p.y, FLOOR) + 4, p.z, p.yaw);
    this.server.setGameMode(p, 'spectator');
  }

  private endRound(winner: string | null): void {
    const s = this.state;
    if (winner) s.score[winner]++;
    this.timer = OVER_TICKS;
    this.set({ phase: winner && s.score[winner] >= this.setup.rounds ? 'done' : 'over', winner, ticks: null });
  }

  protected set(change: Partial<MatchState>): void {
    Object.assign(this.state, change);
    this.onChange?.(this.state);
  }
}
