import { PLAYER_DEAD } from '../game/protocol';
import { SHIELD_CYCLE, type Drill } from '../pvp/training';
import type { World } from '../world/World';
import type { BotClient, Player } from './BotClient';
import { Navigator, bodyFooting } from './nav';

const SHIELD = 'blockbound:shield';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Comes this near, and goes after whoever is farther off than the second; from the third it lets the shield down to run. */
const NEAR = 2.6, FAR = 3.6, RUN = 7;

/**
 * A partner to train against a shield with. It turns to its rival, keeps
 * near, and raises its shield: for good, or up and down in an even beat.
 * It never hits. Knocked aside, the shield is down for its five seconds
 * as in any fight; to train stun slams it is up again a second later. In the air
 * (mace scenarios) and as one who cannot die it only looks at its rival.
 */
export class ShieldDummy implements Player {
  private beat = 0;
  private coming = false;
  private stuck = 0;
  private side = 1;
  private raised = false;
  private readonly nav: Navigator;

  constructor(private drill: Drill, private world: World) { this.nav = new Navigator(world); }

  renewed(): void { this.beat = 0; this.raised = false; this.coming = false; this.nav.reset(); }

  play(me: BotClient): void {
    const { input, physics: p } = me;
    input.forward = input.strafe = 0;
    input.jump = input.sneak = input.sprint = input.attack = false;
    const foe = me.foes().find((r) => !(r.flags & PLAYER_DEAD));
    let gap = 0;
    const { kind } = this.drill;
    if (kind === 'mace' || kind === 'immortal') {
      if (foe) {
        const dx = foe.x - p.x, dy = foe.y - p.y, dz = foe.z - p.z;
        if (Math.hypot(dx, dz) > 0.3) me.yaw += Math.max(-0.35, Math.min(0.35, wrap(Math.atan2(-dx, -dz) - me.yaw)));
        me.pitch = Math.max(-1.3, Math.min(1.3, Math.atan2(dy, Math.max(Math.hypot(dx, dz), 1)) * 0.8));
      }
      input.use = false;
      return;
    }
    if (foe) {
      const dx = foe.x - p.x, dz = foe.z - p.z;
      gap = Math.hypot(dx, dz);
      this.coming = gap > (this.coming ? NEAR : FAR);
      const to = this.coming ? this.nav.toward(me.ticks, p.x, p.y, p.z, foe.x, foe.y, foe.z) : null;
      // Faces the way it runs, but always its rival with the shield up.
      const run = !!to && gap > RUN, want = run ? Math.atan2(p.x - to.x, p.z - to.z) : Math.atan2(-dx, -dz);
      if (gap > 0.3) me.yaw += Math.max(-0.6, Math.min(0.6, wrap(want - me.yaw)));
      me.pitch = Math.atan2(foe.y - p.y, Math.max(gap, 1)) * 0.6;
      if (to) this.go(me, Math.atan2(p.x - to.x, p.z - to.z), run);
    }
    this.stuck = this.coming && Math.hypot(p.vx, p.vz) < 0.01 ? this.stuck + 1 : 0;
    if (this.stuck > 5) { input.jump = true; if (this.stuck % 14 === 13) this.side = -this.side; }
    if (kind === 'stun') {
      // Always up. When the server has let go of it (an axe), let go of the button too, and press it anew.
      input.use = !(this.raised && !me.player.using) && me.coolingDown(SHIELD) <= 0;
      this.raised = input.use;
      return;
    }
    // The beat starts anew once a shield that was knocked aside can be raised again.
    if (me.coolingDown(SHIELD) > 0 || gap > RUN) { this.beat = 0; input.use = false; return; }
    const { up, down } = SHIELD_CYCLE[this.drill.speed];
    input.use = this.drill.mode === 'always' || this.beat % (up + down) < up;
    this.beat++;
  }

  /** Walk that way with the keys, round what stands in it. */
  private go(me: BotClient, want: number, run: boolean): void {
    const { input, physics: p } = me;
    let heading = want;
    for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.7, -1.7, 2.3, -2.3]) {
      const a = want + off * this.side, f = bodyFooting(this.world, p.x - Math.sin(a) * 0.7, p.y, p.z - Math.cos(a) * 0.7);
      if (f !== 'free' && f !== 'step') continue;
      heading = a;
      if (f === 'step' && p.onGround) input.jump = true;
      break;
    }
    const eighth = Math.round(wrap(heading - me.yaw) / (Math.PI / 4)) * Math.PI / 4, f = Math.cos(eighth), s = Math.sin(eighth);
    input.forward = Math.abs(f) < 0.3 ? 0 : Math.sign(f);
    input.strafe = Math.abs(s) < 0.3 ? 0 : Math.sign(s);
    input.sprint = run && input.forward > 0;
  }
}
