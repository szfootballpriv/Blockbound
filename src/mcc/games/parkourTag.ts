import type { Player } from '../../bot/BotClient';
import type { Inventory } from '../../inventory/Inventory';
import { AIR } from '../../world/blocks';
import { TEAMS, TEAM_IDS, type TeamId } from '../games';
import { MccMatch, dress, stack, type Seat } from '../match';
import type { MatchViewM } from '../view';
import { Ground, flood, type Far, type Spot } from '../bots/legs';
import { Chart } from '../bots/ground';
import { TagBrain } from '../bots/tagBrain';
import { TAG_LOW, TAG_TOP } from '../maps/arena';

/** The ways over every arena, once for all matches there: nobody can change anything in one. */
const CHARTS = new Map<string, Chart>();

/** So long a side has to agree on its hunter: before the first round, and before the others. */
const FIRST_CHOICE = 12 * 20, CHOICE = 7 * 20;
/** Then the runners are let in, and have this long to spread out before the glass of the hunters goes. */
export const HEAD_START = 6 * 20;
const TEN = 10 * 20;
/** Runner Vision: so long one sees the hunter through the walls, and so long until one can look again. */
export const VISION = 3 * 20, VISION_REST = 10 * 20;
/** What everything is worth, as at MCC. */
export const TAG_POINTS = { ten: 2, last: 60, tag: 6, all: 42, allLess: 7, first: 120 } as const;

/**
 * Tag over a gym of jumps, as MCC plays it. Two arenas that are the same,
 * side by side: in each the runners of one side and the hunter of the other.
 * A side chooses its hunter before the round; nobody hunts too often. Both
 * hunts run at the same time, for a minute at most, and the side whose
 * hunter is through first gets a bonus for it.
 */
export class ParkourTag extends MccMatch {
  /** Who hunts for which side this round. */
  readonly hunters = new Map<TeamId, Seat>();
  private readonly hunts = new Map<Seat, number>();
  /** The tick of the round at which the hunter of a side had them all. */
  private done = new Map<TeamId, number>();
  private gained = new Map<TeamId, number>();
  private readonly vision = new Map<Seat, { until: number; again: number }>();

  get roundTicks(): number { return 60 * 20; }
  protected override get countTicks(): number { return (this.round === 1 ? FIRST_CHOICE : CHOICE) + HEAD_START; }
  override get holds(): boolean { return false; }
  /** Nobody loses hearts here: a touch is enough. */
  override hurts(): boolean { return false; }
  /** Are they still in their rooms, choosing? */
  get choosing(): boolean { return this.phase === 'count' && this.timer > HEAD_START; }

  /** Where one can go in the arenas, and how far everything is from where a hunter stands: worked out once for all who ask at the time. */
  get arena(): Ground { return this.land ??= this.groundAt(); }
  private land: Ground | null = null;
  private learnt = false;
  private groundAt(): Ground {
    const id = this.plan.id, [c] = this.marks('centre'), [d] = this.marks('centre').filter((o) => o.of === 1);
    let of = CHARTS.get(id);
    if (!of) CHARTS.set(id, of = new Chart());
    // (As it is once the glass before the hunters has gone.)
    const w = this.server.world, gates = this.zones('gate'), gone = (x: number, y: number, z: number) => gates.some((q) => y >= q.y0 && y <= q.y1 && z >= q.z0 && z <= q.z1 && x >= q.x0 && x <= q.x1), open = Object.create(w) as typeof w;
    open.getBlock = (x, y, z) => { const b = w.getBlock(x, y, z); return b && gone(x, y, z) ? AIR : b; };
    open.getBlockOr = (x, y, z, d) => { const b = w.getBlockOr(x, y, z, d); return b && gone(x, y, z) ? AIR : b; };
    return new Ground(open, TAG_LOW, TAG_TOP, 12, true, { of, x: Math.floor((c.x + d.x) / 2), z: Math.floor((c.z + d.z) / 2) });
  }
  private fields = new Map<number, { tick: number; from: Spot; far: Far }>();
  fieldOf(from: Spot, tick: number): Far {
    const k = from.n, f = this.fields.get(k);
    if (f && tick - f.tick < 400) return f.far;
    // (One from a step away and a moment ago will do.)
    for (const o of this.fields.values()) if (Math.abs(tick - o.tick) < 6 && Math.hypot(o.from.x - from.x, o.from.z - from.z) < 1.6 && Math.abs(o.from.h - from.h) < 1.1) return o.far;
    if (this.fields.size > 24) this.fields.delete(this.fields.keys().next().value!);
    const far = flood(this.arena, from, 60, 12);
    this.fields.set(k, { tick, from, far });
    return far;
  }

