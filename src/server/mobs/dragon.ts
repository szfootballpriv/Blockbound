import * as B from '../../world/blocks';
import { AIR, FIRE_AGE, FLUID_KIND } from '../../world/blocks';
import { MAX_Y } from '../../world/constants';
import { DRAGON_DEATH, SITS, Trail, dragonParts, type DragonPart, type DragonPhase, type PartBox } from '../../mobs/dragon';
import type { MobPlayer } from './goals';
import type { MobDamage, MobManager } from './manager';
import type { Mob } from './Mob';

/**
 * The Ender Dragon (vanilla EnderDragon and its phases): it circles the
 * middle on a web of points, swoops at whoever it picks out, spits balls of
 * its breath, comes down on the fountain to roar and breathe, and dies there.
 */
type Point = { x: number; y: number; z: number };

/** What it needs to know of the fight it belongs to; without one it circles where it was called. */
export interface DragonHome {
  /** How many crystals stand on the pillars. */
  crystals(): number;
  crystalsNear(m: Mob): Mob | null;
  slain(m: Mob): void;
  /** It has been beaten before: there is far less experience in it. */
  readonly before: boolean;
}

export interface Dragon {
  phase: DragonPhase;
  readonly trail: Trail;
  /** How fast it turns, in degrees (vanilla yRotA). */
  turn: number;
  /** In a wall: slower. */
  stuck: boolean;
  /** The points still before it, and the one it makes for. */
  path: Point[] | null;
  to: Point | null;
  clockwise: boolean;
  target: string | null;
  /** Ticks in this phase, or since something in it. */
  ticks: number;
  charge: number;
  breaths: number;
  breath: Point | null;
  /** Damage taken while it sat. */
  sore: number;
  crystal: Mob | null;
  middle: { x: number; z: number };
  home: DragonHome | null;
  nodes: Point[] | null;
  parts: PartBox[];
  /** When its wings last struck somebody. */
  buffeted: Map<string, number>;
}
export const newDragon = (x: number, z: number, home: DragonHome | null): Dragon => ({
  phase: 'holding', trail: new Trail(), turn: 0, stuck: false, path: null, to: null, clockwise: false, target: null, ticks: 0, charge: 0, breaths: 0, breath: null, sore: 0, crystal: null,
  middle: { x, z }, home, nodes: null, parts: [], buffeted: new Map(),
});

// --- The web of points it flies along ------------------------------------------------------
/** Which of the 24 points each is joined to (vanilla nodeAdjacency). */
export const WEB: readonly number[] = [6146, 8197, 8202, 16404, 32808, 32848, 65696, 131392, 131712, 263424, 526848, 525313, 1581057, 3166214, 2138120, 6373424, 4358208, 12910976, 9044480, 9706496, 15216640, 13688832, 11763712, 8257536];

function nodesOf(m: Mob, env: MobManager): Point[] {
  const d = m.dragon!, { x, z } = d.middle;
  return d.nodes ??= WEB.map((_, i) => {
    const [r, a, up] = i < 12 ? [60, 2 * (-Math.PI + Math.PI / 12 * i), 5] : i < 20 ? [40, 2 * (-Math.PI + Math.PI / 8 * (i - 12)), 10] : [20, 2 * (-Math.PI + Math.PI / 4 * (i - 20)), 0];
    const px = Math.floor(x + r * Math.cos(a)), pz = Math.floor(z + r * Math.sin(a));
    return { x: px, y: Math.max(73, env.world.getHeight(px, pz) + up), z: pz };
  });
}
const d2 = (a: Point, b: Point): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const crystals = (m: Mob): number => m.dragon!.home?.crystals() ?? 0;
/** Without crystals to circle it keeps to the inner points. */
const inner = (m: Mob): number => (crystals(m) > 0 ? 0 : 12);
function nearest(m: Mob, env: MobManager, p: Point): number {
  const all = nodesOf(m, env);
  let best = inner(m);
  for (let i = best; i < 24; i++) if (d2(all[i], p) < d2(all[best], p)) best = i;
  return best;
}
/** From one point to another along the web, the first left out, and on to `last` (vanilla findPath). */
export function route(m: Mob, env: MobManager, from: number, to: number, last?: Point): Point[] {
  const all = nodesOf(m, env), low = inner(m), cost = new Map([[from, 0]]), came = new Map<number, number>(), open = new Set([from]);
  while (open.size) {
    let at = -1, least = Infinity;
    for (const i of open) { const c = cost.get(i)! + Math.sqrt(d2(all[i], all[to])); if (c < least) { least = c; at = i; } }
    if (at === to) break;
    open.delete(at);
    for (let i = low; i < 24; i++) {
      if (!(WEB[at] >> i & 1)) continue;
      const c = cost.get(at)! + Math.sqrt(d2(all[at], all[i]));
      if (c < (cost.get(i) ?? Infinity)) { cost.set(i, c); came.set(i, at); open.add(i); }
    }
  }
  const out: Point[] = [];
  for (let i: number | undefined = to; i !== undefined && i !== from; i = came.get(i)) out.unshift({ ...all[i] });
  if (last) out.push(last);
  return out;
}

