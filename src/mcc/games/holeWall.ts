import type { Player } from '../../bot/BotClient';
import type { Inventory } from '../../inventory/Inventory';
import type { ServerPlayer } from '../../server/GameServer';
import { AIR } from '../../world/blocks';
import { GO_X, GO_Z, GliderField, placeAt, rowsAt, sideAt, type Glider, type Side } from '../../world/gliding';
import { id } from '../maps/Canvas';
import { TEAMS, type TeamId } from '../games';
import { MccMatch, dress, nth, type MatchHost, type Seat } from '../match';
import type { MatchChoice } from '../games';
import type { How, MatchViewM } from '../view';
import { WallBrain } from '../bots/wallBrain';
import { CELLS, EDGE, FLOOR, HALF, HARD, KINDS, TRICKS, cellOf, chance, holes, known, make, opposite, outlook, passAt, stay, type Kind, type Seen } from '../walls';

/** What MCC pays: for every wall one is still there after, for everybody else who falls, and by place. */
export const HW_POINTS = { wall: 2, outlive: 2, place: [100, 70, 30] } as const;
const S = 20;
/** When it gets harder, and with which step there is another sort of wall (three from the start, a fourth and a fifth later). */
export const STEPS = [0, 30 * S, 65 * S, 100 * S, 140 * S] as const, NEW_KIND = [2, 3] as const;
/** So long a part of the floor blinks before it goes. */
const WARN = 60;
/** So many ticks ahead the next wave is thought out, one try a tick. */
const AHEAD = 16;

interface Wave { walls: Glider[]; fair: number; enter: number; leave: number }

/**
 * Walls come from four sides, each with holes in it, faster and faster:
 * whoever is not where a hole is gets pushed off the platform into the
 * slime. The platform gets smaller. All of it is decided here; the screens
 * are told of each wall as it sets out, with its whole way.
 */
export class HoleWall extends MccMatch {
  readonly field: GliderField;
  /** Which sorts of walls there are by now. */
  kinds: Kind[] = [];
  private more: Kind[] = [];
  level = 0;
  private stage = 0;
  /** From which tick on a cell of the floor is gone; never: Infinity; never was: 0. */
  private ends = new Float64Array(CELLS);
  private cells: { x: number; y: number; z: number; cell: number; stage: number }[] = [];
  private blinks: { at: number; cells: { x: number; y: number; z: number; cell: number }[] } | null = null;
  private sendAt = 0;
  private best: Wave | null = null;
  private lastSide: Side = 0;
  private ids = 0;
  /** Walls that still have to cross, and when each has. */
  private crossing: { at: number }[] = [];
  /** How many walls each has got past in this round. */
  readonly passed = new Map<Seat, number>();
  walls = 0;
  private outs: { seat: Seat; at: number }[] = [];

  constructor(host: MatchHost, key: string, slot: number, choice: MatchChoice) {
    super(host, key, slot, choice);
    const m = this.mid;
    this.field = new GliderField(m.x, m.y, m.z, HALF);
  }
  /** The middle of the floor, and how high one stands there. */
  get mid(): { x: number; y: number; z: number } { const [m] = this.marks('mid'); return { x: m.x, y: m.y, z: m.z }; }

  protected override get manyMaps(): boolean { return true; }
  get roundTicks(): number { return 180 * S; }
  override get ghosts(): boolean { return true; }
  override hurts(): boolean { return false; }
  override acts(): boolean { return false; }
  protected override word(): How { return 'fell'; }
  task(s: Seat | undefined): string {
    if (this.phase !== 'play') return 'Stand where the hole is when the wall gets to you';
    return s && !s.up ? 'You fell. Watch the others' : `Get through the holes! Speed ${this.level + 1} of ${HARD.length}`;
  }
  protected override note(s: Seat): string | undefined { const n = this.phase === 'done' ? s.finishes : this.passed.get(s) ?? 0; return this.phase === 'waiting' ? undefined : `${n} wall${n === 1 ? '' : 's'}`; }

  // --- The floor ------------------------------------------------------------------------------

