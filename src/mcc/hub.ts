import { BotClient, type Player } from '../bot/BotClient';
import type { GameServer, ServerPlayer } from '../server/GameServer';
import type { WorldRules } from '../server/pvp';
import { BOX_KITS, GAMES, TEAM_IDS, TEAMS, cleanChoice, type MatchChoice, type TeamId } from './games';
import { DONE_TICKS, MccMatch, dress, type MatchHost, type Seat } from './match';
import { drawn, plotOf, slotOf, MAX_SLOTS } from './world';
import { PLANS } from './maps';
import { newMatch, playable } from './games/index';
import { SHIRTS, type Outfit, type Shirt } from '../net/wire';
import type { Outcome } from './stats';
import type { Mob } from '../server/mobs/Mob';
import type { Ask, MatchCard, MccView } from './view';
import { SideTalk } from './bots/sideTalk';

/** Something a bot says to its side. `asks`: with yes or no one can answer it. */
export interface TeamLine { from: string; team: TeamId; text: string; asks?: true }

/** What the hub needs of the game or server it runs in. */
export interface HubHost {
  chunks: { hold(name: string, x: number, z: number, r: number): void; letGo(name: string): void; around(x: number, z: number, r: number): boolean };
  /** Who is in a party with them, themselves included. */
  party(id: string): readonly string[];
  /** Is this a real player's match worth keeping? */
  outcome(id: string, o: Outcome): void;
  view(id: string, v: MccView): void;
  say(id: string, text: string): void;
  /** What one of their side says to them. */
  talk(id: string, line: TeamLine): void;
  /** At most so many matches and bots at the same time. */
  matches: number; bots: number;
  /** So long others may join before bots take what is left, in ticks. */
  wait: number;
}

const BOT_NAMES = ['Ash', 'Birch', 'Cobalt', 'Dune', 'Ember', 'Flint', 'Grove', 'Hazel', 'Iris', 'Juniper', 'Kelp', 'Linden', 'Maple', 'Nimbus', 'Onyx', 'Pebble', 'Quill', 'Rowan', 'Sage', 'Thistle', 'Umber', 'Vesper', 'Willow', 'Zephyr', 'Aspen', 'Basil', 'Clover', 'Drift', 'Echo', 'Fern', 'Glacier', 'Heath', 'Indigo', 'Jasper', 'Lark', 'Moss', 'Nettle', 'Opal', 'Pike', 'Reed', 'Slate', 'Teal', 'Wren', 'Yarrow'];
const BOT_SHIRTS: Partial<Record<TeamId, Shirt>> = { grey: 'grey', cyan: 'teal', sky: 'blue' };
const TELL_TICKS = 5;
/** How often it is seen whether the computer keeps up (ticks), how far off nobody is near, how many ticks are sat out at most, and in matches of how many. */
const PACE_TICKS = 20, NEAR = 44, REST = 5, CROWD = 12;

/** Told of a bot whether it may act. */
interface BotSeat { client: BotClient; seat: Seat; match: MccMatch; brain: Player; nth: number }

/**
 * The world of the minigames: the lobby, every match that is running, and
 * the bots in them. It is the rule book of the world and passes each
 * question on to the match the player or the place belongs to, so what
 * happens in one never touches another.
 */
export class MccHub implements WorldRules {
  readonly keepInventory = true;
  readonly mayRespawn = true;
  readonly hidesWatchers = true;
  readonly frozen = false;
  readonly matches: MccMatch[] = [];
  private readonly slots = new Map<number, MccMatch>();
  private readonly bots = new Map<string, BotSeat>();
  /** Whoever only looks on, by player: at which match. */
  private readonly watching = new Map<string, string>();
  private readonly people = new Set<string>();
  private readonly wishes = new Map<string, TeamId>();
  private readonly outfits = new Map<string, Outfit | undefined>();
  private opened = new Map<string, number>();
  private n = 0;
  private dirty = true;
  private since = 0;
  private turn = 0;

