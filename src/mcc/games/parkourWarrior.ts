import type { Player } from '../../bot/BotClient';
import type { Inventory } from '../../inventory/Inventory';
import { blockByName } from '../../world/blocks';
import { TEAMS, type TeamId } from '../games';
import { MccMatch, dress, stack, type Seat } from '../match';
import type { Mark, Zone } from '../maps/Canvas';
import { MEDALS } from '../maps/wayKit';
import { CourseBrain } from '../bots/courseBrain';
import { Ground } from '../bots/legs';
import type { MatchViewM } from '../view';

/** What everything is worth: an obstacle of the main way, the three of a side way, the three ways to the finish, and being there before others. */
export const WAY_POINTS = { main: 5, bonus: [8, 14, 24], end: [20, 45, 90], place: [40, 32, 25, 20, 15, 10, 6, 3] } as const;
export const MAIN = 15, STAGES = 5;
const ENDS = ['Easy', 'Medium', 'Hard'] as const;
/** The last of the time: whoever falls now is done. */
export const OVERTIME = 30 * 20;
/** Blocks that come and go: one sort is there from 0 on, the other from half of it on, each for `on` ticks; `warn`: so long before they go one sees it. */
export const BEAT = { every: 100, on: 66, warn: 16 } as const;
const BACK = 'feather', LEAVE = 'paper';

/** How far somebody has come. */
export interface Run {
  /** The rest of the main way they are at: 0 to 15. */
  at: number;
  /** On a side way: which stage's, and how many of its obstacles they have. */
  side: { stage: number; got: number; home: number } | null;
  /** Medals of each side way. */
  medals: number[];
  /** Which way to the finish they chose. */
  end: number | null;
  falls: number;
  /** When they were through. */
  done: number | null;
}

/**
 * A course in five stages, as MCC plays it. Every obstacle done is a medal
 * and a place to come back to when one falls. Side ways are harder and worth
 * more, three ways lead to the finish, and who is there first gets most.
 */
export class ParkourWarrior extends MccMatch {
  get roundTicks(): number { return 10 * 60 * 20; }
  protected override get manyMaps(): boolean { return true; }
  override get holds(): boolean { return false; }
  override get ghosts(): boolean { return true; }
  override hurts(): boolean { return false; }
  override mayBreak(): boolean { return false; }
  override mayPlace(): boolean { return false; }
  override get least(): number { return 1; }

  readonly runs = new Map<string, Run>();
  private through_: Seat[] = [];
  private gained = new Map<Seat, number>();
  private land: Ground | null = null;
  /** Where its bots can go. */
  get ground(): Ground {
    if (this.land) return this.land;
    const g = this.land = new Ground(this.server.world, this.plan.kill, 140, 14);
    // (What comes and goes is learnt while all of it is there.)
    for (const b of this.places.beats) for (let z = b.z0 - 6; z <= b.z1 + 6; z++) for (let x = b.x0 - 6; x <= b.x1 + 6; x++) for (const s of g.spots(x, z)) g.ways(s);
    return g;
  }
  runOf(s: Seat): Run { let r = this.runs.get(s.id); if (!r) this.runs.set(s.id, r = { at: 0, side: null, medals: [0, 0, 0, 0, 0], end: null, falls: 0, done: null }); return r; }

  // --- Its places ------------------------------------------------------------------------------

