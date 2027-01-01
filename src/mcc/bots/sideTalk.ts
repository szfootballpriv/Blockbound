import { any } from '../../buddies/talk';
import type { BotClient, Player, Rival } from '../../bot/BotClient';
import { getItem } from '../../inventory/items';
import { canSeeBox } from '../../server/pvp';
import type { ServerPlayer } from '../../server/GameServer';
import { BOX_KIT_NAMES, TEAMS, type BoxKit, type TeamId } from '../games';
import { BattleBox } from '../games/battleBox';
import { HoleWall } from '../games/holeWall';
import { LastUp } from '../games/lastUp';
import { ParkourTag } from '../games/parkourTag';
import { SurvivalGames } from '../games/survivalGames';
import type { MccMatch, Seat, Standing } from '../match';
import { cellOf } from '../walls';
import { armorOf, bare, bladeOf, spare } from './spare';
import { hearTeam, type Foe, type TeamOrder, type Want } from './teamTalk';

/** One of the side's bots. */
export interface Speaker { seat: Seat; client: BotClient; brain: Player & { doing?(): string } }
/** Something a bot asks of somebody of its side. */
interface Wish {
  kind: string; by: Speaker; to: Seat; until: number;
  /** They did it. */
  met?: () => boolean;
  yes?: () => string; no?: () => string;
  thanks?: readonly string[];
}
type Body = ServerPlayer;
const S = 20;
/** So long an order holds unless something else is said. */
const HOLDS: Record<Standing['do'], number> = { follow: 90 * S, stay: 60 * S, help: 25 * S, attack: 30 * S, back: 12 * S, middle: 40 * S, loot: 60 * S, crate: 70 * S, table: 50 * S, wool: 20 * S, left: 12 * S, right: 12 * S, heal: 10 * S, give: 30 * S, split: 40 * S };

export const YES: Record<Standing['do'], readonly string[]> = {
  follow: ['Right behind you.', 'Okay, I am with you.', 'Coming with you.', 'Lead the way.'],
  stay: ['Okay, I stay here.', 'Holding here.', 'I wait here.'],
  help: ['On my way!', 'Hold on, I am coming!', 'I have got your back.', 'Coming, stay near me.'],
  attack: ['On it!', 'Going in!', 'Okay, let us get them.', 'Attacking!'],
  back: ['Falling back.', 'Okay, getting out.', 'Back, got it.'],
  middle: ['Going to the middle.', 'Okay, to the middle.'],
  loot: ['Okay, looking for better things.', 'I will gear up first.', 'Searching the chests.'],
  crate: ['Going for the crate!', 'Okay, to the crate.', 'The crate is ours.'],
  table: ['Good idea, I go and enchant.', 'Off to the enchanting table.'],
  wool: ['Filling the wool!', 'On the wool, cover me.', 'Okay, I do the wool.'],
  left: ['Going left.', 'Left, okay.'], right: ['Going right.', 'Right, okay.'],
  heal: ['Hold still, I heal you.', 'Healing you!'],
  give: ['Coming, I bring it to you.', 'I have some. Wait there.'],
  split: ['Okay, another way.', 'Splitting up.'],
};
const FREE = ['Okay, I do my own thing.', 'Alright, back to what I was doing.', 'Okay.'];
export const LOST = ['I did not get that. Try "follow me", "help", "attack red" or "stay here".', 'Sorry, what do you mean? You can say "what can you do?"', 'I did not understand. Say it in a few words, like "push" or "get back".'];
const OUT = ['I am out this round, sorry.', 'I am out. It is up to you!', 'Cannot, I am out.'];
export const SOCIAL: Record<Extract<TeamOrder, { do: 'social' }>['kind'], readonly string[]> = {
  hello: ['Hi!', 'Hey! Ready?', 'Hello!', 'Hey, let us win this.'], bye: ['Bye!', 'See you!'], thanks: ['Any time.', 'No problem.', 'Of course.'], praise: ['Thanks!', 'You too!', 'We are a good team.'], insult: ['I will do better.', 'Ouch. Okay, watch this.', 'Hey, we are on the same team!'],
  sorry: ['No worries.', 'It happens.', 'All good.'], joke: ['Why did the creeper cross the road? To get to the other ssssside.', 'I would tell you a skeleton joke, but you would not find it humerus.', 'What do you call a chicken in Battle Box? Out.'], laugh: ['Haha.', 'Ha!'], gg: ['GG!', 'Good game!'], love: ['Aw. Best team.', 'You are the best.'],
};
const short = (s: { name: string }): string => s.name.replace(/^\[BOT\] |#\d+$/g, '');
const Big = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const near = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, (a.y - b.y) * 0.7, a.z - b.z);

/** Ticks: between any two lines of a side; before something nobody asked about; and for so long it is the same one who speaks. */
const GAP = 30, REMARK = 60, VOICE = 240;

/**
 * What is said between the people of a side and its bots. The bots do what
 * they are asked, as far as it can be done in this game, answer questions
 * from what they know themselves, and now and then ask somebody for
 * something: to come along, to get back, to fill the wool.
 *
 * One of them speaks for all: whoever spoke last if that is a moment ago,
 * else the one who is nearest; and never one line right upon another.
 */
export class SideTalk {
  private queue: { at: number; by: Seat; text: string; asks: boolean; wish?: Wish }[] = [];
  private wish: Wish | null = null;
  private next = 0;
  private last = new Map<string, number>();
  private quiet = false;
  private round = -1;
  /** For the tests: everything asked of people so far. */
  readonly asked: string[] = [];
  constructor(readonly m: MccMatch, readonly team: TeamId, private bots: () => Speaker[]) {}

