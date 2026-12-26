import { rayBox } from '../interaction/raycast';
import { SITS, dragonParts, type DragonPart, type PartBox } from '../mobs/dragon';
import { eyeHeight } from '../player/physics';
import { AIR, BEDROCK, OBSIDIAN } from '../world/blocks';
import type { ArrowTarget } from './arrows';
import { BREATH, type Cloud } from './clouds';
import type { GameServer, ServerPlayer } from './GameServer';
import type { MobHost } from './mobs/manager';
import type { Mob } from './mobs/Mob';
import { LIFTS } from './mobs/shell';
import type { Thrown } from './thrown';

/** What the dragon, its crystals and the shulkers do to players and to the world, and how players strike a dragon. */

/** The breath a fireball leaves (vanilla DragonFireball.onHit). */
const BALL = { radius: 3, harm: 6, lasts: 600, grows: (7 - 3) / 600 };

export function endHost(s: GameServer): Pick<MobHost, 'breath' | 'haze' | 'maul' | 'lift' | 'crystal'> {
  return {
    breath: (m, x, y, z, dx, dy, dz) => {
      const t = s.entities.spawnThrown('blockbound:fire_charge', x, y, z), d = Math.hypot(dx, dy, dz) || 1;
      t.fireball = 'dragon'; t.owner = m.id;
      t.vx = dx / d * 0.1; t.vy = dy / d * 0.1; t.vz = dz / d * 0.1;
    },
    haze: (m, x, y, z, r, ticks, harm) => { void m; s.entities.spawnBreath(x, y, z, r, { harm, lasts: ticks, grows: 0 }); },
    maul: (m, id, amount) => {
      const p = s.players.get(id);
      if (!p || p.stats.dead || p.gameMode === 'creative') return;
      p.stats.lastAttacker = m.displayName;
      s.strike(p, p.stats.scaleMobDamage(amount), 'mob', m);
    },
    // vanilla ShulkerBullet.onHitEntity: four points, and whoever felt them floats for ten seconds.
    lift: (b, shooter, id) => {
      const p = s.players.get(id);
      if (!p || p.stats.dead) return false;
      p.stats.lastAttacker = shooter?.displayName ?? 'Shulker';
      const { dealt, fresh } = s.strike(p, p.stats.scaleMobDamage(4), 'arrow', { x: p.x - b.vx, z: p.z - b.vz });
      if (dealt <= 0) return false;
      if (shooter?.alive) s.mobs.noteFight(p.id, 'hurtBy', shooter);
      if (fresh) s.knock(p, { strength: 0.4, x: -b.vx, z: -b.vz });
      p.stats.addEffect('levitation', LIFTS, 0);
      return true;
    },
    // vanilla EndCrystal.hurtServer: it blows up, unless it was a blast that broke it.
    crystal: (m, src) => {
      const by = (src.player && s.players.get(src.player.id)) || src.mob;
      if (src.cause !== 'explosion') s.explode({ x: m.x, y: m.y, z: m.z, power: 6, cause: 'explosion', by });
      s.end?.fight.broke(m, src);
    },
  };
}

/** Fire of a dragon's breath goes out over the ground where it lands, or about whoever it met. */
export function breathBursts(s: GameServer, t: Thrown): void {
  let at = { x: t.x, y: t.y, z: t.z };
  for (const o of [...s.players.values()]) if (!o.stats.dead && o.gameMode !== 'spectator' && Math.abs(o.x - t.x) < 4 && Math.abs(o.y - t.y) < 3 && Math.abs(o.z - t.z) < 4 && (o.x - t.x) ** 2 + (o.y - t.y) ** 2 + (o.z - t.z) ** 2 < 16) { at = { x: o.x, y: o.y, z: o.z }; break; }
  s.entities.spawnBreath(at.x, at.y, at.z, BALL.radius, { harm: BALL.harm, lasts: BALL.lasts, grows: BALL.grows });
  s.fx('breathBursts', t.x, t.y, t.z);
}

/** Someone stands in it. */
export function inhale(s: GameServer, c: Cloud, id: number | string): void {
  const harm = c.breath!.harm;
  if (typeof id === 'number') { const m = s.mobs.mobs.get(id); if (m && !m.def.undead) s.mobs.hurt(m, harm, { cause: 'magic' }); return; }
  const p = s.players.get(id);
  if (!p) return;
  p.stats.lastAttacker = 'Ender Dragon';
  s.damage(p, p.stats.scaleMobDamage(harm), 'magic');
}

