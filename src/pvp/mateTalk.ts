import type { BotClient } from '../bot/BotClient';
import type { Brain } from '../bot/Brain';
import { any } from '../buddies/talk';
import { LOST, SOCIAL, YES, wayTo } from '../mcc/bots/sideTalk';
import { hearTeam, type TeamOrder } from '../mcc/bots/teamTalk';
import type { ServerPlayer } from '../server/GameServer';
import { startOf } from './arena';
import type { Match } from './match';

const S = 20;
/** Ticks: between any two lines; before something nobody asked about; and for so long it is the same one who speaks. */
const GAP = 30, REMARK = 60, VOICE = 240;
const HEALS = ['blockbound:splash_healing_potion', 'blockbound:splash_regeneration_potion'];

interface Mate { client: BotClient; brain: Brain }
interface Order { do: 'follow' | 'help' | 'stay' | 'attack' | 'back' | 'heal'; until: number; at?: { x: number; y: number; z: number }; foe?: string }
interface Wish { by: Mate; until: number; met?: () => boolean; yes?: () => string; no?: () => string; thanks?: string }
/** What they may be asked for in a hurry, to be sent with one touch. */
export const DUEL_QUICK: readonly string[] = ['Follow me', 'Help!', 'Attack!', 'Get back!', 'Stay here', 'Heal me', 'Do your thing', 'Where are they?', 'HP?'];

/**
 * Talking with the bots that fight on one's side against other bots: they
 * understand what those in the minigames understand, as far as there is
 * anything to do about it in an arena, and now and then ask for something
 * themselves. One of them speaks for all.
 */
export class MateTalk {
  private orders = new Map<Mate, Order>();
  private queue: { at: number; by: Mate; text: string; asks: boolean }[] = [];
  private spoke = { at: -999, by: null as Mate | null };
  private wish: Wish | null = null;
  private next = 0;
  private quiet = false;
  private now = 0;
  private phase = '';
  /** For the tests: everything asked of the player so far. */
  readonly asked: string[] = [];

  constructor(private match: Match, private you: () => ServerPlayer, readonly mates: readonly Mate[], private foes: readonly { id: string; name: string }[], private out: (from: string, text: string, asks: boolean) => void) {}

  private up(id: string): boolean { return !this.match.isOut(id); }
  private alive(): Mate[] { return this.mates.filter((m) => this.up(m.client.player.id)); }
  private nearest(l: readonly Mate[]): Mate { const p = this.you(), v = this.spoke; if (v.by && this.now - v.at < VOICE && l.includes(v.by)) return v.by; return [...l].sort((a, b) => dist(a.client.player, p) - dist(b.client.player, p))[0]; }
  private say(by: Mate, text: string, asks = false, wait = 10): void { this.queue.push({ at: Math.max(this.now + wait + Math.min(18, text.length * 0.3), (this.queue.at(-1)?.at ?? -99) + GAP), by, text: text.charAt(0).toUpperCase() + text.slice(1), asks }); }
  private remark(by: Mate, text: string): void { if (!this.queue.length && this.now - this.spoke.at > REMARK) this.say(by, text, false, 4); }
  private name(m: Mate): string { return m.client.player.name; }
  private foe(id: string): string { return this.foes.find((f) => f.id === id)?.name ?? 'them'; }

  // --- Listening ---------------------------------------------------------------------------