  private get people(): Seat[] { return this.m.inIt.filter((s) => s.team === this.team && !s.bot && s.away === null); }
  private body(s: Seat): Body | undefined { return this.m.body(s); }
  /** How one calls somebody: not at all where there is only one it could be. */
  private call(s: Seat): string { return this.people.length > 1 ? `${short(s)}, ` : ''; }
  private nearest(l: readonly Speaker[], to: Seat): Speaker { const p = this.body(to), d = (b: Speaker) => { const q = this.body(b.seat); return p && q ? near(p, q) + (b.seat.up ? 0 : 500) : 900; }; const v = this.m.spoke.get(this.team), same = v && this.m.tick - v.at < VOICE ? l.find((b) => b.seat === v.by && b.seat.up) : undefined; return same ?? [...l].sort((a, b) => d(a) - d(b))[0]; }

  /** Said after a moment, as somebody who types would. */
  private say(by: Speaker, text: string, asks = false, wait = 12): void {
    if (!text) return;
    const at = Math.max(this.m.tick + wait + Math.min(18, text.length * 0.3), (this.queue.at(-1)?.at ?? -99) + GAP);
    this.queue.push({ at, by: by.seat, text: Big(text), asks });
  }
  /** Something nobody asked about: only when nobody is talking just now. */
  private remark(by: Speaker, text: string): void { if (!this.queue.length && this.m.tick - (this.m.spoke.get(this.team)?.at ?? -99) > REMARK) this.say(by, text, false, 4); }
  /** Not to be asked any more, and if it has not been said yet, not said either. */
  private drop(): void { const w = this.wish; this.wish = null; if (w) this.queue = this.queue.filter((q) => q.wish !== w); }

  // --- Listening ---------------------------------------------------------------------------

  heard(from: Seat, text: string): void {
    const m = this.m, bots = this.bots();
    if (!bots.length) return;
    const own = (o: Seat) => o.team === this.team, all = hearTeam(text, { mates: m.inIt.filter(own), foes: m.inIt.filter((o) => !own(o)), teams: [...new Set(m.inIt.map((o) => o.team))].filter((t) => t !== this.team) });
    for (const said of all) {
      const named = said.to ? bots.filter((b) => said.to!.includes(b.seat.id)) : null;
      // (Said to another person: none of a bot's business.)
      if (named && !named.length) continue;
      const w = this.wish, [first] = said.orders;
      if (w && w.to === from && (first?.do === 'yes' || first?.do === 'no') && (!named || named.includes(w.by))) {
        this.wish = null;
        const word = (first.do === 'yes' ? w.yes : w.no)?.() ?? (first.do === 'yes' ? any(['Good!', 'Nice.', 'Great.']) : any(['Okay, never mind.', 'Alright.']));
        if (word) this.say(w.by, word);
        continue;
      }
      if (said.lost) { if (named || this.people.length === 1) this.say(this.nearest(named ?? bots, from), any(LOST)); continue; }
      // Somebody who gives orders does not want to be given any for a while.
      if (said.orders.some((o) => !['social', 'ask', 'yes', 'no'].includes(o.do))) { this.drop(); this.next = Math.max(this.next, m.tick + 9 * S); }
      let first_ = true;
      for (const o of said.orders) { this.told(from, o, named, first_); first_ = false; }
    }
  }

