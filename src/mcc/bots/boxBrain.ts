import type { BotClient, Player } from '../../bot/BotClient';
import { Brain, type Orders } from '../../bot/Brain';
import { SKILLS } from '../../bot/skill';
import type { PlayerEvent } from '../../game/protocol';
import type { BotLevel } from '../../pvp/kit';
import { AIR } from '../../world/blocks';
import type { BattleBox } from '../games/battleBox';
import { TEAMS, type BoxKit } from '../games';
import type { Seat, Standing } from '../match';
import { BoxTeam, type Member } from './boxTeam';
import { DeepNav } from './deepNav';
import { aimInto, slotWith } from './hands';

/** How well a level plays with others: listens to its side, thinks of what its kit is for, goes back when hurt (at how much health), and gets on with the wool. */
const SENSE: Readonly<Record<BotLevel, { listens: number; kit: number; fallAt: number; keen: number }>> = {
  easy: { listens: 0.3, kit: 0.3, fallAt: 0, keen: 0.5 }, normal: { listens: 0.7, kit: 0.65, fallAt: 5, keen: 0.75 }, hard: { listens: 0.93, kit: 0.9, fallAt: 7, keen: 0.95 }, expert: { listens: 1, kit: 1, fallAt: 8, keen: 1 },
};
const HEALS = ['splash_healing_potion', 'splash_regeneration_potion'];

/**
 * One of a side in Battle Box. In a fight it is one of the PvP bots; where
 * to be, when to go in, whom to go for and who fills the middle it agrees
 * with the others (`BoxTeam`), and it uses its kit for what it is good for.
 */
export class BoxBrain implements Player {
  readonly fighter: Brain;
  readonly team: BoxTeam;
  private readonly as: Member;
  private job: { x: number; y: number; z: number; break: boolean; until: number } | null = null;
  private readonly wits: (typeof SENSE)[BotLevel];
  constructor(private match: BattleBox, private seat: Seat, level: BotLevel) {
    this.fighter = new Brain({ world: match.server.world }, SKILLS[level]);
    this.wits = SENSE[level];
    this.fighter.nav = new DeepNav(match.arena);
    this.team = BoxTeam.of(match, seat.team);
    this.fighter.haunt = () => this.team.haunt();
    this.fighter.share(this.team.study);
    this.as = { seat, me: null as never, fighter: this.fighter, listens: true };
  }
  noticed(id: number, e: PlayerEvent): void { this.fighter.noticed?.(id, e); }
  hurt(n: number): void { this.fighter.hurt?.(n); this.job = null; }
  renewed(): void { this.fighter.renewed?.(); this.job = null; }

  // --- In a round --------------------------------------------------------------------------------

  /** One who does not listen goes in when it feels like it. */
  private alone = 0;
  private backSince = -999;
  private back = false;
  private nextKit = 0;
  private flanked = false;
  private flankSince = -1;