  constructor(readonly server: GameServer, readonly host: HubHost) {
    server.rules = this;
    server.sim.still = true;
    server.mobs.spawning = false;
    server.world.onBlockChanged((c) => this.slots.get(slotOf(c.z))?.noteBlock(c.x, c.y, c.z, c.prev), true);
  }

  // --- The rules of the world ----------------------------------------------------------

  matchOf(id: string): MccMatch | undefined { return this.matches.find((m) => !m.closing && m.seat(id)); }
  private seatOf(id: string): [MccMatch, Seat] | null { const m = this.matchOf(id), s = m?.seat(id); return m && s && m.phase !== 'waiting' && m.phase !== 'ready' ? [m, s] : null; }
  private matchAt(x: number, z: number): MccMatch | undefined { const m = this.slots.get(slotOf(z)); return m && plotOf(x) * 512 === m.ox && !m.closing ? m : undefined; }

  hurts(p: ServerPlayer): boolean { const a = this.seatOf(p.id); return !!a && a[1].up && a[1].down === null && a[0].hurts(a[1]); }
  frozenFor(p: ServerPlayer): boolean { const a = this.seatOf(p.id); return !!a && a[0].frozen(a[1]); }
  /** Nobody does anything to the lobby, nor to a match they are not in. */
  mayAct(p: ServerPlayer, what: string): boolean { const a = this.seatOf(p.id); return !!a && a[0].acts(a[1], what); }
  clicked(p: ServerPlayer, x: number, y: number, z: number): boolean { const a = this.seatOf(p.id); return !!a?.[0].clicked?.(a[1], x, y, z); }
  used(p: ServerPlayer, item: string): boolean { const a = this.seatOf(p.id); return !!a?.[0].used?.(a[1], item); }
  placed(p: ServerPlayer, x: number, y: number, z: number, id: number): void { const a = this.seatOf(p.id); if (a) a[0].placed?.(a[1], x, y, z, id); }
  broke(p: ServerPlayer, x: number, y: number, z: number, id: number): void { const a = this.seatOf(p.id); if (a) a[0].broke?.(a[1], x, y, z, id); }
  struckMob(p: ServerPlayer, m: Mob): boolean { const a = this.seatOf(p.id); return !!a?.[0].struckMob?.(a[1], m); }
  hatched(p: ServerPlayer, m: Mob): void { const a = this.seatOf(p.id); if (a) a[0].hatched?.(a[1], m); }
  mayBreak(x: number, y: number, z: number): boolean { const m = this.matchAt(x, z); return !!m && m.phase === 'play' && m.mayBreak(x, y, z); }
  mayBlast(x: number, y: number, z: number): boolean { const m = this.matchAt(x, z); return !!m && m.phase === 'play' && m.mayBlast(x, y, z); }
  spills(x: number, _y: number, z: number): boolean { return this.matchAt(x, z)?.spills ?? true; }
  sway(p: ServerPlayer): number { const a = this.seatOf(p.id); return a ? a[0].sway(a[1]) : 1; }
  mayPlace(x: number, y: number, z: number): boolean { const m = this.matchAt(x, z); return !!m && m.phase === 'play' && m.mayPlace(x, y, z); }
  allied(a: string, b: string): boolean { const m = this.matchOf(a); return !m || m !== this.matchOf(b) || m.allied(a, b); }
  spares(p: ServerPlayer): boolean { const a = this.seatOf(p.id); if (a?.[0].unhurt) { p.stats.health = p.stats.maxHealth; return true; } p.stats.health = 1; if (a && a[1].up) a[1].down ??= 'hurt'; return true; }
  touched(p: ServerPlayer, by: string): void { const a = this.seatOf(p.id); if (a && by !== p.id && a[0].seat(by)) { a[1].by = { id: by, tick: this.server.tickCount }; a[0].shoved?.(a[1]); } }
  struck(by: ServerPlayer, _dealt: number, at?: ServerPlayer): void { if (at) this.touched(at, by.id); }
  swung(by: ServerPlayer, at: ServerPlayer): void { const a = this.seatOf(by.id); if (a && a[1].up) a[0].hit?.(a[1], at.id); }
  died(p: ServerPlayer): void {
    // Only the void itself gets this far.
    const a = this.seatOf(p.id);
    this.server.respawn(p);
    if (a && a[1].up) a[1].down = 'fell'; else this.home(p);
  }