  private told(from: Seat, o: TeamOrder, named: Speaker[] | null, aloud: boolean): void {
    const m = this.m, to = named ?? this.bots(), by = this.nearest(to, from);
    switch (o.do) {
      case 'yes': case 'no': return;
      case 'quiet': this.quiet = true; this.wish = null; this.say(by, 'Okay, I only talk when you ask.'); return;
      case 'loud': this.quiet = false; this.say(by, 'Okay!'); return;
      case 'social': this.say(by, any(SOCIAL[o.kind])); return;
      case 'ask': this.answer(from, o.about, to, by); return;
      case 'kit': this.kit(from, o.kit, to, by); return;
      case 'hunter': this.hunter(from, o.you, named, by); return;
      default: break;
    }
    if (m.phase !== 'play' && m.phase !== 'count') { this.say(by, m.phase === 'over' || m.phase === 'done' ? 'This one is over.' : 'In a moment, it has not begun yet.'); return; }
    const can = to.filter((b) => b.seat.up && this.body(b.seat));
    if (!can.length) { this.say(by, any(OUT)); return; }
    const last = m instanceof LastUp, sg = m instanceof SurvivalGames, box = m instanceof BattleBox, tag = m instanceof ParkourTag, wall = m instanceof HoleWall, race = !last && !box && !tag && !wall, me = this.body(from);
    const order = (l: readonly Speaker[], what: Standing['do'], more: Partial<Standing> | ((b: Speaker) => Partial<Standing>) = {}, words = YES[what]) => {
      if (!l.length) return;
      for (const b of l) m.standing.set(b.seat, { do: what, with: from.id, until: m.tick + HOLDS[what], round: m.phase === 'count' ? m.round : m.round, ...(typeof more === 'function' ? more(b) : more) });
      if (aloud) this.say(this.nearest(l, from), any(words));
    };
    const no = (text: string) => this.say(this.nearest(can, from), text);
    const here = (b: Speaker) => { const p = this.body(b.seat)!; return { x: p.x, y: p.y, z: p.z }; };
    const mate = (o.do === 'help' || o.do === 'heal' || o.do === 'follow' || o.do === 'give' ? o.mate : undefined) ?? from.id, about = m.seat(mate), them = about && this.body(about);

    if (o.do === 'free' || (o.do === 'split' && !tag)) { for (const b of can) m.standing.delete(b.seat); if (aloud) no(any(o.do === 'split' ? YES.split : FREE)); return; }
    if (race) {
      // Everybody runs for themselves there; waiting for somebody is what one can do for them.
      if (o.do === 'stay' || o.do === 'follow' || o.do === 'come' || o.do === 'help') order(can, 'stay', (b) => ({ at: here(b), until: m.tick + 15 * S }), ['Okay, I wait for you.', 'I wait here, come on!', 'Waiting for you.']);
      else { for (const b of can) m.standing.delete(b.seat); no(o.do === 'back' ? 'Back? The finish is that way!' : any(['Running as fast as I can!', 'Go go go!', 'On it!'])); }
      return;
    }
    if (wall) {
      // Nobody can do more there than be somewhere: near somebody, in the middle, or where they are.
      if (o.do === 'middle') order(can, 'middle');
      else if (o.do === 'stay') order(can, 'stay', (b) => ({ at: here(b) }), ['Okay, I stay on this side.', 'I keep to this place, as far as the walls let me.']);
      else if (o.do === 'follow' || o.do === 'come' || o.do === 'help' || o.do === 'heal') {
        const l = can.filter((b) => b.seat !== about);
        if (!about?.up || !them) no(mate === from.id ? 'You fell. I hold out for both of us!' : `${short(about ?? from)} fell.`);
        else if (l.length) order(l, 'follow', { with: mate }, ['Coming to you.', 'Okay, I keep near you.', 'Right beside you.']);
      } else if (o.do === 'left' || o.do === 'right') no('I go where the hole is!');
      else no(any(['There is nobody to fight here. Watch the walls!', 'Only the walls matter here. Look for the hole!']));
      return;
    }
    switch (o.do) {
      case 'follow': case 'come': case 'help': {
        if (!about?.up || !them) { no(mate === from.id ? 'You are out. I do what I can for us.' : `${short(about ?? from)} is out.`); return; }
        const with_ = tag ? can.filter((b) => m.arenaOf(b.seat) === m.arenaOf(about)) : can, l = with_.filter((b) => b.seat !== about);
        if (!l.length) { no('I am in the other arena.'); return; }
        order(l, o.do === 'help' ? 'help' : 'follow', { with: mate, ...(o.do === 'come' ? { until: m.tick + 25 * S } : {}) }, o.do === 'come' ? ['Coming!', 'On my way.', 'I am coming to you.'] : undefined);
        return;
      }
      case 'stay': order(can, 'stay', (b) => ({ at: here(b) })); return;
      case 'heal': {
        const l = can.filter((b) => healer(b.client) && b.seat !== about);
        if (l.length && them && about.up) order([this.nearest(l, about)], 'heal', { with: mate });
        else { const g = can.find((b) => spare(b.client.inventory, 'apple')); if (g && last && them) order([g], 'give', { what: 'apple', with: mate }); else { no(any(['I have nothing to heal with. Get behind me!', 'No potions left, sorry. Get behind me!'])); if (them && about.up) order(can, 'help', { with: mate }, ['']); } }
        return;
      }
      case 'attack': {
        const f = o.foe, left = m.inIt.filter((s) => s.up && s.team !== this.team && (!f || (f.id ? s.id === f.id : s.team === f.team)));
        if (f && !left.length) { no(f.id ? `${short(m.seat(f.id) ?? { name: 'They' })} is out already.` : `${TEAMS[f.team!].name} is out already.`); return; }
        if (tag) { const h = can.filter((b) => m.isHunter(b.seat)); if (!h.length) no(any(['Only the hunter can tag anybody. I keep running.', 'I am a runner this round. I stay alive for us.'])); else order(h, 'attack', { foe: f }); return; }
        if (sg && m.calm) { order(can, 'attack', { foe: f, until: m.tick + 50 * S }, ['Nobody can be hurt yet, but I go after them.', 'As soon as the grace period is over!']); return; }
        order(can, 'attack', { foe: f }, f ? [`Going for ${f.id ? short(m.seat(f.id)!) : TEAMS[f.team!].name}!`, ...YES.attack] : undefined);
        return;
      }
      case 'back': if (tag) { no('I keep away from them, you too!'); return; } order(can, 'back'); return;
      case 'middle': if (tag) { no('The middle is where one gets caught. But okay, near it.'); return; } order(can, 'middle'); return;
      case 'split': order(can.filter((b) => !(m as ParkourTag).isHunter(b.seat)).concat([]), 'split'); return;
      case 'wool': if (box) order(named ? can : [this.nearest(can, from), ...can.filter((b) => b !== this.nearest(can, from)).slice(0, 1)], 'wool'); else no('There is no wool to fill in this game.'); return;
      case 'left': case 'right': {
        if (box) { order(can, o.do); return; }
        if (!last || !me) { no('I go where the hunter is not!'); return; }
        const k = o.do === 'left' ? -1 : 1, at = { x: me.x + Math.cos(me.yaw) * 15 * k, y: me.y, z: me.z - Math.sin(me.yaw) * 15 * k };
        order(can, 'stay', { at, until: m.tick + 30 * S }, YES[o.do]);
        return;
      }
      case 'loot': if (last) order(can, 'loot'); else no('There is nothing to find here.'); return;
      case 'crate': {
        if (!sg) { no('There are no crates in this game.'); return; }
        const d = m.drops.filter((q) => q.state !== 'broken');
        if (!d.length) { no(any(['There is no crate right now. The next one comes soon.', 'No crate to go for at the moment.'])); return; }
        order(can, 'crate'); return;
      }
      case 'table': {
        if (!sg) { no('There is no enchanting table here.'); return; }
        const l = can.filter((b) => b.client.inventory.slots.some((s) => bare(s) === 'lapis_lazuli'));
        if (!l.length) { no('I have no lapis for it. I need some first.'); return; }
        order(l, 'table'); return;
      }
      case 'give': this.give(from, mate, o.what, can, order, no); return;
      default: return;
    }
  }

