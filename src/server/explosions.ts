import { IS_RAIL } from '../world/rails';
import * as B from '../world/blocks';
import { AIR, BLOCKS, FIRE_AGE, FLUID_KIND, IS_OPAQUE, IS_SOLID } from '../world/blocks';
import { bedPartnerStep, partnerOf } from '../world/rules';
import type { DamageCause } from '../game/protocol';
import { sameItem, type ItemStack } from '../inventory/Inventory';
import { enchantLevel } from '../inventory/enchantments';
import { lootFor } from '../interaction/breaking';
import { witherProof } from './mobs/wither';
import { witherRose } from './newcomers';
import { PLAYER_WIDTH, eyeHeight, poseHeight } from '../player/physics';
import { clipBlocks } from './arrows';
import { wornBy, type Fighter } from './enchantHits';
import { TNT_FUSE } from './entities';
import { fireStateAt } from './fire';
import type { GameServer } from './GameServer';
import type { Mob } from './mobs/Mob';

/**
 * Explosions (vanilla ServerExplosion): 1352 rays from the middle to the
 * faces of a cube wear down as they pass through blocks and take out what
 * they get through; whoever is within twice the power is hurt and flung by
 * how near they are and how much of them the blast can see.
 */
export interface Blast {
  x: number; y: number; z: number;
  power: number;
  /** Leaves fires where it was (one cell in three). */
  fire?: boolean;
  /** Takes blocks with it (not when mobs may not grief). */
  breaks?: boolean;
  /** All that it breaks is left to pick up (TNT), not one piece in as many as it is strong. */
  spares?: boolean;
  /** Rails and what they lie on hold (a cart's TNT: vanilla MinecartTNT.shouldBlockExplode). */
  railsHold?: boolean;
  /** Nothing withstands it but what is meant to (a blue skull: vanilla WitherSkull.getBlockExplosionResistance). */
  levels?: boolean;
  cause: DamageCause;
  /** The mob or player behind it, for revenge, loot and what is written of the dead. */
  by?: Fighter;
}

export const RAYS: readonly [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let k = 0; k < 16; k++) {
    if (i && i < 15 && j && j < 15 && k && k < 15) continue;
    const x = i / 15 * 2 - 1, y = j / 15 * 2 - 1, z = k / 15 * 2 - 1, d = Math.hypot(x, y, z);
    out.push([x / d * 0.3, y / d * 0.3, z / d * 0.3]);
  }
  return out;
})();

/** The cells a blast breaks. */
export function blastedCells(s: GameServer, b: { x: number; y: number; z: number; power: number; railsHold?: boolean; levels?: boolean }): [number, number, number][] {
  const rail = (x: number, y: number, z: number) => !!b.railsHold && (IS_RAIL[s.world.getBlock(x, y, z)] === 1 || IS_RAIL[s.world.getBlock(x, y + 1, z)] === 1);
  const w = s.world, cells = new Map<number, [number, number, number]>();
  // Every cell is looked at many times over: each keeps what it takes out of a ray.
  const R = Math.ceil(b.power * 1.3 / 0.225 * 0.3) + 2, N = 2 * R + 1, ox = Math.floor(b.x) - R, oy = Math.floor(b.y) - R, oz = Math.floor(b.z) - R;
  const cost = new Float32Array(N * N * N).fill(-1);
  for (const [dx, dy, dz] of RAYS) {
    let x = b.x, y = b.y, z = b.z;
    for (let h = b.power * (0.7 + s.rand() * 0.6); h > 0; h -= 0.22500001) {
      const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
      if (cy < w.minY || cy >= w.maxY || !w.isLoadedAt(cx, cz)) break;
      const i = ((cy - oy) * N + (cz - oz)) * N + cx - ox;
      let c = cost[i];
      if (c < 0) { const id = w.getBlock(cx, cy, cz); c = cost[i] = id === AIR || rail(cx, cy, cz) ? 0 : ((b.levels && !witherProof(id) ? Math.min(0.8, B.RESISTANCE[id]) : B.RESISTANCE[id]) + 0.3) * 0.3; }
      h -= c;
      if (h > 0 && c > 0 && !cells.has(i)) cells.set(i, [cx, cy, cz]);
      x += dx; y += dy; z += dz;
    }
  }
  return [...cells.values()].filter(([x, y, z]) => !FLUID_KIND[w.getBlock(x, y, z)] && (!s.rules || (s.rules.mayBlast ? s.rules.mayBlast(x, y, z) : s.rules.mayBreak(x, y, z))));
}

