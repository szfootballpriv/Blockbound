import type { Player } from '../../bot/BotClient';
import type { Inventory, ItemStack } from '../../inventory/Inventory';
import type { ServerPlayer } from '../../server/GameServer';
import { AIR, AIRDROP_CRATE, getBlock } from '../../world/blocks';
import { ScoutBrain } from '../bots/scout';
import type { Ground } from '../bots/legs';
import { TEAMS, type TeamId } from '../games';
import { SG_LOOT, pull } from '../loot';
import { dress, type Seat } from '../match';
import type { Drop, MatchViewM } from '../view';
import { LastUp, type Closing, type LootChest } from './lastUp';

/** What everything is worth, as at MCC: 65 for an elimination, 3 for everybody else who goes while one is still there, 180 for the crate to share, and for each side by how long it lasted. */
export const SG_POINTS = { kill: 65, outlive: 3, crate: 180, place: [650, 600, 560, 520, 480, 450, 420, 390, 360, 330] } as const;
/** Nobody can hurt anybody for 25 seconds; a crate every 90 seconds, five in all, and so long in the air. */
export const GRACE = 25 * 20, CRATE_EVERY = 90 * 20, CRATES = 5, CRATE_FALL = 22 * 20, CRATE_HIGH = 70;
/** The last stand: from when on, and a half heart less every three seconds down to one heart. */
export const LAST_STAND = 9 * 60 * 20, HEART_EVERY = 60;
const KEPT_OPEN = /^(chest|enchanting_table|anvil|chipped_anvil|damaged_anvil|crafting_table|grindstone)/;

/**
 * A large land, and nothing in hand. Chests are in the houses, down in the
 * cellars and out in the open; the border closes in on the middle; crates
 * with points come down from the sky. The last side with somebody left wins.
 */
export class SurvivalGames extends LastUp {
  get roundTicks(): number { return 11 * 60 * 20; }
  protected readonly wide = 75;
  protected override readonly floor = [this.plan.kill, 128] as const;
  protected readonly closing_: readonly Closing[] = [{ at: 110 * 20, to: 54, over: 90 * 20 }, { at: 250 * 20, to: 33, over: 80 * 20 }, { at: 380 * 20, to: 14, over: 70 * 20 }];
  protected override readonly outlive = SG_POINTS.outlive;
  protected override readonly placing = SG_POINTS.place;
  drops: Drop[] = [];
  private spots: { x: number; y: number; z: number }[] = [];

  private known = false;
  override get land(): Ground { const g = this.groundOf(this.floor[0], this.floor[1], 8, false); g.swims = true; g.harm = 6; g.pace = 900; return g; }
  /** The land stays as it is, and the bots know it by heart: they learn it bit by bit while the count is on. */
  private study(rows: number): void { if (this.known || !this.inIt.some((s) => s.bot)) return; this.known = this.land.learnSome(this.ox - 80, this.oz - 80, this.ox + 79, this.oz + 79, rows); }
  protected override onCount(): void { super.onCount(); this.study(2); }
  /** Nobody can be hurt by another yet. */
  get calm(): boolean { return this.phase === 'play' && this.played < GRACE; }
  override allied(a: string, b: string): boolean { return super.allied(a, b) || (this.calm && !!this.seat(a) && !!this.seat(b)); }

  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    const at = this.marks('start').filter((m) => m.of === this.order().indexOf(s.team) * (8 / this.mode.teams)), m = at[this.inIt.filter((o) => o.team === s.team).indexOf(s) % at.length];
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  protected equip(s: Seat, inv: Inventory): void { dress(inv, s.team, 1); }
  protected loot(tier: number, _c: LootChest, r: () => number): ItemStack[] { return pull(SG_LOOT[Math.min(tier, 2)], r); }

  protected override onRound(): void {
    super.onRound();
    this.drops = [];
    this.spots = this.marks('drop').sort(() => Math.random() - 0.5);
    for (const s of this.inIt) this.hearts(this.body(s), 10);
  }
  protected override onTick(): void {
    super.onTick();
    const t = this.played;
    if (!this.known) this.study(999);
    if (t === 1) this.big('Grace period', 'Nobody can be hurt for 25 seconds');
    if (t === GRACE) this.big('Grace period over', 'You can be hurt now', undefined, 'alarm');
    if (t % CRATE_EVERY === 0 && t / CRATE_EVERY <= CRATES) this.send();
    for (const d of this.drops) this.fall(d);
    if (t === LAST_STAND) this.big('Last stand', 'Everybody is losing hearts', undefined, 'alarm');
    if (t % 20 === 0) for (const s of this.inIt) {
      const p = this.body(s);
      if (!p || !s.up) continue;
      this.hearts(p, this.topHearts());
      // Levels to enchant with never run out.
      if (p.stats.xp.level < 60) p.stats.xp.level = 99;
    }
  }

  // --- The last stand ---------------------------------------------------------------------