// --- What it does ----------------------------------------------------------------------------
/** The top of the fountain, or whatever is highest in the middle. */
function perch(m: Mob, env: MobManager): Point { const { x, z } = m.dragon!.middle; return { x: x + 0.5, y: Math.max(env.world.getHeight(x, z), 0), z: z + 0.5 }; }
const forward = (m: Mob): { x: number; z: number } => ({ x: -Math.sin(m.yaw), z: -Math.cos(m.yaw) });

export function setPhase(m: Mob, phase: DragonPhase, keep = false): void {
  const d = m.dragon!;
  if (d.phase === phase && !keep) return;
  if (d.phase === 'flaming') d.breath = null;
  if (phase === 'flaming') d.breaths++;
  d.phase = phase;
  d.ticks = d.charge = 0;
  d.path = null; d.to = null;
  if (phase !== 'strafing' && phase !== 'charging') d.target = null;
  m.extraVersion++;
}

/** On to the next point, somewhat above it (vanilla navigateToNextPathNode). */
function next(m: Mob, env: MobManager): void {
  const d = m.dragon!, p = d.path?.shift();
  if (p) d.to = { x: p.x, y: p.y + env.rand() * 20, z: p.z };
}
const over = (d: Dragon): boolean => !d.path || !d.path.length;
/** Close to where it was going, or far off its way. */
const there = (m: Mob, to: Point | null): boolean => { const l = to ? d2(m, to) : 0; return l < 100 || l > 22500; };

function onward(m: Mob, env: MobManager): void {
  const d = m.dragon!, from = nearest(m, env, m);
  let to = from;
  if (env.rand() < 1 / 8) { d.clockwise = !d.clockwise; to = from + 6; }
  to += d.clockwise ? 1 : -1;
  to = crystals(m) > 0 ? (to + 12) % 12 : ((to - 12) & 7) + 12;
  d.path = route(m, env, from, to);
}

/** The nearest somebody it can fight, to a spot. */
function foe(env: MobManager, at: Point, within: number): MobPlayer | null {
  let best: MobPlayer | null = null, near = within * within;
  for (const p of env.players()) { const l = d2(p, at); if (p.attackable && l < near) { near = l; best = p; } }
  return best;
}

/** After someone: over them and then at them with a ball of breath (vanilla DragonStrafePlayerPhase.setTarget). */
export function strafe(m: Mob, env: MobManager, p: MobPlayer): void {
  setPhase(m, 'strafing');
  const d = m.dragon!, up = Math.min(0.4 + Math.hypot(p.x - m.x, p.z - m.z) / 80 - 1, 10);
  d.target = p.id;
  d.path = route(m, env, nearest(m, env, m), nearest(m, env, p), { x: Math.floor(p.x), y: Math.floor(p.y + up), z: Math.floor(p.z) });
  next(m, env);
}