const NEARLY = 1 - 1e-6;
/** How much of a body the blast sees, from 0 to 1 (vanilla getSeenPercent). */
export function exposure(s: GameServer, b: { x: number; y: number; z: number }, x: number, y: number, z: number, half: number, height: number): number {
  const sx = 1 / (half * 4 + 1), sy = 1 / (height * 2 + 1), off = (1 - Math.floor(1 / sx) * sx) / 2;
  let seen = 0, all = 0;
  for (let i = 0; i <= 1; i += sx) for (let j = 0; j <= 1; j += sy) for (let k = 0; k <= 1; k += sx) {
    const px = x - half + i * half * 2 + off, py = y + j * height, pz = z - half + k * half * 2 + off;
    all++;
    // (Just short of it: one that goes off on the ground is not hidden by the ground it stands on.)
    if (!clipBlocks(s.world, px, py, pz, (b.x - px) * NEARLY, (b.y - py) * NEARLY, (b.z - pz) * NEARLY)) seen++;
  }
  return all ? seen / all : 0;
}

/** What is left of the push of a blast through Blast Protection (vanilla explosion_knockback_resistance, 15% a level). */
const steadied = (f: Fighter): number => Math.max(0, 1 - 0.15 * wornBy(f).reduce((n, i) => n + enchantLevel(i, 'blast_protection'), 0));

/** Is all that a blast breaks left lying there? By whose doing it is, three rules say. */
const sparesAll = (s: GameServer, b: Blast): boolean => !s.gamerules.get(b.spares ? 'tnt_explosion_drop_decay' : b.cause === 'badRespawn' ? 'block_explosion_drop_decay' : 'mob_explosion_drop_decay');

export function explode(s: GameServer, b: Blast): void {
  const w = s.world, cells = b.breaks === false && !b.fire ? [] : blastedCells(s, b);
  hurtAround(s, b);
  s.told({ t: 'explosion', x: b.x, y: b.y, z: b.z, power: b.power, ...(b.breaks !== false && cells.length ? { broke: true } : {}) }, b.x, b.z, 128);
  if (b.breaks !== false) breakCells(s, b, cells);
  if (b.fire) for (const [x, y, z] of cells) {
    if (Math.floor(s.rand() * 3) || w.getBlock(x, y, z) !== AIR || y <= w.minY) continue;
    const below = w.getBlock(x, y - 1, z);
    if (!IS_SOLID[below] || !IS_OPAQUE[below]) continue;
    const f = fireStateAt(w, x, y, z, 0);
    if (f >= 0) w.setBlock(x, y, z, f);
  }
}

/** A thing of two halves goes whole, and drops once: its cells, and the block that says what it drops. */
export function wholeOf(s: GameServer, x: number, y: number, z: number, id: number): { whole: [number, number, number][]; loot: number } {
  const w = s.world, door = B.DOOR_STATE[id], whole: [number, number, number][] = [[x, y, z]];
  let loot = id;
  if (door) { const oy = door.half === 'upper' ? y - 1 : y + 1, o = w.getBlock(x, oy, z); if (B.DOOR_STATE[o]?.kind === door.kind) { if (door.half === 'upper') loot = o; whole.push([x, oy, z]); } }
  if (BLOCKS[id].survive === 'bed') { const [dx, dz] = bedPartnerStep(id); if (w.getBlock(x + dx, y, z + dz) === partnerOf(id)) whole.push([x + dx, y, z + dz]); }
  // What a piston has on its way breaks as what it is.
  if (id === B.MOVING) { const m = w.moving.at(x, y, z); loot = m && (!m.source || !m.extending) ? m.id : AIR; }
  return { whole, loot };
}

