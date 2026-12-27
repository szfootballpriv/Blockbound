import type { Player } from '../bot/BotClient';
import { Inventory, type ItemStack } from '../inventory/Inventory';
import type { GameServer, ServerPlayer } from '../server/GameServer';
import { GAMES, TEAMS, TEAM_IDS, type BoxKit, type GameInfo, type MatchChoice, type Mode, type TeamId } from './games';
import { drawn, PLOT } from './world';
import { planOf, plotFor, type MapPlan } from './maps';
import type { Canvas, Mark, Zone } from './maps/Canvas';
import type { MatchViewM, Phase, ResultRow, Ring, Row } from './view';
import type { Outcome } from './stats';

/** Somebody's place in a match. It stays theirs for a while when the connection is lost. */
export interface Seat {
  readonly id: string;
  readonly name: string;
  readonly bot: boolean;
  team: TeamId;
  score: number;
  /** Others put out, and how often they were. */
  kills: number; deaths: number;
  finishes: number; missed: number;
  /** Best times made in this match, by map. */
  times: Record<string, number>;
  /** Still in this round. */
  up: boolean;
  /** Has to be dealt with at the end of the tick: they lost their last health, or fell off the map. */
  down: 'hurt' | 'fell' | null;
  /** Who hit them last, and when. */
  by: { id: string; tick: number } | null;
  /** Gone since this tick (connection lost). */
  away: number | null;
  /** What they had and where they were, while they are away. */
  kept: { inventory: ReturnType<Inventory['snapshot']>; health: number; x: number; y: number; z: number; yaw: number } | null;
  /** Ticks until they rise again, where one does. */
  rise: number;
  kit?: BoxKit;
  /** They pressed "leave", or were away for too long: out of it for good. */
  quit: boolean;
}

/** What a match needs of whoever runs it. */
export interface MatchHost {
  readonly server: GameServer;
  /** Keep the land of a match loaded, and is it there yet? */
  hold(name: string, x: number, z: number, r: number): void;
  letGo(name: string): void;
  loaded(x: number, z: number, r: number): boolean;
  /** Something changed that everybody should see at once. */
  changed(): void;
  /** A real player's match is over (or they left it). */
  outcome(id: string, o: Outcome): void;
  /** Back to the lobby. */
  home(p: ServerPlayer): void;
}

export const COUNT_TICKS = 100, NEXT_COUNT = 60, OVER_TICKS = 90, DONE_TICKS = 240;
/** So long after a hit a fall is still the doing of whoever hit. */
const CREDIT = 200;
/** So long a place is kept for somebody whose connection was lost. */
export const AWAY_TICKS = 45 * 20;

export const stack = (item: string, count = 1, more: Partial<ItemStack> = {}): ItemStack => ({ item: `blockbound:${item}`, count, ...more });
export const packed = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** Everyone wears the colour of their side: boots, and in some games leggings with them. No more than that, as at MCC. */
export function dress(inv: Inventory, team: TeamId, pieces = 1): void {
  (['leather_helmet', 'leather_chestplate', 'leather_leggings', 'leather_boots'] as const).forEach((item, i) => { inv.armor[i] = i >= 4 - pieces ? stack(item, 1, { dye: TEAMS[team].dye }) : null; });
}

/**
 * One match of one minigame: what all seven have in common. It has a place
 * of its own in the world (`slot`), knows who is in it, and takes it from
 * gathering through its rounds to the results. The games themselves
 * (src/mcc/games) say where people start, what may be done and who wins.
 */
export abstract class MccMatch {
  phase: Phase = 'waiting';
  readonly info: GameInfo;
  readonly mode: Mode;
  round = 0;
  timer = 0;
  seats: Seat[] = [];
  /** Who opened it. */
  hostId = '';
  plan!: MapPlan;
  canvas!: Canvas;
  /** The middle of its map in the world. */
  ox = 0; oz = 0;
  call: MatchViewM['call'] = { kind: '', big: '', sub: '', n: 0 };
  feed: { n: number; text: string }[] = [];
  ring: Ring | undefined;
  /** Blocks that are not as the map has them, and what belongs there. */
  readonly changedBlocks = new Map<string, { x: number; y: number; z: number; was: number }>();
  protected results: ResultRow[] | undefined;
  /** So many ticks this round has been played. */
  played = 0;
  /** It is over and swept: its place can be used again. */
  gone = false;
  private maps: string[] = [];
  private swept = 0;
  private rolls = 0;