  play(me: BotClient): void {
    const m = this.match, t = this.team;
    if (m.phase === 'count') { t.survey(); t.members.set(this.seat, this.as); t.prepare(); this.wait(me); return; }
    if (m.played <= 2) { this.as.listens = Math.random() < this.wits.listens; this.alone = (4 + Math.random() * 16) * 20; this.back = this.flanked = false; this.backSince = -999; this.flankSince = -1; this.nextKit = 0; }
    this.as.me = me;
    t.tick(this.as);
    const p = me.physics, now = m.played, near = this.near(me);
    if (this.potion(me)) return;
    const listens = this.as.listens, o = m.orderOf(this.seat);
    if (o !== this.order) { this.order = o; this.flankSince = -1; this.job = null; }
    const told = o && ({ attack: 'push', middle: 'push', left: 'push', right: 'push', back: 'hold', wool: 'gather' } as const)[o.do as 'attack'], call = t.foes && told ? told : listens ? t.call : now < this.alone && t.foes ? 'poke' : t.call === 'fill' ? 'fill' : 'push';

    // Hurt: out of it for a while, as long as there is somebody to stand in and time to come back.
    const hp = me.stats.health + (me.stats.absorption ?? 0), mates = t.mates().length;
    if (this.back) { if (hp >= 14 || now - this.backSince > 130 || mates < 2 || m.timer < 220 || !t.foes) { this.back = false; this.backSince = now; } }
    else if (hp <= this.wits.fallAt && near < 9 && mates > 1 && t.foes && m.timer > 300 && now - this.backSince > 260) { this.back = true; this.backSince = now; }

    if (now >= this.nextKit) { this.nextKit = now + 8; if (this.useKit(me, near)) { this.fighter.play(me); return; } }

    // The wool, for those who are to see to it.
    const c = m.square[4], toMid = Math.hypot(c[0] + 0.5 - p.x, c[2] + 0.5 - p.z), sure = !t.foes || m.timer < 220;
    if (m.open && !this.back && o?.do === 'wool' && near > 2.4 && this.wool(me)) return;
    if (m.open && !this.back && (!o || !t.foes) && t.workers.includes(this.seat) && near > (m.timer < 160 && t.foes ? 1.4 : sure ? (toMid < 3.5 ? 2.2 : 3.5) : 4.5) && this.wool(me)) return;

    const orders: Orders = { post: null, leash: 5.5, focus: listens ? t.focus : null, back: this.back };
    if (this.back || call === 'poke' || call === 'gather' || call === 'hold') { orders.post = t.post(this.seat); orders.leash = call === 'hold' ? 4.8 : 5.5; }
    if (o && t.foes && this.obey(me, o, orders, near)) return;
    if (t.goers.has(this.seat) && (call === 'poke' || call === 'push') && !this.back && listens && !this.flanked && t.foes > 1 && this.round(me, near)) return;
    // The flanker goes round while the others go in.
    if (call === 'push' && this.seat.kit === 'flanker' && listens && !this.flanked && t.foes > 1 && this.round(me, near)) return;
    this.fighter.orders = orders;
    me.input.attack = false;
    this.fighter.play(me);
  }
  /** Something somebody of its side asked for. True: it has seen to this tick itself. */
  private order: Standing | undefined;
  private obey(me: BotClient, o: Standing, orders: Orders, near: number): boolean {
    const m = this.match, t = this.team, p = me.physics, about = m.seat(o.with), b = about?.up && about !== this.seat ? t.body(about) : null;
    switch (o.do) {
      case 'follow': case 'help': case 'heal': {
        if (!b) { m.standing.delete(this.seat); return false; }
        if (o.do === 'heal') {
          const heal = HEALS.find((n) => slotWith(me, n) >= 0);
          if (!heal) { m.standing.delete(this.seat); return false; }
          if (Math.hypot(b.x - p.x, b.z - p.z) < 6.5 && near > 2.5 && this.fighter.aid(me, `blockbound:${heal}`, () => (about!.up ? t.body(about!) : null))) { m.standing.delete(this.seat); this.fighter.play(me); return true; }
        }
        // Round whoever it is, each in a place of their own; and after those who are at them.
        const a = m.inIt.indexOf(this.seat) * 2.1, x = b.x + Math.cos(a) * 1.8, z = b.z + Math.sin(a) * 1.8;
        orders.post = { x, y: b.y, z, px: x, pz: z }; orders.leash = o.do === 'help' ? 8 : 4.5; orders.back = false;
        const at = t.spotted(40).sort((c, d) => Math.hypot(c.x - b.x, c.z - b.z) - Math.hypot(d.x - b.x, d.z - b.z))[0];
        if (at && Math.hypot(at.x - b.x, at.z - b.z) < 9) orders.focus = at.id;
        return false;
      }
      case 'stay': orders.post = { ...o.at!, px: o.at!.x, pz: o.at!.z }; orders.leash = 5; return false;
      case 'attack': case 'middle': if (o.foe?.id) { if (!m.seat(o.foe.id)?.up) o.done = 'done'; else orders.focus = o.foe.id; } return false;
      case 'left': case 'right': if (this.round(me, near, o.do === 'left' ? -1 : 1)) return true; m.standing.delete(this.seat); return false;
      default: return false;
    }
  }
  /** What it would say it is at. */
  doing(): string { const m = this.match; return m.phase === 'count' ? 'I am waiting for the glass to go.' : this.back ? 'I am hurt, I need a moment.' : this.team.workers.includes(this.seat) ? 'I am filling the wool.' : { poke: 'I am behind cover and look for a shot.', gather: 'I am getting to you, we push in a moment.', push: 'I am going in!', hold: 'I am keeping back, they are more than we are.', stop: 'I am stopping them from filling the middle.', fill: 'I am filling the wool.' }[this.team.call]; }