function breakCells(s: GameServer, b: Blast, cells: [number, number, number][]): void {
  const w = s.world, by = b.by, all = sparesAll(s, b), piles: { stack: ItemStack; x: number; y: number; z: number }[] = [];
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(s.rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  for (const [x, y, z] of cells) {
    const id = w.getBlock(x, y, z);
    if (id === AIR || FLUID_KIND[id]) continue; // (went with its other half)
    const { whole, loot } = wholeOf(s, x, y, z, id);
    s.clearQuietly(whole);
    if (FIRE_AGE[id] >= 0) continue;
    // vanilla TntBlock.wasExploded: it goes off too, half a second to a second and a half later.
    if (id === B.TNT) { if (s.gamerules.get('tnt_explodes')) s.lightTnt(x, y, z, by && 'inventory' in by ? by.id : null, Math.floor(s.rand() * (TNT_FUSE / 4)) + TNT_FUSE / 8); continue; }
    if (s.rules?.spills?.(x, y, z) === false) continue;
    for (const st of lootFor(loot, null, s.rand, true)) {
      // vanilla ExplosionDecay: of each item, one in as many as the blast is strong is left.
      let n = 0;
      if (all) n = st.count; else for (let i = 0; i < st.count; i++) if (s.rand() <= 1 / b.power) n++;
      if (!n) continue;
      const pile = piles.find((q) => q.stack.count + n <= 16 && sameItem(q.stack, st));
      if (pile) pile.stack.count += n; else piles.push({ stack: { ...st, count: n }, x, y, z });
    }
  }
  for (const q of piles) s.dropBlock(q.x, q.y, q.z, q.stack);
}

function hurtAround(s: GameServer, b: Blast): void {
  const reach = b.power * 2;
  /** Harm and push for a body, or null when the blast does not get to it. */
  const reaches = (x: number, y: number, z: number, eye: number, half: number, height: number): { harm: number; push: [number, number, number] } | null => {
    const far = Math.hypot(x - b.x, y - b.y, z - b.z) / reach;
    if (far > 1) return null;
    const dx = x - b.x, dy = y + eye - b.y, dz = z - b.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-6) return null;
    const e = (1 - far) * exposure(s, b, x, y, z, half, height);
    return { harm: (e * e + e) / 2 * 7 * reach + 1, push: [dx / d * e, dy / d * e, dz / d * e] };
  };
  const by = b.by, mob = by && 'equipment' in by ? by as Mob : undefined, player = by && !mob ? by as Exclude<Fighter, Mob> : undefined;
  // (What lay there before: what the dead leave behind now is spared, as in vanilla.)
  const lying = [...s.entities.items.values(), ...s.entities.orbs.values()];
  for (const p of [...s.players.values()]) {
    if (p.stats.dead || p.gameMode === 'spectator') continue;
    const hit = reaches(p.x, p.y, p.z, eyeHeight(p.sneaking, p.prone), PLAYER_WIDTH / 2, poseHeight(p.sneaking, p.prone));
    if (!hit) continue;
    if (by) p.stats.lastAttacker = mob ? mob.displayName : player!.name; else p.stats.lastAttacker = '';
    // Explosions hit harder or softer with the difficulty, whoever set them off (vanilla scaling "always").
    s.strike(p, p.stats.scaleMobDamage(hit.harm), b.cause, b);
    if (mob?.wither && p.stats.dead) witherRose(s, p.x, p.y, p.z);
    const k = steadied(p);
    if (!(p.flying && p.gameMode === 'creative') && !p.riding) s.fling(p, hit.push[0] * k, hit.push[1] * k, hit.push[2] * k);
  }
  for (const m of [...s.mobs.mobs.values()]) {
    if (!m.alive) continue;
    // (Of a dragon, its body.)
    const hit = m.dragon ? reaches(m.x, m.y, m.z, 1.5, 2.5, 3) : reaches(m.x, m.y, m.z, m.eyeY - m.y, m.width / 2, m.height);
    if (!hit) continue;
    const k = steadied(m);
    s.mobs.hurt(m, hit.harm, { cause: b.cause, ...(mob ? { mob } : player ? { player: { id: player.id, x: player.x, z: player.z } } : {}), shoves: false });
    if (m.dragon || m.def.thing) continue;
    m.vx += hit.push[0] * k; m.vy += hit.push[1] * k; m.vz += hit.push[2] * k;
  }
  // What flies or falls is thrown about too; an arrow stuck in a block goes only if the block does.
  for (const e of [...s.entities.arrows.values(), ...s.entities.thrown.values(), ...s.entities.falling.values(), ...s.entities.bobbers.values()]) {
    if (e.removed) continue;
    const [half, height] = e.kind === 'arrow' ? [0.25, 0.5] : e.kind === 'fallingBlock' ? [0.49, 0.98] : e.kind === 'thrown' && e.fireball === 'big' ? [0.5, 1] : [0.125, 0.25];
    const hit = reaches(e.x, e.y, e.z, height * 0.85, half, height);
    if (!hit) continue;
    e.vx += hit.push[0]; e.vy += hit.push[1]; e.vz += hit.push[2];
    if (e.kind !== 'bobber' && !(e.kind === 'arrow' && e.inGround)) e.stackChanged = true;
  }
  for (const e of lying) {
    if (e.removed || (e.kind === 'item' && e.stack.item === 'blockbound:nether_star')) continue; // (vanilla: a nether star withstands every blast)
    const hit = reaches(e.x, e.y, e.z, 0.2, 0.125, 0.25);
    if (!hit) continue;
    e.health -= hit.harm;
    if (e.health <= 0) { if (e.kind === 'item') s.entities.destroyed(e); else s.entities.remove(e); }
    else { e.vx += hit.push[0]; e.vy += hit.push[1]; e.vz += hit.push[2]; }
  }
}