  // --- Talking --------------------------------------------------------------------------------

  private readonly talks = new Map<string, SideTalk>();
  /** The side somebody is on, and who of it is a real player; null: there is nobody to talk to. */
  side(id: string): { team: TeamId; people: string[] } | null {
    const m = this.matchOf(id), s = m?.seat(id);
    if (!m || !s || m.phase === 'waiting' || m.phase === 'ready' || m.mode.size < 2) return null;
    return { team: s.team, people: m.inIt.filter((o) => o.team === s.team && !o.bot).map((o) => o.id) };
  }
  /** Somebody said something to their side: the bots of it make of it what they can. */
  heard(id: string, text: string): void { const at = this.matchOf(id), s = at?.seat(id); if (at && s && this.side(id)) this.talkOf(at, s.team).heard(s, text); }
  talkOf(m: MccMatch, team: TeamId): SideTalk {
    const k = `${m.key}/${team}`;
    let t = this.talks.get(k);
    if (!t) this.talks.set(k, t = new SideTalk(m, team, () => [...this.bots.values()].filter((b) => b.match === m && b.seat.team === team)));
    return t;
  }
  private chatter(m: MccMatch): void { if (m.mode.size > 1) for (const t of new Set(m.inIt.filter((s) => !s.bot && s.away === null).map((s) => s.team))) this.talkOf(m, t).tick(); }

  // --- Coming and going --------------------------------------------------------------------

  joined(p: ServerPlayer): void {
    this.people.add(p.id);
    if (!this.outfits.has(p.id)) this.outfits.set(p.id, p.outfit);
    const m = this.matchOf(p.id), s = m?.seat(p.id);
    if (m && s) { this.home(p); m.back(s, p); } else this.home(p);
    this.dirty = true;
  }
  left(p: ServerPlayer): void {
    this.people.delete(p.id);
    this.watching.delete(p.id);
    const m = this.matchOf(p.id), s = m?.seat(p.id);
    if (m && s) if (m.phase === 'waiting') { s.quit = true; if (!m.people) this.drop(m); else if (m.hostId === p.id) m.hostId = m.inIt.find((o) => !o.bot)!.id; } else m.lost(s, p);
    this.dirty = true;
  }

  /** In the lobby, with empty hands. */
  home(p: ServerPlayer): void {
    this.watching.delete(p.id);
    const at = drawn(PLANS[0]).marks.spawn, a = at[Math.floor(Math.random() * at.length)];
    if (p.gameMode !== 'survival') this.server.setGameMode(p, 'survival');
    p.inventory.load({ slots: [], selected: 0, cursor: null });
    for (let i = 0; i < 4; i++) p.inventory.armor[i] = null;
    p.inventory.offhand = null;
    p.send({ t: 'hold', on: false });
    this.server.playerSync.unmirror(p);
    this.server.renew(p, a.x, a.y, a.z, a.yaw ?? 0);
    this.dirty = true;
  }

  // --- What players ask for ----------------------------------------------------------------