  sidesOf(): TeamId[] { return TEAM_IDS.slice(0, 2); }
  end(t: TeamId): number { return this.sidesOf().indexOf(t); }
  other(t: TeamId): TeamId { const [a, b] = this.sidesOf(); return t === a ? b : a; }
  isHunter(s: Seat): boolean { return this.hunters.get(s.team) === s; }
  /** Which arena somebody is in: the one of the runners there. */
  arenaOf(s: Seat): number { return this.end(this.isHunter(s) ? this.other(s.team) : s.team); }
  runners(t: TeamId): Seat[] { return this.inIt.filter((s) => s.team === t && !this.isHunter(s)); }
  /** Whom they are after, or who is after them. */
  against(s: Seat): Seat[] { if (this.isHunter(s)) return this.runners(this.other(s.team)).filter((r) => r.up); const h = this.hunters.get(this.other(s.team)); return h && h.up ? [h] : []; }

  // --- Who hunts --------------------------------------------------------------------------

  /** How often somebody may still hunt in this match: a turn for everyone, and one more. */
  huntsLeft(s: Seat): number { const n = this.inIt.filter((o) => o.team === s.team).length || 1; return Math.max(1, Math.ceil(this.rounds / n) + (n > 1 && this.rounds > 1 ? 1 : 0)) - (this.hunts.get(s) ?? 0); }
  /** Somebody wants to be the hunter, or not any more. Why not, or nothing. */
  override volunteer(s: Seat): string | null {
    if (!this.choosing) return 'The hunter is chosen before the round.';
    const now = this.hunters.get(s.team);
    if (now === s) { this.hunters.delete(s.team); this.host.changed(); return null; }
    if (now && !now.bot) return `${now.name} is the hunter already.`;
    if (this.huntsLeft(s) <= 0) return 'You have hunted as often as anybody may.';
    this.hunters.set(s.team, s);
    for (const [x, y, z] of this.bells(s.team)) this.server.sound('block.bell.use', x, y, z, 1, 1);
    this.tell(`${s.name} hunts for ${TEAMS[s.team].name}`);
    // Both have theirs: no need to wait any longer.
    // (A real player whose side has a bot for it gets a little longer to take over.)
    const over = this.inIt.some((o) => !o.bot && o.away === null && this.hunters.get(o.team)?.bot && this.huntsLeft(o) > 0) ? 90 : 40;
    if (this.sidesOf().every((t) => this.hunters.has(t)) && this.timer > HEAD_START + over) this.timer = HEAD_START + over;
    this.host.changed();
    return null;
  }
  /** Have the real players of a side had time enough to ring first? */
  bellFree(t: TeamId): boolean { const people = this.inIt.some((s) => s.team === t && !s.bot && s.away === null && this.huntsLeft(s) > 0), all = this.round === 1 ? FIRST_CHOICE : CHOICE; return HEAD_START + all - this.timer > (people ? (this.round === 1 ? 90 : 60) : 30) + this.end(t) * 9; }
  /** The bot of a side whose turn it is to hunt. */
  nextBot(t: TeamId): Seat | undefined { return this.inIt.filter((s) => s.team === t && s.bot && this.huntsLeft(s) > 0).sort((a, b) => (this.hunts.get(a) ?? 0) - (this.hunts.get(b) ?? 0))[0]; }
  private bells(t: TeamId): [number, number, number][] { return this.marks('bell').filter((m) => m.of === this.end(t)).map((m) => [m.x, m.y, m.z]); }
  override clicked(s: Seat, x: number, y: number, z: number): boolean {
    if (!this.choosing || !this.bells(s.team).some(([bx, by, bz]) => Math.floor(bx) === x && Math.abs(by - y) <= 1 && Math.floor(bz) === z)) return false;
    const why = this.volunteer(s);
    if (why && !s.bot) this.sayTo(s, 'info', '', why);
    return true;
  }
  /** Nobody wanted to: one of those who have hunted least. */
  private settle(): void {
    for (const t of this.sidesOf()) {
      const h = this.hunters.get(t);
      if (h && !h.quit && h.away === null) continue;
      // (A real player who did not ask for it hunts only when no bot can.)
      const there = this.inIt.filter((s) => s.team === t && s.away === null), bots = there.filter((s) => s.bot && this.huntsLeft(s) > 0), all = bots.length ? bots : there, n = (s: Seat) => this.hunts.get(s) ?? 0, least = Math.min(...all.map(n)), few = all.filter((s) => n(s) === least);
      // (Somebody has to be left to run.)
      if (all.length) this.hunters.set(t, few[Math.floor(this.rand() * few.length)]); else this.hunters.delete(t);
    }
    for (const h of this.hunters.values()) this.hunts.set(h, (this.hunts.get(h) ?? 0) + 1);
  }