function think(m: Mob, env: MobManager): void {
  const d = m.dragon!, r = (n: number) => Math.floor(env.rand() * n);
  d.ticks++;
  switch (d.phase) {
    case 'holding': {
      if (!there(m, d.to)) return;
      if (d.path && over(d)) {
        const top = perch(m, env), n = crystals(m);
        if (r(n + 3) === 0) { setPhase(m, 'approaching'); return; }
        const p = foe(env, top, 150);
        if (p && (r(Math.floor(d2(top, p) / 512) + 2) === 0 || r(n + 2) === 0)) { strafe(m, env, p); return; }
      }
      if (over(d)) onward(m, env);
      next(m, env);
      return;
    }
    case 'strafing': {
      const p = d.target ? env.player(d.target) : null;
      if (!p || !p.attackable) { setPhase(m, 'holding'); return; }
      if (over(d) && d.path) d.to = { x: p.x, y: p.y + Math.min(0.4 + Math.hypot(p.x - m.x, p.z - m.z) / 80 - 1, 10), z: p.z };
      if (there(m, d.to)) { if (over(d)) onward(m, env); next(m, env); }
      if (d2(p, m) >= 4096) { if (d.charge > 0) d.charge--; return; }
      if (!env.canSee(m, p.x, p.eyeY, p.z)) { if (d.charge > 0) d.charge--; return; }
      d.charge++;
      const f = forward(m), l = Math.hypot(p.x - m.x, p.z - m.z) || 1, off = Math.acos(Math.max(-1, Math.min(1, (f.x * (p.x - m.x) + f.z * (p.z - m.z)) / l))) * 180 / Math.PI + 0.5;
      if (d.charge < 5 || off >= 10) return;
      const head = d.parts.find((q) => q.part === 'head')!, x = head.x + f.x, y = head.y + 1, z = head.z + f.z;
      env.sound(m, 'entity.ender_dragon.shoot', 10, 1);
      env.breathe(m, x, y, z, p.x - x, p.y + (p.height ?? 1.8) / 2 - y, p.z - z);
      setPhase(m, 'holding');
      return;
    }
    case 'approaching': {
      if (!there(m, d.to)) return;
      if (over(d)) {
        const top = perch(m, env), p = foe(env, top, 128), l = p ? Math.hypot(p.x - d.middle.x, p.z - d.middle.z) || 1 : 1;
        // In from the side away from them.
        const by = p ? { x: d.middle.x - (p.x - d.middle.x) / l * 40, y: 105, z: d.middle.z - (p.z - d.middle.z) / l * 40 } : { x: d.middle.x + 40, y: top.y, z: d.middle.z };
        d.path = route(m, env, nearest(m, env, m), nearest(m, env, by), top);
      }
      next(m, env);
      if (over(d)) setPhase(m, 'landing');
      return;
    }
    case 'landing': {
      d.to ??= perch(m, env);
      if (d2(m, d.to) < 1) { d.breaths = 0; setPhase(m, 'scanning'); }
      return;
    }
    case 'takeoff': {
      if (d.to) { if (d2(m, perch(m, env)) > 100) setPhase(m, 'holding'); return; }
      const f = forward(m);
      let to = nearest(m, env, { x: d.middle.x + f.x * 40, y: 105, z: d.middle.z + f.z * 40 });
      to = crystals(m) > 0 ? to % 12 : ((to - 12) & 7) + 12;
      const from = nearest(m, env, m);
      d.path = route(m, env, from, to);
      if (!d.path.length) d.path = [{ ...nodesOf(m, env)[to] }];
      next(m, env);
      return;
    }
    case 'scanning': {
      const p = foe(env, m, 20);
      if (p) {
        if (d.ticks > 25) { setPhase(m, 'roaring'); return; }
        // It turns to them, the slower the less there is to turn.
        const f = forward(m), px = p.x - m.x, pz = p.z - m.z, l = Math.hypot(px, pz) || 1, off = Math.acos(Math.max(-1, Math.min(1, (f.x * px + f.z * pz) / l))) * 180 / Math.PI + 0.5;
        if (off <= 10) return;
        const want = (Math.atan2(-px, -pz) - m.yaw) * 180 / Math.PI, most = Math.max(-100, Math.min(100, ((want % 360) + 540) % 360 - 180));
        m.yaw += Math.max(-4, Math.min(4, most * 0.12)) * Math.PI / 180;
        return;
      }
      if (d.ticks < 100) return;
      const far = foe(env, m, 150);
      setPhase(m, 'takeoff');
      if (far) { setPhase(m, 'charging'); d.target = far.id; d.to = { x: far.x, y: far.y, z: far.z }; }
      return;
    }
    case 'roaring': {
      if (d.ticks === 1) env.sound(m, 'entity.ender_dragon.growl', 2.5, 0.8 + env.rand() * 0.3);
      if (d.ticks >= 40) setPhase(m, 'flaming');
      return;
    }
    case 'flaming': {
      if (d.ticks >= 200) { if (d.breaths >= 4) setPhase(m, 'takeoff'); else setPhase(m, 'scanning'); return; }
      if (d.ticks !== 10) return;
      const head = d.parts.find((q) => q.part === 'head')!, f = forward(m), x = head.x + f.x * 2.5, z = head.z + f.z * 2.5, y0 = head.y + 0.5;
      let y = y0;
      while (y >= 0 && env.world.getBlockOr(Math.floor(x), Math.floor(y), Math.floor(z), 1) === AIR) y--;
      y = y < 0 ? y0 : Math.floor(y) + 1;
      d.breath = { x, y, z };
      env.cloud(m, x, y, z, 5, 200, 0);
      return;
    }
    case 'charging': {
      if (!d.to) { setPhase(m, 'holding'); return; }
      if (d.charge > 0 && d.charge++ >= 10) { setPhase(m, 'holding'); return; }
      if (there(m, d.to)) d.charge++;
      return;
    }
    case 'dying': {
      d.to ??= perch(m, env);
      if (there(m, d.to) || d.ticks > 600) { m.health = 0; m.dead = true; m.deathTime = 0; env.event(m, 'death'); } else m.health = 1;
      return;
    }
    default: return;
  }
}

