import { L, T, none, type Pool } from './lootLines';

/**
 * What the chests, barrels, pots, dispensers, buried finds and trial spawners
 * of the overworld's structures hold: vanilla's tables of the same names
 * (26.4). A line for something this game does not have gives nothing.
 */
export const STRUCTURE_LOOT: Record<string, Pool[]> = {
  dig_desert_pyramid: [
    { rolls: 1, lines: [L('archer_pottery_sherd'), L('miner_pottery_sherd'), L('prize_pottery_sherd'), L('skull_pottery_sherd'), L('diamond'), L('tnt'), L('gunpowder'), L('emerald')] },
  ],
  dig_ocean_ruin_cold: [
    { rolls: 1, lines: [
      L('blade_pottery_sherd'), L('explorer_pottery_sherd'), L('mourner_pottery_sherd'), L('plenty_pottery_sherd'), L('iron_axe'), L('emerald', 2), L('wheat', 2), L('wooden_hoe', 2), L('coal', 2),
      L('gold_nugget', 2),
    ] },
  ],
  dig_ocean_ruin_warm: [
    { rolls: 1, lines: [
      L('angler_pottery_sherd'), L('shelter_pottery_sherd'), L('snort_pottery_sherd'), L('sniffer_egg'), L('iron_axe'), L('emerald', 2), L('wheat', 2), L('wooden_hoe', 2), L('coal', 2),
      L('gold_nugget', 2),
    ] },
  ],
  dig_trail_ruins_common: [
    { rolls: 1, lines: [
      L('emerald', 2), L('wheat', 2), L('wooden_hoe', 2), L('clay', 2), L('brick', 2), L('yellow_dye', 2), L('blue_dye', 2), L('light_blue_dye', 2), L('white_dye', 2), L('orange_dye', 2),
      L('candle', 2), L('candle', 2), L('candle', 2), L('candle', 2), L('glass_pane'), L('glass_pane'), L('glass_pane'), L('glass_pane'), L('glass_pane'), L('glass_pane'), L('glass_pane'),
      L('spruce_hanging_sign'), L('oak_hanging_sign'), L('gold_nugget'), L('coal'), L('wheat_seeds'), L('beetroot_seeds'), L('dead_bush'), L('flower_pot'), L('string'), L('lead'),
    ] },
  ],
  dig_trail_ruins_rare: [
    { rolls: 1, lines: [
      L('burn_pottery_sherd'), L('danger_pottery_sherd'), L('friend_pottery_sherd'), L('heart_pottery_sherd'), L('heartbreak_pottery_sherd'), L('howl_pottery_sherd'), L('sheaf_pottery_sherd'),
      L('wayfinder_armor_trim_smithing_template'), L('raiser_armor_trim_smithing_template'), L('shaper_armor_trim_smithing_template'), L('host_armor_trim_smithing_template'), L('music_disc_relic'),
    ] },
  ],
  abandoned_mineshaft: [
    { rolls: 1, lines: [L('golden_apple', 20), L('enchanted_golden_apple'), L('name_tag', 30), L('book', 10, 1, { ench: 'any' }), L('iron_pickaxe', 5), none(5)] },
    { rolls: [2, 4], lines: [
      L('iron_ingot', 10, [1, 5]), L('gold_ingot', 5, [1, 3]), L('redstone', 5, [4, 9]), L('lapis_lazuli', 5, [4, 9]), L('diamond', 3, [1, 2]), L('coal', 10, [3, 8]), L('bread', 15, [1, 3]),
      L('glow_berries', 15, [3, 6]), L('melon_seeds', 10, [2, 4]), L('pumpkin_seeds', 10, [2, 4]), L('beetroot_seeds', 10, [2, 4]),
    ] },
    { rolls: 3, lines: [L('rail', 20, [4, 8]), L('powered_rail', 5, [1, 4]), L('detector_rail', 5, [1, 4]), L('activator_rail', 5, [1, 4]), L('torch', 15, [1, 16]), L('music_disc_bounce', 10)] },
  ],
  spawn_bonus_chest: [
    { rolls: 1, lines: [L('stone_axe'), L('wooden_axe', 3)] },
    { rolls: 1, lines: [L('stone_pickaxe'), L('wooden_pickaxe', 3)] },
    { rolls: 3, lines: [L('apple', 5, [1, 2]), L('bread', 3, [1, 2]), L('salmon', 3, [1, 2])] },
    { rolls: 4, lines: [L('stick', 10, [1, 12]), L('oak_planks', 10, [1, 12]), ...['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove'].map((w) => L(`${w}_log`, 3, [1, 3]))] },
  ],
  ancient_city: [
    { rolls: [5, 10], lines: [
      L('enchanted_golden_apple', 1, [1, 2]), L('music_disc_otherside'), L('compass', 2), L('sculk_catalyst', 2, [1, 2]), L('diamond_hoe', 2, 1, { left: [0.8, 1], levels: [30, 50] }), L('lead', 2),
      L('diamond_horse_armor', 2), L('leather', 2, [1, 5]), L('music_disc_13', 2), L('music_disc_cat', 2), L('diamond_leggings', 2, 1, { levels: [30, 50] }),
      L('book', 3, 1, { ench: 'swift_sneak' }), L('sculk', 3, [4, 10]), L('sculk_sensor', 3, [1, 3]), L('candle', 3, [1, 4]), L('amethyst_shard', 3, [1, 15]), L('experience_bottle', 3, [1, 3]),
      L('glow_berries', 3, [1, 15]), L('iron_leggings', 3, 1, { levels: [20, 39] }), none(3), L('echo_shard', 4, [1, 3]), L('disc_fragment_5', 4, [1, 3]),
      L('strong_regeneration_potion', 5, [1, 3]), L('book', 5, 1, { ench: 'any' }), L('book', 5, [3, 10]), L('bone', 5, [1, 15]), L('soul_torch', 5, [1, 15]), L('coal', 7, [6, 15]),
    ] },
    { rolls: 1, lines: [none(75), L('ward_armor_trim_smithing_template', 4), L('silence_armor_trim_smithing_template')] },
  ],
  ancient_city_ice_box: [
    { rolls: [4, 10], lines: [L('suspicious_stew', 1, [2, 6]), L('golden_carrot', 1, [1, 10]), L('baked_potato', 1, [1, 10]), L('packed_ice', 2, [2, 6]), L('snowball', 4, [2, 6])] },
  ],
  end_city_treasure: [
    { rolls: [2, 6], lines: [
      L('diamond', 5, [2, 7]), L('iron_ingot', 10, [4, 8]), L('gold_ingot', 15, [2, 7]), L('emerald', 2, [2, 6]), L('beetroot_seeds', 5, [1, 10]), L('saddle', 3),
      L('copper_horse_armor'), L('iron_horse_armor'), L('golden_horse_armor'), L('diamond_horse_armor'),
      L('diamond_sword', 3, 1, { levels: [20, 39] }), L('diamond_spear', 3, 1, { levels: [20, 39] }), L('diamond_boots', 3, 1, { levels: [20, 39] }), L('diamond_chestplate', 3, 1, { levels: [20, 39] }),
      L('diamond_leggings', 3, 1, { levels: [20, 39] }), L('diamond_helmet', 3, 1, { levels: [20, 39] }), L('diamond_pickaxe', 3, 1, { levels: [20, 39] }), L('diamond_shovel', 3, 1, { levels: [20, 39] }),
      L('iron_sword', 3, 1, { levels: [20, 39] }), L('iron_boots', 3, 1, { levels: [20, 39] }), L('iron_chestplate', 3, 1, { levels: [20, 39] }), L('iron_leggings', 3, 1, { levels: [20, 39] }),
      L('iron_helmet', 3, 1, { levels: [20, 39] }), L('iron_pickaxe', 3, 1, { levels: [20, 39] }), L('iron_shovel', 3, 1, { levels: [20, 39] }),
    ] },
    { rolls: 1, lines: [none(14), L('spire_armor_trim_smithing_template')] },
  ],
  abandoned_camp_barrel: [
    { rolls: [4, 8], lines: [
      L('arrow', 1, [1, 3]), L('bone', 1, [2, 4]), L('bowl', 1, [1, 2]), L('bread', 1, [1, 3]), L('coal', 1, [2, 4]), L('cobweb'), L('glass_bottle', 1, [1, 3]), L('leather', 1, [1, 3]), L('rabbit_hide', 1, [1, 4]), L('string', 1, [1, 2]),
      L('wheat', 1, [1, 4]), L('candle', 1, [1, 3]),
    ] },
    { rolls: 1, lines: [L('bundle'), L('wooden_axe'), L('fishing_rod')] },
  ],
  abandoned_camp_common_chest: [
    { rolls: [4, 6], lines: [
      L('arrow', 1, 4), L('map', 1), L('bone', 1, [2, 4]), L('cobweb'), L('compass'), L('map', 1, [1, 2]), L('gunpowder', 1, [2, 4]), L('fishing_rod'), L('flint_and_steel'), L('glass_bottle', 1, [1, 4]), L('lead', 1, [1, 3]),
      L('leather', 1, [1, 4]), L('rabbit_hide', 1, [1, 4]), L('saddle'), L('candle', 1, [1, 3]), L('bundle'),
    ] },
    { rolls: 2, lines: [L('spyglass'), L('bow'), L('bucket'), L('copper_axe'), L('copper_boots'), L('copper_chestplate'), L('copper_leggings'), L('copper_spear'), L('copper_sword'), L('shears')] },
    { rolls: 1, lines: ['bamboo', 'birch', 'cherry', 'dappled', 'flower', 'pale', 'swamp', 'windswept'].map((c) => L('filled_map', 1, 1, { map: `${c}_camp` })) },
  ],
  abandoned_camp_secret_chest: [
    { rolls: 2, lines: [L('diamond'), L('healing_potion'), L('leaping_potion'), L('night_vision_potion'), L('swiftness_potion')] },
    { rolls: [4, 6], lines: [L('map'), L('copper_ingot', 1, [1, 2]), L('gold_ingot', 1, [1, 2]), L('iron_ingot')] },
    { rolls: [0, 1], lines: [L('iron_axe'), L('iron_boots'), L('iron_leggings'), L('iron_spear')] },
    { rolls: 1, lines: ['city', 'trial', 'mineshaft', 'pyramid', 'jungle', 'warm_ruins', 'mansion'].map((m) => L('filled_map', 1, 1, { map: m })) },
  ],
  buried_treasure: [
    { rolls: 1, lines: [L('heart_of_the_sea')] },
    { rolls: [5, 8], lines: [L('iron_ingot', 20, [1, 4]), L('gold_ingot', 10, [1, 4]), L('tnt', 5, [1, 2])] },
    { rolls: [1, 3], lines: [L('emerald', 5, [4, 8]), L('diamond', 5, [1, 2]), L('prismarine_crystals', 5, [1, 5])] },
    { rolls: [0, 1], lines: [L('leather_chestplate'), L('iron_sword'), L('iron_spear')] },
    { rolls: 2, lines: [L('cooked_cod', 1, [2, 4]), L('cooked_salmon', 1, [2, 4])] },
    { rolls: [0, 2], lines: [L('water_breathing_potion')] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  desert_pyramid: [
    { rolls: [2, 4], lines: [
      L('diamond', 5, [1, 3]), L('iron_ingot', 15, [1, 5]), L('gold_ingot', 15, [2, 7]), L('emerald', 15, [1, 3]), L('bone', 25, [4, 6]), L('spider_eye', 25, [1, 3]), L('rotten_flesh', 25, [3, 7]),
      L('leather', 20, [1, 5]), L('copper_horse_armor', 15), L('iron_horse_armor', 15), L('golden_horse_armor', 10), L('diamond_horse_armor', 5), L('book', 20, 1, { ench: 'any' }),
      L('golden_apple', 20), L('enchanted_golden_apple', 2), none(15),
    ] },
    { rolls: 4, lines: [L('bone', 10, [1, 8]), L('gunpowder', 10, [1, 8]), L('rotten_flesh', 10, [1, 8]), L('string', 10, [1, 8]), L('sand', 10, [1, 8])] },
    { rolls: 1, lines: [none(6), L('dune_armor_trim_smithing_template', 1, 2)] },
  ],
  igloo_chest: [
    { rolls: [2, 8], lines: [L('apple', 15, [1, 3]), L('coal', 15, [1, 4]), L('gold_nugget', 10, [1, 3]), L('stone_axe', 2), L('rotten_flesh', 10), L('emerald'), L('wheat', 10, [2, 3])] },
    { rolls: 1, lines: [L('golden_apple')] },
    { rolls: 1, chance: 0.3, lines: [L('music_disc_flurry')] },
  ],
  jungle_temple: [
    { rolls: [2, 6], lines: [
      L('diamond', 3, [1, 3]), L('iron_ingot', 10, [1, 5]), L('gold_ingot', 15, [2, 7]), L('bamboo', 15, [1, 3]), L('emerald', 2, [1, 3]), L('bone', 20, [4, 6]), L('rotten_flesh', 16, [3, 7]),
      L('leather', 3, [1, 5]), L('copper_horse_armor'), L('iron_horse_armor'), L('golden_horse_armor'), L('diamond_horse_armor'), L('book', 1, 1, { levels: 30 }),
    ] },
    { rolls: 1, lines: [none(2), L('wild_armor_trim_smithing_template', 1, 2)] },
  ],
  jungle_temple_dispenser: [
    { rolls: [1, 2], lines: [L('arrow', 30, [2, 7])] },
  ],
  pillager_outpost: [
    { rolls: [0, 1], lines: [L('crossbow')] },
    { rolls: [2, 3], lines: [L('wheat', 7, [3, 5]), L('potato', 5, [2, 5]), L('carrot', 5, [3, 5])] },
    { rolls: [1, 3], lines: [L('dark_oak_log', 1, [2, 3])] },
    { rolls: [2, 3], lines: [L('experience_bottle', 7), L('string', 4, [1, 6]), L('arrow', 4, [2, 7]), L('tripwire_hook', 3, [1, 3]), L('iron_ingot', 3, [1, 3]), L('book', 1, 1, { ench: 'any' })] },
    { rolls: [0, 1], lines: ['ponder', 'sing', 'seek', 'feel'].map((h) => L(`${h}_goat_horn`)) },
    { rolls: 1, lines: [none(3), L('sentry_armor_trim_smithing_template', 1, 2)] },
  ],
  shipwreck_map: [
    { rolls: 1, lines: [L('filled_map', 1, 1, { map: 'on_treasure_maps' })] },
    { rolls: 3, lines: [L('compass'), L('map'), L('clock'), L('paper', 20, [1, 10]), L('feather', 10, [1, 5]), L('book', 5, [1, 5])] },
    { rolls: 1, lines: [none(5), L('coast_armor_trim_smithing_template', 1, 2)] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  shipwreck_supply: [
    { rolls: [3, 10], lines: [
      L('paper', 8, [1, 12]), L('potato', 7, [2, 6]), L('moss_block', 7, [1, 4]), L('poisonous_potato', 7, [2, 6]), L('carrot', 7, [4, 8]), L('wheat', 7, [8, 21]), L('suspicious_stew', 10),
      L('coal', 6, [2, 8]), L('rotten_flesh', 5, [5, 24]), L('pumpkin', 2, [1, 3]), L('bamboo', 2, [1, 3]), L('gunpowder', 3, [1, 5]), L('tnt', 1, [1, 2]),
      L('leather_helmet', 3, 1, { ench: 'any' }), L('leather_chestplate', 3, 1, { ench: 'any' }), L('leather_leggings', 3, 1, { ench: 'any' }), L('leather_boots', 3, 1, { ench: 'any' }),
    ] },
    { rolls: 1, lines: [none(5), L('coast_armor_trim_smithing_template', 1, 2)] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  shipwreck_treasure: [
    { rolls: [3, 6], lines: [L('iron_ingot', 90, [1, 5]), L('gold_ingot', 10, [1, 5]), L('emerald', 40, [1, 5]), L('diamond', 5), L('experience_bottle', 5)] },
    { rolls: [2, 5], lines: [L('iron_nugget', 50, [1, 10]), L('gold_nugget', 10, [1, 10]), L('lapis_lazuli', 20, [1, 10])] },
    { rolls: 1, lines: [none(5), L('coast_armor_trim_smithing_template', 1, 2)] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  simple_dungeon: [
    { rolls: [1, 3], lines: [
      L('leather', 20, [1, 5]), L('golden_apple', 15), L('enchanted_golden_apple', 2), L('music_disc_otherside', 2), L('music_disc_13', 15), L('music_disc_cat', 15), L('name_tag', 20),
      L('golden_horse_armor', 10), L('copper_horse_armor', 15), L('iron_horse_armor', 15), L('diamond_horse_armor', 5), L('book', 10, 1, { ench: 'any' }),
    ] },
    { rolls: [1, 4], lines: [
      L('iron_ingot', 10, [1, 4]), L('gold_ingot', 5, [1, 4]), L('bread', 20), L('wheat', 20, [1, 4]), L('bucket', 10), L('redstone', 15, [1, 4]), L('coal', 15, [1, 4]),
      L('melon_seeds', 10, [2, 4]), L('pumpkin_seeds', 10, [2, 4]), L('beetroot_seeds', 10, [2, 4]),
    ] },
    { rolls: 3, lines: [L('bone', 10, [1, 8]), L('gunpowder', 10, [1, 8]), L('rotten_flesh', 10, [1, 8]), L('string', 10, [1, 8])] },
  ],
  stronghold_corridor: [
    { rolls: [2, 3], lines: [
      L('ender_pearl', 10), L('diamond', 3, [1, 3]), L('iron_ingot', 10, [1, 5]), L('gold_ingot', 5, [1, 3]), L('redstone', 5, [4, 9]), L('bread', 15, [1, 3]), L('apple', 15, [1, 3]),
      L('iron_pickaxe', 5), L('iron_sword', 5), L('iron_chestplate', 5), L('iron_helmet', 5), L('iron_leggings', 5), L('iron_boots', 5), L('golden_apple'), L('leather', 1, [1, 5]),
      L('copper_horse_armor'), L('iron_horse_armor'), L('golden_horse_armor'), L('diamond_horse_armor'), L('music_disc_otherside'), L('book', 1, 1, { levels: 30 }),
    ] },
    { rolls: 1, lines: [none(9), L('eye_armor_trim_smithing_template')] },
  ],
  stronghold_crossing: [
    { rolls: [1, 4], lines: [
      L('iron_ingot', 10, [1, 5]), L('gold_ingot', 5, [1, 3]), L('redstone', 5, [4, 9]), L('coal', 10, [3, 8]), L('bread', 15, [1, 3]), L('apple', 15, [1, 3]), L('iron_pickaxe'),
      L('book', 1, 1, { levels: 30 }),
    ] },
  ],
  stronghold_library: [
    { rolls: [2, 10], lines: [L('book', 20, [1, 3]), L('paper', 20, [2, 7]), L('map'), L('compass'), L('book', 10, 1, { levels: 30 })] },
    { rolls: 1, lines: [L('eye_armor_trim_smithing_template')] },
  ],
  trial_corridor: [
    { rolls: [1, 3], lines: [
      L('iron_axe', 1, 1, { left: [0.4, 0.9], ench: 'any' }), L('honeycomb', 1, [2, 8]), L('stone_axe', 2, 1, { left: [0.15, 0.8] }), L('stone_pickaxe', 2, 1, { left: [0.15, 0.8] }),
      L('ender_pearl', 2, [1, 2]), L('bamboo_hanging_sign', 2, [1, 4]), L('bamboo_planks', 2, [3, 6]), none(2), L('torch', 2, [3, 6]), L('tuff', 3, [8, 20]),
    ] },
  ],
  trial_entrance: [
    { rolls: [2, 3], lines: [L('trial_key'), L('stick', 5, [2, 5]), L('wooden_axe', 10), L('honeycomb', 10, [2, 8]), L('arrow', 10, [5, 10])] },
  ],
  trial_intersection: [
    { rolls: [1, 3], lines: [
      L('diamond_block'), L('emerald_block', 5, [1, 3]), L('diamond_axe', 5, 1, { left: [0.1, 0.5] }), L('diamond_pickaxe', 5, 1, { left: [0.1, 0.5] }), L('diamond', 10, [1, 2]),
      L('amethyst_shard', 20, [8, 20]), none(20), L('iron_block', 20, [1, 2]),
    ] },
  ],
  trial_intersection_barrel: [
    { rolls: [1, 3], lines: [
      L('diamond_axe', 1, 1, { left: [0.4, 0.9], ench: 'any' }), L('diamond_pickaxe', 1, 1, { left: [0.15, 0.8] }), L('diamond', 1, [1, 3]), L('compass', 1, 1, { left: [0.15, 0.8] }),
      L('bucket', 1, [1, 2]), L('golden_axe', 4, 1, { left: [0.15, 0.8] }), L('golden_pickaxe', 4, 1, { left: [0.15, 0.8] }), L('bamboo_planks', 10, [5, 15]), L('baked_potato', 10, [6, 10]),
    ] },
  ],
  trial_reward: [
    { rolls: 1, lines: [T('trial_reward_rare', 8), T('trial_reward_common', 2)] },
    { rolls: [1, 3], lines: [T('trial_reward_common')] },
    { rolls: 1, chance: 0.25, lines: [T('trial_reward_unique')] },
  ],
  trial_reward_common: [
    { rolls: 1, lines: [
      L('arrow', 4, [2, 8]), L('poison_arrow', 4, [2, 8]), L('emerald', 4, [2, 4]), L('wind_charge', 3, [1, 3]), L('iron_ingot', 3, [1, 4]), L('honey_bottle', 3, [1, 2]),
      // (Twice as often as in vanilla, where it weighs 2 here and 1 in an ominous vault: the player asked for it.)
      L('ominous_bottle', 4, 1, { data: [0, 1] }), L('wind_charge', 1, [4, 12]), L('diamond', 1, [1, 2]),
    ] },
  ],
  trial_reward_ominous: [
    { rolls: 1, lines: [T('trial_reward_ominous_rare', 8), T('trial_reward_ominous_common', 2)] },
    { rolls: [1, 3], lines: [T('trial_reward_ominous_common')] },
    { rolls: 1, chance: 0.75, lines: [T('trial_reward_ominous_unique')] },
  ],
  trial_reward_ominous_common: [
    { rolls: 1, lines: [L('emerald', 5, [4, 10]), L('wind_charge', 4, [8, 12]), L('strong_slowness_arrow', 3, [4, 12]), L('diamond', 2, [2, 3]), L('ominous_bottle', 2, 1, { data: [2, 4] })] },
  ],
  trial_reward_ominous_rare: [
    { rolls: 1, lines: [
      L('emerald_block', 5), L('iron_block', 4), L('crossbow', 4, 1, { levels: [5, 20] }), L('golden_apple', 3), L('diamond_axe', 3, 1, { levels: [10, 20] }),
      L('diamond_chestplate', 3, 1, { levels: [10, 20] }), L('book', 2, 1, { ench: ['knockback', 'punch', 'smite', 'looting', 'multishot'] }), L('book', 2, 1, { ench: ['breach', 'density'] }),
      L('book', 2, 1, { ench: 'wind_burst' }), L('diamond_block'),
    ] },
  ],
  trial_reward_ominous_unique: [
    { rolls: 1, lines: [L('enchanted_golden_apple', 3), L('flow_armor_trim_smithing_template', 3), L('flow_banner_pattern', 2), L('music_disc_creator'), L('heavy_core')] },
  ],
  trial_reward_rare: [
    { rolls: 1, lines: [
      L('emerald', 3, [2, 4]), L('shield', 3, 1, { left: [0.5, 1] }), L('bow', 3, 1, { levels: [5, 15] }), L('crossbow', 2, 1, { levels: [5, 20] }), L('iron_axe', 2, 1, { levels: [0, 10] }),
      L('iron_chestplate', 2, 1, { levels: [0, 10] }), L('golden_carrot', 2, [1, 2]),
      L('book', 2, 1, { ench: ['sharpness', 'bane_of_arthropods', 'efficiency', 'fortune', 'silk_touch', 'feather_falling'] }),
      L('book', 2, 1, { ench: ['riptide', 'loyalty', 'channeling', 'impaling', 'mending'] }), L('diamond_chestplate', 1, 1, { levels: [5, 15] }), L('diamond_axe', 1, 1, { levels: [5, 15] }),
    ] },
  ],
  trial_reward_unique: [
    { rolls: 1, lines: [L('golden_apple', 4), L('bolt_armor_trim_smithing_template', 3), L('guster_banner_pattern', 2), L('music_disc_precipice', 2), L('trident', 1)] },
  ],
  trial_supply: [
    { rolls: [3, 5], lines: [
      L('arrow', 2, [4, 14]), L('poison_arrow', 1, [4, 8]), L('slowness_arrow', 1, [4, 8]), L('baked_potato', 2, [2, 4]), L('glow_berries', 2, [2, 10]), L('acacia_planks', 1, [3, 6]), L('moss_block', 1, [2, 5]),
      L('bone_meal', 1, [2, 5]), L('tuff', 1, [5, 10]), L('torch', 1, [3, 6]), L('regeneration_potion', 1, 2), L('strength_potion', 1, 2), L('stone_pickaxe', 2, 1, { left: [0.15, 0.8] }),
      L('milk_bucket'),
    ] },
  ],
  underwater_ruin_big: [
    { rolls: [2, 8], lines: [L('coal', 10, [1, 4]), L('gold_nugget', 10, [1, 3]), L('emerald'), L('stone_spear', 2), L('wheat', 10, [2, 3])] },
    { rolls: 1, lines: [L('golden_apple'), L('book', 5, 1, { ench: 'any' }), L('leather_chestplate'), L('golden_helmet'), L('fishing_rod', 5, 1, { ench: 'any' }), L('filled_map', 10, 1, { map: 'on_treasure_maps' })] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  underwater_ruin_small: [
    { rolls: [2, 8], lines: [L('coal', 10, [1, 4]), L('stone_axe', 2), L('stone_spear', 2), L('rotten_flesh', 5), L('emerald'), L('wheat', 10, [2, 3])] },
    { rolls: 1, lines: [L('leather_chestplate'), L('golden_helmet'), L('fishing_rod', 5, 1, { ench: 'any' }), L('filled_map', 5, 1, { map: 'on_treasure_maps' })] },
    { rolls: 1, lines: [none(148), L('copper_nautilus_armor', 20), L('iron_nautilus_armor', 10), L('golden_nautilus_armor', 5), L('diamond_nautilus_armor', 2)] },
  ],
  village_armorer: [
    { rolls: [1, 5], lines: [L('iron_ingot', 2, [1, 3]), L('bread', 4, [1, 4]), L('iron_helmet'), L('emerald')] },
  ],
  village_butcher: [
    { rolls: [1, 5], lines: [L('emerald'), L('porkchop', 6, [1, 3]), L('wheat', 6, [1, 3]), L('beef', 6, [1, 3]), L('mutton', 6, [1, 3]), L('coal', 3, [1, 3])] },
  ],
  village_cartographer: [
    { rolls: [1, 5], lines: [L('map', 10, [1, 3]), L('paper', 15, [1, 5]), L('compass', 5), L('bread', 15, [1, 4]), L('stick', 5, [1, 2])] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_desert_house: [
    { rolls: [3, 8], lines: [L('clay_ball'), L('green_dye'), L('cactus', 10, [1, 4]), L('wheat', 10, [1, 7]), L('bread', 10, [1, 4]), L('book'), L('dead_bush', 2, [1, 3]), L('emerald', 1, [1, 3])] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_fisher: [
    { rolls: [1, 5], lines: [L('emerald'), L('cod', 2, [1, 3]), L('salmon', 1, [1, 3]), L('water_bucket', 1, [1, 3]), L('barrel', 1, [1, 3]), L('wheat_seeds', 3, [1, 3]), L('coal', 2, [1, 3])] },
  ],
  village_fletcher: [
    { rolls: [1, 5], lines: [L('emerald'), L('arrow', 2, [1, 3]), L('feather', 6, [1, 3]), L('egg', 2, [1, 3]), L('flint', 6, [1, 3]), L('stick', 6, [1, 3])] },
  ],
  village_mason: [
    { rolls: [1, 5], lines: [L('clay_ball', 1, [1, 3]), L('flower_pot'), L('stone', 2), L('stone_bricks', 2), L('bread', 4, [1, 4]), L('yellow_dye'), L('smooth_stone'), L('emerald')] },
  ],
  village_plains_house: [
    { rolls: [3, 8], lines: [
      L('gold_nugget', 1, [1, 3]), L('dandelion', 2), L('poppy'), L('potato', 10, [1, 7]), L('bread', 10, [1, 4]), L('apple', 10, [1, 5]), L('book'), L('feather'), L('emerald', 2, [1, 4]),
      L('oak_sapling', 5, [1, 2]),
    ] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_savanna_house: [
    { rolls: [3, 8], lines: [
      L('gold_nugget', 1, [1, 3]), L('short_grass', 5), L('tall_grass', 5), L('bread', 10, [1, 4]), L('wheat_seeds', 10, [1, 5]), L('emerald', 2, [1, 4]), L('acacia_sapling', 10, [1, 2]),
      L('saddle'), L('torch', 1, [1, 2]), L('bucket'),
    ] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_shepherd: [
    { rolls: [1, 5], lines: [
      L('white_wool', 6, [1, 8]), L('black_wool', 3, [1, 3]), L('gray_wool', 2, [1, 3]), L('brown_wool', 2, [1, 3]), L('light_gray_wool', 2, [1, 3]), L('emerald'), L('shears'),
      L('wheat', 6, [1, 6]),
    ] },
  ],
  village_snowy_house: [
    { rolls: [3, 8], lines: [
      L('blue_ice'), L('snow_block', 4), L('potato', 10, [1, 7]), L('bread', 10, [1, 4]), L('beetroot_seeds', 10, [1, 5]), L('beetroot_soup'), L('furnace'), L('emerald', 1, [1, 4]),
      L('snowball', 10, [1, 7]), L('coal', 5, [1, 4]),
    ] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_taiga_house: [
    { rolls: [3, 8], lines: [
      L('iron_nugget', 1, [1, 5]), L('fern', 2), L('large_fern', 2), L('potato', 10, [1, 7]), L('sweet_berries', 5, [1, 7]), L('bread', 10, [1, 4]), L('pumpkin_seeds', 5, [1, 5]), L('pumpkin_pie'),
      L('emerald', 2, [1, 4]), L('spruce_sapling', 5, [1, 5]), L('spruce_sign'), L('spruce_log', 10, [1, 5]),
    ] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_tannery: [
    { rolls: [1, 5], lines: [L('leather', 1, [1, 3]), L('leather_chestplate', 2), L('leather_boots', 2), L('leather_helmet', 2), L('bread', 5, [1, 4]), L('leather_leggings', 2), L('saddle'), L('emerald', 1, [1, 4])] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  village_temple: [
    { rolls: [3, 8], lines: [L('redstone', 2, [1, 4]), L('bread', 7, [1, 4]), L('rotten_flesh', 7, [1, 4]), L('lapis_lazuli', 1, [1, 4]), L('gold_ingot', 1, [1, 4]), L('emerald', 1, [1, 4])] },
  ],
  village_toolsmith: [
    { rolls: [3, 8], lines: [
      L('diamond', 1, [1, 3]), L('iron_ingot', 5, [1, 5]), L('gold_ingot', 1, [1, 3]), L('bread', 15, [1, 3]), L('iron_pickaxe', 5), L('coal', 1, [1, 3]), L('stick', 20, [1, 3]),
      L('iron_shovel', 5),
    ] },
  ],
  village_weaponsmith: [
    { rolls: [3, 8], lines: [
      L('diamond', 3, [1, 3]), L('iron_ingot', 10, [1, 5]), L('gold_ingot', 5, [1, 3]), L('bread', 15, [1, 3]), L('apple', 15, [1, 3]), L('iron_pickaxe', 5), L('iron_sword', 5), L('iron_spear', 5),
      none(7), L('iron_chestplate', 5), L('iron_helmet', 5), L('iron_leggings', 5), L('iron_boots', 5), L('obsidian', 5, [3, 7]), L('oak_sapling', 5, [3, 7]), L('saddle', 3),
      L('copper_horse_armor'), L('iron_horse_armor'), L('golden_horse_armor'), L('diamond_horse_armor'),
    ] },
    { rolls: 1, lines: [L('bundle'), none(2)] },
  ],
  woodland_mansion: [
    { rolls: [1, 3], lines: [
      L('lead', 20), L('golden_apple', 15), L('enchanted_golden_apple', 2), L('music_disc_13', 15), L('music_disc_cat', 15), L('chainmail_chestplate', 10), L('diamond_hoe', 15),
      L('diamond_chestplate', 5), L('book', 10, 1, { ench: 'any' }),
    ] },
    { rolls: [1, 4], lines: [
      L('iron_ingot', 10, [1, 4]), L('gold_ingot', 5, [1, 4]), L('bread', 20), L('wheat', 20, [1, 4]), L('bucket', 10), L('redstone', 15, [1, 4]), L('coal', 15, [1, 4]),
      L('melon_seeds', 10, [2, 4]), L('pumpkin_seeds', 10, [2, 4]), L('beetroot_seeds', 10, [2, 4]), L('resin_clump', 50, [2, 4]),
    ] },
    { rolls: 3, lines: [L('bone', 10, [1, 8]), L('gunpowder', 10, [1, 8]), L('rotten_flesh', 10, [1, 8]), L('string', 10, [1, 8])] },
    { rolls: 1, lines: [none(1), L('vex_armor_trim_smithing_template')] },
  ],
  trial_dispenser_chamber: [
    { rolls: 1, lines: [
      L('water_bucket', 4), L('arrow', 4, [4, 8]), L('snowball', 6, [4, 8]), L('egg', 2, [4, 8]), L('fire_charge', 6, [4, 8]), L('splash_slowness_potion', 1, [2, 5]),
      L('splash_poison_potion', 1, [2, 5]), L('splash_weakness_potion', 1, [2, 5]), L('lingering_slowness_potion', 1, [2, 5]), L('lingering_poison_potion', 1, [2, 5]),
      L('lingering_weakness_potion', 1, [2, 5]), L('lingering_healing_potion', 1, [2, 5]),
    ] },
  ],
  trial_dispenser_corridor: [
    { rolls: 1, lines: [L('arrow', 1, [4, 8])] },
  ],
  trial_dispenser_water: [
    { rolls: 1, lines: [L('water_bucket')] },
  ],
  trial_pot_corridor: [
    { rolls: 1, lines: [
      L('emerald', 125, [1, 3]), L('arrow', 100, [2, 8]), L('iron_ingot', 100, [1, 2]), L('trial_key', 10), L('music_disc_creator_music_box', 5), L('diamond', 5, [1, 2]), L('emerald_block', 5),
      L('diamond_block'),
    ] },
  ],
  ominous_spawner_consumables: [
    { rolls: 1, lines: [L('cooked_beef', 3, [1, 2]), L('baked_potato', 3, [2, 4]), L('golden_carrot', 2, [1, 2]), L('regeneration_potion'), L('strength_potion')] },
  ],
  ominous_spawner_key: [
    { rolls: 1, lines: [L('ominous_trial_key')] },
  ],
  spawner_consumables: [
    { rolls: 1, lines: [L('cooked_chicken', 3), L('bread', 3, [1, 3]), L('baked_potato', 2, [1, 3]), L('regeneration_potion'), L('swiftness_potion')] },
  ],
  spawner_items_to_drop_when_ominous: [
    { rolls: 1, lines: [
      L('lingering_wind_charged_potion'), L('lingering_oozing_potion'), L('lingering_weaving_potion'), L('lingering_infested_potion'), L('lingering_strength_potion'),
      L('lingering_swiftness_potion'), L('lingering_slow_falling_potion'),
    ] },
    { rolls: 1, lines: [L('arrow'), L('poison_arrow'), L('strong_slowness_arrow'), L('fire_charge', 1, [1, 3]), L('wind_charge', 1, [1, 3])] },
  ],
  spawner_key: [
    { rolls: 1, lines: [L('trial_key')] },
  ],
};