  /** Why not, or nothing when it is done. */
  ask(id: string, a: Ask): string | null {
    const p = this.server.players.get(id);
    if (!p) return 'You are not here.';
    this.dirty = true;
    switch (a.do) {
      case 'play': return this.play(p, a.choice);
      case 'join': {
        const m = this.matches.find((o) => o.key === a.key && !o.closing);
        return m ? this.enter(p, m) : 'That match is over.';
      }
      case 'begin': {
        const m = this.matchOf(id);
        if (!m || m.phase !== 'waiting') return 'There is nothing to begin.';
        if (m.hostId !== id) return 'Only whoever opened the match can begin early.';
        return this.begin(m);
      }
      case 'leave': {
        const m = this.matchOf(id), s = m?.seat(id);
        if (m && s) { if (m.phase === 'waiting') { s.quit = true; if (m.hostId === id) m.hostId = m.inIt.find((o) => !o.bot)?.id ?? ''; if (!m.people) this.drop(m); } else m.quit(s); return null; }
        this.home(p);
        return null;
      }
      case 'watch': {
        const m = this.matches.find((o) => o.key === a.key && !o.closing);
        if (!m || m.phase === 'waiting' || m.phase === 'ready') return 'There is nothing to watch yet.';
        if (this.matchOf(id)) return 'You are in a match yourself.';
        if (m.choice.closed && !m.inIt.some((s) => this.host.party(id).includes(s.id))) return 'That match is private.';
        this.watching.set(id, m.key);
        const [w] = m.marks('watch');
        p.y = m.plan.kill - 1;
        m.lookOn(p);
        if (w) this.server.teleport(p, w.x, w.y, w.z, w.yaw);
        return null;
      }
      case 'next': return this.follow(p, a.back === true);
      case 'kit': {
        const k = BOX_KITS.find((x) => x === a.kit), at = this.seatOf(id);
        return !k ? 'There is no such kit.' : at ? at[0].chooseKit(at[1], k) : 'Kits are chosen before the round.';
      }
      case 'hunt': { const at = this.seatOf(id); return at ? at[0].volunteer(at[1]) : 'The hunter is chosen before the round.'; }
      case 'team': {
        const t = TEAM_IDS.find((x) => x === a.team);
        if (t) this.wishes.set(id, t); else this.wishes.delete(id);
        return null;
      }
      default: return 'That cannot be done here.';
    }
  }

  private play(p: ServerPlayer, raw: MatchChoice): string | null {
    const c = cleanChoice(raw);
    if (!c) return 'There is no such game.';
    if (!playable(c.game)) return 'That game is still being built.';
    const now = this.matchOf(p.id);
    if (now && now.phase !== 'waiting') return 'You are in a match already.';
    // Somebody waiting for the same game with the same sides: go in with them.
    const open = c.closed ? undefined : this.matches.find((m) => m !== now && m.phase === 'waiting' && !m.choice.closed && m.choice.game === c.game && m.choice.mode === c.mode && m.room > 0 && (c.map === 'random' || m.choice.map === c.map));
    if (open) return this.enter(p, open);
    if (this.matches.length - (now?.people === 1 ? 1 : 0) >= this.host.matches) return 'This server has no room for another match right now. Join one of those that are open, or watch.';
    let slot = 1;
    while (this.slots.has(slot)) slot++;
    if (slot > MAX_SLOTS) return 'There is no room for another match right now.';
    if (now) this.ask(p.id, { do: 'leave' });
    const m = newMatch(this.matchHost(), `${Date.now().toString(36)}${(this.n++).toString(36)}${Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0')}`, slot, c);
    this.matches.push(m);
    this.slots.set(slot, m);
    this.opened.set(m.key, this.server.tickCount);
    m.hostId = p.id;
    this.enter(p, m);
    // Those of the party who are standing about come along.
    for (const id of this.host.party(p.id)) { const o = this.server.players.get(id); if (o && o !== p && !this.matchOf(id) && m.room > 0) { this.enter(o, m); this.host.say(id, `${p.name} took you along to ${m.info.name}.`); } }
    return null;
  }