  private known: { map: string; checks: Mark[]; sides: Mark[]; ends: Mark[]; zones: Record<'check' | 'bonus' | 'end' | 'finish', Zone[]>; beats: (Zone & { ids: number[] })[] } | null = null;
  get places() {
    if (this.known?.map === this.map) return this.known;
    const by = (l: Mark[]) => l.sort((a, b) => a.of! - b.of!), z = (n: string) => this.zones(n).sort((a, b) => (a.of ?? 0) - (b.of ?? 0));
    return (this.known = { map: this.map, checks: by(this.marks('check')), sides: by(this.marks('bonus')), ends: by(this.marks('end')), zones: { check: z('check'), bonus: z('bonus'), end: z('end'), finish: z('finish') }, beats: this.zones('beat').map((b) => ({ ...b, ids: [] })) });
  }
  /** Where somebody comes back to, and below what they have fallen. */
  home(r: Run): { mark: Mark; low: number } {
    const p = this.places, mark = r.side ? p.sides[r.side.stage * 4 + r.side.got] : r.end !== null ? p.ends[r.end] : p.checks[r.at];
    return { mark, low: Number.parseFloat(mark.tag ?? '0') };
  }
  /** Does this obstacle of a side way take something bots have not learnt? */
  tricky(stage: number, j: number): boolean { return !!this.places.sides[stage * 4 + j].tag?.includes('tricky'); }

  protected place(s: Seat, i: number): { x: number; y: number; z: number; yaw: number } {
    const r = this.runs.get(s.id);
    if (r && this.phase === 'play' && (r.at || r.side)) { const m = this.home(r).mark; return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 }; }
    const at = this.marks('start'), m = at[i % at.length];
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  /** (At the end of the bar, so that nobody uses it by mistake.) */
  protected equip(s: Seat, inv: Inventory): void { dress(inv, s.team, 1); inv.slots[8] = stack(BACK, 1, { name: 'Back to the checkpoint' }); }

