import * as B from '../world/blocks';
import { AIR, BEDROCK } from '../world/blocks';
import { enchantLevel } from '../inventory/enchantments';
import { PLAYER_WIDTH, eyeHeight, poseHeight } from '../player/physics';
import { byHand } from './redstone/host';
import { wornBy, type Fighter } from './enchantHits';
import { RAYS, exposure } from './explosions';
import type { GameServer, ServerPlayer } from './GameServer';

/**
 * Bursts of wind (vanilla wind charges, a breeze's shots, Wind Burst on a
 * mace): nobody is hurt and nothing breaks, but whoever is near is flung
 * away, and doors, gates, buttons, levers and bells answer as if touched.
 */
export interface Gust {
  x: number; y: number; z: number;
  radius: number;
  /** How much harder than a blast of this size it pushes. */
  push?: number;
  by?: Fighter;
  /** A charge someone threw: what it flings does not fall any harder than from where it stood. */
  kind?: boolean;
  /** Who is not flung by it. */
  spares?: Fighter;
}

/**
 * What one's own charge does to oneself is more than in Java (the user's
 * wish): it pushes harder, and hardly less from a jump away, so a charge
 * thrown down lifts one well whenever exactly it was thrown.
 */
export const OWN_PUSH = 1.42;
const OWN_FADE = 0.45;

/** Cells the wind gets to: it goes through all but the hardest things (vanilla #blocks_wind_charge_explosions). */
function reached(s: GameServer, g: Gust): [number, number, number][] {
  const w = s.world, out = new Map<string, [number, number, number]>();
  for (const [dx, dy, dz] of RAYS) {
    let { x, y, z } = g;
    for (let h = g.radius * (0.7 + s.rand() * 0.6); h > 0; h -= 0.22500001, x += dx, y += dy, z += dz) {
      const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
      if (cy < w.minY || cy >= w.maxY || !w.isLoadedAt(cx, cz)) break;
      const id = w.getBlock(cx, cy, cz);
      if (id === BEDROCK) break;
      if (id !== AIR) out.set(`${cx},${cy},${cz}`, [cx, cy, cz]);
    }
  }
  return [...out.values()];
}

/** The wind takes hold of one block (vanilla Block.onExplosionHit with TRIGGER). */
function stir(s: GameServer, x: number, y: number, z: number, done: Set<string>): void {
  const w = s.world, id = w.getBlock(x, y, z), door = B.DOOR_STATE[id], shape = B.SHAPE_STATE[id], st = B.ST_STATE[id];
  if (door) {
    const ly = door.half === 'lower' ? y : y - 1, k = `${x},${ly},${z}`, lower = B.DOOR_STATE[w.getBlock(x, ly, z)];
    if (done.has(k) || !lower || lower.powered || !byHand(id)) return;
    done.add(k);
    s.redstone.swing(x, y, z, !lower.open);
  } else if (shape?.kind === 'trapdoor' || shape?.kind === 'gate') { if (byHand(id) && !shape.powered) s.redstone.swing(x, y, z, !shape.open); }
  else if (shape?.kind === 'button') { if (!shape.pressed) s.redstone.press(x, y, z); }
  else if (B.RS_STATE[id]?.kind === 'lever') s.redstone.use(x, y, z, 'north');
  else if (st?.kind === 'candle' && st.lit) { w.setBlock(x, y, z, B.stBlock({ ...st, lit: false })); s.sound('block.candle.extinguish', x + 0.5, y + 0.5, z + 0.5); }
  else if (st?.kind === 'bell') s.uses.more.ring(x, y, z);
}