  constructor(readonly host: MatchHost, readonly key: string, readonly slot: number, readonly choice: MatchChoice) {
    this.info = GAMES[choice.game];
    this.mode = this.info.modes.find((m) => m.id === choice.mode) ?? this.info.modes[0];
    // Every round on another map where there are several, in an order of its own each time.
    const all = this.info.maps.map((m) => m.id);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    this.maps = choice.map === 'random' ? all : [choice.map, ...(this.manyMaps ? all.filter((m) => m !== choice.map) : [])];
    this.useMap(0);
  }

  get server(): GameServer { return this.host.server; }
  protected rand(): number { return ((Math.imul(this.key.charCodeAt(this.rolls % this.key.length) + ++this.rolls * 7919, 0x9e3779b1) >>> 0) / 4294967296 + Math.random()) % 1; }
  get rounds(): number { return this.choice.rounds; }
  get tick(): number { return this.server.tickCount; }
  /** Sides of several? */
  get sided(): boolean { return this.mode.size > 1 || this.mode.teams === 2; }
  get map(): string { return this.plan.id; }

  // --- What the games decide -------------------------------------------------------

  /** Another map every round. */
  protected get manyMaps(): boolean { return false; }
  /** At least so many people or bots to begin. */
  get least(): number { return 2; }
  /** Ticks a round can last. */
  abstract get roundTicks(): number;
  /** What to do, in a line. */
  abstract task(seat: Seat | undefined): string;
  /** Where somebody stands when the round begins, and what they have. */
  protected abstract place(seat: Seat, i: number): { x: number; y: number; z: number; yaw: number };
  protected abstract equip(seat: Seat, inv: Inventory): void;
  /** So long before the round begins, once everybody stands in their place. */
  protected get countTicks(): number { return this.round === 1 ? COUNT_TICKS : NEXT_COUNT; }
  /** Is everybody held still for that long? */
  get holds(): boolean { return true; }
  /** Once a tick of the count. */
  protected onCount(): void { /* nothing */ }
  /** What is said when the count begins. */
  protected opening(): [string, string] { return this.round === 1 ? [this.info.name, this.info.maps.find((m) => m.id === this.map)?.name ?? ''] : [`Round ${this.round}`, this.rounds > 1 ? `of ${this.rounds}` : '']; }
  /** May they use their hands for this (by the name of the message)? */
  acts(s: Seat, _what: string): boolean { return this.phase === 'play' && s.up; }
  /** A click on a block that means something here. True: it is dealt with. */
  clicked?(s: Seat, x: number, y: number, z: number): boolean;
  /** Why they cannot have that kit, or null. */
  chooseKit(_s: Seat, _kit: BoxKit): string | null { return 'There are no kits in this game.'; }
  /** The round has been laid out, and the count begins. */
  protected onRound(): void { /* nothing */ }
  protected onPlay(): void { /* nothing */ }
  protected onTick(): void { /* nothing */ }
  /** What there is to see of a place in the round; nothing: they stay out. */
  protected onDown(seat: Seat): void { this.eliminate(seat); }
  /** Time is up. */
  protected abstract onTime(): void;
  /** Whoever is left decides it, where that is how it goes. */
  protected onOut(): void { const left = this.sidesUp(); if (left.length <= 1) this.endRound(left); }
  /** Can they be hurt by others or by the world? */
  hurts(_s: Seat): boolean { return this.phase === 'play'; }
  /** What was put there, and what the map has to be taken away (`loose`). */
  mayBreak(x: number, y: number, z: number): boolean { return this.inZone('loose', x, y, z) || this.wasPlaced(x, y, z); }
  mayPlace(x: number, y: number, z: number): boolean { return this.inZone('build', x, y, z); }
  /** People walk through one another. */
  get ghosts(): boolean { return false; }
  /** Chests, benches and the like can be used. */
  get opens(): boolean { return false; }
  /** Somebody hit another by hand, whether it hurt or not. */
  hit?(by: Seat, at: string): void;
  protected note(_s: Seat): string | undefined { return undefined; }
  protected extra(_s: Seat | undefined): Partial<MatchViewM> { return {}; }
  /** What plays for a bot. */
  abstract brain(seat: Seat): Player;
  /** Better ones first: how places are given when it is over. */
  protected rank(a: Seat, b: Seat): number { return b.score - a.score || b.kills - a.kills; }

