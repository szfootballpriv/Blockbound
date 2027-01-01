import type { Player } from '../../bot/BotClient';
import type { Inventory, ItemStack } from '../../inventory/Inventory';
import { AIR, blockByName } from '../../world/blocks';
import { RaiderBrain } from '../bots/raider';
import { TEAMS, TEAM_IDS, type TeamId } from '../games';
import { SKY_LOOT, pull } from '../loot';
import { dress, stack, type Seat } from '../match';
import type { How } from '../view';
import { LastUp, type Closing, type LootChest } from './lastUp';

/** What everything is worth, as at MCC: 40 for putting somebody out, 2 for everybody one outlives, 50 for those who are left to share, and for each side by how long it lasted. */
export const SKY_POINTS = { kill: 40, outlive: 2, last: 50, place: [65, 55, 46, 37, 29, 22, 16, 12] } as const;
/** The blocks of a side: they never run out. */
export const concreteOf = (t: TeamId): string => TEAMS[t].wool.replace('_wool', '_concrete');
const OWN = new Set(TEAM_IDS.map((t) => blockByName(`blockbound:${concreteOf(t)}`)!.id));
/** Nobody builds higher than this. */
export const SKY_TOP = 112;

/**
 * Islands over nothing. Everyone starts on one of their own with a sword, a
 * bow, a pickaxe and blocks without end, searches it, and bridges to the
 * better chests further in, while the border closes. Whoever falls is out.
 */
export class SkyBattle extends LastUp {
  get roundTicks(): number { return 5 * 60 * 20 + 600; }
  protected readonly wide = 75;
  protected override readonly floor = [58, SKY_TOP + 2] as const;
  /** Round, and it closes in from the sides and from above, as at MCC. */
  protected override readonly circle = true;
  protected override readonly high = 130;
  protected readonly closing_: readonly Closing[] = [{ at: 1400, to: 48, over: 900, lid: SKY_TOP + 1 }, { at: 2900, to: 29, over: 700, lid: 107 }, { at: 4200, to: 12, over: 700, lid: 102 }, { at: 5400, to: 0, over: 700, lid: 96 }];
  protected override readonly outlive = SKY_POINTS.outlive;
  protected override readonly lastPoints = SKY_POINTS.last;
  protected override readonly placing = SKY_POINTS.place;

  /** Which isle a side starts on. */
  isleOf(t: TeamId): number { return this.order().indexOf(t) * (8 / this.mode.teams); }
  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    const at = this.marks('start').filter((m) => m.of === this.isleOf(s.team)), m = at[this.inIt.filter((o) => o.team === s.team).indexOf(s) % at.length];
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  protected equip(s: Seat, inv: Inventory): void {
    dress(inv, s.team, 2);
    [stack('stone_sword'), stack(concreteOf(s.team), 64), stack('bow'), stack('iron_pickaxe'), stack('arrow', 2)].forEach((o, i) => { inv.slots[i] = o; });
  }

  private same = new Map<string, ItemStack[]>();
  protected override onRound(): void { this.same.clear(); super.onRound(); }
  /** What lies on the islands people start on is the same on each of them. */
  protected loot(tier: number, c: LootChest, r: () => number): ItemStack[] {
    if (tier) return pull(SKY_LOOT[tier], r);
    const n = this.chests.filter((o) => o.of === c.of && !o.tier).indexOf(c), key = `${n}`;
    let l = this.same.get(key);
    if (!l) this.same.set(key, l = pull(SKY_LOOT[0], r));
    return l.map((o) => ({ ...o }));
  }

  protected override onTick(): void {
    super.onTick();
    if (this.phase !== 'play' || this.played % 10) return;
    // Blocks of one's side do not run out.
    for (const s of this.inIt) {
      const p = this.body(s), item = `blockbound:${concreteOf(s.team)}`;
      if (!p || !s.up) continue;
      const slots = p.inventory.slots, held = slots.filter((o) => o?.item === item) as ItemStack[];
      if (held.reduce((n, o) => n + o.count, 0) >= 48 || p.inventory.cursor?.item === item) continue;
      if (held.length) held[0].count = 64; else { const i = slots.findIndex((o) => !o); if (i < 0) continue; slots[i] = stack(concreteOf(s.team), 64); }
      this.server.markInv(p);
    }
  }
  protected override spill(s: Seat, p: Parameters<LastUp['spill']>[1]): void {
    const own = `blockbound:${concreteOf(s.team)}`;
    p.inventory.slots.forEach((o, i) => { if (o?.item === own) p.inventory.slots[i] = null; });
    super.spill(s, p);
  }

  /** The isles can be dug away and blown up; only the chests stay. */
  override mayBreak(x: number, y: number, z: number): boolean { return !this.isChest(x, y, z); }
  override mayPlace(x: number, y: number, z: number): boolean { return y <= SKY_TOP && y > this.plan.kill && this.outside(x + 0.5, z + 0.5, this.wide + 6) === 0; }
  /** Was it built, and not there from the start? */
  isBridge(id: number): boolean { return id !== AIR && OWN.has(id); }

  protected override killPoints(): number { return SKY_POINTS.kill; }
  protected override word(how: 'hurt' | 'fell', by: Seat | undefined): How { return how === 'fell' ? (by ? 'knocked out' : 'fell') : 'eliminated'; }
  override sideScore(t: TeamId): number { return this.inIt.filter((s) => s.team === t).reduce((n, s) => n + s.score, 0); }
  task(s: Seat | undefined): string {
    if (this.phase === 'count') return this.mode.size > 1 ? 'Search your island, then build your way to the middle' : 'Search your island, then build your way to the others';
    if (s && !s.up) return 'You are out. Watch the others';
    const half = this.halfAt(), p = s ? this.body(s) : undefined;
    if (p && (this.outside(p.x, p.z) > 0 || this.above(p.y) > 0)) return 'You are outside the border!';
    return half < this.wide ? 'The border is closing in. Last one up wins' : this.mode.size > 1 ? 'Last team up wins' : 'Last one up wins';
  }
  brain(s: Seat): Player { return new RaiderBrain(this, s, this.choice.level, { bridges: true, item: () => concreteOf(s.team) }); }
}
