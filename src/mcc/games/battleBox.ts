import type { Player } from '../../bot/BotClient';
import type { Inventory, ItemStack } from '../../inventory/Inventory';
import type { ServerPlayer } from '../../server/GameServer';
import { AIR, blockByName } from '../../world/blocks';
import { BOX_KITS, BOX_KIT_NAMES, TEAMS, TEAM_IDS, type BoxKit, type TeamId } from '../games';
import { boxKit, boxKitShown, spread } from '../boxKits';
import { MccMatch, dress, stack, type Seat } from '../match';
import type { How, MatchViewM } from '../view';
import { BoxBrain } from '../bots/boxBrain';
import { FALLS } from '../bots/deepNav';
import type { Ground } from '../bots/ground';
import type { Mark } from '../maps/Canvas';
import { BOX_LOW, BOX_TOP } from '../maps/boxArena';

const woolIds = new Map<TeamId, number>(), colourOf = new Map<number, TeamId>();
for (const t of TEAM_IDS) { const id = blockByName(`blockbound:${TEAMS[t].wool}`)!.id; woolIds.set(t, id); colourOf.set(id, t); }
export const woolOf = (t: TeamId): number => woolIds.get(t)!;

/** So long a side has to take its kits: before the first round, and before the others. */
const FIRST_PICK = 16 * 20, PICK = 11 * 20;
/** So long the middle is shut: first the fight, then the wool (as in MCC Island's Battle Box Arena). */
export const LOCKED = 10 * 20;
/** What everything is worth to each of those who did it, as at MCC. */
/** As at MCC: 15 for putting somebody out; a round won is 160 for the side to share, a draw 60 for each side. */
export const BOX_POINTS = { kill: 15, round: 160, draw: 60 } as const;
/** Once everybody has one it goes on after this. */
const PICKED = 5 * 20;
/**
 * Two sides and nine blocks of wool, as MCC plays it. Before each round a
 * side is in its room and takes its kits off the wall, one of each; then
 * 3, 2, 1 and the glass is gone. Whoever dies is out. The round belongs to
 * the side that makes all nine its own, or has more of them after a minute;
 * a side that has put all others out still has to do that.
 */
export class BattleBox extends MccMatch {
  get roundTicks(): number { return 60 * 20; }
  protected override get countTicks(): number { return this.round === 1 ? FIRST_PICK : PICK; }
  /** Nobody is held still: they walk about their room. */
  override get holds(): boolean { return false; }
  /** The arena as bots see it: every floor of it, and the ways between them. */
  get arena(): Ground { return this.groundOf(BOX_LOW, BOX_TOP, FALLS, false); }
  /** The nine places, as [x, y, z] in the world. */
  square: [number, number, number][] = [];
  private held: Record<string, number> = {};
  private last: Record<string, number> = {};
  /** Who has which kit this round, and how many things that came to. */
  private readonly kits = new Map<Seat, { kit: BoxKit; things: number }>();