  /** How near the nearest of the others is, as far as it knows. */
  private near(me: BotClient): number { const p = me.physics; return Math.min(99, ...this.fighter.known(me).filter(({ b }) => b.stale < 30).map(({ b }) => Math.hypot(b.x - p.x, b.z - p.z) + Math.abs(b.y - p.y))); }

  /** Along the wall to their side of the middle. False: it is there, or somebody is in the way. */
  private round(me: BotClient, near: number, side: 1 | -1 = this.team.flank): boolean {
    const t = this.team, p = me.physics, now = this.match.played, here = t.from(p.x, p.z);
    if (this.flankSince < 0) this.flankSince = now;
    if (near < 4.5 || here.z < -5 || now - this.flankSince > 180) { this.flanked = true; return false; }
    const wide = t.wide * 0.83, to = here.z > 3 && Math.abs(here.x) < wide - 3 ? t.at(side * wide, 4) : t.at(side * wide, -t.long * 0.35), n = this.fighter.nav.toward(me.ticks, p.x, p.y, p.z, to.x, p.y, to.z);
    if (Math.hypot(to.x - p.x, to.z - p.z) < 1.5) { this.flanked = here.z < 0; if (this.flanked) return false; }
    this.fighter.known(me);
    this.walkOn(me, n.x, n.z);
    return true;
  }
  private walkOn(me: BotClient, x: number, z: number): void {
    const i = me.input, p = me.physics;
    i.releaseAll();
    this.look(me, x, z);
    i.forward = 1; i.sprint = true;
    if (p.inWater || (p.horizontalCollision && p.onGround)) i.jump = true;
  }

  /** What the kit is for: heal a mate, webs where they come from. */
  private useKit(me: BotClient, near: number): boolean {
    const t = this.team, p = me.physics;
    if (near < 3.5) return false;
    const heal = HEALS.find((n) => slotWith(me, n) >= 0);
    if (heal && Math.random() < this.wits.kit * 0.5) {
      const it = `blockbound:${heal}`, most = heal.includes('regen') ? 14 : 11;
      const s = t.mates().filter((o) => o !== this.seat && t.health(o) <= most && t.health(o) > 0).map((o) => ({ o, b: t.body(o)! })).filter(({ b }) => Math.hypot(b.x - p.x, b.z - p.z) < 6.5 && Math.abs(b.y - p.y) < 2.5).sort((a, b) => t.health(a.o) - t.health(b.o))[0];
      // (Not to those who fight them hand to hand: it would do both good.)
      if (s && t.clear(s.b.x, s.b.z, 20) > 3.6) return Math.hypot(s.b.x - p.x, s.b.z - p.z) < 2 ? this.fighter.take(me, it, 'self') : this.fighter.aid(me, it, () => (s.o.up ? t.body(s.o) : null));
    }
    // Somebody is coming to the middle: webs in the way, from behind one's own side of it.
    const web = slotWith(me, 'cobweb');
    if (web >= 0 && this.seat.kit === 'gadgeteer' && Math.random() < this.wits.kit * 0.35) {
      const foe = t.spotted(12).map((f) => ({ ...f, d: Math.hypot(f.x - p.x, f.z - p.z) })).filter((f) => f.d > 2.8 && f.d < 4.6).sort((a, b) => a.d - b.d)[0];
      if (foe && me.interaction.eating === null) {
        const x = Math.floor(foe.x + (p.x - foe.x) / foe.d * 0.9), y = Math.floor(foe.y + 0.01), z = Math.floor(foe.z + (p.z - foe.z) / foe.d * 0.9);
        if (this.match.server.world.getBlock(x, y, z) === AIR && this.match.mayPlace(x, y, z) && aimInto(me, x, y, z)) { me.selectSlot(web); me.input.press('use'); this.nextKit = this.match.played + 50; }
      }
    }
    return false;
  }