const SPEED: Partial<Record<DragonPhase, number>> = { landing: 1.5, charging: 3, dying: 3 };

/** One tick of it. */
export function tickDragon(m: Mob, env: MobManager): void {
  const d = m.dragon!;
  d.trail.push(m.y, m.yaw);
  if (m.dead) { perish(m, env); return; }
  // Healed by the crystal nearest to it (vanilla checkCrystals).
  if (d.crystal && (d.crystal.removed || d2(d.crystal, m) > 48 * 48)) { d.crystal = null; m.beam = null; m.extraVersion++; }
  if (d.crystal && m.age % 10 === 0 && m.health < m.maxHealth) m.health = Math.min(m.maxHealth, m.health + 1);
  if (Math.floor(env.rand() * 10) === 0) {
    const c = d.home?.crystalsNear(m) ?? null;
    if (c !== d.crystal) { d.crystal = c; m.beam = c ? `mob:${c.id}` : null; m.extraVersion++; }
  }
  if (m.noAi) { d.parts = dragonParts(m, d.trail, 0, false); return; }
  const was = d.phase;
  think(m, env);
  if (d.phase !== was && !m.dead) think(m, env);
  if (m.dead) return;
  if (d.to && !SITS.has(d.phase)) fly(m, d.to);
  d.parts = dragonParts(m, d.trail, d.turn * Math.PI / 180, SITS.has(d.phase));
  m.headYaw = m.yaw;
  if (m.hurtTime === 0) { buffet(m, env); bite(m, env); }
  d.stuck = false;
  for (const p of d.parts) if (p.part === 'head' || p.part === 'neck' || p.part === 'body') if (crash(env, p)) d.stuck = true;
}