  heard(text: string): void {
    const one = (n: string) => n.toLowerCase().replace(/^.*?(bot|teammate) ?(\d?)$/, '$1$2'), ids = (id: string) => this.mates.find((m) => m.client.player.id === id)!;
    const all = hearTeam(text.replace(/\b(bot|teammate) +(\d)\b/gi, '$1$2'), { mates: this.mates.map((m) => ({ id: m.client.player.id, name: one(this.name(m)) })), foes: this.foes.map((f) => ({ id: f.id, name: one(f.name) })), teams: [] });
    for (const said of all) {
      const to = said.to ? said.to.map(ids).filter(Boolean) : [...this.mates], [first] = said.orders, w = this.wish;
      if (!to.length) continue;
      if (w && (first?.do === 'yes' || first?.do === 'no')) { this.wish = null; this.say(w.by, (first.do === 'yes' ? w.yes : w.no)?.() ?? (first.do === 'yes' ? 'Good!' : 'Okay, never mind.')); continue; }
      if (said.lost) { this.say(this.nearest(to), any(LOST).replace(' red', '').replace('"push"', '"attack"')); continue; }
      if (said.orders.some((o) => !['social', 'ask', 'yes', 'no'].includes(o.do))) { this.wish = null; this.next = Math.max(this.next, this.now + 9 * S); this.queue = this.queue.filter((q) => !q.asks); }
      said.orders.forEach((o, i) => this.told(o, to, i === 0));
    }
  }
  private told(o: TeamOrder, to: Mate[], aloud: boolean): void {
    const fight = this.match.state.phase === 'fight' || this.match.state.phase === 'countdown', can = to.filter((m) => this.up(m.client.player.id)), by = this.nearest(can.length ? can : to), you = this.you(), here = this.up(you.id);
    const give = (l: Mate[], what: Order['do'], secs: number, more: Partial<Order> = {}, words: readonly string[] = YES[what]) => { for (const m of l) this.orders.set(m, { do: what, until: this.now + secs * S, ...more }); if (aloud) this.say(this.nearest(l), any(words)); };
    switch (o.do) {
      case 'yes': case 'no': return;
      case 'quiet': this.quiet = true; this.wish = null; this.say(by, 'Okay, I only talk when you ask.'); return;
      case 'loud': this.quiet = false; this.say(by, 'Okay!'); return;
      case 'social': this.say(by, any(SOCIAL[o.kind])); return;
      case 'ask': this.answer(o.about, to, by); return;
      case 'kit': case 'give': this.say(by, 'We all have the same kit here.'); return;
      case 'hunter': case 'wool': case 'crate': case 'table': case 'loot': this.say(by, 'There is nothing like that in the arena. I just fight!'); return;
      default: break;
    }
    if (!fight) { this.say(by, 'In a moment, when the next round begins.'); return; }
    if (!can.length) { this.say(by, 'I am out. It is up to you!'); return; }
    switch (o.do) {
      case 'follow': case 'come': case 'help': if (!here) { this.say(by, 'You are out. I do what I can for us.'); return; } give(can, o.do === 'help' ? 'help' : 'follow', o.do === 'help' ? 25 : 60); return;
      case 'stay': for (const m of can) { const p = m.client.player; this.orders.set(m, { do: 'stay', until: this.now + 45 * S, at: { x: p.x, y: p.y, z: p.z } }); } if (aloud) this.say(by, any(YES.stay)); return;
      case 'back': give(can, 'back', 8); return;
      case 'heal': { const l = can.filter((m) => this.heal(m)); if (l.length && here) give([this.nearest(l)], 'heal', 10); else { if (here) for (const m of can) this.orders.set(m, { do: 'help', until: this.now + 15 * S }); this.say(by, 'I have nothing to heal with. Get behind me!'); } return; }
      case 'attack': {
        const f = o.foe?.id;
        if (f && !this.up(f)) { this.say(by, 'That one is out already.'); return; }
        give(can, 'attack', 40, f ? { foe: f } : {}, f ? [`Going for ${this.foe(f)}!`, 'On it!'] : YES.attack); return;
      }
      default: for (const m of can) this.orders.delete(m); if (aloud) this.say(by, any(['Okay, I do my own thing.', 'Alright.'])); return;
    }
  }
  private heal(m: Mate): string | undefined { return HEALS.find((h) => m.client.inventory.slots.some((s) => s?.item === h)); }

