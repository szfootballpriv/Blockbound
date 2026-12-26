import { ARCHETYPES, CUBE_FUSE, CUBE_POWER, SHRUGS_OFF, archetypeOf, type Archetype } from '../../mobs/sulfurCube';
import type { SoundName } from '../../audio/names';
import { Goal, JUMP, LOOK, MOVE, setMobGoals, type MobEnv } from './goals';
import { yawTowards, type Mob } from './Mob';
import type { MobDamage } from './manager';

/**
 * Sulfur cubes (vanilla SulfurCube): they hop about like slimes and harm
 * nobody. A grown one swallows a block, given to it or found lying about, and
 * then no longer moves by itself nor feels a blow; every push sends it off as
 * its block lets it: far, high, sliding, floating. How it moves is in
 * Mob.travel; here are its mind and what the blocks do to others.
 */
class CubeFloatGoal extends Goal {
  readonly flags = JUMP | MOVE;
  canUse(): boolean { return !this.m.stuffing && (this.m.inWater || this.m.inLava); }
  tick(): void { if (this.env.rand() < 0.8) this.m.jump(); this.m.slime!.want = 1.2; }
}
class CubeWayGoal extends Goal {
  readonly flags = LOOK;
  private next = 0;
  canUse(): boolean { return !this.m.stuffing; }
  tick(): void {
    const m = this.m;
    // After whoever holds a slimeball, else somewhere new every few seconds.
    let near: { x: number; z: number } | null = null, best = 100;
    for (const p of this.env.players()) {
      const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2 + (p.z - m.z) ** 2;
      if (d < best && p.held === 'blockbound:slime_ball') { best = d; near = p; }
    }
    if (near) { m.slime!.dir = yawTowards(near.x - m.x, near.z - m.z); m.slime!.after = best > 4; return; }
    m.slime!.after = undefined;
    if (--this.next > 0) return;
    this.next = 40 + Math.floor(this.env.rand() * 60);
    m.slime!.dir = this.env.rand() * Math.PI * 2;
  }
}
class CubeHopGoal extends Goal {
  readonly flags = JUMP | MOVE;
  canUse(): boolean { return !this.m.stuffing && this.m.vehicle === null; }
  tick(): void {
    const s = this.m.slime!, n = 10 + Math.floor(this.env.rand() * 20);
    s.want = s.after === false ? 0 : 1;
    s.pause = s.after ? Math.floor(n / 3) : this.m.lastHurtBy ? Math.floor(n / 2) : n;
  }
}
setMobGoals('sulfur_cube', (m, env, goals) => {
  goals.add(1, new CubeFloatGoal(m, env));
  goals.add(3, new CubeWayGoal(m, env));
  goals.add(5, new CubeHopGoal(m, env));
});

export interface CubeEnv extends MobEnv {
  sound(m: Mob, name: SoundName, volume?: number, pitch?: number): void;
  knockback(m: Mob, strength: number, dx: number, dz: number): void;
}

/** Fill it with a block. */
export function swallow(m: Mob, item: string): boolean {
  if (m.type !== 'sulfur_cube' || m.baby || m.carried || !m.alive || !archetypeOf(item)) return false;
  m.carried = item;
  m.persistent = true;
  m.extraVersion++;
  if (m.slime) { m.slime.want = 0; m.slime.after = undefined; }
  return true;
}
/** Take the block out of it: the item, or null when there is none. */
export function disgorge(m: Mob): string | null {
  const item = m.type === 'sulfur_cube' && m.alive ? m.carried : null;
  if (item) { m.carried = null; m.cubeFuse = -1; m.extraVersion++; }
  return item;
}
/** Set off one that is full of TNT. */
export function lightCube(m: Mob): boolean {
  if (m.type !== 'sulfur_cube' || !m.alive || archetypeOf(m.carried) !== 'explosive' || m.cubeFuse >= 0) return false;
  m.cubeFuse = CUBE_FUSE;
  m.extraVersion++;
  return true;
}

/** A blow against a full one: it only flies. True when that was all. */
export function cubeStruck(m: Mob, env: CubeEnv, src: MobDamage): boolean {
  const a = m.stuffing;
  if (!a || !SHRUGS_OFF.has(src.cause)) return false;
  if (src.cause === 'explosion') lightCube(m);
  const from = src.from ?? src.player ?? src.mob;
  if (!from || src.shoves === false || src.cause === 'explosion' || m.invulnerable > 10) return true;
  m.invulnerable = 20;
  env.knockback(m, a.hit, from.x - m.x, from.z - m.z);
  env.sound(m, `entity.sulfur_cube.${a.voice}.hit` as SoundName);
  return true;
}

/** Someone walks into it, or another body does: how hard it is pushed (its block says how much of it it feels). */
export function cubePushed(m: Mob, a: Archetype, push: number, env: CubeEnv): number {
  const k = 1 - m.steady, felt = push * k;
  if (felt >= a.push * 0.95 && m.age - m.pushHeard >= a.pause * 20) { m.pushHeard = m.age; env.sound(m, `entity.sulfur_cube.${a.voice}.push` as SoundName, 0.6); }
  return k;
}

/** Each tick; true once it has gone off. */
export function tickCube(m: Mob, env: CubeEnv, host: { zap(id: string): void; hurt(o: Mob): void; frost(): void }): boolean {
  if (m.bounced > 0) { env.sound(m, 'entity.sulfur_cube.bounce', Math.min(1, 0.25 + m.bounced)); m.bounced = 0; }
  const kind = m.carried ? archetypeOf(m.carried) : null;
  if (!kind) return false;
  if (kind === 'explosive') {
    if (m.cubeFuse < 0) { if (m.fire > 0 || m.inLava) { lightCube(m); env.sound(m, 'entity.tnt.primed'); } } else if (--m.cubeFuse < 0) return true;
  } else if (kind === 'cold' && m.onGround && !m.vehicle) host.frost();
  else if (kind === 'hot') {
    const h = m.width / 2 + 0.05;
    for (const p of env.players()) {
      const w = p.halfWidth ?? 0.3;
      if (p.attackable && Math.abs(p.x - m.x) < h + w && Math.abs(p.z - m.z) < h + w && p.y < m.y + m.height + 0.05 && p.y + (p.height ?? 1.8) > m.y) host.zap(p.id);
    }
    for (const o of env.mobsNear(m.x, m.y, m.z, 1.5, 1.5, 1.5)) {
      if (o !== m && o.alive && o.type !== 'sulfur_cube' && Math.abs(o.x - m.x) < h + o.width / 2 && Math.abs(o.z - m.z) < h + o.width / 2 && o.y < m.y + m.height + 0.05 && o.y + o.height > m.y) host.hurt(o);
    }
  }
  return false;
}
export { ARCHETYPES, CUBE_POWER };
