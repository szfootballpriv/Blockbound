import type { World } from '../../world/World';
import * as B from '../../world/blocks';
import type { Goal, MobEnv, MobPlayer } from './goals';
import { setMobGoals } from './goals';
import type { Mob } from './Mob';
import { HurtByTargetGoal, NearestPlayerTargetGoal, targetOf } from './monsters';
import { NearestMobTargetGoal } from './tamable';

/**
 * The Wither (vanilla WitherBoss): built of four soul blocks and three
 * wither skeleton skulls, it gathers strength for eleven seconds, goes off
 * like a blast of 7, and then hunts everything that is not dead already.
 * Each of its three heads has a mind of its own; hurt, it breaks what is
 * about it, and at half its health arrows no longer reach it.
 */
export const CHARGE_TICKS = 220;
export const WITHER_BLAST = 7;
/** How far one of its heads reaches. */
const REACH = 20, SIDE_REACH = 30;

export interface WitherData {
  /** Ticks until it is whole (0: it is). */
  charge: number;
  /** Whom the two smaller heads look at. */
  side: [string | null, string | null];
  next: [number, number];
  idle: [number, number];
  /** Ticks until what stands about it breaks (vanilla destroyBlocksTick). */
  smash: number;
  wait: number;
  sees: number;
  roam: { x: number; y: number; z: number; ticks: number } | null;
}
export const newWither = (): WitherData => ({ charge: 0, side: [null, null], next: [0, 0], idle: [0, 0], smash: 0, wait: 40, sees: 0, roam: null });
/** Under half its health a shield of its own turns arrows away (vanilla isPowered). */
export const armoured = (m: Mob): boolean => m.health <= m.maxHealth / 2;

/** What it does not go for: the dead (vanilla #wither_friends), and what is no living thing. */
export const preys = (o: Mob): boolean => o.alive && !o.def.undead && !o.lifeless && !o.def.thing && o.type !== 'wither';

setMobGoals('wither', (m, env, _goals, targets) => {
  targets.add(1, new HurtByTargetGoal(m, env, false));
  targets.add(2, new NearestPlayerTargetGoal(m, env, false) as Goal);
  targets.add(3, new NearestMobTargetGoal(m, env, preys));
});

/** Where a head is: 0 the great one, 1 on its right, 2 on its left (vanilla getHeadX, Y and Z). */
export function headAt(m: Mob, i: number): [number, number, number] {
  if (!i) return [m.x, m.y + 3, m.z];
  const side = i === 1 ? 1.3 : -1.3;
  return [m.x + Math.cos(m.yaw) * side, m.y + 2.2, m.z - Math.sin(m.yaw) * side];
}

export interface WitherWorks {
  skull(m: Mob, x: number, y: number, z: number, dx: number, dy: number, dz: number, blue: boolean): void;
  /** It is whole: the blast, and the cry the whole world hears. */
  wakes(m: Mob): void;
  /** Break a block, with what it drops. */
  smash(x: number, y: number, z: number): void;
}

const IMMUNE = /:(barrier|bedrock|end_portal|end_portal_frame|end_gateway|(repeating_|chain_)?command_block|structure_block|jigsaw|moving_piston|moving|light|reinforced_deepslate)(_|$)/;
/** What a wither cannot break (vanilla #wither_immune). */
export const witherProof = (id: number): boolean => IMMUNE.test(B.BLOCKS[id].name);

function shoot(m: Mob, env: MobEnv, works: WitherWorks, head: number, x: number, y: number, z: number, blue: boolean): void {
  const [hx, hy, hz] = headAt(m, head);
  env.sound(m, 'entity.wither.shoot', 1, 0.8 + env.rand() * 0.4);
  works.skull(m, hx, hy, hz, x - hx, y - hy, z - hz, blue);
}
const at = (p: MobPlayer): [number, number, number] => [p.x, p.y + (p.eyeY - p.y) * 0.5, p.z];