  // --- Its place in the world --------------------------------------------------------

  protected useMap(i: number): void {
    const plan = planOf(this.maps[i % this.maps.length]);
    if (plan === this.plan) return;
    this.plan = plan;
    this.ox = plotFor(plan.id) * PLOT;
    this.oz = this.slot * PLOT;
    this.canvas = drawn(plan);
  }
  marks(name: string): Mark[] { return (this.canvas.marks[name] ?? []).map((m) => ({ ...m, x: m.x + this.ox, z: m.z + this.oz })); }
  /** Is a place in one of the map's zones of this name? */
  inZone(name: string, x: number, y: number, z: number): boolean { return this.zoneAt(name, x, y, z) >= 0; }
  zoneAt(name: string, x: number, y: number, z: number): number {
    const lx = Math.floor(x) - this.ox, ly = Math.floor(y), lz = Math.floor(z) - this.oz;
    return (this.canvas.zones[name] ?? []).findIndex((q) => lx >= q.x0 && lx <= q.x1 && ly >= q.y0 && ly <= q.y1 && lz >= q.z0 && lz <= q.z1);
  }
  /** The map's zones of this name, in the world. */
  zones(name: string): Zone[] { return (this.canvas.zones[name] ?? []).map((q) => ({ ...q, x0: q.x0 + this.ox, x1: q.x1 + this.ox, z0: q.z0 + this.oz, z1: q.z1 + this.oz })); }
  /** Was this put here in the course of the round? */
  wasPlaced(x: number, y: number, z: number): boolean { const c = this.changedBlocks.get(packed(x, y, z)); return !!c && c.was !== this.server.world.getBlock(x, y, z); }
  noteBlock(x: number, y: number, z: number, was: number): void { const k = packed(x, y, z); if (!this.changedBlocks.has(k)) this.changedBlocks.set(k, { x, y, z, was }); }

  /** The map as it was drawn. True: nothing had to be put right any more. */
  protected sweep(): boolean {
    const w = this.server.world;
    let left = 0;
    for (const c of [...this.changedBlocks.values()]) if (w.getBlock(c.x, c.y, c.z) !== c.was) { left++; this.server.setQuietly(c.x, c.y, c.z, c.was); }
    for (const e of [...this.server.entities.all()]) if (this.owns(e.x, e.z)) this.server.entities.remove(e);
    if (!left) this.changedBlocks.clear();
    return !left;
  }
  owns(_x: number, z: number): boolean { return Math.floor((z + PLOT / 2) / PLOT) === this.slot; }

  // --- Who is in it -------------------------------------------------------------------

  seat(id: string): Seat | undefined { return this.seats.find((s) => s.id === id && !s.quit); }
  get inIt(): Seat[] { return this.seats.filter((s) => !s.quit); }
  get people(): number { return this.inIt.filter((s) => !s.bot).length; }
  get room(): number { return this.mode.teams * this.mode.size - this.inIt.length; }
  body(s: Seat): ServerPlayer | undefined { return s.away === null ? this.server.players.get(s.id) : undefined; }
  allied(a: string, b: string): boolean { const s = this.seat(a), t = this.seat(b); return !!s && !!t && s.team === t.team && this.sided; }

  add(id: string, name: string, bot: boolean): Seat {
    const s: Seat = { id, name, bot, team: 'red', score: 0, kills: 0, deaths: 0, finishes: 0, missed: 0, times: {}, up: true, down: null, by: null, away: null, kept: null, rise: 0, quit: false };
    this.seats.push(s);
    return s;
  }