  private answer(about: Extract<TeamOrder, { do: 'ask' }>['about'], to: Mate[], by: Mate): void {
    const you = this.you(), each = (f: (p: ServerPlayer) => [string, string]) => this.say(by, `${[by, ...to.filter((m) => m !== by)].map((m) => { const p = m.client.player, t = this.up(p.id) && !p.stats.dead ? f(p) : ['I am out', 'is out']; return m === by ? t[0] : `${this.name(m)} ${t[1]}`; }).join(', ')}.`);
    switch (about) {
      case 'where': each((p) => { const w = wayTo(you, p); return [`I am ${w}`, w]; }); return;
      case 'health': each((p) => { const h = Math.ceil(p.stats.health) / 2; return [`I have ${h} hearts${h <= 3.5 ? ' and need a moment' : ''}`, `${h}`]; }); return;
      case 'have': this.say(by, 'The same as you have.'); return;
      case 'who': this.say(by, 'I am a bot on your side. Tell me what to do.'); return;
      case 'can': this.say(by, 'Say: follow me, help, attack, attack bot 2, get back, stay here, heal me, where are they?'); return;
      case 'left': { const [us, them] = this.match.sides.map((l) => l.filter((id) => this.up(id)).length); this.say(by, `${us} of us and ${them} of them.`); return; }
      case 'foes': { const seen = this.seen(); this.say(by, seen.length ? `${seen.slice(0, 2).map((f) => `${this.foe(f.id)} is ${wayTo(you, f)}`).join(', and ')}.` : 'I cannot see anybody right now.'); return; }
      case 'doing': { const o = this.orders.get(by); this.say(by, o ? { follow: 'I am with you.', help: 'I am helping you.', stay: 'I am holding this place.', attack: 'I am going for them.', back: 'I am keeping away from them.', heal: 'I am on my way to heal you.' }[o.do] : 'I am fighting for us.'); return; }
      case 'plan': this.say(by, this.mates.length > 0 && this.foes.length > 1 ? 'Stay close to me, and both of us on the same one.' : 'You from one side, I from the other.'); return;
    }
  }
  /** Those of the others one of the mates knows about, the nearest to the player first. */
  private seen(): { id: string; x: number; y: number; z: number }[] {
    const you = this.you(), out = new Map<string, { id: string; x: number; y: number; z: number }>();
    for (const m of this.alive()) for (const { r, b } of m.brain.known(m.client)) if (b.stale < 40 && this.up(r.playerId)) out.set(r.playerId, { id: r.playerId, x: b.x, y: b.y, z: b.z });
    return [...out.values()].sort((a, b) => dist(a, you) - dist(b, you));
  }

  // --- Doing, and asking -----------------------------------------------------------------------

