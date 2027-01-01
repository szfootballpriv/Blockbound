import type { ItemStack } from '../../inventory/Inventory';
import type { ServerPlayer } from '../../server/GameServer';
import type { Mob } from '../../server/mobs/Mob';
import { TNT } from '../../world/blocks';
import { TEAMS, TEAM_IDS, type TeamId } from '../games';
import { MccMatch, nth, packed, type Seat } from '../match';
import type { Ground } from '../bots/legs';
import type { Ring } from '../view';

/** Where something lies on the map. `of`: the isle or part of the land it is on. */
export interface LootChest { x: number; y: number; z: number; tier: number; of: number }
/** From this tick of the round on the border closes to `to` blocks from the middle, and needs `over` ticks for it. `lid`: how high it is above by then, where it closes in from there as well. */
export interface Closing { at: number; to: number; over: number; lid?: number }

/**
 * What the games have in common in which the last one up wins: chests to be
 * searched, a border that closes in, and what somebody carried left lying
 * where they were put out.
 */
export abstract class LastUp extends MccMatch {
  chests: LootChest[] = [];
  /** What each of a side has set out for, so that two do not go for the same. */
  readonly goingFor = new Map<Seat, string>();
  /** Where its bots can go. */
  get land(): Ground { return this.groundOf(this.floor[0], this.floor[1], 4, false); }
  /** Between which heights there is something to stand on. */
  protected readonly floor: readonly [number, number] = [this.plan.kill, 128];
  /** One bot after the other thinks a long way ahead: the tick of the last who did. */
  private thinker = -1;
  mayThink(): boolean { if (this.thinker === this.tick) return false; this.thinker = this.tick; return true; }
  private readonly chestAt = new Set<string>();
  /** The border: how it closes in, and how far out it is before. */
  protected abstract readonly closing_: readonly Closing[];
  protected abstract readonly wide: number;
  /** A circle, and not a square; and how high its lid is at first, if it has one. */
  protected readonly circle: boolean = false;
  protected readonly high: number = Infinity;
  /** What each of the others gets who is still up when somebody goes. */
  protected readonly outlive: number = 0;
  /** What is shared by those who are left at the end. */
  protected readonly lastPoints: number = 0;
  /** What the first side, the second and so on have to share, by how long they lasted. */
  protected readonly placing: readonly number[] = [];
  private placed_ = new Set<TeamId>();
  private award(t: TeamId, pts: number, place: number): void { if (this.placed_.has(t)) return; this.placed_.add(t); if (pts) this.split(this.inIt.filter((s) => s.team === t && !s.quit), pts, `${nth(place)} place`); }
  protected abstract loot(tier: number, chest: LootChest, r: () => number): ItemStack[];

  protected order(): TeamId[] { return TEAM_IDS.slice(0, this.mode.teams); }

  protected override onRound(): void {
    this.chests = this.marks('chest').map((m) => ({ x: Math.floor(m.x), y: m.y, z: Math.floor(m.z), tier: Number(m.tag ?? 0), of: m.of ?? -1 }));
    this.chestAt.clear();
    for (const c of this.chests) { this.chestAt.add(packed(c.x, c.y, c.z)); this.fill(c); }
    this.ring = undefined;
    this.goingFor.clear(); this.placed_.clear();
  }
  protected fill(c: LootChest): void {
    const box = this.server.blockEntities.chestAt(c.x, c.y, c.z);
    if (!box) return;
    box.items.fill(null);
    const free = box.items.map((_, i) => i);
    for (const s of this.loot(c.tier, c, Math.random)) { const [i] = free.splice(Math.floor(Math.random() * free.length), 1); box.items[i] = s; }
    this.server.blockEntities.filled(box);
  }
  isChest(x: number, y: number, z: number): boolean { return this.chestAt.has(packed(x, y, z)); }