  // --- In the room, before the glass goes --------------------------------------------------

  private pickAt = -1;
  private want: BoxKit | null = null;
  private roundSeen = 0;
  /** Take a kit off the wall, go and stand behind the glass, drink what there is to drink. */
  private wait(me: BotClient): void {
    const m = this.match, s = this.seat, i = me.input, p = me.physics;
    i.releaseAll();
    if (this.roundSeen !== m.round) { this.roundSeen = m.round; this.pickAt = m.timer - 30 - Math.floor(Math.random() * 70); this.want = null; this.sip = 0; this.fetch = null; }
    if (!m.kitOf(s)) {
      // Real players choose first.
      if (m.timer > this.pickAt || (!m.served(s.team) && m.timer > 90)) { this.look(me, p.x, p.z - Math.cos(me.yaw)); return; }
      const free = m.free(s.team);
      if (!this.want || !free.includes(this.want)) this.want = this.team.likes(free);
      const at = m.stands().find((o) => o.team === s.team && o.kit === this.want);
      if (!at) return;
      const z = at.z + (at.yaw ? -2 : 2);
      if (Math.hypot(at.x - p.x, z - p.z) > 0.8) { this.walk(me, at.x, z); return; }
      this.aim(me, at.x, at.y + 0.5, at.z);
      if (me.ticks % 6 === 0) m.chooseKit(s, at.kit);
      return;
    }
    const spot = m.spotOf(s, 'line'), c = m.square[4];
    if (Math.hypot(spot.x - p.x, spot.z - p.z) > 0.6) { this.walk(me, spot.x, spot.z); return; }
    const drink = slotWith(me, 'swiftness_potion');
    if (drink >= 0 && m.timer < 75) { me.selectSlot(drink); me.pitch = 0.6; i.use = true; if (this.sip++ % 4 === 0) i.press('use'); return; }
    this.sip = 0;
    me.selectSlot(0);
    this.aim(me, c[0] + 0.5, c[1] + 1, c[2] + 0.5);
  }
  private sip = 0;
  private walk(me: BotClient, x: number, z: number): void { const p = me.physics, n = this.fighter.nav.toward(me.ticks, p.x, p.y, p.z, x, p.y, z); this.look(me, n.x, n.z); me.input.forward = 1; }
  private look(me: BotClient, x: number, z: number): void { const p = me.physics; me.yaw = Math.atan2(-(x - p.x), -(z - p.z)); me.pitch = -0.05; }
  private aim(me: BotClient, x: number, y: number, z: number): void { const p = me.physics, dx = x - p.x, dz = z - p.z; me.yaw = Math.atan2(-dx, -dz); me.pitch = Math.atan2(y - me.eyeY, Math.max(0.05, Math.hypot(dx, dz))); }