  private give(from: Seat, mate: string, what: Want, can: Speaker[], order: (l: Speaker[], what: 'give', more: Partial<Standing>, words?: readonly string[]) => void, no: (t: string) => void): void {
    const m = this.m;
    if (!(m instanceof LastUp)) { no(m instanceof BattleBox ? 'Everybody keeps their own kit here, sorry.' : 'I have nothing to give here.'); return; }
    const p = this.body(m.seat(mate) ?? from);
    if (!p || !m.seat(mate)?.up) { no('You are out, you will not need it.'); return; }
    const l = can.filter((b) => b.seat.id !== mate && spare(b.client.inventory, what, p.inventory)).sort((a, b) => near(this.body(a.seat)!, p) - near(this.body(b.seat)!, p));
    if (!l.length) { no(any(what === 'weapon' ? ['I only have the one I fight with.', 'No second one, sorry.'] : ['Sorry, I have none to spare.', 'I have none either.', 'Nothing to spare, sorry.'])); return; }
    const g = spare(l[0].client.inventory, what, p.inventory)!;
    order([l[0]], 'give', { what, with: mate }, [`I have ${some(g.name, g.n)}. Coming to you.`, `You can have my ${g.name}. Wait there.`]);
  }

  private kit(from: Seat, kit: BoxKit, to: Speaker[], by: Speaker): void {
    const m = this.m, name = BOX_KIT_NAMES[kit].name;
    if (!(m instanceof BattleBox)) { this.say(by, 'There are no kits in this game.'); return; }
    if (m.phase !== 'count') { this.say(by, 'Next round, then. Kits are chosen before it.'); return; }
    const has = m.inIt.find((s) => s.team === this.team && m.kitOf(s) === kit);
    if (has && !to.some((b) => b.seat === has)) { this.say(by, has === from ? 'You have that one yourself!' : `${short(has)} has it already.`); return; }
    if (has) { this.say(to.find((b) => b.seat === has)!, `I have the ${name} already.`); return; }
    const b = to.find((q) => !m.kitOf(q.seat)) ?? by, why = m.chooseKit(b.seat, kit);
    this.say(b, why ? 'That does not work right now.' : any([`Okay, I take the ${name}.`, `${name} it is.`]));
  }

  private hunter(from: Seat, you: boolean, named: Speaker[] | null, by: Speaker): void {
    const m = this.m;
    if (!(m instanceof ParkourTag)) { this.say(by, 'There is no hunter in this game.'); return; }
    if (!m.choosing) { this.say(by, 'The hunters are chosen before the round. Next time!'); return; }
    const now = m.hunters.get(this.team);
    if (you) {
      const b = named?.[0] ?? this.bots().find((q) => q.seat === m.nextBot(this.team));
      if (now && b && now === b.seat) { this.say(b, 'I am the hunter already.'); return; }
      const why = b ? m.volunteer(b.seat) : 'None of us may hunt again.';
      this.say(b ?? by, why ?? any(['Okay, I hunt!', 'I get them.', 'Good, I am the hunter.']));
    } else if (now === from) this.say(by, any(['Yes, you are the hunter. Good luck!', 'You are already. Get them!']));
    else this.say(by, m.volunteer(from) ?? any(['Good, you hunt. We run.', 'Get them! We stay alive.']));
  }

  // --- Answers --------------------------------------------------------------------------------

  private way(p: Body, q: { x: number; y: number; z: number }): string { return wayTo(p, q); }
  /** Those of the others one of the bots can see, or hears, right now. */
  private sighted(): { r: Rival; s: Seat; by: Speaker }[] {
    const m = this.m, out = new Map<string, { r: Rival; s: Seat; by: Speaker }>();
    for (const b of this.bots()) {
      if (!b.seat.up || !this.body(b.seat)) continue;
      const p = b.client.physics;
      for (const r of b.client.foes()) {
        const s = m.seat(r.playerId), d = Math.hypot(r.x - p.x, r.y - p.y, r.z - p.z);
        if (!s?.up || s.team === this.team || out.has(s.id) || d > 48) continue;
        if (d < 8 || canSeeBox(m.server.world, p.x, b.client.eyeY, p.z, r.x, r.y, r.z, 0.3, 1.8, d > 14)) out.set(s.id, { r, s, by: b });
      }
    }
    return [...out.values()];
  }
  private who(s: Seat): string { return this.m.mode.teams > 2 ? `${short(s)} (${TEAMS[s.team].name})` : short(s); }