  protected override onRound(): void {
    const [c] = this.marks('goal'), x = Math.floor(c.x), z = Math.floor(c.z);
    this.square = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.square.push([x + dx, c.y, z + dz]);
    this.count();
    this.last = {};
    this.open = false;
    // What one had is there again; whoever is gone has left theirs on the wall.
    for (const s of [...this.kits.keys()]) if (s.quit) this.kits.delete(s);
    for (const m of this.stands()) this.show(m.team, m.kit);
  }
  /** Which end a side has: each its own colour. */
  end(t: TeamId): number { return this.sidesOf().indexOf(t); }
  sidesOf(): TeamId[] { return TEAM_IDS.slice(0, 2); }

  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    const m = this.spotOf(s, this.phase === 'play' ? 'line' : 'start');
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  /** Whose place is which in their room, and behind the glass: another one each round. */
  spotOf(s: Seat, row: 'line' | 'start'): Mark { return this.inRow(this.marks(row).filter((m) => m.of === this.end(s.team)), this.inIt.filter((o) => o.team === s.team), s); }
  protected equip(s: Seat, inv: Inventory): void {
    dress(inv, s.team);
    const k = this.kits.get(s);
    if (!k) return;
    // Boots, a weapon, shears, wool without end, something to shoot with, and what the kit has besides.
    const { weapon, ranged, things: more } = boxKit(this.map, k.kit), all = [...ranged, ...more], bag = (o: ItemStack) => /arrow$/.test(o.item);
    inv.slots[0] = weapon; inv.slots[1] = stack('shears'); inv.slots[2] = stack(TEAMS[s.team].wool, 64);
    let at = 3, below = 9;
    for (const o of spread(all.filter((q) => !bag(q)))) if (/_chestplate$/.test(o.item)) inv.armor[1] = o; else inv.slots[at++] = o;
    for (const o of all.filter(bag)) { const same = inv.slots.find((q, i) => i >= 9 && q?.item === o.item); if (same) same.count += o.count; else inv.slots[below++] = o; }
    k.things = things(inv);
  }

  // --- The kits on the wall ------------------------------------------------------------

  /** Every kit of every side, and where it hangs. */
  stands(): { team: TeamId; kit: BoxKit; x: number; y: number; z: number; yaw: number }[] {
    return this.marks('kit').map((m) => ({ team: this.sidesOf()[m.of!], kit: m.tag as BoxKit, x: m.x, y: m.y, z: m.z, yaw: m.of ? 0 : Math.PI }));
  }
  kitOf(s: Seat): BoxKit | undefined { return this.kits.get(s)?.kit; }
  holder(team: TeamId, kit: BoxKit): Seat | undefined { return [...this.kits].find(([s, k]) => s.team === team && !s.quit && k.kit === kit)?.[0]; }
  /** Still on the wall. */
  free(team: TeamId): BoxKit[] { return BOX_KITS.filter((k) => !this.holder(team, k)); }
  /** Has everyone of a side who is a real player got theirs? Bots let them go first. */
  served(team: TeamId): boolean { return !this.inIt.some((s) => s.team === team && !s.bot && s.away === null && !this.kits.has(s)); }

  /** What lies on the shelf of a kit, and the words over it. */
  private show(team: TeamId, kit: BoxKit): void {
    const m = this.stands().find((o) => o.team === team && o.kit === kit), by = this.holder(team, kit), all = this.server.blockEntities;
    if (!m) return;
    const x = Math.floor(m.x), z = Math.floor(m.z), shelf = all.keptAt(x, m.y, z), sign = all.keptAt(x, m.y + 1, z);
    if (shelf?.data.kind === 'shelf') {
      const { weapon, ranged } = boxKit(this.map, kit), own = boxKitShown(this.map, kit).filter((o) => o.item !== weapon.item);
      shelf.data.items = by ? [null, null, null] : [weapon, ...own, ...ranged].slice(0, 3).map((o) => ({ ...o, count: 1 }));
      all.changed(shelf);
    }
    if (sign?.data.kind === 'sign') {
      sign.data = { kind: 'sign', waxed: true, front: { lines: ['', BOX_KIT_NAMES[kit].name, by ? by.name.replace('[BOT] ', '') : 'Free', ''], colour: by ? 'gray' : 'white', glow: true }, back: { lines: ['', '', '', ''] } };
      all.changed(sign);
    }
  }