  /** The potion on its side of the arena: one of a side, the flanker if there is one, runs for it as soon as the glass is gone. */
  private fetch: { x: number; y: number; z: number } | null = null;
  private potion(me: BotClient): boolean {
    const m = this.match, p = me.physics;
    if (m.played <= 2) {
      const mates = m.inIt.filter((o) => o.team === this.seat.team), runner = mates.find((o) => o.bot && o.kit === 'flanker') ?? mates.filter((o) => o.bot).at(-1);
      this.fetch = mates.length > 2 && runner === this.seat ? m.marks('potion').find((o) => o.of === m.end(this.seat.team)) ?? null : null;
    }
    if (!this.fetch) return false;
    const { x, y, z } = this.fetch, d = Math.hypot(x - p.x, z - p.z);
    if (d < 1.1 || this.near(me) < 5 || m.played > 200 || !m.potionThere(x, z)) { this.fetch = null; return false; }
    const n = this.fighter.nav.toward(me.ticks, p.x, p.y, p.z, x, y - 1, z);
    this.walkOn(me, n.x, n.z);
    return true;
  }

  // --- The wool ------------------------------------------------------------------------------------

  /** True: busy with it. */
  private wool(me: BotClient): boolean {
    const mine = this.seat.team, sq = this.match.square, now = me.ticks, i = me.input, p = me.physics;
    if (this.job && (now > this.job.until || (this.match.server.world.getBlock(this.job.x, this.job.y, this.job.z) === AIR) === this.job.break)) this.job = null;
    if (!this.job) {
      const todo = sq.map((q, k) => ({ q, s: this.match.standsOn(k) })).filter((t) => t.s !== mine);
      if (!todo.length || Math.random() > this.wits.keen * 0.5) return false;
      const blocks = slotWith(me, TEAMS[mine].wool) >= 0;
      const [t] = todo.filter((o) => o.s !== 'none' || blocks).sort((a, b) => Math.hypot(a.q[0] + 0.5 - p.x, a.q[2] + 0.5 - p.z) - Math.hypot(b.q[0] + 0.5 - p.x, b.q[2] + 0.5 - p.z) + (a.s === 'none' ? -1 : 0) - (b.s === 'none' ? -1 : 0));
      if (!t) return false;
      this.job = { x: t.q[0], y: t.q[1], z: t.q[2], break: t.s !== 'none', until: now + 60 };
    }
    const j = this.job, x = j.x + 0.5, z = j.z + 0.5, d = Math.hypot(x - p.x, z - p.z);
    i.forward = i.strafe = 0; i.jump = i.sneak = i.attack = i.use = i.sprint = false;
    if (d > 2.6) {
      const n = this.fighter.nav.toward(now, p.x, p.y, p.z, x, j.y, z);
      me.yaw = Math.atan2(-(n.x - p.x), -(n.z - p.z)); me.pitch = -0.2;
      i.forward = 1; i.sprint = true;
      if (p.inWater || (p.horizontalCollision && p.onGround)) i.jump = true;
      return true;
    }
    // Not standing in the hole that is to be filled.
    if (!j.break && Math.abs(x - p.x) < 0.85 && Math.abs(z - p.z) < 0.85 && p.y < j.y + 1) { me.yaw = Math.atan2(-(p.x - x || 0.1), -(p.z - z || 0.1)); i.forward = 1; if (p.horizontalCollision) i.jump = true; return true; }
    if (j.break) this.aim(me, x, j.y + 0.98, z);
    else if (!aimInto(me, j.x, j.y, j.z)) { this.look(me, x, z); i.forward = 1; if (p.inWater || (p.horizontalCollision && p.onGround)) i.jump = true; return true; }
    if (j.break) { const s = slotWith(me, 'shears'); if (s >= 0) me.selectSlot(s); i.attack = true; } else {
      const s = slotWith(me, TEAMS[this.seat.team].wool);
      if (s < 0) { this.job = null; return false; }
      me.selectSlot(s);
      if (now % 4 === 0) i.press('use');
    }
    return true;
  }
}