  // --- The round ------------------------------------------------------------------------------

  protected override onRound(): void { this.hunters.clear(); this.done.clear(); this.gained.clear(); this.vision.clear(); }
  protected place(s: Seat): { x: number; y: number; z: number; yaw: number } {
    const spots = (name: string, of: number) => this.marks(name).filter((m) => m.of === of);
    let at, i = 0;
    if (this.phase === 'count' && this.timer > HEAD_START) { at = spots('start', this.end(s.team)); i = this.inIt.filter((o) => o.team === s.team).indexOf(s); }
    else if (this.isHunter(s)) at = spots('den', this.arenaOf(s));
    else { at = spots('run', this.arenaOf(s)); i = this.runners(s.team).indexOf(s); }
    const m = at[i % at.length];
    return { x: m.x, y: m.y, z: m.z, yaw: m.yaw ?? 0 };
  }
  protected equip(s: Seat, inv: Inventory): void {
    dress(inv, s.team);
    if (this.phase === 'count' && this.timer > HEAD_START) return;
    inv.slots[0] = this.isHunter(s) ? stack('blaze_rod', 1, { name: 'Tagger' }) : stack('ender_eye', 1, { name: 'Runner Vision' });
  }
  protected override opening(): [string, string] { return ['Who hunts?', 'Ring the bell to be the hunter of your team']; }
  protected override onCount(): void {
    if (!this.learnt) { this.learnt = true; const [c] = this.marks('centre'), [den] = this.marks('den'), r = Math.ceil(Math.abs(den.z - c.z)) + 4; for (const o of this.marks('centre').slice(0, 1)) this.arena.learn(Math.floor(o.x) - r, Math.floor(o.z) - r, Math.floor(o.x) + r, Math.floor(o.z) + r); }
    // The arenas are looked over while the hunters are chosen, so that nothing stands still once they run.
    this.arena.warm(() => this.marks('run').map((r) => this.arena.under(r.x, r.y, r.z)), 3);
    if (this.timer !== HEAD_START) return;
    this.settle();
    this.inIt.forEach((s, i) => { const p = this.body(s); if (p) this.put(s, p, i); });
    for (const s of this.inIt) if (!s.bot) if (this.isHunter(s)) this.sayTo(s, 'info', 'You hunt', `Tag every ${TEAMS[this.other(s.team)].name.toLowerCase()} runner`); else this.sayTo(s, 'info', 'Run!', `${this.against(s)[0]?.name ?? 'Nobody'} comes when the glass breaks`);
    this.host.changed();
  }
  protected override onPlay(): void {
    this.openGates();
    // Whoever hunts is a little quicker, or nobody would ever be caught in a place this size (a person and a bot alike).
    for (const s of this.inIt) if (this.isHunter(s)) this.body(s)?.stats.addEffect('speed', this.roundTicks + 20, 0);
  }

  protected override gain(s: Seat, n: number): void { super.gain(s, n); this.gained.set(s.team, (this.gained.get(s.team) ?? 0) + n); }
  protected override killPoints(): number { return Math.max(1, TAG_POINTS.tag - Math.floor(this.played / TEN)); }
  protected override leftAfter(s: Seat): number { return this.runners(s.team).filter((o) => o.up && o !== s).length; }
  protected override outWord(): string { return 'Tagged'; }
  protected override few(s: Seat): void { const left = this.runners(s.team).filter((o) => o.up); if (left.length === 1 && this.runners(s.team).length > 2) this.big(`Last ${TEAMS[s.team].name.toLowerCase()} runner`, left[0].name, s.team); }

  override hit(by: Seat, id: string): void {
    const r = this.seat(id);
    if (this.phase !== 'play' || !r || !r.up || !by.up || !this.isHunter(by) || r.team === by.team || this.isHunter(r)) return;
    const p = this.body(r);
    r.deaths++;
    this.putOut(r, by, 'tagged');
    if (p) this.server.sound('entity.firework_rocket.twinkle', p.x, p.y + 1, p.z, 1, 1.2);
    this.eliminate(r);
  }
  override acts(s: Seat, what: string): boolean {
    if (what === 'drop') return false;
    // Only the hunter lays hands on anybody.
    return this.phase === 'play' && s.up && (what === 'attack' ? this.isHunter(s) : what === 'useItem' || what === 'startUse');
  }