  override chooseKit(s: Seat, kit: BoxKit): string | null {
    if (this.phase !== 'count') return this.phase === 'play' ? 'Kits are chosen before the round.' : null;
    const p = this.body(s), had = this.kits.get(s), other = this.holder(s.team, kit);
    if (!p || other === s) return null;
    if (other && (!other.bot || s.bot)) return `${other.name} has that kit.`;
    if (had && things(p.inventory) !== had.things) return 'You have used some of your kit already.';
    this.kits.delete(s);
    // A bot gives way, and takes what the other one had or another one that is free.
    if (other) { this.kits.delete(other); if (had) this.give(other, had.kit); }
    this.give(s, kit);
    if (had && !this.holder(s.team, had.kit)) this.show(s.team, had.kit);
    if (this.timer > PICKED && this.inIt.every((o) => this.kits.has(o) || (o.bot && this.served(o.team)) || o.away !== null)) this.timer = PICKED;
    this.host.changed();
    return null;
  }
  private give(s: Seat, kit: BoxKit): void {
    this.kits.set(s, { kit, things: 0 });
    s.kit = kit;
    this.show(s.team, kit);
    const p = this.body(s);
    if (!p) return;
    this.empty(p);
    this.equip(s, p.inventory);
    this.server.markInv(p);
    this.server.sound('item.armor.equip_leather', p.x, p.y + 1, p.z, 1, 1);
  }
  private empty(p: ServerPlayer): void { p.inventory.load({ slots: [], selected: p.inventory.selected, cursor: null }); }

  /** A kit is taken with a click on it. */
  override clicked(s: Seat, x: number, y: number, z: number): boolean {
    if (this.phase !== 'count' || !s.up) return false;
    const m = this.stands().find((o) => o.team === s.team && Math.floor(o.x) === x && Math.abs(o.y - y) <= 1 && Math.abs(Math.floor(o.z) - z) <= 1);
    if (!m) return false;
    const why = this.chooseKit(s, m.kit);
    if (why && !s.bot) this.sayTo(s, 'info', '', why);
    return true;
  }
  /** In their room they can eat and drink. Nobody throws anything away: there is wool without end. */
  override acts(s: Seat, what: string): boolean { return what === 'drop' ? false : super.acts(s, what) || (this.phase === 'count' && s.up && (what === 'useItem' || what === 'startUse' || what === 'placeBlock')); }

  protected override onCount(): void {
    // Whoever has none when the count begins gets one of those left.
    if (this.timer === 60) for (const s of this.inIt) if (!this.kits.has(s) && this.body(s)) { const f = this.free(s.team); this.give(s, f[Math.floor(this.rand() * f.length)] ?? 'scrapper'); }
  }
  protected override opening(): [string, string] { return ['Choose your kit', this.round === 1 ? 'Click one on the wall: one of each for a side' : `Round ${this.round}`]; }

  protected override onPlay(): void {
    this.openGates();
    for (const m of this.marks('potion')) this.server.entities.spawnItem(m.x, m.y + 0.1, m.z, stack('splash_healing_potion'), [0, 0, 0], 0);
  }

  /** Has nobody taken the potion of this side yet? */
  potionThere(x: number, z: number): boolean { return [...this.server.entities.all()].some((e) => e.kind === 'item' && Math.hypot(e.x - x, e.z - z) < 1); }

  // --- The wool ------------------------------------------------------------------------

  /** Can one get at the middle yet? */
  open = false;
  /** So many of the nine a side has. */
  holding(t: TeamId): number { return this.held[t] ?? 0; }

  private count(): void {
    const w = this.server.world;
    this.held = {};
    for (const [x, y, z] of this.square) { const t = colourOf.get(w.getBlock(x, y, z)); if (t) this.held[t] = (this.held[t] ?? 0) + 1; }
  }
  /** What stands on a place of the square. */
  standsOn(i: number): TeamId | 'none' | 'white' { const [x, y, z] = this.square[i], b = this.server.world.getBlock(x, y, z); return b === AIR ? 'none' : colourOf.get(b) ?? 'white'; }

