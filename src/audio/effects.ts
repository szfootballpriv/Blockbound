import type { FxKind } from '../game/protocol';
import { openSound, clickSound, blockSounds } from './blocks';
import { blockByName } from '../world/blocks';
import type { SoundName } from './names';

/** One sound of an event. */
export interface Heard { name: SoundName; volume: number; pitch: number }

const EQUIP: Record<string, SoundName> = {
  copper: 'item.armor.equip_iron',
  leather: 'item.armor.equip_leather', chainmail: 'item.armor.equip_chain', iron: 'item.armor.equip_iron', golden: 'item.armor.equip_gold', gold: 'item.armor.equip_gold',
  diamond: 'item.armor.equip_diamond', netherite: 'item.armor.equip_netherite', turtle: 'item.armor.equip_turtle',
};
export const equipSound = (material: string | undefined): SoundName => EQUIP[material ?? ''] ?? 'item.armor.equip_generic';

/** What throwing each thing sounds like (vanilla: all of them a bow's pluck, low and quiet). */
function thrown(item: string | undefined): SoundName {
  const n = item?.replace('blockbound:', '') ?? '';
  if (n === 'snowball' || n === 'ice_ball') return 'entity.snowball.throw';
  if (n === 'ender_pearl') return 'entity.ender_pearl.throw';
  if (n === 'experience_bottle') return 'entity.experience_bottle.throw';
  return /potion/.test(n) ? 'entity.splash_potion.throw' : 'entity.egg.throw';
}

/**
 * What is heard of a world effect the server tells of, at vanilla's volumes
 * and pitches; empty for those that are only seen. `r` is a random number
 * source, for tests.
 */