  private enter(p: ServerPlayer, m: MccMatch): string | null {
    const now = this.matchOf(p.id);
    if (now === m) return null;
    if (m.phase !== 'waiting') return 'That match has begun. You can watch it.';
    if (now && now.phase !== 'waiting') return 'You are in a match already.';
    if (m.choice.closed && m.people && !m.inIt.some((s) => this.host.party(p.id).includes(s.id))) return 'That match is private.';
    if (m.room <= 0) return 'That match is full.';
    if (now) this.ask(p.id, { do: 'leave' });
    if (this.watching.has(p.id)) this.home(p);
    m.add(p.id, p.name, false);
    const pad = drawn(PLANS[0]).marks.wait?.find((w) => w.tag === m.info.id);
    if (pad) this.server.teleport(p, pad.x + Math.random() * 2 - 1, pad.y, pad.z + Math.random() * 2 - 1, pad.yaw);
    return null;
  }

  private begin(m: MccMatch): string | null {
    const free = this.host.bots - this.bots.size, seats = m.mode.teams * m.mode.size, want = m.choice.bots ? Math.min(m.room, free) : 0;
    if (m.people + want < m.least) return m.choice.bots ? 'All bots are busy in other matches. Wait for more players.' : `At least ${m.least} players are needed.`;
    // Sides of the same size where that can be had: with few bots to spare, fewer on each.
    let add = want;
    if (m.sided && m.people + add < seats) add -= (m.people + add) % m.mode.teams;
    const names = BOT_NAMES.filter((n) => ![...this.bots.values()].some((b) => b.seat.name === `[BOT] ${n}`));
    const made: Seat[] = [];
    for (let i = 0; i < add; i++) { const n = names.splice(Math.floor(Math.random() * names.length), 1)[0] ?? `No. ${++this.n}`; made.push(m.add(`mcc-bot-${++this.n}`, `[BOT] ${n}`, true)); }
    m.share([...new Set(m.inIt.filter((s) => !s.bot).map((s) => this.host.party(s.id).join()))].map((g) => g.split(',')), this.wishes);
    if (m.sided && new Set(m.inIt.map((s) => s.team)).size < 2) { for (const s of made) m.seats.splice(m.seats.indexOf(s), 1); return 'Both sides need somebody.'; }
    for (const s of m.inIt) {
      const p = this.server.players.get(s.id);
      if (s.bot) this.wake(m, s); else if (p) this.clothe(p, s.team);
    }
    m.ready();
    return null;
  }
  private clothe(p: ServerPlayer, team: TeamId): void {
    const shirt = BOT_SHIRTS[team] ?? (SHIRTS.includes(team as Shirt) ? team as Shirt : 'white'), was = this.outfits.get(p.id);
    // (Those with a skin of their own keep it: the colour is on their armor and name.)
    if (!was?.own) p.outfit = { shirt, hair: was?.hair ?? 'brown', skin: was?.skin ?? 'tan' };
  }

  private wake(m: MccMatch, s: Seat): void {
    const brain = m.brain(s), [w] = m.marks('watch');
    const client = new BotClient(this.server, s.id, s.name, brain, { x: w?.x ?? m.ox, y: w?.y ?? 100, z: w?.z ?? m.oz }, false);
    client.bars = (id) => { const p = this.server.players.get(id), t = m.seat(id); return p && t?.up ? p.stats.health + p.stats.absorption : 0; };
    client.passes = m.ghosts;
    this.clothe(client.player, s.team);
    this.bots.set(s.id, { client, seat: s, match: m, brain, nth: this.turn + this.bots.size });
  }
  /** Who is with a bot, and who else of its side is one. */
  private sides(m: MccMatch): void {
    const mine = [...this.bots.values()].filter((b) => b.match === m);
    for (const b of mine) {
      const same = m.inIt.filter((s) => s.team === b.seat.team && s !== b.seat && m.sided);
      b.client.mates = new Set([...same.map((s) => s.id), ...this.outsiders(m)]);
      b.client.partners = mine.filter((o) => o !== b && same.includes(o.seat)).map((o) => o.client);
    }
  }
  private outsiders(m: MccMatch): string[] { return [...this.server.players.keys()].filter((id) => !m.seat(id)?.up); }