  /** Once a tick, before the bots think. */
  tick(): void {
    const now = ++this.now, { phase } = this.match.state, you = this.you();
    if (phase !== this.phase) { if (phase === 'countdown') { this.orders.clear(); this.wish = null; this.queue = this.queue.filter((q) => !q.asks); this.next = now + 2 * S; } this.phase = phase; }
    if (this.queue.length && this.queue[0].at <= now && now - this.spoke.at >= GAP) { const q = this.queue.shift()!; this.spoke = { at: now, by: q.by }; this.out(this.name(q.by), q.text, q.asks); }
    for (const [m, o] of this.orders) {
      const p = m.client.player, here = this.up(you.id) && !you.stats.dead, k = this.mates.indexOf(m);
      if (now > o.until || !this.up(p.id) || (o.do !== 'stay' && o.do !== 'attack' && o.do !== 'back' && !here) || (o.foe && !this.up(o.foe))) { this.orders.delete(m); m.brain.orders = null; if (o.foe && !this.up(o.foe)) this.remark(m, any(['Got them!', 'That one is done.'])); continue; }
      if (phase !== 'fight') continue;
      if (o.do === 'heal') { const h = this.heal(m); if (!h) { this.orders.delete(m); continue; } if (dist(p, you) < 6.5 && m.brain.aid(m.client, h, () => (this.up(you.id) ? you : null))) { this.orders.delete(m); m.brain.orders = null; continue; } }
      const a = k * 2.1 + 0.8, at = o.do === 'stay' ? o.at! : o.do === 'back' ? startOf(0, k + 1) : { x: you.x + Math.cos(a) * 1.9, y: you.y, z: you.z + Math.sin(a) * 1.9 };
      // (By the player: after whoever is at them.)
      const f = o.foe ?? (o.do === 'follow' || o.do === 'help' ? this.seen().find((q) => dist(q, you) < 9)?.id : undefined) ?? null;
      m.brain.orders = o.do === 'attack' ? { post: null, leash: 0, focus: f, back: false } : { post: { x: at.x, y: at.y, z: at.z, px: at.x, pz: at.z }, leash: { follow: 5, help: 9, stay: 5, back: 3, heal: 2.5 }[o.do], focus: f, back: o.do === 'back' };
    }
    for (const m of this.mates) if (!this.orders.has(m) && m.brain.orders) m.brain.orders = null;
    const w = this.wish;
    if (w) { if (w.met?.()) { this.wish = null; if (w.thanks) this.remark(w.by, w.thanks); } else if (now > w.until || !this.up(w.by.client.player.id)) this.wish = null; return; }
    if (now % S || now < this.next || this.quiet || phase !== 'fight' || this.queue.length || now - this.spoke.at < REMARK || !this.up(you.id) || you.stats.dead) return;
    this.ask(you);
  }
  private ask(you: ServerPlayer): void {
    const mates = this.alive(), seen = this.seen();
    if (!mates.length) return;
    const make = (kind: string, by: Mate, text: string, w: Partial<Wish>, secs = 18): void => { this.asked.push(kind); this.next = this.now + (secs + Math.random() * 14) * S; this.wish = { by, until: this.now + 12 * S, ...w }; this.say(by, text, !!(w.yes || w.no), 3); };
    const by = this.nearest(mates), near = (p: { x: number; y: number; z: number }, r: number) => seen.filter((f) => dist(f, p) < r), low = mates.find((m) => m.client.player.stats.health <= 7 && near(m.client.player, 7).length);
    if (you.stats.health <= 7 && near(you, 8).length) { this.orders.set(by, { do: 'help', until: this.now + 7 * S }); make('low', by, any(['Get back and eat! I hold them off.', 'You are nearly dead, get behind me!']), { met: () => you.stats.health >= 13, thanks: 'Good, now together again.' }, 12); return; }
    if (low && you.stats.health >= 10) { const p = low.client.player; make('help', low, `Help! ${this.foe(near(p, 7)[0].id)} is on me, ${wayTo(you, p)}!`, { met: () => dist(you, p) < 6, thanks: any(['Thanks, that was close!', 'You saved me.']), no: () => 'Ouch. Okay, I try.' }); return; }
    // (Not the same again and again.)
    if (seen.length > 1 && Math.random() < (this.asked.at(-1) === 'focus' ? 0.06 : 0.4)) { const f = seen[0]; make('focus', by, `All on ${this.foe(f.id)} first! With me?`, { met: () => !this.up(f.id), thanks: 'Nice, together!', yes: () => { for (const m of this.alive()) this.orders.set(m, { do: 'attack', foe: f.id, until: this.now + 30 * S }); return any(['Go!', 'Now!']); }, no: () => 'Okay, everybody takes their own.' }); return; }
    if (dist(you, by.client.player) > 14 && Math.random() < 0.3) make('group', by, 'Stay close to me, alone they get us one by one.', { met: () => dist(you, by.client.player) < 6, thanks: 'Good, together we are stronger.', no: () => { this.orders.set(by, { do: 'follow', until: this.now + 30 * S }); return 'Then I come to you.'; }, yes: () => 'Good.' });
  }
}
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