/** vanilla EnderDragon.aiStep: it turns towards where it goes, and beats its way there. */
function fly(m: Mob, to: Point): void {
  const d = m.dragon!, dx = to.x - m.x, dz = to.z - m.z, flat = Math.hypot(dx, dz), far = dx * dx + (to.y - m.y) ** 2 + dz * dz, speed = SPEED[d.phase] ?? 0.6;
  let dy = to.y - m.y;
  if (flat > 0) dy = Math.max(-speed, Math.min(speed, dy / flat));
  m.vy += dy * 0.01;
  const l = Math.sqrt(far) || 1, f = forward(m), fl = Math.hypot(1, m.vy), way = Math.max(((f.x * dx + m.vy * (to.y - m.y) + f.z * dz) / l / fl + 0.5) / 1.5, 0);
  if (Math.abs(dx) > 1e-5 || Math.abs(dz) > 1e-5) {
    let off = (Math.atan2(-dx, -dz) - m.yaw) * 180 / Math.PI % 360;
    off = Math.max(-50, Math.min(50, off > 180 ? off - 360 : off < -180 ? off + 360 : off));
    const h = Math.hypot(m.vx, m.vz) + 1, k = Math.min(h, 40);
    d.turn = d.turn * 0.8 + off * (d.phase === 'landing' ? k / h : 0.7 / k / h);
    m.yaw += d.turn * 0.1 * Math.PI / 180;
  }
  const g = forward(m), a = 2 / (far + 1), push = 0.06 * (way * a + (1 - a));
  m.vx += g.x * push; m.vz += g.z * push;
  const slow = d.stuck ? 0.8 : 1;
  m.x += m.vx * slow; m.y += m.vy * slow; m.z += m.vz * slow;
  const v = Math.hypot(m.vx, m.vy, m.vz) || 1, keep = 0.8 + 0.15 * ((m.vx * g.x + m.vy * m.vy / fl + m.vz * g.z) / v + 1) / 2;
  m.vx *= keep; m.vy *= 0.91; m.vz *= keep;
}

const touches = (p: PartBox, by: [number, number, number], down: number, o: { x: number; y: number; z: number }, half: number, height: number): boolean => {
  const h = p.width / 2;
  return o.x + half > p.x - h - by[0] && o.x - half < p.x + h + by[0] && o.y + height > p.y - by[1] + down && o.y < p.y + p.height + by[1] + down && o.z + half > p.z - h - by[2] && o.z - half < p.z + h + by[2];
};
function* bodies(m: Mob, env: MobManager, p: PartBox, by: [number, number, number], down: number): Generator<MobPlayer | Mob> {
  for (const o of env.players()) if (touches(p, by, down, o, o.halfWidth ?? 0.3, o.height ?? 1.8)) yield o;
  for (const o of env.mobsNear(p.x, p.y, p.z, p.width + by[0], p.height + by[1] + 2, p.width + by[2])) if (o !== m && o.alive && !o.lifeless && touches(p, by, down, o, o.width / 2, o.height)) yield o;
}

/** Whoever comes near its wings is thrown off (vanilla knockBack). */
function buffet(m: Mob, env: MobManager): void {
  const d = m.dragon!, body = d.parts.find((p) => p.part === 'body')!;
  for (const w of d.parts) if (w.part === 'wing') for (const o of bodies(m, env, w, [4, 2, 4], -2)) {
    const dx = o.x - body.x, dz = o.z - body.z, l = Math.max(dx * dx + dz * dz, 0.1), id = String(o.id), last = d.buffeted.get(id) ?? -100;
    // (Over a network what throws a player off is told to them: a few times a second will do.)
    if (m.age - last < 4) continue;
    d.buffeted.set(id, m.age);
    if ('kind' in o) { o.vx += dx / l * 4; o.vy += 0.2; o.vz += dz / l * 4; } else env.hurl(o.id, dx / l * 4, 0.2, dz / l * 4);
    if (!SITS.has(d.phase)) blow(m, env, o, 5);
  }
  if (d.buffeted.size > 64) for (const [k, t] of d.buffeted) if (m.age - t > 40) d.buffeted.delete(k);
}
function bite(m: Mob, env: MobManager): void {
  for (const p of m.dragon!.parts) if (p.part === 'head' || p.part === 'neck') for (const o of bodies(m, env, p, [1, 1, 1], 0)) blow(m, env, o, 10);
}
function blow(m: Mob, env: MobManager, o: MobPlayer | Mob, amount: number): void {
  if ('kind' in o) env.hurt(o, amount, { cause: 'mob', mob: m }); else env.blow(m, o, amount);
}