  private answer(from: Seat, about: Extract<TeamOrder, { do: 'ask' }>['about'], to: Speaker[], by: Speaker): void {
    const m = this.m, me = this.body(from);
    // (One tells it for all who were asked.)
    const each = (f: (b: Speaker, p: Body) => [own: string, other: string]) => {
      const l = [by, ...to.filter((b) => b !== by)].slice(0, 4), out: string[] = [];
      for (const b of l) { const p = this.body(b.seat), t = b.seat.up && p ? f(b, p) : (['I am out', 'is out'] as const); out.push(b === by ? t[0] : `${short(b.seat)} ${t[1]}`); }
      this.say(by, `${out.join(', ')}.`);
    };
    switch (about) {
      case 'where': if (me) each((_b, p) => { const w = this.way(me, p); return [`I am ${w}`, w]; }); else this.say(by, 'I am here.'); return;
      case 'health': each((_b, p) => { const h = Math.ceil(p.stats.health) / 2; return [`I have ${h} hearts${h <= 3.5 ? ' and need a moment' : ''}`, `${h}`]; }); return;
      case 'have': this.say(by, this.things(by)); return;
      case 'doing': this.say(by, this.doing(by, from)); return;
      case 'who': this.say(by, `I am ${short(by.seat)}, a bot on your team. Tell me what to do.`); return;
      case 'can': this.say(by, this.help()); return;
      case 'left': {
        const up = m.inIt.filter((s) => s.up), us = up.filter((s) => s.team === this.team).length, them = up.length - us, sides = new Set(up.filter((s) => s.team !== this.team).map((s) => s.team)).size;
        this.say(by, m.mode.teams > 2 ? `${us} of us, and ${them} others in ${sides} ${sides === 1 ? 'team' : 'teams'}.` : `${us} of us and ${them} of them.`); return;
      }
      case 'foes': {
        if (m instanceof HoleWall) {
          const p = me && from.up ? me : this.body(by.seat), c = p && m.coming(p);
          this.say(by, !c ? 'No wall is coming at you right now.' : !c.at ? 'I see no hole in that one. Maybe it stops!' : c.at.off < 0.6 ? `The hole is right where you are.${c.at.jump ? ' Jump!' : ''}` : `The hole is ${wayTo({ x: p!.x, y: 0, z: p!.z, yaw: p!.yaw }, { x: c.at.x, y: 0, z: c.at.z }).replace('right next to you', 'just beside you')}${c.at.jump ? ', and you have to jump' : ''}.`);
          return;
        }
        const seen = this.sighted(), p = me ?? this.body(by.seat);
        if (!seen.length || !p) { this.say(by, any(['I cannot see anybody right now.', 'Nobody in sight.', 'No idea, I see nobody.'])); return; }
        seen.sort((a, b) => near(a.r, p) - near(b.r, p));
        this.say(seen[0].by, `${seen.slice(0, 2).map((s) => `${this.who(s.s)} is ${this.way(p, s.r)}`).join(', and ')}${seen.length > 2 ? `. I see ${seen.length} of them` : ''}.`); return;
      }
      case 'plan': if (!this.ask(from, true)) this.say(by, this.plan()); return;
    }
  }
  private things(b: Speaker): string {
    if (this.m instanceof BattleBox) { const k = this.m.kitOf(b.seat); return k ? `I have the ${BOX_KIT_NAMES[k].name}.` : 'I have not chosen a kit yet.'; }
    if (!(this.m instanceof LastUp)) return 'Just my legs.';
    const i = b.client.inventory, name = (s: { item: string } | null | undefined) => (s ? getItem(s.item)?.displayName.toLowerCase() : undefined), blade = [...i.slots].sort((x, y) => bladeOf(y) - bladeOf(x))[0], worn = (i.armor ?? []).filter((a) => armorOf(a) > 2.5).map(name), n = (re: RegExp) => i.slots.reduce((k, s) => k + (s && re.test(bare(s)) ? s.count : 0), 0);
    const l = [...(bladeOf(blade) ? [name(blade)] : []), ...worn, ...(n(/arrow$/) ? [`${n(/arrow$/)} arrows`] : []), ...(n(/golden_apple$/) ? [some('golden apple', n(/golden_apple$/))] : []), ...(n(/^(cooked_|bread|golden_carrot|baked)/) ? [`${n(/^(cooked_|bread|golden_carrot|baked)/)} food`] : [])];
    return l.length ? `${Big(l.join(', '))}.` : 'Nothing worth speaking of yet.';
  }
  private doing(b: Speaker, from: Seat): string {
    const o = this.m.orderOf(b.seat), them = o ? (o.with === from.id ? 'you' : short(this.m.seat(o.with) ?? { name: 'somebody' })) : '';
    if (!b.seat.up) return 'I am out. I am watching you.';
    if (o) return ({ follow: `I am following ${them}.`, stay: 'I am holding this place.', help: `I am helping ${them}.`, attack: 'I am going for them.', back: 'I am keeping away from them.', middle: 'I am on my way to the middle.', loot: 'I am looking for better things.', crate: 'I am after the crate.', table: 'I am going to enchant.', wool: 'I am filling the wool.', left: 'I am going left.', right: 'I am going right.', heal: `I am healing ${them}.`, give: `I am bringing ${them} something.`, split: 'I am taking another way than you.' } as const)[o.do];
    return b.brain.doing?.() ?? 'Trying to win this.';
  }
  private help(): string {
    const m = this.m;
    return m instanceof HoleWall ? 'Say: come to me, go to the middle, stay there, where is the hole, how many are left?' : m instanceof BattleBox ? 'Say: push, back, follow me, help, fill the wool, go left, take healer, where are they?' : m instanceof ParkourTag ? 'Say: I hunt, you hunt, split up, follow me, stay, where is the hunter?'
      : m instanceof SurvivalGames ? 'Say: follow me, help, attack red, stay here, go to the crate, gear up, enchant, give me food, where are they?' : m instanceof LastUp ? 'Say: follow me, help, attack red, stay here, get back, gear up, give me blocks, where are they?' : 'Say: wait for me, or go on. I am running, too!';
  }
  private plan(): string {
    const m = this.m;
    if (m instanceof BattleBox) return m.phase === 'count' ? 'First from behind cover, then we push together.' : 'Stay near us. When we push, come along.';
    if (m instanceof HoleWall) return 'Stay near the middle, and look for the hole as soon as a wall comes up.';
    if (m instanceof ParkourTag) return 'Keep moving, never into a corner, and not all the same way.';
    if (m instanceof LastUp) return m.played < 100 * S ? 'Search the chests near us first, then we go for the others together.' : 'Stay together and inside the border. We take on those who are alone.';
    return 'Just run. And do not look down.';
  }