  /** Is there something to stand on at that tick, as far as it is known by now? */
  readonly floorAt = (cell: number, t: number): boolean => this.ends[cell] > t;

  protected override onRound(): void {
    const m = this.mid, f = this.server.world.gliders.fields;
    if (this.field.x !== m.x || this.field.y !== m.y || this.field.z !== m.z) (this as { field: GliderField }).field = new GliderField(m.x, m.y, m.z, HALF);
    f.set(this.key, this.field);
    this.field.all = []; this.field.tick = this.field.was = this.tick;
    this.cells = this.marks('cell').map((c) => ({ x: Math.floor(c.x), y: c.y, z: Math.floor(c.z), stage: c.of ?? 0, cell: cellOf(Math.round(c.x - m.x), Math.round(c.z - m.z)) }));
    this.ends.fill(0);
    for (const c of this.cells) this.ends[c.cell] = Infinity;
    this.blinks = null; this.stage = this.level = this.walls = 0;
    this.crossing = []; this.outs = []; this.passed.clear(); this.best = null;
    this.more = [...TRICKS].sort(() => Math.random() - 0.5);
    this.kinds = ['standard', 'sike', this.more.pop()!];
    this.lastSide = Math.floor(Math.random() * 4) as Side;
  }
  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    // Spread over what stays longest, each side together; and all with their eyes to where the first wall comes from.
    const sorted = [...this.inIt].sort((a, b) => a.team.localeCompare(b.team)), i = sorted.indexOf(s), last = Math.max(...this.cells.map((c) => c.stage)), m = this.mid;
    const good = this.cells.filter((c) => c.stage === 0 || c.stage === last || last === 0).sort((a, b) => Math.atan2(a.z - m.z, a.x - m.x) - Math.atan2(b.z - m.z, b.x - m.x)), c = good[Math.floor((i + 0.5) * good.length / sorted.length) % good.length];
    return { x: c.x + 0.5, y: c.y, z: c.z + 0.5, yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][this.lastSide] };
  }
  protected equip(s: Seat, inv: Inventory): void { dress(inv, s.team, 2); }

  /** Another part of the floor goes, after a warning. */
  private shrink(): void {
    const top = Math.max(...this.cells.map((c) => c.stage));
    if (this.blinks || this.stage >= top) return;
    this.stage++;
    const cells = this.cells.filter((c) => c.stage === this.stage), at = this.tick + WARN;
    for (const c of cells) this.ends[c.cell] = at;
    this.blinks = { at, cells };
    this.big('The platform is shrinking', 'Get off the red part', undefined, 'alarm');
    this.blink('orange_concrete');
  }
  private blink(what: string): void { const b = id(what); for (const c of this.blinks!.cells) this.server.setQuietly(c.x, c.y - 1, c.z, b); }
  private blinking(): void {
    const b = this.blinks;
    if (!b) return;
    const left = b.at - this.tick;
    if (left > 0) { if (left % 10 === 0) { this.blink(left % 20 === 0 ? 'orange_concrete' : 'red_concrete'); if (left % 20 === 0) this.server.sound('block.note_block.bass', this.field.x, this.field.y, this.field.z, 1, 0.7); } return; }
    for (const c of b.cells) for (let y = c.y - 1; y > c.y - 4; y--) {
      const was = this.server.world.getBlock(c.x, y, c.z);
      if (was === AIR) continue;
      this.server.setQuietly(c.x, y, c.z, AIR);
      if (y === c.y - 1 && (c.x + c.z) % 2 === 0) this.server.breakFx(c.x, y, c.z, was);
    }
    this.blinks = null;
  }

  // --- The walls ------------------------------------------------------------------------------

  protected override onPlay(): void { this.sendAt = this.tick + 12; }
  private get hard() { return HARD[this.level]; }
  /** How long what sets out now would take to the floor. */
  private lead(): number { const h = this.hard; return Math.round((h.far - EDGE) / (h.speed / S)); }

  protected override onTick(): void {
    this.field.to(this.tick);
    if (this.played === 30) { const k = KINDS[this.kinds[2]]; this.big(`Walls: ${this.kinds.map((q) => KINDS[q].name).join(', ')}`, `${k.name}: ${k.about}`); }
    // It gets harder with time, and the sooner the more have fallen.
    const all = this.inIt.length, out = all ? this.inIt.filter((s) => !s.up).length / all : 0, byTime = STEPS.filter((t) => this.played >= t).length - 1, level = Math.min(HARD.length - 1, Math.max(byTime, Math.floor(out * 3 + 1e-6)));
    if (level > this.level) {
      for (let l = this.level + 1; l <= level; l++) if ((NEW_KIND as readonly number[]).includes(l)) { const k = this.more.pop(); if (k) this.kinds.push(k); }
      const fresh = this.kinds.at(-1)!, told = (NEW_KIND as readonly number[]).includes(level);
      this.level = level;
      this.big('Faster!', told ? `New wall: ${KINDS[fresh].name}. ${KINDS[fresh].about}` : 'The walls speed up');
    }
    if (this.stage < this.level && !this.blinks) this.shrink();
    this.blinking();
    this.absent();
    // One wave after the other, each thought out while the last is still on its way.
    if (this.tick >= this.sendAt - AHEAD) this.think();
    if (this.tick >= this.sendAt) this.send();
    const now = this.tick;
    if (this.field.all.some((g) => g.way[g.way.length - 2] < now - 20)) { this.field.all = this.field.all.filter((g) => g.way[g.way.length - 2] >= now - 20); this.host.changed(); }
    for (const c of this.crossing) if (c.at <= now) { this.walls++; for (const s of this.inIt) if (s.up) { this.passed.set(s, (this.passed.get(s) ?? 0) + 1); s.finishes++; this.pay(s, HW_POINTS.wall); } }
    this.crossing = this.crossing.filter((c) => c.at > now);
  }

  /** Nobody is spared because their game stands still (a page in the background, a line that is cut): then the wall takes them along here. */
  private absent(): void {
    const now = this.server.tickCount;
    for (const s of this.inIt) {
      const p = s.up && !s.bot && s.down === null ? this.body(s) : undefined;
      if (!p || now - p.stirred < 30 || p.y < this.field.y - 2) continue;
      const cell = cellOf(Math.round(p.x - this.field.x), Math.round(p.z - this.field.z));
      if (this.field.within(p.x, p.y, p.z, 1.8, this.tick, 0.05) || !this.floorAt(cell, this.tick)) this.server.teleport(p, p.x, this.plan.kill - 2, p.z, p.yaw, p.pitch);
    }
  }

  /** One more idea for the next wave; the fairest that is hard enough is kept. */
  private think(): void {
    if (this.best && this.best.fair >= this.hard.fair) return;
    const w = this.idea(this.best === null && this.tick >= this.sendAt - 1);
    if (w && (!this.best || w.fair > this.best.fair)) this.best = w;
  }
  private idea(simple: boolean): Wave | null {
    const r = Math.random, h = simple ? HARD[Math.max(0, this.level - 1)] : this.hard, v = h.speed / S, start = this.sendAt, far = h.far, look = (): number => Math.floor(r() * 2) + this.looks, pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)];
    const first = this.walls + this.crossing.length + this.field.all.length === 0, side = first ? this.lastSide : pick(([0, 1, 2, 3] as Side[]).filter((s) => s !== this.lastSide || r() < 0.15));
    const tricks = this.kinds.slice(2), trick = !simple && !first && tricks.length > 0 && r() < h.trick ? pick(tricks) : 'standard', next = () => ++this.ids;
    const walls: Glider[] = make(r, { kind: trick, side, start, far, v, rows: holes(r, h), look: look() }, next, h), used = new Set<Side>([side]);
    if (trick === 'sandwich') used.add(opposite(side));
    const real = simple || first || trick === 'sandwich' ? 1 : 1 + Math.floor(r() * h.many);
    for (let k = 1; k < real; k++) {
      // Round the corner, or one close behind the other.
      const behind = k > 1 || r() < 0.3, s = behind ? side : ((side + (r() < 0.5 ? 1 : 3)) % 4) as Side;
      if (!behind && used.has(s)) continue;
      used.add(s);
      walls.push(...make(r, { kind: 'standard', side: s, start: start + (behind ? Math.round((5 + r() * 3) * k / v) : Math.floor((1 + r()) * [20, 18, 14, 10, 7][this.level])), far, v, rows: holes(r, h), look: look() }, next, h));
    }
    const stays = walls.map(stay).filter((q) => q !== null), leave = Math.max(...stays.map((q) => q[1])), enter = Math.min(...stays.map((q) => q[0]));
    if (!simple && !first && r() < h.sike) for (const s of [0, 1, 2, 3] as Side[]) {
      if (used.has(s) || used.has(opposite(s)) && r() < 0.5) continue;
      used.add(s);
      walls.push(...make(r, { kind: 'sike', side: s, start, far, v, rows: holes(r, h), look: look() }, next, h, leave + 8));
      if (this.level < 3 || r() < 0.6) break;
    }
    const others = this.field.all, every = [...others, ...walls];
    // Never one against another from across, unless that is what they are for: nobody is to be caught between them.
    for (const a of walls) for (const b of every) if (others.includes(b) || (a.id < b.id && trick !== 'sandwich')) if (this.clash(a, b)) return null;
    return { walls, enter, leave: Math.max(leave, ...walls.map((g) => stay(g)?.[1] ?? 0)), fair: chance(every, this.floorAt, this.tick, 14, this.level < 2 ? 5 : 4) };
  }
  /** Do two come at each other with somebody between them? */
  private clash(a: Glider, b: Glider): boolean {
    const p = stay(a), q = stay(b);
    if (!p || !q || a === b) return false;
    const ka = known(a), kb = known(b);
    for (let t = Math.max(p[0], q[0]) - 2; t <= Math.min(p[1], q[1]) + 2; t += 2) { const i = ka.at(t), j = kb.at(t); if (i && j && i.side === opposite(j.side) && i.d + j.d < 0.8 && Math.abs(i.d) < EDGE + 1 && Math.abs(j.d) < EDGE + 1) return true; }
    return false;
  }
  /** Which of the colours are this map's. */
  private get looks(): number { return Number(this.marks('mid')[0].tag ?? 0) * 2; }

  private send(): void {
    const w = this.best;
    if (!w) { this.sendAt = this.tick + AHEAD; return; }
    this.best = null;
    this.field.all = [...this.field.all, ...w.walls];
    for (const g of w.walls) { const s = stay(g); if (s) this.crossing.push({ at: s[1] + 4 }); }
    this.lastSide = w.walls[0].side;
    this.sendAt = Math.max(this.tick + this.hard.gap, w.leave - this.hard.over - this.lead());
    this.host.changed();
  }

  /** Nothing of it is left once a round is over. */
  private sweepWalls(): void { this.field.all = []; this.best = null; this.crossing = []; this.host.changed(); }

  // --- Who falls, and who is left -------------------------------------------------------------

  protected override outWord(): string { return 'Eliminated'; }
  protected override onDown(s: Seat): void {
    const p = this.body(s);
    if (p) { this.server.fxAt('puff', p.x, this.plan.kill + 0.5, p.z, 24); this.server.sound('entity.slime.squish', p.x, this.plan.kill, p.z, 1, 0.8); }
    this.outs.push({ seat: s, at: this.tick });
    for (const o of this.inIt) if (o !== s && o.up) this.pay(o, HW_POINTS.outlive);
    super.onDown(s);
  }
  /** Those who look on do so from the side, and not from in the slime. */
  override lookOn(p: ServerPlayer): void { super.lookOn(p); const [w] = this.marks('watch'); if (w) this.server.teleport(p, w.x, w.y, w.z, w.yaw ?? 0, -0.35); }
  protected override onOut(): void { if (this.sidesUp().length <= 1 && !this.inIt.some((s) => s.up && s.down !== null)) this.over(); }
  protected onTime(): void { this.over(); }
  private over(): void {
    if (this.phase !== 'play') return;
    const left = this.inIt.filter((s) => s.up), groups: Seat[][] = left.length ? [left] : [];
    // (Whoever falls within the same moment is as good as the other.)
    let at = Infinity;
    for (const o of [...this.outs].reverse()) { if (o.seat.quit) continue; if (groups.length && groups.at(-1) !== left && at - o.at <= 4) groups.at(-1)!.push(o.seat); else groups.push([o.seat]); at = o.at; }
    HW_POINTS.place.forEach((pts, i) => { if (groups[i]) this.split(groups[i], pts, `${nth(i + 1)} place`); });
    const won = left.length ? this.sidesUp() : [...new Set((groups[0] ?? []).map((s) => s.team))];
    this.endRound(won, 0);
  }
  protected override endRound(won: readonly TeamId[], points = 1): void { super.endRound(won, points); this.sweepWalls(); }
  override close(): void { this.sweepWalls(); this.server.world.gliders.fields.delete(this.key); super.close(); }
  protected override few(s: Seat): void { super.few(s); void TEAMS; }

  protected override extra(): Partial<MatchViewM> {
    const f = this.field;
    return this.phase === 'play' || this.phase === 'count' ? { walls: f.all as Glider[], walled: { x: f.x, y: f.y, z: f.z, half: HALF, level: this.level, of: HARD.length, kinds: this.kinds.map((k) => KINDS[k].name) } } : {};
  }

  /** The wall that gets to somebody next, as it goes now: from where, how far it is, and the place in it nearest to them where one gets through. */
  coming(p: { x: number; z: number }): { side: Side; gap: number; at: { x: number; z: number; off: number; jump: boolean } | null } | null {
    const f = this.field, now = this.tick;
    let out: ReturnType<HoleWall['coming']> = null;
    for (const g of f.all) {
      const d = placeAt(g, now), side = d === null ? null : sideAt(g, now), before = placeAt(g, now - 3);
      if (d === null || side === null || before === null || d <= before) continue;
      const alongZ = side % 2 === 0, gap = (alongZ ? (p.z - f.z) * GO_Z[side] : (p.x - f.x) * GO_X[side]) - d, lat = alongZ ? p.x - f.x : p.z - f.z;
      if (gap < 0.2 || (out && out.gap <= gap)) continue;
      const rows = rowsAt(g, now);
      let best: number | null = null;
      for (let k = -FLOOR; k <= FLOOR; k++) if (passAt(rows, k + HALF) && (best === null || Math.abs(k - lat) < Math.abs(best - lat))) best = k;
      out = { side, gap, at: best === null ? null : { x: alongZ ? f.x + best : p.x, z: alongZ ? p.z : f.z + best, off: Math.abs(best - lat), jump: passAt(rows, best + HALF) === 2 } };
    }
    return out;
  }

  // --- For the bots ---------------------------------------------------------------------------

  /** What can be seen of the floor: what blinks is as good as gone. */
  private readonly looksSolid = (cell: number, t: number): boolean => this.ends[cell] > t && (this.ends[cell] === Infinity || t < this.ends[cell] - 6);
  private plans = new Map<string, { at: number; seen: string; steps: number; look: ReturnType<typeof outlook> }>();
  /**
   * What lies ahead for somebody who sees these walls where they are now,
   * going on as they go now: nothing of what they will do later is in it.
   */
  ahead(seen: readonly Seen[], names: string, step: number, steps: number): { at: number; steps: number; look: ReturnType<typeof outlook> } {
    const k = `${step}/${names}`, old = this.plans.get(k);
    if (old && this.tick - old.at < 4 && old.seen === names) return old;
    if (this.plans.size > 40) this.plans.clear();
    const fresh = { at: this.tick, seen: names, steps, look: outlook(seen, this.looksSolid, this.tick, steps, step) };
    this.plans.set(k, fresh);
    return fresh;
  }
  brain(s: Seat): Player { return new WallBrain(this, s, this.choice.level ?? 'normal'); }
}
export const hwFloor = FLOOR;