/** What it flies through as if it were not there, and what stops it (vanilla #dragon_transparent, #dragon_immune). */
const IMMUNE: ReadonlySet<number> = new Set([B.BEDROCK, B.END_PORTAL, B.END_GATEWAY, B.OBSIDIAN, B.END_STONE, ...B.BLOCKS.filter((b) => /^blockbound:(.*command_block|crying_obsidian|iron_bars|respawn_anchor|reinforced_deepslate|end_portal_frame|barrier|moving_piston)/.test(b.name)).map((b) => b.id)]);
function crash(env: MobManager, p: PartBox): boolean {
  const w = env.world, h = p.width / 2;
  let held = false, broke: [number, number, number, number] | null = null;
  for (let y = Math.max(w.minY, Math.floor(p.y)); y <= Math.min(MAX_Y - 1, Math.floor(p.y + p.height)); y++) for (let z = Math.floor(p.z - h); z <= Math.floor(p.z + h); z++) for (let x = Math.floor(p.x - h); x <= Math.floor(p.x + h); x++) {
    const id = w.getBlockOr(x, y, z, AIR);
    if (id === AIR || FIRE_AGE[id] >= 0 || FLUID_KIND[id]) continue;
    if (IMMUNE.has(id) || !env.griefing) { held = true; continue; }
    env.gone(x, y, z);
    broke = [x, y, z, id];
  }
  if (broke) env.blockBroken(...broke);
  return held;
}

/** vanilla EnderDragon.hurt: only players and blasts harm it, the head most; and it dies at the fountain. */
export function hurtDragon(m: Mob, env: MobManager, amount: number, src: MobDamage): number {
  const d = m.dragon!, sits = SITS.has(d.phase), part: DragonPart = src.part ?? 'body';
  if (src.cause === 'outOfWorld' || src.cause === 'generic') { m.health = Math.max(0, m.health - amount); if (!m.health) { m.dead = true; m.deathTime = 0; env.event(m, 'death'); } return amount; }
  if (d.phase === 'dying' || m.dead) return 0;
  if (sits && (src.cause === 'arrow' || src.cause === 'thrown')) return 0;
  if (part !== 'head') amount = amount / 4 + Math.min(amount, 1);
  if (amount < 0.01 || (!src.player && src.cause !== 'explosion')) return 0;
  let dealt = amount;
  if (m.invulnerable > 10) { if (amount <= m.lastHurt) return 0; dealt = amount - m.lastHurt; m.lastHurt = amount; } else { m.lastHurt = amount; m.invulnerable = 20; m.hurtTime = 10; env.event(m, 'hurt'); }
  const before = m.health;
  m.health = Math.max(0, m.health - dealt);
  if (src.player) { m.lastHurtByPlayer = src.player.id; m.lastHurtByPlayerTime = m.age; }
  if (m.health <= 0) {
    if (sits) { m.dead = true; m.deathTime = 0; env.event(m, 'death'); } else { m.health = 1; setPhase(m, 'dying'); }
  } else if (sits) {
    d.sore += before - m.health;
    if (d.sore > 0.25 * m.maxHealth) { d.sore = 0; setPhase(m, 'takeoff'); }
  }
  return Math.max(before - m.health, 0.01);
}

/** A crystal was broken: if it was at that one just then it hurts, and it goes after whoever did it. */
export function crystalBroke(m: Mob, env: MobManager, c: Mob, by: { id: string; x: number; z: number } | null): void {
  const d = m.dragon!;
  if (d.crystal === c) hurtDragon(m, env, 10, { cause: 'explosion', part: 'head', ...(by ? { player: by } : {}) });
  const p = by && env.player(by.id);
  if (d.phase === 'holding' && p?.attackable) strafe(m, env, p);
}

/** Ten seconds of light, and experience falls out of it (vanilla tickDeath). */
function perish(m: Mob, env: MobManager): void {
  const d = m.dragon!, all = d.home && !d.home.before ? 12000 : 500, leaves = env.rules.get('mob_drops');
  if (m.beam) { m.beam = null; m.extraVersion++; }
  m.deathTime++;
  if (m.deathTime > 150 && m.deathTime % 5 === 0 && leaves) env.dropXp(m.x, m.y, m.z, Math.floor(all * 0.08));
  m.y += 0.1;
  d.parts = dragonParts(m, d.trail, 0, false);
  if (m.deathTime < DRAGON_DEATH) return;
  if (leaves) env.dropXp(m.x, m.y, m.z, Math.floor(all * 0.2));
  d.home?.slain(m);
  env.remove(m);
}