  // --- Asking for something ----------------------------------------------------------------------

  tick(): void {
    const m = this.m, now = m.tick;
    if (this.round !== m.round) { this.round = m.round; this.drop(); this.next = now + 1.5 * S; }
    if (this.queue.length && this.queue[0].at <= now && now - (m.spoke.get(this.team)?.at ?? -99) >= GAP) { const q = this.queue.shift()!; m.toSide(this.team, q.by, q.text, q.asks); }
    if (now % 10) return;
    for (const b of this.bots()) {
      const o = m.standing.get(b.seat);
      if (!o?.done) continue;
      m.standing.delete(b.seat);
      if (o.do === 'give') this.say(b, o.done === 'done' ? any(['Here you go.', 'There, take it.', 'For you.']) : 'I cannot get to you. Sorry.', false, 4);
      else if (o.do === 'attack' && o.done === 'done') this.remark(b, any(['Got them!', 'That one is done.', 'One less.']));
      else if (o.done === 'cannot') this.remark(b, any(['I cannot get there.', 'There is no way there for me.']));
    }
    const w = this.wish;
    if (w) {
      if (w.met?.()) { this.wish = null; if (w.thanks && Math.random() < 0.8) this.remark(w.by, any(w.thanks)); } else if (now > w.until || !w.by.seat.up) this.wish = null;
      return;
    }
    if (now % S || now < this.next || this.quiet || this.queue.length || now - (m.spoke.get(this.team)?.at ?? -99) < REMARK) return;
    const all = this.people.filter((s) => s.up && this.body(s));
    if (all.length) this.ask(all[Math.floor(now / S) % all.length], false);
  }