  /** How many hearts one can have by now. */
  private topHearts(): number { return this.phase === 'play' && this.played >= LAST_STAND ? Math.max(1, 10 - Math.floor((this.played - LAST_STAND) / HEART_EVERY) / 2) : 10; }
  private hearts(p: ServerPlayer | undefined, n: number): void {
    if (!p || p.stats.hearts === n) return;
    p.stats.hearts = n;
    if (!p.stats.dead) p.stats.health = Math.min(p.stats.health, p.stats.maxHealth);
  }
  override lookOn(p: ServerPlayer): void { this.hearts(p, 10); super.lookOn(p); }
  override quit(s: Seat): void { this.hearts(this.body(s), 10); super.quit(s); }
  override close(): void { for (const s of this.inIt) this.hearts(this.body(s), 10); super.close(); }
  protected override endRound(won: readonly TeamId[], points = 1): void {
    super.endRound(won, points);
    for (const s of this.inIt) this.hearts(this.body(s), 10);
    this.drops = this.drops.filter((d) => d.state !== 'falling');
  }

  // --- Crates -------------------------------------------------------------------------------

  /** One more is on its way, to where the border will not have got to for a while. */
  private send(): void {
    const half = this.halfAt(CRATE_FALL + 45 * 20), i = this.spots.findIndex((q) => this.outside(q.x, q.z, half - 3) === 0), [at] = this.spots.splice(i < 0 ? 0 : i, 1);
    if (!at || i < 0) return;
    this.drops.push({ n: this.drops.length + 1, x: Math.floor(at.x), y: at.y, z: Math.floor(at.z), state: 'falling', since: this.tick, lands: this.tick + CRATE_FALL, high: CRATE_HIGH });
    this.big('Airdrop incoming', 'Look for the white beam', undefined, 'sky');
  }
  private fall(d: Drop): void {
    if (d.state === 'falling' && this.tick >= d.lands) {
      // (Whoever stands right under it is pushed out, as by any block.)
      this.server.setQuietly(d.x, d.y, d.z, AIRDROP_CRATE);
      d.state = 'landed'; d.since = this.tick;
      this.server.fxAt('puff', d.x + 0.5, d.y + 0.6, d.z + 0.5, 24);
      this.server.sound('block.anvil.land', d.x + 0.5, d.y + 0.5, d.z + 0.5);
      this.big('The airdrop has landed', 'Eight seconds to break it open');
    } else if (d.state === 'broken' && this.tick - d.since > 160) this.drops = this.drops.filter((o) => o !== d);
  }
  crateAt(x: number, y: number, z: number): Drop | undefined { return this.drops.find((d) => d.state === 'landed' && d.x === x && d.y === y && d.z === z); }
  override broke(s: Seat, x: number, y: number, z: number): void {
    const d = this.crateAt(x, y, z);
    if (!d) return;
    d.state = 'broken'; d.since = this.tick; d.by = s.id;
    this.split(this.inIt.filter((o) => o.team === s.team), SG_POINTS.crate, 'Airdrop');
    this.server.fxAt('levelUp', x + 0.5, y + 0.5, z + 0.5, 30);
    this.big(`${this.mode.size > 1 ? TEAMS[s.team].name : s.name} opened the airdrop`, `+${SG_POINTS.crate}`, s.team);
  }

  /** The land stays as it is; only a crate comes open. */
  override mayBreak(x: number, y: number, z: number): boolean { return !!this.crateAt(x, y, z); }
  override mayBlast(): boolean { return false; }
  override mayPlace(): boolean { return false; }
  /** Chests are for searching, tables for enchanting; the rest of what stands in the houses is there to be looked at. */
  override clicked(s: Seat, x: number, y: number, z: number): boolean {
    const id = this.server.world.getBlockOr(x, y, z, AIR), b = getBlock(id), name = b.name.slice(11);
    void s;
    return id !== AIR && (b.survive === 'bed' || !!b.menu) && !KEPT_OPEN.test(name);
  }

  protected override killPoints(): number { return SG_POINTS.kill; }
  override sideScore(t: TeamId): number { return this.inIt.filter((s) => s.team === t).reduce((n, s) => n + s.score, 0); }
  /** Whoever is last standing has won it; points decide between the others, and where several rounds were won by as many. */
  private wins(t: TeamId): number { return this.won.filter((w) => w === t).length; }
  protected override sideRank(t: TeamId): number { return this.wins(t) * 1e6 + this.sideScore(t); }
  protected override rank(a: Seat, b: Seat): number { return this.wins(b.team) - this.wins(a.team) || super.rank(a, b); }
  protected override extra(): Partial<MatchViewM> { return this.drops.length ? { drops: this.drops.map((d) => ({ ...d })) } : {}; }

  task(s: Seat | undefined): string {
    if (this.phase === 'count') return 'Search the houses for chests and get ready to fight';
    if (this.calm) return `Nobody can be hurt for ${Math.ceil((GRACE - this.played) / 20)} s`;
    if (s && !s.up) return 'You are out. Watch the others';
    const p = s ? this.body(s) : undefined;
    if (p && this.outside(p.x, p.z) > 0) return 'You are outside the border!';
    if (this.played >= LAST_STAND) return 'Last stand! Everybody is losing hearts';
    if (this.drops.some((d) => d.state !== 'broken')) return 'An airdrop is worth 180 points. Follow the beam';
    return this.halfAt() < this.wide ? 'The border is closing in on the middle' : this.mode.size > 1 ? 'Last team up wins' : 'Last one up wins';
  }
  brain(s: Seat): Player { return new ScoutBrain(this, s, this.choice.level); }
}
