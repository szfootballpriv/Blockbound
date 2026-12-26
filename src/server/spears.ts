import type { ItemStack } from '../inventory/Inventory';
import { bonusDamage, enchantLevel } from '../inventory/enchantments';
import { CHARGE_AGAIN, CHARGE_HURTS, CHARGE_PUSHES, SPEAR_MARGIN, SPEAR_MIN, SPEAR_REACH, SPEAR_REACH_CREATIVE, attackStrengthDelay, getItem } from '../inventory/items';
import { rayBox } from '../interaction/raycast';
import { PLAYER_WIDTH, eyeHeight, isInWater, poseHeight } from '../player/physics';
import { clipBlocks } from './arrows';
import type { DragonPart, PartBox } from '../mobs/dragon';
import { partsOf } from './endStrikes';
import { afterHit, targetKind, type Fighter } from './enchantHits';
import type { GameServer, ServerPlayer } from './GameServer';

/**
 * Spears (vanilla PiercingWeapon and KineticWeapon): a jab goes through
 * everyone in a line from two to four and a half blocks away, and only once
 * the arm has recovered; lowered and carried into someone at speed, it hits
 * the harder the faster the two come together.
 */
const isMob = (f: Fighter): f is Exclude<Fighter, ServerPlayer> => 'equipment' in f;

/** Everyone the point passes through, nearest first. */
function* inLine(server: GameServer, p: ServerPlayer): Generator<{ f: Fighter; part?: DragonPart }> {
  const reach = (p.gameMode === 'creative' ? SPEAR_REACH_CREATIVE : SPEAR_REACH) + SPEAR_MARGIN, least = SPEAR_MIN - SPEAR_MARGIN;
  const ex = p.x, ey = p.y + eyeHeight(p.sneaking, p.prone), ez = p.z, c = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * c, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * c;
  const wall = clipBlocks(server.world, ex, ey, ez, dx * reach, dy * reach, dz * reach), far = wall ? wall.t * reach : reach, M = SPEAR_MARGIN;
  const out: { f: Fighter; t: number; part?: DragonPart }[] = [];
  const meet = (f: Fighter, half: number, height: number, part?: PartBox, at?: { x: number; y: number; z: number }) => {
    const { x, y, z } = part ?? at ?? f;
    const from = rayBox(ex, ey, ez, dx, dy, dz, x - half - M, y - M, z - half - M, x + half + M, y + height + M, z + half + M);
    if (!from || from.t > far) return;
    // Whose body ends before the point begins is too close to be hit.
    const back = rayBox(ex + dx * 16, ey + dy * 16, ez + dz * 16, -dx, -dy, -dz, x - half - M, y - M, z - half - M, x + half + M, y + height + M, z + half + M);
    if (back && 16 - back.t < least) return;
    out.push({ f, t: from.t, ...(part ? { part: part.part } : {}) });
  };
  for (const m of server.mobs.reaching(ex - reach, ey - reach, ez - reach, ex + reach, ey + reach, ez + reach)) if (m.alive && m.id !== p.riding) { if (m.dragon) for (const b of partsOf(m)) meet(m, b.width / 2, b.height, b); else { meet(m, m.width / 2, m.height); for (const s of m.stretches) meet(m, s.half, m.height, undefined, { x: m.x - Math.sin(m.yaw) * s.ahead, y: m.y, z: m.z - Math.cos(m.yaw) * s.ahead }); }; }
  if (server.pvp) for (const o of server.players.values()) if (o !== p && !o.stats.dead && o.gameMode !== 'spectator' && !server.rules?.allied?.(p.id, o.id)) meet(o, PLAYER_WIDTH / 2, poseHeight(o.sneaking, o.prone));
  // (Of a dragon only what the point meets first.)
  const met = new Set<Fighter>();
  for (const o of out.sort((a, b) => a.t - b.t)) if (!met.has(o.f)) { met.add(o.f); yield o; }
}

/** The point goes in (vanilla LivingEntity.stabAttack). */
function stab(server: GameServer, p: ServerPlayer, f: Fighter, weapon: ItemStack, damage: number, does: { hurt: boolean; push: boolean; unseat: boolean }, part?: DragonPart): boolean {
  let dealt = 0, fresh = false;
  if (does.hurt) {
    if (isMob(f)) { dealt = server.mobs.hurt(f, damage, { cause: 'player', player: { id: p.id, x: p.x, z: p.z }, part }); fresh = dealt > 0; if (fresh) server.mobs.noteFight(p.id, 'hit', f); }
    else {
      f.stats.lastAttacker = p.name;
      ({ dealt, fresh } = server.strike(f, damage, 'player', p));
      if (dealt > 0) { server.fought(f, p); server.rules?.struck?.(p, dealt, f, 0); }
    }
  }
  if (does.push && (fresh || !does.hurt)) {
    const push = 0.4 + 0.5 * enchantLevel(weapon, 'knockback'), x = Math.sin(p.yaw), z = Math.cos(p.yaw);
    // (A mob that was hurt has had its first push already.)
    if (isMob(f)) { const more = does.hurt ? push - 0.4 : push; if (more > 0) server.mobs.knockback(f, more, x, z); } else server.knock(f, { strength: push, x, z });
  }
  let off = false;
  if (does.unseat) { if (isMob(f)) { if (f.vehicle) { f.dismount(); off = true; } } else if (f.riding !== null) { server.getOff(f); off = true; } }
  if (dealt <= 0) return off || (does.push && !does.hurt);
  if (dealt > 2) server.fxAt('damageIndicator', f.x, f.y + (isMob(f) ? f.height : poseHeight(f.sneaking, f.prone)) * 0.5, f.z, Math.floor(dealt * 0.5));
  afterHit(server, p, f, weapon, true);
  p.stats.addExhaustion(0.1, p.gameMode === 'creative');
  return true;
}