  /** Another one to look at. */
  private follow(p: ServerPlayer, back: boolean): string | null {
    const m = this.matchOf(p.id) ?? this.matches.find((o) => o.key === this.watching.get(p.id) && !o.closing);
    if (!m || p.gameMode !== 'spectator') return 'You are not watching a match.';
    const up = m.inIt.filter((s) => s.up && m.body(s));
    if (!up.length) return null;
    const i = this.looked.get(p.id) ?? -1, k = ((i + (back ? -1 : 1)) % up.length + up.length) % up.length, o = m.body(up[k])!;
    this.looked.set(p.id, k);
    this.server.teleport(p, o.x + Math.sin(o.yaw) * 4, o.y + 2.6, o.z + Math.cos(o.yaw) * 4, o.yaw, -0.35);
    return null;
  }
  private looked = new Map<string, number>();

  // --- Once a tick, after the server ----------------------------------------------------------

  private matchHost(): MatchHost {
    const { chunks } = this.host;
    return { server: this.server, hold: (n, x, z, r) => chunks.hold(`mcc:${n}`, x, z, r), letGo: (n) => chunks.letGo(`mcc:${n}`), loaded: (x, z, r) => chunks.around(x, z, r), changed: () => { this.dirty = true; }, outcome: (id, o) => this.host.outcome(id, o), home: (p) => { this.undress(p); this.home(p); },
      talk: (to, by, text, asks) => this.host.talk(to, { from: by.name.replace(/^\[BOT\] /, ''), team: by.team, text, ...(asks ? { asks: true as const } : {}) }) };
  }
  private undress(p: ServerPlayer): void { if (this.outfits.has(p.id)) p.outfit = this.outfits.get(p.id); }

  tick(): void {
    const now = this.server.tickCount;
    for (const m of [...this.matches]) {
      if (m.closing) {
        for (const b of [...this.bots.values()]) if (b.match === m) { b.client.leave(); this.bots.delete(b.seat.id); }
        for (const [id, key] of [...this.watching]) if (key === m.key) { const p = this.server.players.get(id); if (p) this.home(p); else this.watching.delete(id); }
        m.cleanUp();
        if (m.gone) this.drop(m);
        continue;
      }
      if (m.phase === 'waiting') {
        const full = m.room <= 0, since = now - (this.opened.get(m.key) ?? now), wait = full ? Math.min(60, this.host.wait) : this.host.wait;
        if ((full || m.choice.bots) && since >= wait && this.begin(m) !== null) this.opened.set(m.key, now); // (no bots to be had: later)
        m.timer = m.choice.bots || full ? Math.max(0, wait - since) : 0;
        continue;
      }
      m.step();
      if (m.phase !== 'ready') this.chatter(m);
      // Whoever only watches comes along to the podium.
      if (m.podium) for (const [id, key] of this.watching) { const p = key === m.key ? this.server.players.get(id) : undefined, v = m.podium.view; if (p && p.y < v.y - 40) this.server.teleport(p, v.x, v.y, v.z, 0, -0.12); }
      if (m.phase === 'count' || (m.phase === 'play' && now % 10 === 0)) this.sides(m);
    }
    this.keepIn();
    // Whoever acts first within a tick has a slight edge: take turns.
    const all = [...this.bots.values()], rest = this.pace();
    const near = rest ? [...this.people].flatMap((id) => { const p = this.server.players.get(id); return p ? [p] : []; }) : [];
    for (let i = 0; i < all.length; i++) {
      const b = all[(i + this.turn) % all.length];
      if (rest && b.match.phase === 'play' && b.match.inIt.length > CROWD && (b.nth + now) % (rest + 1) !== 0) { const q = b.client.player; if (!near.some((p) => Math.abs(p.x - q.x) < NEAR && Math.abs(p.z - q.z) < NEAR)) continue; }
      if (b.seat.up && !b.match.closing && (b.match.phase === 'play' || b.match.phase === 'count')) b.client.tick(); else if (b.match.phase === 'over' || b.match.phase === 'done') b.client.interaction.reset();
    }
    this.turn++;
    if (this.dirty || ++this.since >= TELL_TICKS) { this.dirty = false; this.since = 0; this.tellAll(); }
  }