  /** Sides, before it begins: those of a party together, the others where there is most room. */
  share(groups: readonly (readonly string[])[], wishes: ReadonlyMap<string, TeamId>): void {
    const { teams, size } = this.mode, n = new Map<TeamId, number>(TEAM_IDS.slice(0, teams).map((t) => [t, 0]));
    const put = (s: Seat, t: TeamId) => { s.team = t; n.set(t, n.get(t)! + 1); };
    const left = new Set(this.inIt), most = () => [...n].sort((a, b) => a[1] - b[1])[0][0];
    for (const s of [...left]) { const w = wishes.get(s.id); if (w && n.has(w) && n.get(w)! < size) { put(s, w); left.delete(s); } }
    for (const g of [...groups].sort((a, b) => b.length - a.length)) {
      const them = g.map((id) => [...left].find((s) => s.id === id)).filter((s): s is Seat => !!s);
      while (them.length) { const t = most(); for (let k = size - n.get(t)!; k > 0 && them.length; k--) { const s = them.shift()!; put(s, t); left.delete(s); } }
    }
    for (const s of left) put(s, most());
  }

  /** Whose side is still there, by colour. */
  sidesUp(): TeamId[] { return [...new Set(this.inIt.filter((s) => s.up).map((s) => s.team))]; }

  // --- Its course ------------------------------------------------------------------------

  /** Everybody is in: fetch the land. */
  ready(): void { this.phase = 'ready'; this.timer = 0; this.holdLand(); this.host.changed(); }
  private holdLand(): void { this.host.hold(this.key, this.ox, this.oz, this.plan.chunks); }

  step(): void {
    switch (this.phase) {
      case 'waiting': return;
      case 'ready':
        this.timer++;
        if (this.host.loaded(this.ox, this.oz, this.plan.chunks) && this.sweep()) this.nextRound();
        return;
      case 'count':
        this.tend();
        if (this.phase !== 'count') return;
        this.onCount();
        if (--this.timer <= 0) { this.go(); return; }
        if (this.timer % 20 === 0 && this.timer <= 60) this.say('count', String(this.timer / 20), this.round > 1 || this.rounds > 1 ? `Round ${this.round}` : this.info.name);
        return;
      case 'play':
        this.tend();
        if (this.phase !== 'play') return;
        this.played++;
        this.onTick();
        if (this.phase === 'play' && --this.timer <= 0) this.onTime();
        return;
      case 'over':
        this.tend();
        if (--this.timer > 0) return;
        if (this.round >= this.rounds || this.decided()) this.finish(); else this.advance();
        return;
      case 'done':
        this.tend();
        if (--this.timer <= 0) this.close();
        return;
    }
  }

  /** Those who were put out, who fell, and who have been away for too long. */
  private tend(): void {
    for (const s of this.inIt) {
      const p = this.body(s);
      if (s.away !== null) { if (this.tick - s.away > AWAY_TICKS) this.quit(s); continue; }
      if (!p) continue;
      if (p.y < this.plan.kill && s.down === null) {
        if (this.phase === 'play' && s.up && p.gameMode !== 'spectator') s.down = 'fell';
        else this.settleBack(s, p);
      }
      if (s.down !== null) {
        const how = s.down;
        s.down = null;
        if (this.phase === 'play' && s.up) { s.deaths++; this.credit(s, how); this.onDown(s); } else this.settleBack(s, p);
        if (this.phase !== 'play') return;
      }
    }
    if (!this.people) this.close();
  }
  /** Fell off outside of play: back up. */
  private settleBack(s: Seat, p: ServerPlayer): void {
    s.down = null;
    p.stats.health = p.stats.maxHealth;
    const [w] = this.marks('watch'), at = w ?? { x: this.ox, y: this.plan.kill + 40, z: this.oz };
    if (p.gameMode === 'spectator' || !s.up || this.phase === 'over' || this.phase === 'done') this.server.teleport(p, at.x, at.y, at.z);
    else { const b = this.place(s, this.inIt.indexOf(s)); this.server.teleport(p, b.x, b.y, b.z, b.yaw); }
  }

  private credit(s: Seat, how: 'hurt' | 'fell'): void {
    const by = s.by && this.tick - s.by.tick <= CREDIT ? this.seat(s.by.id) : undefined;
    s.by = null;
    if (by && by !== s) { by.kills++; this.onKill(by, s); }
    this.tell(this.words(s, by && by !== s ? by : undefined, how));
  }
  protected onKill(_by: Seat, _s: Seat): void { /* nothing */ }
  protected words(s: Seat, by: Seat | undefined, how: 'hurt' | 'fell'): string {
    return by ? (how === 'fell' ? `${by.name} knocked ${s.name} off` : `${by.name} eliminated ${s.name}`) : how === 'fell' ? `${s.name} fell` : `${s.name} was eliminated`;
  }

