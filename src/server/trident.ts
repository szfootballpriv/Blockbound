import { bonusDamage, enchantLevel } from '../inventory/enchantments';
import { copyStack } from '../inventory/Inventory';
import { HURL_SPEED, HURL_TICKS, SPIN_TICKS, mayHurl, spinPush } from '../inventory/trident';
import { eyeHeight, isInWater, poseHeight } from '../player/physics';
import { stOf } from '../world/blocks';
import { TRIDENT_DAMAGE, type Arrow, type ArrowHost, type ArrowTarget } from './arrows';
import { afterHit, targetKind } from './enchantHits';
import type { GameServer, ServerPlayer } from './GameServer';
import { DIFFICULTIES } from '../game/protocol';
import type { MobPlayer } from './mobs/goals';
import type { Mob } from './mobs/Mob';

/** So many ticks longer than it takes, the word of somebody far away may be on its way that they have stopped spinning. */
const SPIN_LATE = 40;

/** Tridents: thrown, loyal, in the storm and in the wet (vanilla TridentItem and ThrownTrident). */

/** In water, or out in the rain (vanilla Entity.isInWaterOrRain: the feet or the head). */
export function wet(s: GameServer, p: ServerPlayer): boolean {
  const tall = poseHeight(p.sneaking, p.prone), x = Math.floor(p.x), z = Math.floor(p.z);
  return isInWater(s.world, p, undefined, tall) || s.sim.isRainingAt(x, Math.floor(p.y), z) || s.sim.isRainingAt(x, Math.floor(p.y + tall), z);
}

/** Letting go of a trident held back for long enough: it flies, or Riptide takes whoever holds it along (vanilla TridentItem.releaseUsing). */
export function hurl(s: GameServer, p: ServerPlayer): void {
  const u = p.using!, slot = u.slot, inv = p.inventory;
  s.stopUsing(p, true);
  if (u.ticks < HURL_TICKS || !mayHurl(inv.at(slot), () => wet(s, p))) return;
  const held = inv.at(slot)!, riptide = enchantLevel(held, 'riptide'), cp = Math.cos(p.pitch);
  const dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
  if (riptide && p.riding !== null) return;
  s.damageItemIn(p, slot, 1);
  if (riptide) {
    const k = spinPush(riptide);
    p.spin = { left: SPIN_TICKS, slot, item: copyStack(inv.at(slot) ?? held), seen: false, until: s.tickCount + SPIN_TICKS + SPIN_LATE };
    p.send({ t: 'knockback', vx: dx * k, vy: dy * k, vz: dz * k, add: true, own: true, spin: true });
    s.sound(`item.trident.riptide_${Math.min(3, riptide) as 1 | 2 | 3}`, p.x, p.y + 1, p.z);
  } else {
    const creative = p.gameMode === 'creative', a = s.entities.spawnArrow(p.x, p.y + eyeHeight(p.sneaking, p.prone) - 0.1, p.z);
    a.owner = p.id; a.ownerName = p.name;
    a.trident = copyStack(inv.at(slot) ?? held, 1);
    a.pickup = creative ? 'creativeOnly' : 'allowed';
    a.shoot(dx, dy, dz, HURL_SPEED, 1, () => s.rng.next());
    s.carriedAlong(p, a);
    if (!creative) inv.removeFromSlot(slot, 1);
    s.sound('item.trident.throw', p.x, p.y + 1.5, p.z);
  }
  s.markInv(p);
}

/** A drowned throws its own, and keeps it (vanilla Drowned.performRangedAttack). */
export function drownedHurls(s: GameServer, m: Mob, at: MobPlayer): void {
  const a = s.entities.spawnArrow(m.x, m.eyeY - 0.1, m.z), dx = at.x - m.x, dz = at.z - m.z;
  a.owner = m.id; a.ownerName = m.displayName;
  a.trident = m.equipment.mainhand?.item === TRIDENT ? copyStack(m.equipment.mainhand, 1) : { item: TRIDENT, count: 1 };
  a.shoot(dx, at.y + (at.height ?? 1.8) / 3 - a.y + Math.hypot(dx, dz) * 0.2, dz, 1.6, 14 - DIFFICULTIES.indexOf(s.difficulty) * 4, () => s.rng.next());
  s.sound('entity.drowned.shoot', m.x, m.y + 1, m.z, 1, 1 / (Math.random() * 0.4 + 0.8));
}
export const TRIDENT = 'blockbound:trident';