  protected override onRound(): void {
    this.runs.clear(); this.through_ = []; this.gained = new Map(this.inIt.map((s) => [s, s.score]));
    this.land = null; this.known = null;
    const w = this.server.world;
    for (const b of this.places.beats) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) b.ids.push(w.getBlock(x, b.y0, z));
    void this.ground;
  }
  protected override onPlay(): void { this.openGates(); }
  /** Falling before it began: nothing but back to the start. */
  protected override onDown(s: Seat): void { this.fell(s); }

  // --- Blocks that come and go ---------------------------------------------------------------------

  /** Is a sort of them there so many ticks from now? For how many more? */
  beatLeft(of: number, ahead = 0): number { const t = (this.played + ahead + (of ? BEAT.every / 2 : 0)) % BEAT.every; return t < BEAT.on ? BEAT.on - t : 0; }
  private beat(): void {
    const glass = this.glass ??= [blockByName('blockbound:orange_stained_glass')!.id, blockByName('blockbound:light_blue_stained_glass')!.id];
    for (const b of this.places.beats) {
      const of = b.of ?? 0, left = this.beatLeft(of);
      if (left !== BEAT.on && left !== BEAT.warn && left !== 0) continue;
      let i = 0;
      for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) { const want = left === 0 ? 0 : left <= BEAT.warn ? glass[of] : b.ids[i]; i++; if (this.server.world.getBlock(x, b.y0, z) !== want) this.server.setQuietly(x, b.y0, z, want); }
    }
  }
  private glass: number[] | null = null;
  beatAt(x: number, y: number, z: number): number { const b = this.places.beats.find((q) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1 && z >= q.z0 && z <= q.z1); return b ? b.of ?? 0 : -1; }

  // --- The run ------------------------------------------------------------------------------------------

  private static has(z: Zone | undefined, x: number, y: number, k: number): boolean { return !!z && x >= z.x0 && x < z.x1 + 1 && k >= z.z0 && k < z.z1 + 1 && y >= z.y0 - 0.1 && y < z.y1 + 1; }
  protected override onTick(): void {
    this.beat();
    if (this.timer === OVERTIME) this.big('Overtime', 'Whoever falls now is done');
    const z = this.places.zones;
    for (const s of this.inIt) {
      const p = this.body(s), r = this.runOf(s);
      if (!p || !s.up) continue;
      const inside = (q: Zone | undefined) => ParkourWarrior.has(q, p.x, p.y, p.z);
      if (p.y < this.home(r).low) { this.fell(s); continue; }
      if (!p.onGround) continue;
      if (r.side) {
        const k = r.side;
        if (k.got < 3 && inside(z.bonus[k.stage * 4 + k.got + 1])) {
          k.got++; r.medals[k.stage] = Math.max(r.medals[k.stage], k.got);
          this.reward_(s, `${MEDALS[k.got - 1][0].toUpperCase()}${MEDALS[k.got - 1].slice(1)} medal`, `Stage ${k.stage + 1}, side way`, WAY_POINTS.bonus[k.got - 1]);
          if (k.got === 3) k.home = this.tick + 30;
        } else if (k.home && this.tick >= k.home) this.leave(s);
        else if (k.got === 0 && inside(z.check[r.at])) { r.side = null; this.hand(s); }
        continue;
      }
      if (r.at < MAIN) {
        if (inside(z.check[r.at + 1])) {
          r.at++;
          const stage = Math.floor(r.at / 3) + 1, fresh = r.at % 3 === 0;
          this.reward_(s, r.at === MAIN ? 'Choose your way' : fresh ? `Stage ${stage}` : `Checkpoint ${stage}-${(r.at % 3) + 1}`, r.at === MAIN ? 'Easy, medium or hard' : fresh ? 'A side way for medals goes off to the left' : '', WAY_POINTS.main);
        } else if (r.at % 3 === 0 && r.medals[r.at / 3] < 3 && inside(z.bonus[(r.at / 3) * 4])) {
          const stage = r.at / 3, got = r.medals[stage];
          r.side = { stage, got: 0, home: 0 };
          this.hand(s);
          // Medals one has already are not earned twice: on from there.
          if (got) { r.side.got = got; this.toRest(s); }
          else this.reward_(s, 'Side way', 'Bronze, silver, gold. The scroll takes you back', 0);
        }
        continue;
      }
      const e = z.end.findIndex(inside);
      if (e >= 0) { if (r.end !== e) { r.end = e; if (!s.bot) this.reward_(s, `${ENDS[e]} way`, `+${WAY_POINTS.end[e]} at the finish`, 0); } }
      else if (r.end !== null && inside(z.finish[0])) this.finished(s, r);
    }
    const left = this.inIt.filter((s) => s.up);
    if (!left.length) this.over();
    // Nobody but bots on the way any more: not for long.
    else if (this.timer > 1200 && left.every((s) => s.bot) && this.inIt.some((s) => !s.bot)) this.timer = 1200;
  }
  private reward_(s: Seat, text: string, sub: string, pts: number): void {
    if (pts) this.gain(s, pts);
    if (!s.bot) this.news({ what: 'stage', text, ...(sub ? { sub } : {}), ...(pts ? { pts } : {}) }, s);
    const p = this.body(s);
    if (p && pts) this.server.fxAt('bonemeal', p.x, p.y + 0.6, p.z, 12);
    this.host.changed();
  }
  private finished(s: Seat, r: Run): void {
    r.done = this.played;
    this.through_.push(s);
    const place = this.through_.length;
    s.finishes++;
    s.times[this.map] = Math.min(s.times[this.map] ?? Infinity, r.done);
    this.through(s, place, r.done, WAY_POINTS.end[r.end!] + (WAY_POINTS.place[place - 1] ?? 0));
    const p = this.body(s);
    if (p) { this.server.fxAt('koRing', p.x, p.y, p.z, undefined, TEAMS[s.team].css.slice(1)); this.server.sound('entity.firework_rocket.launch', p.x, p.y, p.z, 1, 1); }
    this.stop(s);
  }
  /** Through, or done for: they look on. */
  private stop(s: Seat): void { s.up = false; const p = this.body(s); if (p) this.lookOn(p); this.host.changed(); }
  /** Back to where they rested last. In the last seconds that is the end of it. */
  private fell(s: Seat): void {
    const r = this.runOf(s);
    r.falls++; s.deaths = r.falls;
    if (this.phase === 'play' && this.timer <= OVERTIME) { this.news({ what: 'out', who: this.who(s), how: 'fell' }); this.stop(s); return; }
    this.toRest(s, true);
  }
  private toRest(s: Seat, quiet = false): void {
    const p = this.body(s), m = this.home(this.runOf(s)).mark;
    if (!p) return;
    this.server.renew(p, m.x, m.y, m.z, m.yaw ?? 0);
    this.server.sound('entity.enderman.teleport', m.x, m.y, m.z, quiet ? 0.35 : 0.5, 1.5);
  }
  private leave(s: Seat): void { const r = this.runOf(s); r.side = null; this.hand(s); this.toRest(s); }
  /** What they have in hand: the scroll only where there is something to leave. */
  private hand(s: Seat): void { const p = this.body(s); if (!p) return; p.inventory.slots[7] = this.runOf(s).side ? stack(LEAVE, 1, { name: 'Leave the side way' }) : null; this.server.markInv(p); }
  override used(s: Seat, item: string): boolean {
    if (item !== `blockbound:${BACK}` && item !== `blockbound:${LEAVE}`) return false;
    if (this.phase === 'play' && s.up) { if (item.endsWith(LEAVE)) { if (this.runOf(s).side) this.leave(s); } else this.toRest(s); }
    return true;
  }

  protected onTime(): void { this.over(); }
  private over(): void {
    if (this.phase !== 'play') return;
    for (const s of this.inIt) if (this.runOf(s).done === null) s.missed++;
    const sides = [...new Set(this.inIt.map((s) => s.team))], n = (t: TeamId) => this.inIt.filter((s) => s.team === t).reduce((a, s) => a + s.score - (this.gained.get(s) ?? 0), 0);
    const most = Math.max(...sides.map(n)), first = sides.filter((t) => n(t) === most);
    this.endRound(first.length === 1 ? first : [], 0);
  }
  protected override onOut(): void { if (!this.inIt.some((s) => s.up)) this.over(); }
  override sideScore(t: TeamId): number { return this.inIt.filter((s) => s.team === t).reduce((n, s) => n + s.score, 0); }
  /** More points first; then whoever is further, and whoever was there sooner. */
  protected override rank(a: Seat, b: Seat): number { const p = this.runOf(a), q = this.runOf(b); return b.score - a.score || q.at - p.at || (p.done ?? Infinity) - (q.done ?? Infinity) || 0; }

  // --- What is shown --------------------------------------------------------------------------------------

  task(s: Seat | undefined): string {
    if (!s) return 'Five stages, and three ways to the finish';
    if (this.phase === 'count') return 'Fifteen obstacles. Every one is a checkpoint';
    const r = this.runOf(s);
    if (r.done !== null) return 'You are through!';
    if (!s.up) return 'Your run is over';
    if (r.side) return r.side.got === 3 ? 'All three medals!' : `Side way: ${MEDALS[r.side.got]} next`;
    if (r.at === MAIN) return r.end === null ? 'Choose: easy, medium or hard' : `${ENDS[r.end]} way: to the finish!`;
    return r.at % 3 === 0 && !r.medals[r.at / 3] ? 'Straight on, or left for medals' : `Stage ${Math.floor(r.at / 3) + 1}, obstacle ${(r.at % 3) + 1} of 3`;
  }
  protected override note(s: Seat): string | undefined {
    const r = this.runs.get(s.id);
    if (!r || this.phase === 'count') return undefined;
    if (r.done !== null) { const t = Math.floor(r.done / 20); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
    return r.side ? `${r.side.stage + 1} ${MEDALS[Math.min(2, r.side.got)][0].toUpperCase()}` : r.at === MAIN ? 'Final' : `${Math.floor(r.at / 3) + 1}-${(r.at % 3) + 1}`;
  }
  protected override extra(s: Seat | undefined): Partial<MatchViewM> {
    if (!s || this.phase !== 'play') return {};
    const r = this.runOf(s);
    return { run: { stage: r.at, stages: MAIN, ticks: r.done ?? this.played, medals: r.medals, ...(r.done !== null ? { done: true as const } : {}) } };
  }
  brain(s: Seat): Player { return new CourseBrain(this, s, this.choice.level); }
}