  /** Out for this round: they look on from above. */
  eliminate(s: Seat): void {
    s.up = false;
    const p = this.body(s);
    if (p) {
      this.server.playerSync.event(p, 'death');
      this.server.fxAt('puff', p.x, p.y + 0.9, p.z, 20);
      this.spill(s, p);
      this.lookOn(p);
    }
    if (!s.bot && this.phase === 'play') this.sayTo(s, 'out', 'Out!', 'You can fly around and watch');
    this.host.changed();
    this.onOut();
  }
  /** What they carried falls to the ground, where that matters. */
  protected spill(_s: Seat, _p: ServerPlayer): void { /* nothing */ }
  protected scatter(p: ServerPlayer): void {
    const y = Math.max(p.y, this.plan.kill + 1);
    if (p.y < this.plan.kill) return; // gone with them
    for (const st of [...p.inventory.slots, ...p.inventory.armor, p.inventory.offhand, p.inventory.cursor]) if (st) this.server.entities.spawnItem(p.x, y + 0.8, p.z, st);
  }
  /** Into the air, with nothing in hand. */
  lookOn(p: ServerPlayer): void {
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    const [w] = this.marks('watch'), low = p.y < this.plan.kill + 2;
    this.server.renew(p, low && w ? w.x : p.x, low ? w?.y ?? this.plan.kill + 40 : p.y + 3, low && w ? w.z : p.z, p.yaw, p.pitch);
    this.server.setGameMode(p, 'spectator');
  }

  protected nextRound(): void {
    this.round++;
    this.phase = 'count';
    this.timer = this.countTicks;
    this.played = 0;
    this.ring = undefined;
    for (const s of this.inIt) { s.up = true; s.down = null; s.by = null; s.rise = 0; }
    this.onRound();
    this.inIt.forEach((s, i) => { const p = this.body(s); if (p) this.put(s, p, i); else { s.kept = null; } });
    this.hold(this.holds);
    this.say('info', ...this.opening());
    this.host.changed();
  }

  /** At their place, with what they get. */
  protected put(s: Seat, p: ServerPlayer, i: number): void {
    this.server.closeMenu(p, false);
    if (p.gameMode !== 'survival') this.server.setGameMode(p, 'survival');
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    for (let k = 0; k < 4; k++) p.inventory.armor[k] = null;
    p.inventory.offhand = null;
    this.equip(s, p.inventory);
    const at = this.place(s, i);
    this.server.renew(p, at.x, at.y, at.z, at.yaw);
  }

  private hold(on: boolean): void { for (const s of this.inIt) this.body(s)?.send({ t: 'hold', on }); }
  /** Everybody waits for the count? */
  frozen(s: Seat): boolean { return this.phase === 'count' && s.up && this.holds; }

  private go(): void {
    this.phase = 'play';
    this.timer = this.roundTicks;
    this.hold(false);
    this.onPlay();
    this.say('go', 'Go!', '');
    this.host.changed();
  }

  /** The round is over; `won`: whose it was, none for a draw. */
  protected endRound(won: readonly TeamId[], points = 1): void {
    if (this.phase !== 'play') return;
    if (won.length === 1 && points) for (const s of this.inIt) if (s.team === won[0]) this.reward(s, points);
    this.phase = 'over';
    this.timer = OVER_TICKS;
    this.lastWon = won;
    const last = this.round >= this.rounds || this.decided();
    for (const s of this.inIt) if (!s.bot) this.sayTo(s, won.length !== 1 ? 'draw' : s.team === won[0] ? 'won' : 'lost', won.length !== 1 ? 'Draw' : this.sided ? `${TEAMS[won[0]].name} wins the round` : `${this.inIt.find((o) => o.team === won[0])?.name ?? 'Nobody'} wins the round`, last ? '' : 'The next one is about to begin');
    this.host.changed();
  }
  protected lastWon: readonly TeamId[] = [];
  /** What a round won is worth: to a side it counts once, whoever is on it. */
  protected reward(s: Seat, points: number): void { s.score += points; }
  /** Nobody can catch up any more. */
  protected decided(): boolean { return false; }

