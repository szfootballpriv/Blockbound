import type { Player } from '../../bot/BotClient';
import type { Inventory } from '../../inventory/Inventory';
import { AIR, blockByName } from '../../world/blocks';
import { TEAMS, TEAM_IDS, type TeamId } from '../games';
import { MccMatch, dress, stack, type Seat } from '../match';
import type { MatchViewM } from '../view';
import { BoxBrain } from '../bots/boxBrain';

const woolIds = new Map<TeamId, number>(), colourOf = new Map<number, TeamId>();
for (const t of TEAM_IDS) { const id = blockByName(`blockbound:${TEAMS[t].wool}`)!.id; woolIds.set(t, id); colourOf.set(id, t); }
export const woolOf = (t: TeamId): number => woolIds.get(t)!;

/** Two sides, nine blocks of wool: the first to have all nine in its colour, or whoever is left. */
export class BattleBox extends MccMatch {
  get roundTicks(): number { return 60 * 20; }
  /** The nine places, as [x, y, z] in the world. */
  square: [number, number, number][] = [];
  private held: Record<string, number> = {};

  protected override onRound(): void {
    const [c] = this.marks('goal'), x = Math.floor(c.x), z = Math.floor(c.z);
    this.square = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.square.push([x + dx, c.y, z + dz]);
    this.count();
  }
  /** Which end a side has: they swap every round. */
  end(t: TeamId): number { return (this.sidesOf().indexOf(t) + this.round) % 2; }
  sidesOf(): TeamId[] { return TEAM_IDS.slice(0, 2); }

  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    const at = this.marks('start').filter((m) => m.of === this.end(s.team)), i = this.inIt.filter((o) => o.team === s.team).indexOf(s), m = at[i % at.length];
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  protected equip(s: Seat, inv: Inventory): void {
    dress(inv, s.team);
    const wool = (n: number) => stack(TEAMS[s.team].wool, n), a = inv.slots;
    if (s.kit === 'warrior') { a[0] = stack('iron_sword'); a[1] = stack('shears'); a[2] = wool(32); a[3] = stack('bow'); a[9] = stack('arrow', 6); inv.offhand = stack('shield'); }
    else if (s.kit === 'archer') { a[0] = stack('stone_sword'); a[1] = stack('shears'); a[2] = wool(32); a[3] = stack('bow', 1, { ench: { punch: 1 } }); a[9] = stack('arrow', 16); }
    else if (s.kit === 'medic') { a[0] = stack('stone_sword'); a[1] = stack('shears'); a[2] = wool(32); a[3] = stack('bow'); a[4] = stack('splash_healing_potion'); a[5] = stack('splash_healing_potion'); a[6] = stack('splash_healing_potion'); a[9] = stack('arrow', 6); }
    else { a[0] = stack('stone_axe'); a[1] = stack('shears', 1, { ench: { efficiency: 3 } }); a[2] = wool(64); a[3] = stack('bow'); a[9] = stack('arrow', 6); }
  }

  private inSquare(x: number, y: number, z: number): boolean { return this.square.some((q) => q[0] === x && q[1] === y && q[2] === z); }
  override mayBreak(x: number, y: number, z: number): boolean { return this.inSquare(x, y, z) || this.wasPlaced(x, y, z); }
  override mayPlace(x: number, y: number, z: number): boolean { return this.inZone('build', x, y, z); }

  private count(): void {
    const w = this.server.world;
    this.held = {};
    for (const [x, y, z] of this.square) { const t = colourOf.get(w.getBlock(x, y, z)); if (t) this.held[t] = (this.held[t] ?? 0) + 1; }
  }
  /** What stands on a place of the square. */
  standsOn(i: number): TeamId | 'none' | 'white' { const [x, y, z] = this.square[i], b = this.server.world.getBlock(x, y, z); return b === AIR ? 'none' : colourOf.get(b) ?? 'white'; }

  protected override onTick(): void {
    const before = JSON.stringify(this.held);
    this.count();
    if (JSON.stringify(this.held) !== before) this.host.changed();
    for (const t of this.sidesOf()) if (this.held[t] === 9) { this.tell(`${TEAMS[t].name} filled the middle`); this.endRound([t]); return; }
  }
  /** Time: whoever holds more of the square, then whoever has more people left. */
  protected onTime(): void {
    const [a, b] = this.sidesOf(), n = (t: TeamId) => (this.held[t] ?? 0) * 100 + this.inIt.filter((s) => s.team === t && s.up).length;
    this.endRound(n(a) === n(b) ? [] : [n(a) > n(b) ? a : b]);
  }
  /** First to more than half. */
  protected override decided(): boolean { const need = Math.floor(this.rounds / 2) + 1, [a, b] = this.sidesOf().map((t) => this.sideScore(t)); return Math.max(a, b) >= need; }
  protected override rank(a: Seat, b: Seat): number { return b.score - a.score || b.kills - a.kills || a.deaths - b.deaths; }

  task(s: Seat | undefined): string { return s && !s.up ? 'You are out until the next round' : s ? `Fill the middle with ${TEAMS[s.team].name.toLowerCase()} wool` : 'Fill the middle with wool'; }
  protected override extra(): Partial<MatchViewM> { return this.square.length ? { square: this.square.map((_, i) => this.standsOn(i)) } : {}; }
  brain(s: Seat): Player { return new BoxBrain(this, s, this.choice.level); }
}
