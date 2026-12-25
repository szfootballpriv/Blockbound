import { FloatGoal, Goal, JUMP, LOOK, MOVE, TARGET, setMobGoals, type MobEnv, type MobPlayer } from './goals';
import { inMeleeRange } from './monsters';
import type { Mob } from './Mob';
import { ANGRY, HEARD, IN_PEACE, anger, mindOf, stir } from './wardenMind';

/**
 * The warden (vanilla Warden, WardenAi and AngerManagement). It is blind: it
 * goes by what it hears (server/sculk.ts tells it), by who touches it and by
 * what it smells. Whoever disturbs it makes it angrier, each on their own;
 * from 80 on it roars and comes for them, and what it cannot reach it shouts
 * at through walls. Left in peace for a minute it digs itself in again.
 */
const DEG = Math.PI / 180;
export const EMERGE = 134, DIG = 100, SNIFF = 84, ROAR = 84, BOOM = 60;
const ROAR_AT = 25, BOOM_AT = 34, HIT_EVERY = 18;
const STRUCK = 100, SMELT = 35, ROARED = 20;
/** How often it makes it dark about it, and how far. */
const DARK_EVERY = 120, DARK_RANGE = 20;
const BOOM_RANGE = { side: 15, up: 20 }, BOOM_DAMAGE = 10;
/** Whom it is angriest at, of those that are there (vanilla: players before others when it is as angry at both). */
function worst(m: Mob, env: MobEnv): { p: MobPlayer; n: number } | null {
  const v = mindOf(m);
  let best: { p: MobPlayer; n: number } | null = null;
  for (const [id, n] of v.anger) {
    const p = env.player(id);
    if (!p || !p.attackable || p.mob?.type === 'warden') { if (!p || p.mob) v.anger.delete(id); continue; }
    if (!best || n > best.n || (n === best.n && best.p.mob && !p.mob)) best = { p, n };
  }
  return best;
}
const far = (m: Mob, p: MobPlayer) => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z);

export class WardenGoal extends Goal {
  readonly flags = MOVE | LOOK | JUMP | TARGET;
  private hurtAt = -1;
  private hitWait = 0;
  private path = 0;
  private touched = 0;
  private going = 0;
  private stroll = 0;
  canUse(): boolean { return true; }
  canContinue(): boolean { return true; }

  tick(): void {
    const m = this.m, env = this.env, v = mindOf(m);
    v.time++;
    if (v.act === 'emerge') { this.still(); if (v.time === 1) env.sound(m, 'entity.warden.emerge', 5); if (v.time >= EMERGE) stir(m, null); return; }
    if (v.act === 'dig') { this.still(); if (v.time === 1) env.sound(m, 'entity.warden.dig', 5); if (v.time >= DIG) env.vanish(m); return; }
    this.feel();
    const top = worst(m, env), level = top?.n ?? 0;
    // Its heart, faster the angrier it is.
    if (m.age % (40 - Math.floor(Math.min(1, level / ANGRY) * 30)) === 0) env.sound(m, 'entity.warden.heartbeat', 5);
    if ((m.age + m.id) % DARK_EVERY === 0) env.darken?.(m, DARK_RANGE);
    if (v.act === 'sniff') {
      this.still();
      if (v.time >= SNIFF) { stir(m, null); this.smelt(); }
      return;
    }
    if (v.act === 'roar') {
      this.still();
      const p = top?.p;
      if (p) m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
      if (v.time === ROAR_AT) env.sound(m, 'entity.warden.roar', 3);
      if (v.time < ROAR) return;
      stir(m, null);
      if (p) { anger(m, p.id, ROARED); this.takeOn(p.id); }
      return;
    }
    if (v.act === 'boom') { this.booming(); return; }
    const foe = this.foe(top);
    if (foe) { this.fight(foe); return; }
    if (level >= ANGRY) { stir(m, 'roar'); return; }
    if (v.peace-- <= 0 && m.onGround) { stir(m, 'dig'); return; }
    if (v.at) {
      // To where the noise was.
      const d = Math.hypot(v.at.x - m.x, v.at.z - m.z);
      m.lookAt(v.at.x, v.at.y + 1, v.at.z, 10 * DEG, 10 * DEG);
      if (d < 2 || ++this.going > 200) { v.at = null; this.going = 0; m.stopNavigation(); } else if (!m.navigating || m.age % 20 === 0) m.navigateTo(env.world, v.at.x, v.at.y, v.at.z, 0.7);
      return;
    }
    if (v.sniffWait-- <= 0 && m.onGround && this.near(24)) { v.sniffWait = 100 + Math.floor(env.rand() * 100); m.stopNavigation(); env.sound(m, 'entity.warden.sniff', 5); stir(m, 'sniff'); return; }
    if (!m.navigating && this.stroll-- <= 0) {
      this.stroll = 30 + Math.floor(env.rand() * 60);
      m.navigateTo(env.world, m.x + (env.rand() - 0.5) * 16, m.y, m.z + (env.rand() - 0.5) * 16, 0.5);
    }
  }

  private still(): void { this.m.stopNavigation(); this.m.vx = this.m.vz = 0; }
  private takeOn(id: string): void { this.m.target = id; mindOf(this.m).boomWait = 200; this.hitWait = 0; }