  protected override onTick(): void {
    if (!this.open && this.played >= LOCKED) { this.open = true; this.openGates('lid'); this.server.sound('block.beacon.activate', this.square[4][0], this.square[4][1], this.square[4][2], 2, 1.4); this.big('The middle is open', 'Fill it with your wool'); }
    const before = JSON.stringify(this.held);
    this.count();
    // Nobody runs out of wool.
    for (const s of this.inIt) { const p = s.up ? this.body(s) : undefined, w = p?.inventory.slots.find((o) => o?.item === `blockbound:${TEAMS[s.team].wool}`); if (p && w && w.count < 64) { w.count = 64; this.server.markInv(p); } }
    if (JSON.stringify(this.held) !== before) this.host.changed();
    for (const t of this.sidesOf()) if (this.held[t] === 9) { this.big('Middle filled', TEAMS[t].name, t); this.finishRound([t]); return; }
    // One more block and it is theirs.
    for (const t of this.sidesOf()) { const n = this.held[t] ?? 0; if (n === 8 && (this.last[t] ?? 0) < 8) this.big(`${TEAMS[t].name} needs one more`, '', t); this.last[t] = n; }
  }
  /** Nobody left at all: what lies there decides. One side left: they still have the wool to do. */
  protected override onOut(): void { const left = this.sidesUp(); if (!left.length) this.onTime(); else if (left.length === 1 && !this.inIt.some((s) => s.team !== left[0])) this.finishRound(left); }
  private finishRound(won: TeamId[]): void { this.endRound(won, won.length === 1 ? Math.round(BOX_POINTS.round / this.inIt.filter((s) => s.team === won[0]).length) : 0); }
  /** Time: whoever holds more of the square. */
  protected onTime(): void {
    const [a, b] = this.sidesOf(), n = (t: TeamId) => this.held[t] ?? 0;
    if (n(a) === n(b)) for (const t of this.sidesOf()) this.split(this.inIt.filter((s) => s.team === t), BOX_POINTS.draw, 'Draw');
    this.finishRound(n(a) === n(b) ? [] : [n(a) > n(b) ? a : b]);
  }
  /** First to more than half. */
  protected override decided(): boolean { const need = Math.floor(this.rounds / 2) + 1, [a, b] = this.sidesOf().map((t) => this.sideScore(t)); return Math.max(a, b) >= need || new Set(this.inIt.map((s) => s.team)).size < 2; }
  /** Rounds decide here; points are for the people. */
  override sideScore(t: TeamId): number { return this.won.filter((w) => w === t).length; }
  protected override rank(a: Seat, b: Seat): number { return this.sideScore(b.team) - this.sideScore(a.team) || b.kills - a.kills || b.score - a.score || a.deaths - b.deaths; }
  protected override killPoints(): number { return BOX_POINTS.kill; }
  protected override word(how: 'hurt' | 'fell', by: Seat | undefined): How { return how === 'hurt' ? 'killed' : super.word(how, by); }
  protected override outWord(): string { return 'You died'; }

  task(s: Seat | undefined): string {
    if (!s) return 'Fill the middle with wool';
    if (this.phase === 'count') return this.kits.has(s) ? 'The glass goes on 3, 2, 1' : 'Choose your kit from the wall';
    if (s.up && !this.open) return this.phase === 'play' ? `Middle opens in ${Math.max(1, Math.ceil((LOCKED - this.played) / 20))}` : 'Get ready';
    return s.up ? `Fill the middle with ${TEAMS[s.team].name.toLowerCase()} wool` : 'You are out until the next round';
  }
  protected override note(s: Seat): string | undefined { const k = this.kitOf(s); return k && BOX_KIT_NAMES[k].name; }
  protected override extra(s: Seat | undefined): Partial<MatchViewM> {
    return {
      ...(this.square.length ? { square: this.square.map((_, i) => this.standsOn(i)) } : {}),
      ...(this.phase === 'count' && s ? { kits: BOX_KITS.map((kit) => { const by = this.holder(s.team, kit); return { kit, ...(by ? { by: by.name, ...(by === s ? { mine: true as const } : {}) } : {}) }; }) } : {}),
    };
  }
  brain(s: Seat): Player { return new BoxBrain(this, s, this.choice.level); }
}
const things = (inv: Inventory): number => [...inv.slots, inv.offhand, inv.cursor].reduce((n, s) => n + (s?.count ?? 0), 0);