  private advance(): void {
    const before = this.plan;
    this.sweep();
    if (this.manyMaps) this.useMap(this.round);
    if (this.plan !== before) { this.phase = 'ready'; this.timer = 0; this.holdLand(); this.say('info', 'Next map', this.info.maps.find((m) => m.id === this.map)?.name ?? ''); this.host.changed(); return; }
    // (What flowed or fell while it was put right is put right as well before anybody moves.)
    for (let i = 0; i < 20 && !this.sweep(); i++);
    this.nextRound();
  }

  /** Everyone's part added up, best first. */
  standings(): Seat[] { return [...this.inIt].sort((a, b) => this.rank(a, b)); }
  /** Points of a side. */
  sideScore(t: TeamId): number { return Math.max(0, ...this.inIt.filter((s) => s.team === t).map((s) => s.score)); }

  private finish(): void {
    this.phase = 'done';
    this.timer = DONE_TICKS;
    const order = this.standings(), places = new Map<Seat, number>();
    if (this.sided) {
      const sides = [...new Set(order.map((s) => s.team))].sort((a, b) => this.sideScore(b) - this.sideScore(a));
      for (const s of order) places.set(s, 1 + sides.filter((t) => this.sideScore(t) > this.sideScore(s.team)).length);
      order.sort((a, b) => places.get(a)! - places.get(b)! || (a.team < b.team ? -1 : a.team > b.team ? 1 : 0) || b.kills - a.kills);
    } else order.forEach((s, i) => places.set(s, i && this.rank(order[i - 1], s) === 0 ? places.get(order[i - 1])! : i + 1));
    this.results = order.map((s) => ({ id: s.id, name: s.name, ...(s.bot ? { bot: true as const } : {}), team: s.team, place: places.get(s)!, score: s.score, kills: s.kills, ...(this.note(s) ? { note: this.note(s) } : {}) }));
    const first = order.filter((s) => places.get(s) === 1), tied = this.sided ? new Set(first.map((s) => s.team)).size > 1 : first.length > 1;
    const head = tied ? 'Draw' : this.sided ? `${TEAMS[first[0].team].name} wins!` : `${first[0].name} wins!`;
    for (const s of this.inIt) {
      const won = !tied && places.get(s) === 1;
      if (!s.bot) { this.sayTo(s, tied && places.get(s) === 1 ? 'draw' : won ? 'won' : 'lost', won ? 'Victory!' : head, won ? '' : `You came in at number ${places.get(s)}`); this.report(s, places.get(s)!, won, tied && places.get(s) === 1); }
      const p = this.body(s);
      if (p && s.up) { p.stats.health = p.stats.maxHealth; this.server.closeMenu(p, false); }
    }
    this.host.changed();
  }

  private reported = new Set<string>();
  /** Told once of each player, whatever happens after. */
  private report(s: Seat, place: number, won: boolean, draw = false): void {
    if (s.bot || this.reported.has(s.id)) return;
    this.reported.add(s.id);
    const of = this.sided ? new Set(this.seats.map((o) => o.team)).size : this.seats.length, best = Object.values(s.times);
    this.host.outcome(s.id, {
      key: this.key, game: this.info.id, map: this.choice.map === 'random' && this.manyMaps ? 'random' : this.map, mode: this.mode.id, at: Date.now(), place, of, won, ...(draw ? { draw: true as const } : {}), score: s.score, kills: s.kills, deaths: s.deaths,
      finishes: s.finishes, missed: s.missed, times: s.times, ...(best.length ? { ticks: Math.min(...best) } : {}),
    });
  }

  /** Someone goes for good. In the middle of a match that is a loss. */
  quit(s: Seat): void {
    if (s.quit) return;
    const p = this.body(s), begun = this.phase === 'count' || this.phase === 'play' || this.phase === 'over';
    s.quit = true;
    if (begun) { this.report(s, new Set(this.seats.map((o) => o.team)).size, false); this.tell(`${s.name} left the match`); }
    if (p && !s.bot) this.host.home(p);
    if (this.hostId === s.id) this.hostId = this.inIt.find((o) => !o.bot)?.id ?? '';
    if (this.phase === 'play' && s.up) { s.up = false; this.onOut(); }
    if (!this.people) this.close();
    this.host.changed();
  }