  /**
   * How many ticks in a row bots far from everybody sit out: none, as long as
   * the computer keeps up. On a small server (or a slow phone) with a great
   * match, what nobody is near to see goes slower, rather than the whole game.
   */
  private rest = 0;
  private paced = { at: 0, n: 0, good: 0 };
  private pace(): number {
    const p = this.paced;
    if (++p.n < PACE_TICKS) return this.rest;
    const now = performance.now(), took = (now - p.at) / (PACE_TICKS * 50);
    p.n = 0; p.at = now;
    if (took > 1.06 && took < 8) { this.rest = Math.min(REST, this.rest + 1); p.good = 0; }
    else if (this.rest && took <= 1.03 && ++p.good >= 8) { this.rest--; p.good = 0; }
    return this.rest;
  }
  /** (For measuring.) */
  get resting(): number { return this.rest; }

  /** In the lobby nobody falls out of the world, and whoever watches stays with what they watch. */
  private keepIn(): void {
    for (const id of this.people) {
      const p = this.server.players.get(id);
      if (!p || this.seatOf(id)?.[1].up) continue;
      const m = this.seatOf(id)?.[0] ?? this.matches.find((o) => o.key === this.watching.get(id));
      if (!m) { if (p.y < PLANS[0].kill || slotOf(p.z) !== 0 || plotOf(p.x) !== 0) this.home(p); else { p.stats.food = 20; p.stats.health = p.stats.maxHealth; } continue; }
      const r = m.plan.chunks * 16 + 24, [w] = m.marks('watch');
      if (Math.abs(p.x - m.ox) > r || Math.abs(p.z - m.oz) > r || p.y < m.plan.kill - 30 || p.y > 280) this.server.teleport(p, w?.x ?? m.ox, w?.y ?? 120, w?.z ?? m.oz);
    }
  }

  private drop(m: MccMatch): void {
    this.host.chunks.letGo(`mcc:${m.key}`);
    this.matches.splice(this.matches.indexOf(m), 1);
    this.slots.delete(m.slot);
    this.opened.delete(m.key);
    for (const k of [...this.talks.keys()]) if (k.startsWith(`${m.key}/`)) this.talks.delete(k);
    this.dirty = true;
  }

  // --- What everybody sees -----------------------------------------------------------------------

  view(id: string): MccView {
    const own = this.matchOf(id), m = own ?? this.matches.find((o) => o.key === this.watching.get(id) && !o.closing), begun = !!m && m.phase !== 'waiting' && m.phase !== 'ready';
    const card = (o: MccMatch): MatchCard => ({ key: o.key, game: o.info.id, map: o.phase === 'waiting' ? o.choice.map : o.map, mode: o.mode.id, phase: o.phase, people: o.people, bots: o.inIt.length - o.people, seats: o.mode.teams * o.mode.size, ...(o.choice.closed ? { closed: true as const } : {}), round: o.round, rounds: o.rounds });
    let lobby = 0;
    for (const p of this.people) if (!this.seatOf(p) && !this.watching.has(p)) lobby++;
    return { tick: this.server.tickCount, at: begun ? (own ? 'match' : 'watching') : 'lobby', here: this.people.size, inLobby: lobby, matches: this.matches.filter((o) => !o.closing).map(card), ...(m ? { match: m.view(id) } : {}) };
  }
  private tellAll(): void { for (const id of this.people) if (this.server.players.has(id)) this.host.view(id, this.view(id)); }

  /** For the tests and the measurements. */
  get botCount(): number { return this.bots.size; }
  botsOf(m: MccMatch): BotClient[] { return [...this.bots.values()].filter((b) => b.match === m).map((b) => b.client); }
}

export { GAMES, TEAMS, DONE_TICKS, dress };