  protected override onPlay(): void { this.ring = this.border(this.wide, this.wide, this.high, this.high, 0); }
  private border(from: number, to: number, high: number, low: number, over: number): Ring { return { x: this.ox + 0.5, z: this.oz + 0.5, from, to, start: this.tick, end: this.tick + over, ...(this.circle ? { round: true as const } : {}), ...(high < Infinity ? { lid: { from: high, to: low } } : {}) }; }
  /** How far out the border is, `ahead` ticks from now. */
  halfAt(ahead = 0): number {
    let half = this.wide;
    const t = this.played + ahead;
    for (const c of this.closing_) { if (t < c.at) break; const from = half; half = t >= c.at + c.over ? c.to : from + (c.to - from) * (t - c.at) / c.over; }
    return half;
  }
  /** How high its lid is, `ahead` ticks from now. */
  lidAt(ahead = 0): number {
    let high = this.high;
    const t = this.played + ahead;
    for (const c of this.closing_) { if (t < c.at || c.lid === undefined) break; const from = high; high = t >= c.at + c.over ? c.lid : from + (c.lid - from) * (t - c.at) / c.over; }
    return high;
  }
  outside(x: number, z: number, half = this.halfAt()): number {
    const dx = x - this.ox - 0.5, dz = z - this.oz - 0.5;
    return this.circle ? Math.max(0, Math.hypot(dx, dz) - half) : Math.max(0, Math.abs(dx) - half, Math.abs(dz) - half);
  }
  /** How far somebody who stands at `y` is above the lid. */
  above(y: number, lid = this.lidAt()): number { return Math.max(0, y + 1.6 - lid); }

  protected override onTick(): void {
    const next = this.closing_.find((c) => c.at === this.played);
    if (next) {
      const high = this.lidAt();
      this.ring = this.border(this.halfAt(), next.to, high, next.lid ?? high, next.over);
      this.big('The border is closing in', next.to > 0 ? next.lid === undefined ? 'Get to the middle' : 'From the sides and from above' : 'It will not stop', undefined, 'alarm');
    }
    if (this.played % 20 === 10) for (const s of this.inIt) {
      const p = this.body(s);
      if (!p || !s.up) continue;
      const out = Math.max(this.outside(p.x, p.z), this.above(p.y));
      if (out > 0.3) this.server.damage(p, 2 + Math.min(6, Math.floor(out / 5)), 'generic');
    }
  }
  protected override note(s: Seat): string | undefined { void s; return undefined; }

  protected override onDown(s: Seat): void {
    if (this.outlive) for (const o of this.inIt) if (o !== s && o.up && o.team !== s.team) this.pay(o, this.outlive);
    super.onDown(s);
  }
  protected override spill(_s: Seat, p: ServerPlayer): void { this.scatter(p); }
  protected override onOut(): void {
    const left = this.sidesUp();
    for (const t of new Set(this.inIt.map((s) => s.team))) if (!left.includes(t)) this.award(t, this.placing[left.length] ?? 0, left.length + 1);
    if (left.length > 1) return;
    for (const t of left) this.award(t, this.placing[0] ?? 0, 1);
    if (this.lastPoints && left.length) this.split(this.inIt.filter((s) => s.up), this.lastPoints, 'Last one up');
    this.endRound(left, 0);
  }
  /** Nobody won it: those who are left share what their places are worth. */
  protected onTime(): void {
    const left = this.sidesUp(), all = left.reduce((n, _, i) => n + (this.placing[i] ?? 0), 0);
    for (const t of left) this.award(t, Math.round(all / left.length), 1);
    this.endRound(this.sidesUp(), 0);
  }

  // --- What is put down goes off by itself -----------------------------------------------------

  placed(s: Seat, x: number, y: number, z: number, id: number): void { if (id === TNT) this.server.detonate(x, y, z, s.id); }
  hatched(s: Seat, m: Mob): void { m.sentBy = s.id; }

  override get opens(): boolean { return true; }
  protected colour(t: TeamId): string { return TEAMS[t].wool; }
}