/** Channeling calls the lightning down on what was struck, in a thunderstorm and under the open sky (vanilla channeling). */
function channel(s: GameServer, a: Arrow, x: number, y: number, z: number, sky = y): void {
  if (!enchantLevel(a.trident, 'channeling') || !s.sim.weather.raining || !s.sim.weather.thundering || !s.world.dimension.hasSkyLight || !s.mobs.seesSky(x, sky, z)) return;
  s.lightning(x, y, z);
  s.sound('item.trident.thunder', x + 0.5, y + 0.5, z + 0.5, 5);
}

/** It sticks in a block: a lightning rod draws the bolt. */
export function tridentLands(s: GameServer, a: Arrow): void {
  s.sound('item.trident.hit_ground', a.x, a.y, a.z, 1, 1.2 / (Math.random() * 0.2 + 0.9));
  if (stOf(s.world.getBlock(a.groundX, a.groundY, a.groundZ), 'rod')) channel(s, a, a.groundX, a.groundY + 1, a.groundZ);
}

/**
 * A thrown trident meets somebody (vanilla ThrownTrident.onHitEntity): eight
 * damage, and what Impaling adds. True: it goes on, for an enderman was no
 * longer there; 'back': a breeze sent it back.
 */
export function tridentHits(s: GameServer, a: Arrow, t: ArrowTarget): boolean | 'back' {
  const by = typeof a.owner === 'string' ? s.players.get(a.owner) : undefined, thrower = typeof a.owner === 'number' ? s.mobs.mobs.get(a.owner) : undefined;
  const thud = () => s.sound('item.trident.hit', a.x, a.y, a.z);
  if (t.kind === 'mob') {
    const m = s.mobs.mobs.get(t.id as number);
    if (!m) return false;
    if (m.type === 'breeze') { s.sound('entity.breeze.deflect', m.x, m.y + 1, m.z); return 'back'; }
    const dealt = s.mobs.hurt(m, TRIDENT_DAMAGE + bonusDamage(a.trident, targetKind(m)), {
      cause: 'trident', from: { x: m.x - a.vx, z: m.z - a.vz }, player: by && { id: by.id, x: by.x, z: by.z }, mob: thrower?.alive ? thrower : undefined, part: t.part,
    });
    if (m.type === 'enderman' && !m.noAi) return true;
    thud();
    if (dealt <= 0) return false;
    if (by) s.mobs.noteFight(by.id, 'hit', m);
    afterHit(s, by ?? thrower, m, a.trident, false);
    channel(s, a, Math.floor(m.x), Math.floor(m.y), Math.floor(m.z));
    return false;
  }
  const p = s.players.get(t.id as string);
  if (!p || p.stats.dead) return false;
  thud();
  if (typeof a.owner === 'string' && a.owner !== p.id && !s.pvp) return false;
  const full = TRIDENT_DAMAGE + bonusDamage(a.trident, targetKind(p)), amount = thrower ? p.stats.scaleMobDamage(full) : full;
  if (amount <= 0) return false;
  const was = p.stats.lastAttacker;
  p.stats.lastAttacker = a.ownerName || 'Trident';
  const { dealt, fresh } = s.strike(p, amount, 'trident', a);
  if (by && by !== p && dealt > 0) s.fought(p, by);
  if (dealt <= 0) { p.stats.lastAttacker = was; return false; }
  if (thrower?.alive) s.mobs.noteFight(p.id, 'hurtBy', thrower);
  if (fresh) s.knock(p, { strength: 0.4, x: -a.vx, z: -a.vz });
  afterHit(s, by ?? thrower, p, a.trident, false);
  channel(s, a, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), Math.floor(p.y + poseHeight(p.sneaking, p.prone)));
  return false;
}

/** What a trident on its way back needs to know. */
export function loyalHost(s: GameServer): Required<Pick<ArrowHost, 'thrower' | 'recalled' | 'dropped'>> {
  return {
    thrower: (a) => {
      if (typeof a.owner === 'string') {
        const p = s.players.get(a.owner);
        return !p ? null : p.stats.dead || p.gameMode === 'spectator' ? 'gone' : { x: p.x, y: p.y + eyeHeight(p.sneaking, p.prone), z: p.z };
      }
      const m = typeof a.owner === 'number' ? s.mobs.mobs.get(a.owner) : undefined;
      return m?.alive ? { x: m.x, y: m.eyeY, z: m.z, near: m.width + 1 } : null;
    },
    recalled: (a) => s.sound('item.trident.return', a.x, a.y, a.z, 10),
    dropped: (a) => { s.entities.spawnItem(a.x, a.y + 0.1, a.z, copyStack(a.trident!, 1)); },
  };
}