/** A glass bottle held out into it (vanilla BottleItem.use): the cloud gives half a block for it. */
export function bottleBreath(s: GameServer, p: ServerPlayer): boolean {
  const stack = p.inventory.selectedStack();
  if (!stack) return false;
  for (const c of s.entities.clouds.values()) {
    if (!c.breath || c.removed || c.radius <= 0 || Math.hypot(Math.max(0, Math.abs(c.x - p.x) - c.radius), Math.max(0, Math.abs(c.z - p.z) - c.radius)) > 2 || c.y > p.y + 3.8 || c.y + 0.5 < p.y - 2) continue;
    c.radius -= 0.5; c.stackChanged = true;
    s.sound('item.bottle.fill_dragonbreath', p.x, p.y + 1, p.z);
    s.turnInto(p, BREATH);
    return true;
  }
  return false;
}

/** An end crystal is put on obsidian or bedrock (vanilla EndCrystalItem.useOn). */
export function placeCrystal(s: GameServer, p: ServerPlayer, x: number, y: number, z: number): boolean {
  const w = s.world, id = w.getBlock(x, y, z), h = 0.3;
  if ((id !== OBSIDIAN && id !== BEDROCK) || w.getBlockOr(x, y + 1, z, OBSIDIAN) !== AIR || !s.mayChange(x, y + 1, z)) return false;
  if (![...s.mobs.touching(x, y + 1, z, x + 1, y + 3, z + 1)].every((m) => m.removed)) return false;
  for (const o of s.players.values()) if (o.gameMode !== 'spectator' && o.x + h > x && o.x - h < x + 1 && o.z + h > z && o.z - h < z + 1 && o.y < y + 3 && o.y + 1.8 > y + 1) return false;
  s.mobs.spawn('end_crystal', x + 0.5, y + 1, z + 0.5, 0);
  if (p.gameMode !== 'creative') { p.inventory.removeFromSlot(p.inventory.selected, 1); s.markInv(p); }
  s.end?.fight.tryAgain();
  return true;
}

// --- Striking a dragon -----------------------------------------------------------------------------

/** Its boxes now (it may be a moment before the first tick has made them). */
export const partsOf = (m: Mob): readonly PartBox[] => (m.dragon!.parts.length ? m.dragon!.parts : dragonParts(m, m.dragon!.trail, 0, SITS.has(m.dragon!.phase)));

/** Which part a player strikes: the first their look meets, else the nearest of those within reach; and why none. */
export function partStruck(s: GameServer, p: ServerPlayer, m: Mob): { part: DragonPart } | { no: 'too far' | 'not in sight' } {
  const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z, c = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * c, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * c;
  let no: 'too far' | 'not in sight' = 'too far';
  // Whoever plays from afar sees it where it was.
  const was = s.guard ? [...s.trails.past(m.id, s.tickCount, p.lag)] : [];
  for (const at of [{ x: m.x, y: m.y, z: m.z }, ...was]) {
    const ox = at.x - m.x, oy = at.y - m.y, oz = at.z - m.z;
    const near = partsOf(m).map((b) => {
      const h = b.width / 2, x = b.x + ox, y = b.y + oy, z = b.z + oz, ray = rayBox(ex, ey, ez, dx, dy, dz, x - h, y, z - h, x + h, y + b.height, z + h);
      const far = Math.hypot(Math.max(0, Math.abs(ex - x) - h), Math.max(0, y - ey, ey - y - b.height), Math.max(0, Math.abs(ez - z) - h));
      return { b, x, y, z, order: ray ? ray.t : 100 + far };
    }).sort((a, b) => a.order - b.order);
    for (const n of near) {
      const why = s.outOfReach(p, ex, ey, ez, -1, n, n.b.width / 2, n.b.height);
      if (!why) return { part: n.b.part };
      if (why === 'not in sight') no = why;
    }
  }
  return { no };
}

/** What arrows and the like can hit of it. */
export function* partTargets(m: Mob, was: { x: number; y: number; z: number } | null): Generator<ArrowTarget> {
  for (const at of was ? [m, was] : [m]) for (const b of partsOf(m)) yield { kind: 'mob', id: m.id, x: b.x + at.x - m.x, y: b.y + at.y - m.y, z: b.z + at.z - m.z, halfWidth: b.width / 2, height: b.height, part: b.part };
}