  /** Something that would be good for the side just now. `plan`: they asked what to do, so it need not wait its turn. */
  private ask(s: Seat, plan: boolean): boolean {
    const m = this.m, now = m.tick, p = this.body(s), bots = this.bots().filter((b) => b.seat.up && this.body(b.seat));
    if (!p || !bots.length || !s.up) return false;
    const make = (kind: string, by: Speaker, text: string, w: Partial<Wish> = {}, pause = 16 * S): boolean => {
      // The same thing not over and over.
      if (!plan && now - (this.last.get(kind) ?? -9999) < pause * 2.5) return false;
      this.last.set(kind, now); this.next = now + pause + Math.random() * 14 * S; this.asked.push(kind);
      this.wish = { kind, by, to: s, until: now + 14 * S, ...w };
      this.say(by, `${this.call(s)}${text}`, !!(w.yes || w.no), plan ? 12 : 3);
      this.queue.at(-1)!.wish = this.wish;
      return true;
    };
    const by = this.nearest(bots, s), b = this.body(by.seat)!, d = near(p, b), free = (l: Speaker[]) => l.filter((q) => !m.orderOf(q.seat));
    const set = (l: readonly Speaker[], what: Standing['do'], more: Partial<Standing> = {}) => { for (const q of l) m.standing.set(q.seat, { do: what, with: q.seat.id, until: now + HOLDS[what] * 0.6, round: m.round, ...more }); };
    if (m instanceof BattleBox) return this.askBox(m, s, p, bots, make, set);
    if (m instanceof ParkourTag) return this.askTag(m, s, p, bots, make);
    if (m instanceof HoleWall && m.phase === 'play') return this.askWall(m, p, by, make);
    if (!(m instanceof LastUp)) return m.phase === 'count' && m.round === 1 && make('luck', by, any(m instanceof HoleWall ? ['good luck!', 'let us win this!', 'stay near the middle!'] : ['good luck!', 'let us win this!', 'run, and do not look back!']), { until: now + 2 * S });
    if (m.phase === 'count') return m.timer < 70 && make('start', by, any(['Search the chests first, then stay together.', 'Gear up fast, and do not wander off alone.', 'Stay near me at the start.']), { yes: () => 'Good.', no: () => 'Your choice. Be careful.' });
    if (m.phase !== 'play') return false;
    const inside = bots.find((q) => m.outside(this.body(q.seat)!.x, this.body(q.seat)!.z, m.halfAt(160)) === 0);
    if (inside && m.outside(p.x, p.z, m.halfAt(160)) > 0) return make('border', inside, any(['the border is coming for you! Run to the middle!', 'get out of there, the border! To the middle!']), { met: () => m.outside(p.x, p.z, m.halfAt(60)) === 0, thanks: ['Good, you are safe there.', 'That was close.'] }, 8 * S);
    if (m.played % (2 * S) >= S && !plan) return false;
    const seen = (m instanceof SurvivalGames && m.calm) ? [] : this.sighted(), close = seen.filter((f) => near(f.r, p) < 14);
    if (p.stats.health <= 7 && close.length && d < 32) { set([by], 'help', { with: s.id }); return make('low', by, any(['get back and eat! I hold them off.', 'you are nearly dead, get behind me!', 'run, I take care of them!']), { met: () => p.stats.health >= 12 || !this.sighted().some((f) => near(f.r, p) < 16), thanks: ['Good, you are out of it.', 'Now eat something.'], no: () => 'Brave. Then together!' }, 9 * S); }
    const hurt = bots.find((q) => { const o = this.body(q.seat)!; return o.stats.health <= 9 && near(o, p) < 46 && p.stats.health >= 9 && seen.some((f) => near(f.r, o) < 7); });
    if (hurt) { const o = this.body(hurt.seat)!, f = seen.filter((q) => near(q.r, o) < 7)[0]; return make('help', hurt, `help! ${this.who(f.s)} is on me, ${this.way(p, o)}!`, { met: () => near(p, o) < 8, thanks: ['Thanks, that was close!', 'You saved me.', 'Just in time!'], no: () => 'Ouch. Okay, I try.' }, 12 * S); }
    if (m instanceof SurvivalGames) {
      const c = m.drops.find((q) => q.state !== 'broken' && near(q, p) < 110 && m.outside(q.x, q.z, m.halfAt(600)) === 0), g = c && free(bots).sort((x, y) => near(this.body(x.seat)!, c) - near(this.body(y.seat)!, c))[0];
      if (c && g && near(this.body(g.seat)!, c) < 80) return make('crate', g, `a crate ${c.state === 'falling' ? 'is coming down' : 'has landed'} ${this.way(p, c)}. Come with me and get it!`, {
        until: now + 40 * S, met: () => near(p, c) < 9, thanks: ['Cover me while I open it!', 'Good, keep an eye on them while it opens.'], yes: () => { set(free(bots), 'crate'); return any(['Good, meet me there.', 'Let us go!']); }, no: () => { set([g], 'crate'); return 'Okay, I go alone.'; },
      });
    }
    const alone = d < 34 && p.stats.health >= 11 ? seen.find((f) => near(f.r, p) < 36 && !seen.some((q) => q !== f && q.s.team === f.s.team && near(q.r, f.r) < 12) && bladed(p) && bladed(this.body(f.by.seat)!)) : undefined;
    if (alone) { const l = free(bots); return make('attack', alone.by, `${this.who(alone.s)} is alone, ${this.way(p, alone.r)}. Attack with me!`, { met: () => !alone.s.up || near(p, alone.r) < 7, thanks: ['Nice, together!', 'Good teamwork.'], yes: () => { set(l, 'attack', { foe: { id: alone.s.id } }); return any(['Go!', 'Now!']); }, no: () => 'Okay, we leave them.' }); }
    if (d > 58 && m.played > 50 * S) return make('group', by, `you are far away from us. Come here, we are ${this.way(p, b)}.`, { until: now + 25 * S, met: () => near(p, this.body(by.seat) ?? b) < 16, thanks: ['Good, together we are stronger.', 'There you are.'], no: () => { set([by], 'follow', { with: s.id, until: now + 60 * S }); return 'Then I come to you.'; }, yes: () => 'Good, I wait for you.' });
    const gift = d < 40 && !seen.length ? free(bots).map((q) => ({ q, g: spare(q.client.inventory, 'armor', p.inventory) })).find((o) => o.g) : undefined;
    if (gift) return make('gift', gift.q, `I have ${some(gift.g!.name, 'all')} to spare, better than yours. Do you want it?`, { until: now + 20 * S, yes: () => { set([gift.q], 'give', { what: 'armor', with: s.id, until: now + 30 * S }); return 'Coming, wait there.'; }, no: () => 'Okay, I keep it.' });
    if (m.played > 90 * S && d < 40 && !seen.length && Math.random() < 0.25) return make('middle', by, any(['let us go towards the middle before the others do. Come along!', 'come, we look for somebody to fight nearer the middle.']), { met: () => false, yes: () => { set(free(bots), 'middle'); return any(['Let us go.', 'Good.']); }, no: () => { set(free(bots), 'follow', { with: s.id }); return 'Then you lead. I follow you.'; } }, 30 * S);
    return false;
  }

  private askBox(m: BattleBox, s: Seat, p: Body, bots: Speaker[], make: (k: string, by: Speaker, t: string, w?: Partial<Wish>, pause?: number) => boolean, set: (l: readonly Speaker[], what: Standing['do'], more?: Partial<Standing>) => void): boolean {
    const by = this.nearest(bots, s), [cx, cy, cz] = m.square[4], mid = { x: cx + 0.5, y: cy + 1, z: cz + 0.5 };
    if (m.phase === 'count') {
      if (m.kitOf(s) || m.timer < 60) return false;
      const free = m.free(this.team), k = free[Math.floor(Math.random() * free.length)];
      return !!k && make('kit', by, any([`take the ${BOX_KIT_NAMES[k].name}, we need one.`, `can you play ${BOX_KIT_NAMES[k].name} this time?`]), { until: m.tick + 8 * S, met: () => m.kitOf(s) === k, thanks: ['Good choice.', 'Nice, thanks.'], yes: () => { if (!m.kitOf(s)) m.chooseKit(s, k); return 'Good.'; }, no: () => 'Okay, take what you like.' }, 12 * S);
    }
    if (m.phase !== 'play') return false;
    const seen = this.sighted(), close = seen.filter((f) => near(f.r, p) < 9);
    if (p.stats.health <= 7 && close.length) { set([by], 'help', { with: s.id, until: m.tick + 6 * S }); return make('low', by, any(['get behind cover, I hold them!', 'you are nearly dead, back!', 'back, back! I have them.']), { met: () => !this.sighted().some((f) => near(f.r, p) < 10), thanks: ['Good.', 'Stay there a moment.'] }, 7 * S); }
    const calm = !seen.some((f) => near(f.r, mid) < 6);
    if (m.open && calm && near(p, mid) < 9 && m.holding(this.team) < 9 && m.played > 12 * S) { const had = m.holding(this.team); set(bots, 'help', { with: s.id, until: m.tick + 9 * S }); return make('wool', by, any(['fill the wool, we cover you!', 'quick, the wool! I watch them.']), { until: m.tick + 10 * S, met: () => m.holding(this.team) > had, thanks: ['Good, keep going!', 'Yes! More!'] }, 9 * S); }
    if (m.played > 3 * S && m.played < 9 * S && near(p, this.body(by.seat)!) < 14 && Math.random() < 0.3) { const k = Math.random() < 0.5 ? 'left' as const : 'right' as const; set([by], k, { until: m.tick + 12 * S }); return make('side', by, `come with me, we go ${k}!`, { met: () => m.played > 12 * S && near(p, this.body(by.seat) ?? p) < 6, thanks: ['Good, now together!'], no: () => { m.standing.delete(by.seat); return 'Okay, then not.'; }, yes: () => 'Good, stay close.' }, 12 * S); }
    return false;
  }