/** One tick of it (vanilla aiStep and customServerAiStep). */
export function tickWither(m: Mob, env: MobEnv, works: WitherWorks): void {
  const w = m.wither!;
  if (w.charge > 0) {
    m.vx = m.vz = 0;
    if (--w.charge === 0) { m.extraVersion++; works.wakes(m); }
    else if (w.charge % 10 === 0) { m.health = Math.min(m.maxHealth, m.health + 10); m.extraVersion++; }
    return;
  }
  const p = targetOf(m, env), hard = env.difficulty() === 'normal' || env.difficulty() === 'hard';

  // --- Its way through the air: over whom it is after (at half its health level with them), and up to them.
  m.vy *= 0.6;
  if (p) {
    w.roam = null;
    if (m.y < p.y || (!armoured(m) && m.y < p.y + 5)) { const up = Math.max(0, m.vy); m.vy = up + 0.3 - up * 0.6; }
    const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz);
    if (d > 3) { m.vx += dx / d * 0.3 - m.vx * 0.6; m.vz += dz / d * 0.3 - m.vz * 0.6; }
    m.lookAt(p.x, p.eyeY, p.z, 10 * Math.PI / 180, 40 * Math.PI / 180);
  } else {
    // vanilla WaterAvoidingRandomFlyingGoal: it drifts about.
    if (!w.roam && env.rand() < 1 / 60) w.roam = { x: m.x + (env.rand() * 2 - 1) * 12, y: m.y + (env.rand() * 2 - 1) * 5, z: m.z + (env.rand() * 2 - 1) * 12, ticks: 120 };
    const r = w.roam;
    if (r) {
      const dx = r.x - m.x, dy = r.y - m.y, dz = r.z - m.z, d = Math.hypot(dx, dy, dz);
      if (d < 1 || --r.ticks <= 0 || m.horizontalCollision) w.roam = null;
      else { m.vx += dx / d * 0.03; m.vz += dz / d * 0.03; if (dy > 0) m.vy += 0.09; else m.vy += 0.06; }
    } else m.vy += 0.065; // (it hangs in the air, sinking a little)
  }
  if (Math.hypot(m.vx, m.vz) > 0.05) m.yaw = Math.atan2(-m.vx, -m.vz);

  // --- The great head: a skull every two seconds at what it sees within 20 blocks, one in a thousand of them blue.
  if (p) {
    const sees = env.canSee(m, p.x, p.eyeY, p.z);
    w.sees = sees ? w.sees + 1 : 0;
    if (--w.wait <= 0) {
      if (sees && Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) <= REACH) { shoot(m, env, works, 0, ...at(p), env.rand() < 0.001); w.wait = 40; } else w.wait = 1;
    }
  } else { w.sees = 0; if (w.wait < 20) w.wait = 20; }

  // --- The two others.
  for (const i of [0, 1] as const) {
    if (m.age < w.next[i]) continue;
    w.next[i] = m.age + 10 + Math.floor(env.rand() * 10);
    if (hard && w.idle[i]++ > 15) {
      // With nothing to do for long they shoot about themselves, and it is the blue ones they shoot.
      shoot(m, env, works, i + 1, m.x + (env.rand() * 2 - 1) * 10, m.y + (env.rand() * 2 - 1) * 5, m.z + (env.rand() * 2 - 1) * 10, true);
      w.idle[i] = 0;
    }
    const id = w.side[i], q = id ? env.player(id) : null;
    if (id) {
      if (q && q.attackable && Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z) <= SIDE_REACH && env.canSee(m, q.x, q.eyeY, q.z)) {
        shoot(m, env, works, i + 1, ...at(q), false);
        w.next[i] = m.age + 40 + Math.floor(env.rand() * 20);
        w.idle[i] = 0;
      } else eyes(m, i, null);
      continue;
    }
    const near: string[] = [];
    for (const o of env.players()) if (o.attackable && Math.abs(o.x - m.x) < REACH && Math.abs(o.y - m.y) < 10 && Math.abs(o.z - m.z) < REACH && env.canSee(m, o.x, o.eyeY, o.z)) near.push(o.id);
    for (const o of env.mobsNear(m.x, m.y, m.z, REACH, 8, REACH)) if (o !== m && preys(o) && env.canSee(m, o.x, o.eyeY, o.z)) near.push(`mob:${o.id}`);
    if (near.length) eyes(m, i, near[Math.floor(env.rand() * near.length)]);
  }

  // --- Struck, it breaks out of whatever is about it a second later.
  if (w.smash > 0 && --w.smash === 0 && env.griefing) {
    let any = false;
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z), r = Math.floor(m.width / 2 + 1);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (let dy = 0; dy <= Math.floor(m.height); dy++) {
      const id = env.world.getBlockOr(x + dx, y + dy, z + dz, B.AIR);
      if (id === B.AIR || B.FLUID_KIND[id] || witherProof(id)) continue;
      works.smash(x + dx, y + dy, z + dz);
      any = true;
    }
    if (any) env.sound(m, 'entity.wither.break_block', 2, 0.8 + env.rand() * 0.4);
  }
  if (m.age % 20 === 0 && m.health < m.maxHealth) { const was = armoured(m); m.health = Math.min(m.maxHealth, m.health + 1); if (armoured(m) !== was) m.extraVersion++; }
}

/** One of the smaller heads turns to somebody, or to nobody. */
function eyes(m: Mob, i: 0 | 1, to: string | null): void {
  if (m.wither!.side[i] === to) return;
  m.wither!.side[i] = to;
  m.extraVersion++;
}

// --- What it is built of ----------------------------------------------------------------------

const SKULL = /:wither_skeleton_skull(_|$)/, SOUL: ReadonlySet<number> = new Set([B.SOUL_SAND, B.SOUL_SOIL]);
export const isWitherSkull = (id: number): boolean => SKULL.test(B.BLOCKS[id].name);
type Step = readonly [number, number, number];
const AXES: Step[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * The body a skull was just set on, if it is one: a T of soul sand or soul
 * soil with a skull on each of its arms and on its middle, and air beside
 * its foot (vanilla WitherSkullBlock.getOrCreateWitherFull). It may stand,
 * lie or hang, as in vanilla.
 */
export function witherBody(world: World, x: number, y: number, z: number): { cells: [number, number, number][]; foot: [number, number, number]; yaw: number } | null {
  const get = (c: Step) => world.getBlockOr(c[0], c[1], c[2], B.STONE), go = (a: Step, d: Step, n = 1): [number, number, number] => [a[0] + d[0] * n, a[1] + d[1] * n, a[2] + d[2] * n];
  if (!isWitherSkull(get([x, y, z]))) return null;
  for (const up of AXES) for (const side of AXES) {
    if (up[0] * side[0] + up[1] * side[1] + up[2] * side[2] !== 0) continue;
    // The skull may be the left, the middle or the right one of the three.
    for (const k of [-1, 0, 1]) {
      const head = go([x, y, z], side, k), mid = go(head, up, -1), foot = go(head, up, -2);
      const skulls = [go(head, side, -1), head, go(head, side)], soul = [go(mid, side, -1), mid, go(mid, side), foot];
      if (!skulls.every((c) => isWitherSkull(get(c))) || !soul.every((c) => SOUL.has(get(c))) || get(go(foot, side)) !== B.AIR || get(go(foot, side, -1)) !== B.AIR) continue;
      return { cells: [...skulls, ...soul], foot, yaw: side[0] ? 0 : Math.PI / 2 };
    }
  }
  return null;
}
