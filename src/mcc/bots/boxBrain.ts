import type { BotClient, Player } from '../../bot/BotClient';
import { Brain } from '../../bot/Brain';
import { SKILLS } from '../../bot/skill';
import type { PlayerEvent } from '../../game/protocol';
import type { BotLevel } from '../../pvp/kit';
import { AIR } from '../../world/blocks';
import type { BattleBox } from '../games/battleBox';
import { TEAMS } from '../games';
import type { Seat } from '../match';
import { slotWith } from './hands';

/** Fights like the PvP bots, and when nobody is close works on the wool in the middle. */
export class BoxBrain implements Player {
  readonly fighter: Brain;
  private job: { x: number; y: number; z: number; break: boolean; until: number } | null = null;
  private readonly keen: number;
  constructor(private match: BattleBox, private seat: Seat, level: BotLevel) {
    this.fighter = new Brain({ world: match.server.world }, SKILLS[level]);
    this.keen = { easy: 0.5, normal: 0.75, hard: 0.95, expert: 1 }[level];
  }
  noticed(id: number, e: PlayerEvent): void { this.fighter.noticed?.(id, e); }
  hurt(n: number): void { this.fighter.hurt?.(n); this.job = null; }
  renewed(): void { this.fighter.renewed?.(); this.job = null; }

  play(me: BotClient): void {
    const p = me.physics, near = Math.min(99, ...me.foes().map((f) => Math.hypot(f.x - p.x, f.z - p.z) + Math.abs(f.y - p.y)));
    const c = this.match.square[4], toMid = Math.hypot(c[0] + 0.5 - p.x, c[2] + 0.5 - p.z);
    // Two of a side see to the wool while the others keep the rest off, all of them when it is nearly won.
    const mates = this.match.inIt.filter((s) => s.team === this.seat.team && s.up), first = mates.indexOf(this.seat) < Math.max(1, Math.ceil(mates.length / 2));
    const work = near > (toMid < 3.5 ? 3 : 5) && (first || !me.foes().length) && this.wool(me);
    if (!work) { me.input.attack = false; this.fighter.play(me); }
  }

  /** True: busy with the wool. */
  private wool(me: BotClient): boolean {
    const mine = this.seat.team, sq = this.match.square, now = me.ticks, i = me.input, p = me.physics;
    if (this.job && (now > this.job.until || (this.match.server.world.getBlock(this.job.x, this.job.y, this.job.z) === AIR) === this.job.break)) this.job = null;
    if (!this.job) {
      const todo = sq.map((q, k) => ({ q, s: this.match.standsOn(k) })).filter((t) => t.s !== mine);
      if (!todo.length || Math.random() > this.keen * 0.5) return false;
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
      if (p.horizontalCollision && p.onGround) i.jump = true;
      return true;
    }
    // Not standing in the hole that is to be filled.
    if (!j.break && Math.abs(x - p.x) < 0.85 && Math.abs(z - p.z) < 0.85 && p.y < j.y + 1) { me.yaw = Math.atan2(-(p.x - x || 0.1), -(p.z - z || 0.1)); i.forward = 1; if (p.horizontalCollision) i.jump = true; return true; }
    const y = j.break ? j.y + 0.98 : j.y + 0.02, dx = x - p.x, dz = z - p.z;
    me.yaw = Math.atan2(-dx, -dz); me.pitch = Math.atan2(y - me.eyeY, Math.max(0.05, Math.hypot(dx, dz)));
    if (j.break) { const s = slotWith(me, 'shears'); if (s >= 0) me.selectSlot(s); i.attack = true; } else {
      const s = slotWith(me, TEAMS[this.seat.team].wool);
      if (s < 0) { this.job = null; return false; }
      me.selectSlot(s);
      if (now % 4 === 0) i.press('use');
    }
    return true;
  }
}
