import { THORNS_WEAR, baneTicks, burnTicks, enchantLevel, fireAspectTicks, thornsDamage, type TargetKind } from '../inventory/enchantments';
import type { ItemStack } from '../inventory/Inventory';
import { AIR, FLUID_KIND, FLUID_LEVEL, FLUID_WATER, FROSTED_ICE } from '../world/blocks';
import { PLAYER_WIDTH, poseHeight } from '../player/physics';
import type { GameServer, ServerPlayer } from './GameServer';
import type { Mob } from './mobs/Mob';

/** Someone who fights and may wear and wield enchanted things. */
export type Fighter = ServerPlayer | Mob;
const isMob = (f: Fighter): f is Mob => 'equipment' in f;
const ARMOR = ['head', 'chest', 'legs', 'feet'] as const;
const ARTHROPODS = new Set(['spider', 'cave_spider', 'silverfish', 'bee', 'endermite']);
/** vanilla #sensitive_to_impaling: what lives in the water (and our own that do). */
const AQUATIC = new Set(['turtle', 'axolotl', 'guardian', 'elder_guardian', 'cod', 'pufferfish', 'salmon', 'tropical_fish', 'dolphin', 'squid', 'glow_squid', 'tadpole', 'nautilus', 'zombie_nautilus', 'shark', 'orca', 'blue_whale', 'elephant_seal']);

/** What a fighter is to the enchantments that care (vanilla #sensitive_to_smite, #sensitive_to_bane_of_arthropods and #sensitive_to_impaling). */
export const targetKind = (f: Fighter): TargetKind => (isMob(f) ? { undead: f.def.undead, arthropod: ARTHROPODS.has(f.type), aquatic: AQUATIC.has(f.type) } : { undead: false, arthropod: false });

/** The armor a fighter wears, head to feet. */
export const wornBy = (f: Fighter): (ItemStack | null | undefined)[] => (isMob(f) ? ARMOR.map((s) => f.equipment[s]) : f.inventory.armor);

/** Set a fighter alight, less long under Fire Protection. */
export function setAlight(f: Fighter, ticks: number): void {
  if (isMob(f)) { if (!f.def.fireImmune) f.fire = Math.max(f.fire, burnTicks(ticks, wornBy(f))); }
  else if (f.gameMode !== 'creative') f.stats.ignite(ticks);
}

/**
 * What the enchantments do once a hit has landed (vanilla
 * EnchantmentHelper.doPostAttackEffects): thorny armor pricks whoever was
 * behind it, near or far, and a blade held to the victim itself burns it or
 * slows an arthropod.
 */
export function afterHit(server: GameServer, by: Fighter | undefined, victim: Fighter, weapon: ItemStack | null | undefined, direct: boolean): void {
  const rand = server.rand;
  wornBy(victim).forEach((s, i) => {
    const n = by ? thornsDamage(enchantLevel(s, 'thorns'), rand) : 0;
    if (!n || !by) return;
    server.sound('enchant.thorns.hit', by.x, by.y + 1, by.z, 0.7, 0.9 + Math.random() * 0.2);
    if (isMob(by)) server.mobs.hurt(by, n, { cause: 'thorns', ...(isMob(victim) ? { mob: victim } : { player: { id: victim.id, x: victim.x, z: victim.z } }) });
    else {
      by.stats.lastAttacker = isMob(victim) ? victim.displayName : victim.name;
      const { fresh, dealt } = server.strike(by, n, 'thorns', victim);
      if (fresh && dealt > 0) server.knock(by, { strength: 0.4, x: victim.x - by.x, z: victim.z - by.z });
      if (dealt > 0 && !(isMob(victim))) server.fought(by, victim);
    }
    if (isMob(victim)) server.mobs.wearPiece(victim, ARMOR[i], THORNS_WEAR); else server.wearPiece(victim, i, THORNS_WEAR);
  });
  if (!direct) return;
  const fire = enchantLevel(weapon, 'fire_aspect'), bane = enchantLevel(weapon, 'bane_of_arthropods');
  if (fire) setAlight(victim, fireAspectTicks(fire));
  if (bane && isMob(victim) && targetKind(victim).arthropod) server.mobs.addEffect(victim, 'slowness', baneTicks(bane, rand), 3);
}

/**
 * Frost Walker (vanilla replace_disk): still water beside the feet of
 * whoever walks onto a new block freezes, two blocks out and one more for
 * each level, where there is air above it and nobody in it.
 */
export function frostWalk(server: GameServer, p: { x: number; y: number; z: number }, level: number): void {
  const w = server.world, r = 2 + level, cx = Math.floor(p.x), cz = Math.floor(p.z), y = Math.floor(p.y) - 1;
  if (y < w.minY) return;
  for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
    if ((x + 0.5 - p.x) ** 2 + (z + 0.5 - p.z) ** 2 >= r * r || !w.isLoadedAt(x, z)) continue;
    const id = w.getBlock(x, y, z);
    if (FLUID_KIND[id] !== FLUID_WATER || FLUID_LEVEL[id] !== 0 || w.getBlock(x, y + 1, z) !== AIR || occupied(server, x, y, z)) continue;
    w.setBlock(x, y, z, FROSTED_ICE[0]);
  }
}

function occupied(server: GameServer, x: number, y: number, z: number): boolean {
  for (const m of server.mobs.touching(x, y, z, x + 1, y + 1, z + 1)) if (m.alive) return true;
  const h = PLAYER_WIDTH / 2;
  for (const p of server.players.values()) {
    if (!p.stats.dead && p.gameMode !== 'spectator' && p.x + h > x && p.x - h < x + 1 && p.z + h > z && p.z - h < z + 1 && p.y < y + 1 && p.y + poseHeight(p.sneaking, p.prone) > y) return true;
  }
  return false;
}