/** A jab along the look. Without its full strength there is none (vanilla minimum_attack_charge 1). */
export function jab(server: GameServer, p: ServerPlayer): void {
  const weapon = p.inventory.selectedStack(), tool = weapon ? getItem(weapon.item)?.tool : undefined;
  if (!weapon || tool?.kind !== 'spear' || p.stats.dead || p.sleeping || p.using) return;
  // (A tick or two of leeway: the client counts its own. As with every blow, speed and damage are of what was held at the last tick: see GameServer.blow.)
  if (p.attackTicker + 2 < attackStrengthDelay(p.lastHeld, (p.stats.effects.get('haste')?.amplifier ?? -1) + 1, (p.stats.effects.get('mining_fatigue')?.amplifier ?? -1) + 1)) return;
  p.attackTicker = 0;
  server.playerSync.event(p, 'swing');
  server.fxAt('spearJab', p.x, p.y + 1.4, p.z, tool.tier?.name === 'wooden' ? 1 : 0);
  let any = false;
  const base = Math.max(0, ((p.lastHeld ? getItem(p.lastHeld)?.tool?.attackDamage : undefined) ?? 1) + server.attackBonusOf(p));
  for (const { f, part } of inLine(server, p)) if (stab(server, p, f, weapon, base + bonusDamage(weapon, targetKind(f)), { hurt: true, push: true, unseat: false }, part)) { any = true; server.damageHeldItem(p, 1); if (p.inventory.selectedStack() !== weapon) break; }
  if (any) server.fxAt('spearHit', p.x, p.y + 1.4, p.z, tool.tier?.name === 'wooden' ? 1 : 0);
  // Lunge (vanilla post_piercing_attack): whoever is on their own feet, out of the water and not hungry is carried along.
  const lunge = enchantLevel(weapon, 'lunge');
  if (!lunge || p.riding !== null || isInWater(server.world, p) || (p.gameMode !== 'creative' && p.stats.food < 7)) return;
  const k = 0.458 * lunge * Math.cos(p.pitch);
  server.fling(p, -Math.sin(p.yaw) * k, 0, -Math.cos(p.yaw) * k);
  p.stats.addExhaustion(4 * lunge, p.gameMode === 'creative');
  if (p.inventory.selectedStack() === weapon) server.damageHeldItem(p, 1);
  server.fxAt('spearLunge', p.x, p.y + 0.5, p.z, lunge);
}

/** What a lowered spear keeps in mind: where its bearer was in the last ticks, and whom it ran into when. */
export interface Charge { past: [number, number, number][]; met: Map<number | string, number> }

/** One tick with the spear lowered (vanilla KineticWeapon.damageEntities). */
export function charge(server: GameServer, p: ServerPlayer): void {
  const u = p.using!, weapon = p.inventory.at(u.slot)!, info = getItem(weapon.item)!.tool!.charge!, c: Charge = (u.charge ??= { past: [], met: new Map() });
  c.past.push([p.x, p.y, p.z]);
  if (c.past.length > 4) c.past.shift();
  if (u.ticks === info.delay) server.fxAt('spearReady', p.x, p.y + 1.4, p.z);
  const t = u.ticks - info.delay;
  if (t < 0 || t > info.hurts || c.past.length < 2) return;
  const cp = Math.cos(p.pitch), look = [-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp];
  // Blocks a second, over the last few ticks: steps arrive unevenly over a network.
  const [ox, oy, oz] = c.past[0]!, n = 20 / (c.past.length - 1);
  if (Math.hypot(p.x - ox, p.y - oy, p.z - oz) > 12) { c.past = [[p.x, p.y, p.z]]; return; } // moved there by something else than legs
  const speed = ((p.x - ox) * look[0] + (p.y - oy) * look[1] + (p.z - oz) * look[2]) * n;
  if (speed <= 0) return;
  let any = false;
  for (const { f, part } of inLine(server, p)) {
    if (server.tickCount - (c.met.get(f.id) ?? -99) < CHARGE_AGAIN) continue;
    const theirs = isMob(f) ? (f.vx * look[0] + f.vz * look[2]) * 20 : 0, closing = Math.max(0, speed - theirs);
    const does = { hurt: t <= info.hurts && closing >= CHARGE_HURTS, push: t <= info.pushes && speed >= CHARGE_PUSHES, unseat: t <= info.unseats[0] && speed >= info.unseats[1] };
    // (Met only once it does something: speed is a mean of some ticks here, and a bearer who has just set off is not at theirs yet.)
    if (!does.hurt && !does.push && !does.unseat) continue;
    c.met.set(f.id, server.tickCount);
    if (stab(server, p, f, weapon, 1 + Math.floor(closing * info.multiplier) + bonusDamage(weapon, targetKind(f)), does, part)) {
      any = true;
      server.damageItemIn(p, u.slot, 1);
      if (p.inventory.at(u.slot) !== weapon) break;
    }
  }
  if (any) server.fxAt('spearHit', p.x, p.y + 1.4, p.z, getItem(weapon.item)?.tool?.tier?.name === 'wooden' ? 1 : 0);
}