  protected override onTick(): void {
    // Nobody gets hungry from running here: whoever could not sprint any more would be lost.
    if (this.played % 20 === 0) for (const s of this.inIt) { const p = this.body(s); if (p) { p.stats.food = 20; p.stats.exhaustion = 0; } }
    if (this.played % TEN === 0) for (const t of this.sidesOf()) if (!this.done.has(this.other(t))) for (const r of this.runners(t)) if (r.up) this.pay(r, TAG_POINTS.ten, 'Still running');
    for (const [s, v] of this.vision) if (v.until === this.tick) { void s; this.host.changed(); }
  }
  /** Somebody was tagged, or has left: is a hunt over? */
  protected override onOut(): void {
    for (const t of this.sidesOf()) {
      const prey = this.other(t), h = this.hunters.get(t);
      if (this.done.has(t) || this.runners(prey).some((r) => r.up)) continue;
      this.done.set(t, this.played);
      if (h && !h.quit && h.up) this.pay(h, TAG_POINTS.all - TAG_POINTS.allLess * Math.floor(this.played / TEN), 'Tagged them all');
      if (this.done.size === 1) {
        this.split(this.inIt.filter((s) => s.team === t), TAG_POINTS.first, 'First hunter through');
        this.big(`${TEAMS[t].name} tagged them all`, `First: +${TAG_POINTS.first}`, t);
      }
    }
    // A hunt whose hunter has gone is over as well: those runners are safe.
    if (this.sidesOf().every((t) => this.done.has(t) || !this.hunters.get(t)?.up || this.hunters.get(t)!.quit)) this.finishRound();
  }
  protected onTime(): void { this.finishRound(); }
  private finishRound(): void {
    if (this.phase !== 'play') return;
    for (const t of this.sidesOf()) if (this.runners(t).some((r) => r.up)) this.split(this.runners(t), TAG_POINTS.last, 'Survived the round');
    const [a, b] = this.sidesOf(), n = (t: TeamId) => this.gained.get(t) ?? 0;
    this.endRound(n(a) === n(b) ? [] : [n(a) > n(b) ? a : b], 0);
  }

  /** Here everyone's points together are those of the side. */
  override sideScore(t: TeamId): number { return this.inIt.filter((s) => s.team === t).reduce((n, s) => n + s.score, 0); }
  protected override decided(): boolean { return new Set(this.inIt.map((s) => s.team)).size < 2; }

  // --- Runner Vision ----------------------------------------------------------------------------

  override used(s: Seat, item: string): boolean {
    if (item !== 'blockbound:ender_eye') return false;
    const v = this.vision.get(s), p = this.body(s);
    if (this.phase !== 'play' || !p || !s.up || (v && this.tick < v.again)) return true;
    this.vision.set(s, { until: this.tick + VISION, again: this.tick + VISION_REST });
    p.send({ t: 'cooldown', item, ticks: VISION_REST });
    this.server.sound('block.amethyst_block.chime', p.x, p.y + 1, p.z, 1, 1.4);
    this.host.changed();
    return true;
  }
  /** Whom somebody sees through the walls right now. */
  sighted(s: Seat): Seat[] { const v = this.vision.get(s); return v && this.tick < v.until && this.phase === 'play' && s.up && !this.isHunter(s) ? this.against(s) : []; }

  task(s: Seat | undefined): string {
    if (!s) return 'Hunters against runners, in two arenas';
    if (this.choosing) { const h = this.hunters.get(s.team); return h ? `${h === s ? 'You hunt' : `${h.name} hunts`} for your team` : 'Ring the bell to hunt'; }
    if (this.isHunter(s)) { const n = this.against(s).length; return this.phase === 'count' ? 'The glass goes on 3, 2, 1' : n ? `Tag them: ${n} ${n === 1 ? 'runner' : 'runners'} left` : 'You have them all!'; }
    if (!s.up) return 'You were tagged';
    const h = this.against(s)[0];
    // How their own hunter gets on next door.
    const own = this.hunters.get(s.team), all = this.runners(this.other(s.team)), got = own && this.phase === 'play' && all.length ? ` · ${own.name} tagged ${all.filter((r) => !r.up).length}/${all.length}` : '';
    return (h ? `Keep away from ${h.name}` : 'You are safe') + got;
  }
  protected override note(s: Seat): string | undefined {
    if (this.phase === 'done') return undefined;
    if (this.choosing) return this.isHunter(s) ? 'Hunter' : undefined;
    return this.isHunter(s) ? 'Hunter' : s.up ? 'Runner' : 'Tagged';
  }
  protected override extra(s: Seat | undefined): Partial<MatchViewM> {
    const seen = s ? this.sighted(s) : [], h = s && this.hunters.get(s.team);
    return {
      ...(this.choosing && s ? { hunt: { left: Math.max(0, this.huntsLeft(s)), ...(h ? { by: h.name } : {}), ...(h === s ? { mine: true as const } : {}) } } : {}),
      ...(seen.length ? { outline: seen.map((o) => o.id) } : {}),
    };
  }
  brain(s: Seat): Player { return new TagBrain(this, s, this.choice.level); }
}