export function gust(s: GameServer, g: Gust): void {
  const reach = g.radius * 2, mult = g.push ?? 1;
  const push = (x: number, y: number, z: number, eye: number, half: number, height: number, own = false): [number, number, number] | null => {
    const far = Math.hypot(x - g.x, y - g.y, z - g.z) / reach;
    if (far > 1) return null;
    const dx = x - g.x, dy = y + eye - g.y, dz = z - g.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return null;
    const k = (own ? (1 - far * OWN_FADE) * OWN_PUSH : (1 - far) * mult) * exposure(s, g, x, y, z, half, height) / d;
    return k > 0 ? [dx * k, dy * k, dz * k] : null;
  };
  const steady = (f: Fighter) => Math.max(0, 1 - 0.15 * wornBy(f).reduce((n, i) => n + enchantLevel(i, 'blast_protection'), 0));
  for (const p of s.players.values()) {
    if (p === g.spares || p.stats.dead || p.gameMode === 'spectator' || p.riding !== null || (p.flying && p.gameMode === 'creative')) continue;
    if (g.by && g.by !== p && 'inventory' in g.by && (!s.pvp || s.rules?.allied?.(g.by.id, p.id))) continue;
    const own = !!g.kind && g.by === p, v = push(p.x, p.y, p.z, eyeHeight(p.sneaking, p.prone), PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone), own);
    if (!v) continue;
    const k = steady(p);
    s.fling(p, v[0] * k, v[1] * k, v[2] * k, own);
    if (g.kind) carried(s, p);
    if (g.by && g.by !== p && 'inventory' in g.by) s.fought(p, g.by);
  }
  for (const m of [...s.mobs.mobs.values()]) {
    if (!m.alive || m === g.by || m === g.spares || m.type === 'breeze') continue;
    const v = push(m.x, m.y, m.z, m.eyeY - m.y, m.width / 2, m.height);
    if (!v) continue;
    const k = steady(m);
    m.vx += v[0] * k; m.vy += v[1] * k; m.vz += v[2] * k;
    if (v[1] * k > 0.1) m.onGround = false;
  }
  for (const e of [...s.entities.arrows.values(), ...s.entities.thrown.values(), ...s.entities.falling.values(), ...s.entities.items.values(), ...s.entities.orbs.values()]) {
    if (e.removed) continue;
    const v = push(e.x, e.y, e.z, 0.2, 0.125, 0.25);
    if (v) { e.vx += v[0]; e.vy += v[1]; e.vz += v[2]; }
  }
  const done = new Set<string>();
  for (const [x, y, z] of reached(s, g)) if (!s.rules || s.rules.mayBreak(x, y, z)) stir(s, x, y, z, done);
  s.fx('gust', g.x, g.y, g.z, undefined, g.radius);
  s.sound('entity.wind_charge.wind_burst', g.x, g.y, g.z, 1, 0.9 + s.rand() * 0.2);
}

/** From here on a fall counts only from this height down, until they have landed (vanilla currentImpulseImpactPos). */
export function carried(s: GameServer, p: ServerPlayer): void { p.liftedFrom = { y: p.y, tick: s.tickCount }; }
/** Someone lands who was flung by a charge or struck with a mace: how much of the fall still counts. */
export function softLanding(s: GameServer, p: ServerPlayer): void {
  const l = p.liftedFrom;
  if (!l) return;
  p.stats.fallDistance = Math.min(p.stats.fallDistance, Math.max(0, l.y - p.y));
  if (s.tickCount - l.tick > 10) p.liftedFrom = null;
}

// --- The mace ---------------------------------------------------------------------

/** Falling further than this makes a blow with a mace a smash. */
export const SMASH_FROM = 1.5;
/** What a fall of `d` blocks adds to it (vanilla MaceItem.getAttackDamageBonus), and Density on top. */
export function smashDamage(d: number, density: number): number {
  if (d <= SMASH_FROM) return 0;
  return (d <= 3 ? 4 * d : d <= 8 ? 12 + 2 * (d - 3) : 22 + d - 8) + 0.5 * density * d;
}

/** A smash has landed (vanilla MaceItem.hurtEnemy and knockback, and Wind Burst): the fall is over, and those about are thrown back. */
export function smashed(s: GameServer, p: ServerPlayer, v: { x: number; y: number; z: number; onGround: boolean }, fell: number, burst: number, isVictim: (f: Fighter) => boolean): void {
  p.stats.fallDistance = 0;
  carried(s, p);
  p.send({ t: 'knockback', vx: 0, vy: 0.01, vz: 0, halt: true });
  const heavy = fell > 5;
  s.sound(v.onGround ? (heavy ? 'item.mace.smash_ground_heavy' : 'item.mace.smash_ground') : 'item.mace.smash_air', p.x, p.y, p.z);
  s.fx('smash', v.x, v.y, v.z, undefined, heavy ? 2 : 1);
  const shove = (x: number, y: number, z: number, firm: number): [number, number, number] | null => {
    const d = Math.hypot(x - v.x, y - v.y, z - v.z), k = (3.5 - d) * 0.7 * (heavy ? 2 : 1) * firm;
    return d > 3.5 || d < 1e-6 || k <= 0 ? null : [(x - v.x) / d * k, 0.7, (z - v.z) / d * k];
  };
  for (const m of s.mobs.touching(v.x - 3.5, v.y - 3.5, v.z - 3.5, v.x + 3.5, v.y + 3.5, v.z + 3.5)) {
    if (!m.alive || isVictim(m) || m.lifeless || m.owner === p.id) continue;
    const k = shove(m.x, m.y, m.z, 1 - m.steady);
    if (k) { m.vx += k[0]; m.vy += k[1]; m.vz += k[2]; }
  }
  if (s.pvp) for (const o of s.players.values()) {
    if (o === p || isVictim(o) || o.stats.dead || o.gameMode === 'spectator' || o.flying || s.rules?.allied?.(p.id, o.id)) continue;
    const k = shove(o.x, o.y, o.z, 1);
    if (k) { s.fling(o, ...k); s.fought(o, p); }
  }
  // vanilla wind_burst: 1.2, 1.75, 2.2 times as hard, and it lifts whoever holds the mace.
  if (burst) gust(s, { x: p.x, y: p.y, z: p.z, radius: 3.5, push: [1.2, 1.75, 2.2][burst - 1] ?? 1.5 + 0.35 * (burst - 1), kind: true });
}