export function fxSounds(kind: FxKind, id?: string, power?: number, r: () => number = Math.random): Heard[] {
  const s = (name: SoundName, volume = 1, pitch = 1): Heard[] => [{ name, volume, pitch }];
  const near = (spread: number) => 1 + (r() - r()) * spread;
  switch (kind) {
    case 'place': {
      const def = id ? blockByName(id) : undefined;
      if (!def) return [];
      const b = blockSounds(def.id);
      return s(b.place, (b.volume + 1) / 2, b.pitch * 0.8);
    }
    case 'levelUp': return s('entity.player.levelup', Math.min(1, (power ?? 30) / 30) * 0.75);
    case 'ignite': return s('item.flintandsteel.use', 1, 0.8 + r() * 0.4);
    case 'strip': return s('item.axe.strip');
    case 'leap': case 'eyeBreaks': case 'vibration': case 'shriek': case 'sculkSoul': case 'sculkCharge': case 'boom': case 'gust': case 'smash': case 'geyser': case 'trialNotice': case 'trialSpawn': case 'eject': case 'omen': return []; // (their sounds come by themselves)
    case 'splinters': return [];
    case 'fangs': return []; // (heard as they shut)
    case 'carve': return s('block.pumpkin.carve');
    case 'cast': return s('entity.fishing_bobber.throw', 0.5, 0.4 / (r() * 0.4 + 0.8));
    case 'reel': return s('entity.fishing_bobber.retrieve', 1, 0.4 / (r() * 0.4 + 0.8) + 0.5);
    case 'bobberSplash': return s('entity.fishing_bobber.splash', 0.15, near(0.4));
    case 'fishBites': return s('entity.fishing_bobber.splash', 0.35, near(0.4));
    case 'loom': return s('ui.loom.take_result');
    case 'chart': return s('ui.cartography_table.take_result');
    case 'spearJab': return s('item.spear.use', 1, power ? 1.15 : 1);
    case 'spearHit': return s('item.spear.hit', 1, power ? 1.1 : 1);
    case 'spearLunge': return s('item.spear.lunge');
    case 'spearReady': return s('item.spear.attack', 0.6);
    case 'lodestone': return s('block.lodestone.lock');
    case 'shelfPut': return s('block.shelf.place_item');
    case 'shelfSwap': return s('block.shelf.single_swap');
    case 'shelfTake': return s('block.shelf.take_item');
    case 'campfireAdd': return s('block.campfire.crackle', 0.8, 1.2);
    case 'extinguish': return s('block.fire.extinguish', 0.5, 2.6 / 2 + (r() - r()) * 0.4);
    case 'campfireOut': return s('block.fire.extinguish', 0.5, 1.1 + (r() - r()) * 0.2);
    case 'boil': return s('block.lava.extinguish', 0.5, 1.2 + (r() - r()) * 0.3);
    case 'itemBurn': return s('block.lava.extinguish', 0.4, 2 + r() * 0.4);
    case 'signGlow': return s('item.glow_ink_sac.use');
    case 'signWax': return s('item.honeycomb.wax_on');
    case 'signWaxed': return s('block.sign.waxed_interact_fail');
    case 'leash': return s('item.lead.tied');
    case 'fillWater': return s('item.bucket.fill');
    case 'fillLava': return s('item.bucket.fill_lava');
    case 'emptyWater': return s('item.bucket.empty');
    case 'emptyLava': return s('item.bucket.empty_lava');
    case 'till': return s('item.hoe.till');
    case 'bonemeal': return s('item.bone_meal.use');
    case 'shearHive': return s('block.beehive.shear');
    case 'hiveEnter': return s('block.beehive.enter');
    case 'hiveExit': return s('block.beehive.exit');
    case 'fillBottle': return s('item.bottle.fill');
    case 'milk': return s(id === 'goat' ? 'entity.goat.milk' : 'entity.cow.milk');
    case 'splash': return s('entity.splash_potion.break', 1, 0.9 + r() * 0.1);
    case 'dye': return s('item.dye.use');
    case 'eggThrow': return s(thrown(id), 0.5, 0.4 / (r() * 0.4 + 0.8) * 2);
    case 'thrownBreak': return id === 'blockbound:snowball' || id === 'blockbound:ice_ball' ? s('entity.snowball.hit', 0.6, near(0.2)) : /:(brown_|blue_)?egg$/.test(id ?? '') ? s('entity.egg.crack', 0.7, near(0.2)) : [];
    case 'blink': return s('entity.player.teleport');
    case 'chargeAnchor': return s('block.respawn_anchor.charge');
    case 'setAnchor': return s('block.respawn_anchor.set_spawn');
    case 'ghastling': return s('entity.ghastling.spawn');
    // Doors at 0.9 to 1.0; a zombie at one, twice as loud.
    case 'doorOpen': case 'doorClose': return s(openSound(id ?? 'oak_door', kind === 'doorOpen'), 1, 0.9 + r() * 0.1);
    case 'doorBang': return s('entity.zombie.attack_wooden_door', 2, near(0.2));
    case 'doorBreak': return s('entity.zombie.break_wooden_door', 2, near(0.2));
    case 'clickOn': case 'clickOff': return s(clickSound(id ?? 'oak_button', kind === 'clickOn'), /lever/.test(id ?? '') ? 0.3 : 0.6);
    case 'pickBerries': return s('block.sweet_berry_bush.pick_berries', 1, 0.8 + r() * 0.4);
    case 'equip': return s(equipSound(id));
    case 'bowShoot': return s('entity.arrow.shoot', 1, 1 / (r() * 0.4 + 1.2) + (power ?? 1) * 0.5);
    case 'crossbowLoad': return s(power === 2 ? 'item.crossbow.loading_end' : power === 1 ? 'item.crossbow.loading_middle' : 'item.crossbow.loading_start', power === 2 ? 1 : 0.5);
    case 'crossbowShoot': return s('item.crossbow.shoot', 1, 0.9 + r() * 0.1);
    case 'arrowHit': return s('entity.arrow.hit', 1, 1.2 / (r() * 0.2 + 0.9));
    case 'anvilLand': return s('block.anvil.land', 0.3, 0.9 + r() * 0.1);
    case 'anvilUse': return s('block.anvil.use', 1, 0.9 + r() * 0.1);
    case 'anvilBreak': return s('block.anvil.destroy', 1, 0.9 + r() * 0.1);
    case 'brew': return s('block.brewing_stand.brew');
    case 'grind': return s('block.grindstone.use');
    case 'enchant': return s('block.enchantment_table.use', 1, 0.9 + r() * 0.1);
    case 'smith': return s('block.smithing_table.use', 1, 0.9 + r() * 0.1);
    case 'attackStrong': return s('entity.player.attack.strong');
    case 'attackWeak': return s('entity.player.attack.weak');
    case 'attackCrit': return s('entity.player.attack.crit');
    case 'attackSweep': return s('entity.player.attack.sweep');
    case 'attackKnockback': return s('entity.player.attack.knockback');
    case 'attackNoDamage': return s('entity.player.attack.nodamage');
    case 'shieldBlock': return s('item.shield.block', 1, 0.8 + r() * 0.4);
    case 'shieldBreak': return s('item.shield.break', 0.8, 0.8 + r() * 0.4);
    case 'soulStep': return r() < 0.35 ? s('particle.soul_escape', 0.4, 0.6 + r() * 0.4) : [];
    case 'gateway': return s('block.end_gateway.use');
    case 'gatewayOpens': return s('block.end_gateway.spawn', 4);
    case 'dragonGrowl': return s('entity.ender_dragon.growl', 8, 0.8 + r() * 0.3);
    case 'breathBursts': return s('entity.dragon_fireball.explode', 4, near(0.2) * 0.9);
    case 'portalOpens': case 'fizz': case 'glints': case 'koRing': case 'brushed': case 'note': case 'dispensed': case 'honeySlide': case 'puff': case 'damageIndicator': case 'fishTrail': case 'fishRipple': return [];
  }
}