  /** The connection is gone: the place stays, for a while. */
  lost(s: Seat, p: ServerPlayer): void {
    s.away = this.tick;
    s.kept = { inventory: this.server.savedInventory(p), health: p.stats.health, x: p.x, y: p.y, z: p.z, yaw: p.yaw };
    this.host.changed();
  }
  /** Back again: where they were, with what they had. */
  back(s: Seat, p: ServerPlayer): void {
    s.away = null;
    const k = s.kept;
    s.kept = null;
    if (this.phase === 'waiting' || this.phase === 'ready') return;
    if (!s.up) { p.y = this.plan.kill - 1; this.lookOn(p); return; }
    this.put(s, p, this.inIt.indexOf(s));
    if (k) {
      p.inventory.load(k.inventory);
      this.server.renew(p, k.x, k.y, k.z, k.yaw);
      p.stats.health = Math.max(1, k.health);
    }
    if (this.phase === 'count' && this.holds) p.send({ t: 'hold', on: true });
  }

  /** Everybody home, everything back in its place. */
  close(): void {
    if (this.phase === 'done' && this.swept) return;
    this.phase = 'done';
    this.swept = 1;
    this.hold(false);
    for (const s of this.inIt) { const p = this.body(s); s.quit = true; if (p && !s.bot) this.host.home(p); }
    this.host.changed();
  }
  get closing(): boolean { return this.swept > 0; }
  /** After it closed, once a tick: until the place has been clean for a while. */
  cleanUp(): void {
    if (this.sweep()) this.swept++; else this.swept = 1;
    if (this.swept > 10) { this.gone = true; this.host.letGo(this.key); }
  }

  // --- What is said ------------------------------------------------------------------------

  private calls = 0;
  private own = new Map<string, MatchViewM['call']>();
  say(kind: MatchViewM['call']['kind'], big: string, sub: string): void { this.call = { kind, big, sub, n: ++this.calls }; this.own.clear(); this.host.changed(); }
  sayTo(s: Seat, kind: MatchViewM['call']['kind'], big: string, sub: string): void { this.own.set(s.id, { kind, big, sub, n: ++this.calls }); this.host.changed(); }
  tell(text: string): void { this.feed = [...this.feed, { n: (this.feed.at(-1)?.n ?? 0) + 1, text }].slice(-6); this.host.changed(); }

  view(id: string): MatchViewM {
    const you = this.seat(id), rows = (this.sided ? this.inIt : this.standings()).map((s): Row => {
      const note = this.note(s);
      return { id: s.id, name: s.name, ...(s.bot ? { bot: true as const } : {}), team: s.team, score: s.score, kills: s.kills, up: s.up, ...(s.away !== null ? { away: true as const } : {}), ...(note ? { note } : {}) };
    });
    return {
      key: this.key, game: this.info.id, map: this.map, mode: this.mode.id, phase: this.phase, left: this.phase === 'ready' ? null : this.timer, round: this.round, rounds: this.rounds,
      call: this.own.get(id) ?? this.call, task: this.task(you), rows,
      ...(this.sided && this.phase !== 'waiting' ? { teams: [...new Set(this.inIt.map((s) => s.team))].sort((a, b) => TEAM_IDS.indexOf(a) - TEAM_IDS.indexOf(b)).map((t) => ({ id: t, score: this.sideScore(t), up: this.inIt.filter((s) => s.team === t && s.up).length })) } : {}),
      ...(you ? { you: { team: you.team, up: you.up, seat: true, ...(this.hostId === id ? { host: true as const } : {}), ...(you.kit ? { kit: you.kit } : {}) } } : {}),
      feed: this.feed, ...(this.ring ? { ring: this.ring } : {}), ...(this.results ? { results: this.results } : {}),
      seats: this.mode.teams * this.mode.size, people: this.people, bots: this.inIt.length - this.people, ...(this.choice.closed ? { closed: true as const } : {}), ...(this.ghosts ? { ghosts: true as const } : {}), ...this.extra(you),
    };
  }
}
