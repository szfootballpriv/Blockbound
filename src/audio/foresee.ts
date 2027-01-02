import { getItem } from '../inventory/items';
import { BLOCKS } from '../world/blocks';
import { hasSound } from './SoundEngine';
import { clickSound, openSound } from './blocks';
import type { SoundName } from './names';

/** What is likely to be heard soon, so that it is ready before it is asked for. */

/** By what is in the hands. */
const HELD: readonly (readonly [RegExp, readonly string[]])[] = [
  [/(^|_)bow$|_arrow$|^arrow$/, ['entity.arrow.shoot', 'entity.arrow.hit', 'entity.arrow.hit_player']],
  [/^crossbow$/, ['item.crossbow.loading_start', 'item.crossbow.loading_middle', 'item.crossbow.loading_end', 'item.crossbow.quick_charge', 'item.crossbow.shoot', 'item.crossbow.hit']],
  [/^mace$/, ['item.mace.smash_air', 'item.mace.smash_ground', 'item.mace.smash_ground_heavy']],
  [/_spear$/, ['item.spear.attack', 'item.spear.hit', 'item.spear.lunge', 'item.spear.use']],
  [/^trident$/, ['item.trident.throw', 'item.trident.hit', 'item.trident.hit_ground', 'item.trident.return', 'item.trident.riptide_1', 'item.trident.riptide_2', 'item.trident.riptide_3', 'entity.player.attack.strong', 'entity.player.attack.weak', 'entity.player.attack.crit']],
  [/^shield$/, ['item.shield.block', 'item.shield.break', 'item.shield.raise']],
  [/_sword$|_axe$|^mace$|_spear$/, ['entity.player.attack.strong', 'entity.player.attack.weak', 'entity.player.attack.crit', 'entity.player.attack.sweep', 'entity.player.attack.knockback', 'entity.player.attack.nodamage']],
  [/_axe$/, ['item.axe.strip', 'item.axe.scrape', 'item.axe.wax_off']], [/_hoe$/, ['item.hoe.till']], [/_shovel$/, ['item.shovel.flatten']],
  [/potion$/, ['entity.generic.drink', 'entity.splash_potion.throw', 'entity.splash_potion.break']],
  [/^ender_pearl$/, ['entity.ender_pearl.throw', 'entity.player.teleport']], [/^wind_charge$/, ['entity.wind_charge.throw', 'entity.wind_charge.wind_burst']],
  [/^totem/, ['item.totem.use']], [/^flint_and_steel$/, ['item.flintandsteel.use']], [/^fire_charge$/, ['item.firecharge.use']],
  [/bucket$/, ['item.bucket.fill', 'item.bucket.empty', 'item.bucket.fill_lava', 'item.bucket.empty_lava']], [/^firework_rocket$/, ['entity.firework_rocket.launch', 'entity.firework_rocket.shoot', 'entity.firework_rocket.blast']],
  [/^(snowball|ice_ball)$/, ['entity.snowball.throw', 'entity.snowball.hit']], [/egg$/, ['entity.egg.throw', 'entity.egg.crack']], [/^tnt$/, ['entity.tnt.primed', 'entity.generic.explode']],
  [/^fishing_rod$/, ['entity.fishing_bobber.throw', 'entity.fishing_bobber.retrieve', 'entity.fishing_bobber.splash']], [/^bone_meal$/, ['item.bone_meal.use']], [/_(helmet|chestplate|leggings|boots)$/, ['item.armor.equip_generic']],
  [/_goat_horn$/, ['item.goat_horn.sound.0', 'item.goat_horn.sound.1', 'item.goat_horn.sound.2', 'item.goat_horn.sound.3', 'item.goat_horn.sound.4', 'item.goat_horn.sound.5', 'item.goat_horn.sound.6', 'item.goat_horn.sound.7']], [/bundle$/, ['item.bundle.insert', 'item.bundle.insert_fail', 'item.bundle.remove_one', 'item.bundle.drop_contents']], [/^spyglass$/, ['item.spyglass.use', 'item.spyglass.stop_using']], [/book$/, ['item.book.page_turn', 'item.book.put']],
  [/^glass_bottle$/, ['item.bottle.fill']], [/_dye$/, ['item.dye.use']],
];
const KEPT = new Map<string, readonly SoundName[]>();
export function soundsOfItem(item: string): readonly SoundName[] {
  let s = KEPT.get(item);
  if (!s) {
    const n = item.replace('blockbound:', ''), out = HELD.filter(([rx]) => rx.test(n)).flatMap(([, l]) => l);
    if (getItem(item)?.food) out.push('entity.generic.eat', 'entity.player.burp');
    KEPT.set(item, (s = [...new Set(out)].filter(hasSound)));
  }
  return s;
}

/** By what one can open, press or ring. */
const USED: readonly (readonly [RegExp, readonly string[]])[] = [
  [/^(trapped_)?chest/, ['block.chest.open', 'block.chest.close']], [/^ender_chest/, ['block.ender_chest.open', 'block.ender_chest.close']], [/^barrel/, ['block.barrel.open', 'block.barrel.close']], [/shulker_box/, ['block.shulker_box.open', 'block.shulker_box.close']],
  [/^bell/, ['block.bell.use', 'block.bell.resonate']], [/^tnt/, ['entity.tnt.primed', 'entity.generic.explode']], [/^anvil|_anvil/, ['block.anvil.use']], [/^grindstone/, ['block.grindstone.use']], [/^enchanting_table/, ['block.enchantment_table.use']],
  [/piston/, ['block.piston.extend', 'block.piston.contract']], [/^dispenser|^dropper/, ['block.dispenser.dispense', 'block.dispenser.fail', 'block.dispenser.launch']], [/^trial_spawner/, ['block.trial_spawner.spawn_mob', 'block.trial_spawner.detect_player', 'block.trial_spawner.eject_item']],
  [/^vault/, ['block.vault.open_shutter', 'block.vault.insert_item', 'block.vault.eject_item', 'block.vault.insert_item_fail']],
];
const BY_BLOCK: (readonly SoundName[])[] = [];
export function soundsOfBlock(id: number): readonly SoundName[] {
  let s = BY_BLOCK[id];
  if (!s) {
    const n = (BLOCKS[id]?.name ?? '').replace('blockbound:', ''), out = USED.filter(([rx]) => rx.test(n)).flatMap(([, l]) => l);
    if (/door|fence_gate/.test(n)) out.push(openSound(n, true), openSound(n, false));
    if (/lever|_button|pressure_plate/.test(n)) out.push(clickSound(n, true), clickSound(n, false));
    BY_BLOCK[id] = s = [...new Set(out)].filter(hasSound);
  }
  return s;
}

/** Heard at any time: one's own body, the screens, what others do with their weapons. */
export const ALWAYS: readonly SoundName[] = [
  'ui.button.click', 'ui.hotbar.select', 'ui.screen.open', 'ui.screen.close', 'ui.item.pick', 'ui.item.place', 'ui.item.move', 'ui.item.drop', 'ui.craft',
  'entity.item.pickup', 'entity.experience_orb.pickup', 'entity.player.hurt', 'entity.player.small_fall', 'entity.player.big_fall', 'entity.player.attack.strong', 'entity.player.attack.weak', 'entity.player.attack.nodamage',
  'entity.player.attack.sweep', 'entity.player.attack.crit', 'entity.player.attack.knockback', 'item.shield.block', 'entity.arrow.shoot', 'entity.arrow.hit', 'entity.generic.eat', 'entity.generic.explode', 'block.chest.open', 'block.chest.close',
].filter(hasSound) as SoundName[];