  private askWall(m: HoleWall, p: Body, by: Speaker, make: (k: string, by: Speaker, t: string, w?: Partial<Wish>, pause?: number) => boolean): boolean {
    // (What is about to go of the floor comes before everything else.)
    const cell = cellOf(Math.round(p.x - m.field.x), Math.round(p.z - m.field.z)), c = m.coming(p);
    if (m.floorAt(cell, m.tick) && !m.floorAt(cell, m.tick + 200)) return make('edge', by, any(['get off there, that part goes!', 'come over here, the floor there is about to go!']), { until: m.tick + 4 * S, met: () => m.floorAt(cellOf(Math.round(p.x - m.field.x), Math.round(p.z - m.field.z)), m.tick + 200), thanks: ['Good.', 'That was close.'] }, 5 * S);
    if (c?.at && c.gap > 5 && c.gap < 13 && c.at.off > 2.5) return make('hole', by, `the hole is ${wayTo({ x: p.x, y: 0, z: p.z, yaw: p.yaw }, { x: c.at.x, y: 0, z: c.at.z }).replace('right next to you', 'just beside you')}!`, { until: m.tick + 2 * S }, 9 * S);
    return false;
  }

  private askTag(m: ParkourTag, s: Seat, p: Body, bots: Speaker[], make: (k: string, by: Speaker, t: string, w?: Partial<Wish>, pause?: number) => boolean): boolean {
    if (m.choosing) {
      const b = this.bots().find((q) => q.seat === m.nextBot(this.team));
      if (!b || m.hunters.has(this.team) || m.huntsLeft(s) <= 0 || this.last.get('hunt') === m.round) return false;
      const made = make('hunt', b, any(['do you want to hunt this round?', 'will you be the hunter?']), { until: m.tick + 9 * S, met: () => m.hunters.get(this.team) === s, thanks: ['Good luck!', 'Get them!'], yes: () => (m.hunters.get(this.team) === s ? 'Good luck!' : m.volunteer(s) ?? any(['Good luck, hunter!', 'Get them! We run.'])), no: () => (m.hunters.has(this.team) ? 'Okay.' : m.volunteer(b.seat) ?? 'Okay, then I hunt.') }, S);
      if (made) this.last.set('hunt', -9999);
      return made;
    }
    if (m.phase !== 'play' || m.isHunter(s)) return false;
    const mates = bots.filter((b) => m.arenaOf(b.seat) === m.arenaOf(s)), h = m.against(s)[0], q = h && this.body(h), seen = this.sighted().find((f) => f.s === h && mates.includes(f.by));
    if (q && seen && near(q, p) < 15) return make('warn', seen.by, any([`watch out, the hunter is ${this.way(p, seen.r)}!`, `run! The hunter is ${this.way(p, seen.r)}!`]), { until: m.tick + 2 * S }, 7 * S);
    const same = mates.find((b) => near(this.body(b.seat)!, p) < 5);
    if (same && m.played > 6 * S && Math.random() < 0.4) return make('apart', same, any(['not the same way as me! We have to split up.', 'split up, or the hunter gets both of us!']), { met: () => near(this.body(same.seat) ?? p, p) > 12, thanks: ['Good, like that.'], no: () => { m.standing.set(same.seat, { do: 'split', with: s.id, until: m.tick + 12 * S, round: m.round }); return 'Then I go.'; } }, 14 * S);
    return false;
  }
}

/** Where something is, as the one who asks sees it. */
export function wayTo(p: { x: number; y: number; z: number; yaw: number }, q: { x: number; y: number; z: number }): string {
  const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), f = (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / (d || 1), r = (Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz) / (d || 1), up = q.y - p.y;
  if (d < 4) return up > 4 ? 'right above you' : up < -4 ? 'right below you' : 'right next to you';
  return `${Math.round(d)} blocks ${f > 0.75 ? 'in front of you' : f < -0.75 ? 'behind you' : r > 0 ? 'to your right' : 'to your left'}${up > 6 ? ', higher up' : up < -6 ? ', further down' : ''}`;
}

/** A splash potion that helps somebody. */
export const healer = (me: BotClient): boolean => me.inventory.slots.some((s) => /^splash_(healing|regeneration)_potion$/.test(bare(s)));
const bladed = (p: Body): boolean => p.inventory.slots.some((s) => bladeOf(s) >= 5);
const some = (name: string, n: number | 'all'): string => (n !== 'all' && n > 1 ? `${n} ${name}${/s$|food$|beef$|bread$|wool$|concrete$/.test(name) ? '' : 's'}` : /(boots|leggings|arrows?)$/.test(name) ? `some ${name}` : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`);
export type { Foe };