  /** What reaches it by itself: a blow, a touch; and the anger that fades, by one a second. */
  private feel(): void {
    const m = this.m, env = this.env, v = mindOf(m);
    if (v.deaf > 0) v.deaf--;
    if (v.boomWait > 0) v.boomWait--;
    if (this.touched > 0) this.touched--;
    if (m.lastHurtBy && m.lastHurtByTime !== this.hurtAt) {
      this.hurtAt = m.lastHurtByTime;
      const p = env.player(m.lastHurtBy);
      if (p?.attackable) {
        anger(m, p.id, STRUCK); v.peace = IN_PEACE;
        // Someone that close it goes for at once.
        if (!m.target && far(m, p) < 5) { if (v.act === 'roar' || v.act === 'sniff') stir(m, null); this.takeOn(p.id); }
      }
    }
    if (m.age % 20 === 0) for (const [id, n] of v.anger) if (n <= 1) v.anger.delete(id); else v.anger.set(id, n - 1);
    if (this.touched === 0) {
      const reach = m.width / 2 + 0.35;
      for (const p of env.players()) if (p.attackable && Math.abs(p.x - m.x) < reach && Math.abs(p.z - m.z) < reach && p.y < m.y + m.height && p.y + 1.8 > m.y) this.bumped(p);
      for (const o of env.mobsNear(m.x, m.y, m.z, reach, 1, reach)) if (o !== m && o.type !== 'warden' && o.alive) this.bumped(env.view(o));
    }
  }
  private bumped(p: MobPlayer): void { this.touched = 20; const v = mindOf(this.m); v.peace = IN_PEACE; if (anger(this.m, p.id, HEARD) < ANGRY) v.at = { x: p.x, y: p.y, z: p.z }; }

  private near(r: number): MobPlayer | null {
    const m = this.m;
    let best: MobPlayer | null = null, d = r;
    for (const p of this.env.players()) if (p.attackable && far(m, p) < d) { best = p; d = far(m, p); }
    if (!best) for (const o of this.env.mobsNear(m.x, m.y, m.z, r, r, r)) if (o !== m && o.type !== 'warden' && o.alive && Math.hypot(o.x - m.x, o.y - m.y, o.z - m.z) < d) { best = this.env.view(o); d = far(m, best); }
    return best;
  }
  /** vanilla Sniffing.stop: who is close is smelt, and the others looked for. */
  private smelt(): void {
    const m = this.m, p = this.near(24), v = mindOf(m);
    if (!p) return;
    if (Math.hypot(p.x - m.x, p.z - m.z) < 6 && Math.abs(p.y - m.y) < 20) anger(m, p.id, SMELT);
    v.at ??= { x: p.x, y: p.y, z: p.z };
  }

  /** Whom it fights, for as long as it is angry at them. */
  private foe(top: { p: MobPlayer; n: number } | null): MobPlayer | null {
    const m = this.m, v = mindOf(m);
    if (!m.target) return null;
    const p = this.env.player(m.target);
    if (!p?.attackable || (v.anger.get(m.target) ?? 0) < ANGRY || far(m, p) > 48) { m.target = null; m.aggressive = false; m.stopNavigation(); v.peace = IN_PEACE; return null; }
    // Somebody else has made it angrier still.
    if (top && top.p.id !== m.target && top.n > (v.anger.get(m.target) ?? 0) && top.n >= ANGRY) { m.target = top.p.id; return top.p; }
    return p;
  }
  private fight(p: MobPlayer): void {
    const m = this.m, env = this.env, v = mindOf(m);
    v.peace = IN_PEACE; v.at = null; m.aggressive = true;
    m.lookAt(p.x, p.eyeY, p.z, 30 * DEG, 30 * DEG);
    if (this.hitWait > 0) this.hitWait--;
    const sees = env.canSee(m, p.x, p.eyeY, p.z);
    if (inMeleeRange(m, p) && sees) {
      if (this.hitWait === 0) {
        this.hitWait = HIT_EVERY; m.swingTime = 6;
        env.event(m, 'attack');
        env.sound(m, 'entity.warden.attack_impact', 10);
        env.attack(m, p);
        v.boomWait = Math.max(v.boomWait, 40);
      }
    } else if (v.boomWait === 0 && Math.hypot(p.x - m.x, p.z - m.z) < BOOM_RANGE.side && Math.abs(p.y - m.y) < BOOM_RANGE.up) {
      m.stopNavigation();
      env.sound(m, 'entity.warden.sonic_charge', 3);
      stir(m, 'boom');
      return;
    }
    if (this.path-- <= 0) { this.path = 5 + Math.floor(env.rand() * 5); m.navigateTo(env.world, p.x, p.y, p.z, 1.2); }
  }
  /** vanilla SonicBoom: through walls, armor and shields. */
  private booming(): void {
    const m = this.m, env = this.env, v = mindOf(m), p = m.target ? env.player(m.target) : null;
    this.still();
    if (p) m.lookAt(p.x, p.eyeY, p.z, 90 * DEG, 90 * DEG);
    if (v.time === BOOM_AT && p?.attackable && Math.hypot(p.x - m.x, p.z - m.z) < BOOM_RANGE.side && Math.abs(p.y - m.y) < BOOM_RANGE.up) {
      env.sound(m, 'entity.warden.sonic_boom', 3);
      env.boom?.(m, p, BOOM_DAMAGE);
    }
    if (v.time >= BOOM) { stir(m, null); v.boomWait = 40; }
  }
}

setMobGoals('warden', (m, env, goals) => {
  goals.add(0, new FloatGoal(m, env));
  goals.add(1, new WardenGoal(m, env));
});
