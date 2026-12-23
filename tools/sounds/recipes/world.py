"""Doors, chests, buttons, water, fire, explosions, weather, and the blocks people work at."""
import numpy as np
from dsp import SR, at, bell, fades, filt, looped, mix, noise, reverb, resample, swell, tone, db, load
from recipe import E, group, same

group('world', 'effects')

# ---- Doors ----
E('block.wooden_door.open', 4, 'mt:doors_door_open r=1 rj=.05 sh=4000,-6', 'kr:doorOpen_1 g=-8 r=1.1 rj=.08 d=.4 lp=4000', d=0.5, f=0.15)
E('block.wooden_door.close', 4, 'mt:doors_door_close r=1.1 rj=.05 d=.4', 'mw:wood_close_0[12] g=-4 d=.3', 'kr:doorClose_4 g=-6 r=1.05 d=.3', d=0.45, f=0.15)
E('block.nether_wood_door.open', 4, 'mt:doors_door_open r=.84 rj=.05 sh=3500,-8', 'kr:creak[1-3] g=-10 r=.75 lp=3500 d=.4', d=0.56, f=0.15)
E('block.nether_wood_door.close', 4, 'mt:doors_door_close r=.9 rj=.05 d=.45', 'mw:wood_slam_0[1-4] g=-3 r=.85 lp=3500 d=.3', d=0.5, f=0.15)
E('block.iron_door.open', 3, 'mt:doors_steel_door_open r=.95 rj=.06 lp=7000', 'mw:metal_open_01 g=-7 d=.5 sh=4000,-6', d=0.6, f=0.2)
E('block.iron_door.close', 3, 'mt:doors_steel_door_close r=.95 rj=.06', 'mw:metal_slam_01 g=-3 d=.5', d=0.6, f=0.2)
E('block.wooden_trapdoor.open', 4, 'mw:wood_misc_03 r=1.15 rj=.08', 'kr:creak[1-3] g=-9 r=1.2 d=.25 lp=5000', 'mt:default_dig_choppy.* g=-6 r=1.2', d=0.36)
E('block.wooden_trapdoor.close', 4, 'mw:wood_close_0[12] r=1.15 rj=.08', 'mt:default_dig_choppy.* g=-3 r=1.1', d=0.34)
E('block.nether_wood_trapdoor.open', 3, 'mw:wood_misc_03 r=.95 rj=.08', 'kr:creak[1-3] g=-8 r=.95 d=.3 lp=4000', d=0.4)
E('block.nether_wood_trapdoor.close', 3, 'mw:wood_close_0[12] r=.92 rj=.08', 'mt:default_dig_choppy.* g=-3 r=.9', d=0.38)
E('block.fence_gate.open', 3, 'mt:doors_fencegate_open r=1 rj=.07 sh=3500,-8', 'mw:wood_misc_03 g=-5 r=1.1', d=0.5, f=0.15)
E('block.fence_gate.close', 3, 'mt:doors_fencegate_close r=1 rj=.07 sh=3500,-8 d=.45', 'mw:wood_close_0[12] g=-4 r=1.2', d=0.5, f=0.15)
same('block.nether_wood_fence_gate.open', 'block.fence_gate.open', 0.84)
same('block.nether_wood_fence_gate.close', 'block.fence_gate.close', 0.84)

# ---- Containers ----
E('block.chest.open', 2, 'mt:default_chest_open r=.96 rj=.04', 'kr:creak[12] g=-9 r=.85 lp=4000 d=.5', d=0.7, f=0.2)
E('block.chest.close', 3, 'mt:default_chest_close r=1 rj=.05', 'mw:wood_close_0[12] g=-6', d=0.6, f=0.2)
E('block.ender_chest.open', 2, 'mt:default_chest_open r=.8 rj=.04', 'oc:DSGNImpt_ImpactCreepyReverb_OS_02 g=-6 r=1.5 d=.8 a=.05', lambda i: fades(tone(420, 0.8, 'tri', 1.7) * swell(0.8, 0.4) * 0.3, 0.1, 0.3), d=1.0, f=0.4)
E('block.ender_chest.close', 2, 'mt:default_chest_close r=.8 rj=.04', 'oc:DSGNImpt_ImpactCreepyReverb_OS_02 g=-6 r=1.3 d=.7 a=.05', d=0.9, f=0.4)
E('block.barrel.open', 2, 'r1:wooded_box_open r=.95 rj=.06', 'mw:wood_misc_09 g=-5 r=.95 d=.5', 'kr:creak[12] g=-10 r=1.1 d=.4 lp=4000', d=0.6, f=0.2)
E('block.barrel.close', 2, 'oc:UIClick_WoodClose_OS_01 r=.8 rj=.06 d=.4', 'mw:wood_slam_0[24] g=-3 r=.95', d=0.5, f=0.2)
E('block.shelf.place_item', 3, 'kr:bookPlace[1-3] r=1.1', 'mw:wood_hit_0[789] g=-6 r=1.3 d=.16', d=0.28)
E('block.shelf.take_item', 3, 'kr:bookPlace[1-3] r=1.3', 'kr:cloth4 g=-8 r=1.3 rj=.1 d=.2', d=0.26)
same('block.shelf.single_swap', 'block.shelf.place_item', 0.92)
E('block.composter.fill', 3, 'oc:FEETHmn_ShoeGrassWalk_OS_0* lp=5000 r=.9 d=.3 hp=200', 'mt:default_dig_choppy.* g=-6 r=1.2', d=0.34)
E('block.composter.fill_success', 3, 'oc:FEETHmn_ShoeGrassWalk_OS_0* lp=5000 d=.3 hp=200', 'og:pop-sounds/pop[1357] g=-4 r=1.1 at=.08', d=0.38)
E('block.composter.ready', 1, 'oc:FEETHmn_ShoeGrassWalk_OS_01 lp=4500', 'wt:bubble_01 g=-3 r=1.1', 'og:pop-sounds/pop1 g=-3 at=.2', d=0.6, f=0.2)
E('block.composter.empty', 2, 'oc:VEGELeaf_MovementThroughBushes_OS_01 #1-2 d=.5 r=.8 sh=3000,-10', 'mw:wood_falling_0[1-3] g=-5 r=.95', d=0.6, f=0.2)

# ---- Small mechanisms ----
E('block.wooden_button.click_on', 2, 'mw:wood_misc_02 r=.95 lp=6000 d=.1', 'ku:switch12 g=-5 r=.8', d=0.12, L=-16)
E('block.wooden_button.click_off', 2, 'mw:wood_misc_02 r=.78 lp=5000 d=.1', 'ku:switch12 g=-7 r=.65', d=0.12, L=-17)
E('block.stone_button.click_on', 2, 'ku:click4 r=.85', 'oc:MECHSwtch_SwitchSmallOn_OS_02 g=-6 d=.1 lp=7000', d=0.12, L=-16)
E('block.stone_button.click_off', 2, 'ku:click4 r=.7', 'oc:MECHSwtch_SwitchSmallOff_OS_02 g=-6 d=.1 lp=6000', d=0.12, L=-17)
same('block.nether_wood_button.click_on', 'block.wooden_button.click_on', 0.8)
same('block.nether_wood_button.click_off', 'block.wooden_button.click_off', 0.8)
same('block.nether_wood_pressure_plate.click_on', 'block.wooden_button.click_on', 0.68)
same('block.nether_wood_pressure_plate.click_off', 'block.wooden_button.click_off', 0.68)
for kind, a, b in (('wooden', 'block.wooden_button', 0.85), ('stone', 'block.stone_button', 0.85)):
    same(f'block.{kind}_pressure_plate.click_on', f'{a}.click_on', b)
    same(f'block.{kind}_pressure_plate.click_off', f'{a}.click_off', b)
E('block.metal_pressure_plate.click_on', 2, 'ku:click4 r=1.1', 'og:metal-impact-sounds/clink[12]* g=-5 r=1.4 d=.12', d=0.15, L=-16)
E('block.metal_pressure_plate.click_off', 2, 'ku:click4 r=.9', 'og:metal-impact-sounds/clink[12]* g=-7 r=1.15 d=.12', d=0.15, L=-17)
E('block.lever.click', 3, 'oc:MECHLvr_LeverPull_OS_0[456] r=1.25 d=.16', 'ku:click4 g=-3', d=0.2)

# ---- Working blocks ----
E('block.anvil.use', 3, 'oc:METLImpt_HammerAnvil_OS_01 r=1 rj=.04 sh=4000,-8', 'og:blacksmiths-hammer/blacksmithhammer g=-6 rj=.05', d=0.9, f=0.4)
E('block.anvil.land', 3, 'og:hammer-on-anvil/forger_0 r=.85 rj=.05 d=1.1 sh=3500,-9', 'oc:METLImpt_MetalHitSurface_OS_0[14] g=-3 r=.6 d=.7', 'og:moving-boulder/boulder_drop_0 g=-3', d=1.1, f=0.5)
E('block.anvil.destroy', 2, 'bf:bfh1_metal_falling_01 r=.85 rj=.05 d=1 sh=4000,-8', 'oc:METLImpt_MetalObjDrop_OS_0[34] g=-3 r=.8 d=.9', d=1.1, f=0.4)
E('block.grindstone.use', 3, 'og:stonecutter-sfx/stonecutter_0 r=1.15 rj=.08 d=.9 sh=4500,-7', 'og:scrapes/scrape-[48] g=-5 d=.8 lp=6500', d=0.95, a=0.02, f=0.3)
E('ui.stonecutter.take_result', 2, 'og:stonecutter-sfx/stonecutter_0 r=1.35 rj=.05 d=.55 sh=5000,-7', 'mt:default_dig_cracky.* g=-5 at=.35', d=0.6, f=0.15)
E('ui.loom.take_result', 2, 'mw:wood_misc_0[13] r=1.2 d=.2', 'kr:clothBelt* g=-3 d=.4 sh=3500,-9 at=.08', 'mw:wood_hit_0[78] g=-6 at=.3 d=.15', d=0.55, f=0.12)
E('ui.loom.select_pattern', 2, 'kr:cloth[34] r=1.3 d=.2', 'mw:wood_misc_02 g=-9 lp=5000', d=0.22, L=-17)
E('block.smithing_table.use', 3, 'mw:hammer_0[134] sh=3500,-8', 'oc:METLImpt_HammerAnvil_OS_01 g=-5 r=1.25 rj=.05 d=.5 sh=4000,-9', 'mw:wood_hammer_0* g=-6 at=.16', d=0.6, f=0.25)
E('block.enchantment_table.use', 3, lambda i: reverb(mix(*[at(bell(f * (1 + 0.03 * i), 1.1, 0.8, 0.4) * g, t) for f, t, g in ((740, 0, .7), (988, .09, .6), (1319, .2, .6), (1760, .33, .45))]), 1.4, 0.45), 'oc:MAGSpel_MagicSpell_OS_01 g=-7 r=1.4 d=1.3 a=.1', d=1.7, f=0.8)
E('block.brewing_stand.brew', 2, 'og:bubble-sound-effects/bubbles-loop2-amp @0-1.3 r=1.1 rj=.06', 'mt:default_item_smoke g=-9 r=1.3', 'r2:sfx100v2_glass_0[45] g=-10 r=1.2 d=.3', d=1.2, a=0.03, f=0.4)
E('block.lodestone.lock', 2, 'mt:default_dig_cracky.* r=.9', lambda i: bell(1180 + 40 * i, 0.9, 0.9, 0.3), 'oc:DOORHdwr_FrontDoorKnob_OS_01 g=-6 d=.4 lp=6000', d=0.9, f=0.4)
E('block.respawn_anchor.charge', 3, 'oc:DSGNImpt_ImpactCreepyReverb_OS_01 #1 r=1.5 rj=.05 d=1.2 lp=5000', lambda i: fades(tone(196 * (1 + .03 * i), 1.1, 'saw', 1.5) * 0.25 * swell(1.1, 0.5), .1, .3), 'mt:default_dig_cracky.* g=-6 r=.8', d=1.3, lp=4500, f=0.5)
E('block.respawn_anchor.set_spawn', 2, lambda i: reverb(mix(bell(294, 1.6, .5, .7), at(bell(440, 1.4, .5, .6), .12), at(bell(587, 1.2, .5, .5), .26)), 1.2, .4), 'oc:DSGNImpt_ImpactCreepyReverb_OS_01 #1 g=-6 r=1.3 d=1.2 lp=4000', d=1.9, f=0.8)
E('block.respawn_anchor.deplete', 2, 'oc:DSGNImpt_ImpactCreepyReverb_OS_03 #1 r=1.2 rj=.06 d=1.2 lp=4500', lambda i: fades(tone(420, 1.0, 'saw', 0.4) * 0.22 * swell(1.0, 0.15), .02, .5), d=1.3, lp=4500, f=0.5)
E('block.respawn_anchor.ambient', 3, 'og:t-rex-calls/t-rex_calls @1-9 r=1.6 d=2 lp=900 a=.4 k=0', lambda i: fades(tone(110 * (1 + .06 * i), 2.2, 'tri', 1.12) * swell(2.2, .5) * .3, .3, .6), d=2.2, a=0.3, f=0.8, L=-20)
E('block.pumpkin.carve', 2, 'oc:WEAPKnif_KnifeScrape_OS_01 r=.9 rj=.08 d=.5 sh=4000,-8', 'og:squish-sounds-effects/squish_0[25] g=-5 r=.8 at=.1', d=0.6, f=0.2)
E('block.sign.waxed_interact_fail', 2, 'mw:wood_hit_0[78] r=.85', 'kr:cloth2 g=-6 r=1.2', d=0.2)

# ---- Dyes, wax, scraping, growing ----
E('item.dye.use', 3, 'og:squish-sounds-effects/squish_0[235] r=1.25 lp=5000 d=.25', 'kr:cloth[24] g=-6 r=1.3', d=0.3)
E('item.glow_ink_sac.use', 3, 'og:squish-sounds-effects/squish_0[235] r=1.45 lp=6000 d=.22', lambda i: bell(1568 * (1 + .05 * i), .5, .5, .15), d=0.42, f=0.2)
E('item.honeycomb.wax_on', 3, 'md:mud_0[125] r=1.2 lp=4500', 'kr:cloth[24] g=-3 r=1.2', d=0.34)
E('item.axe.strip', 4, 'og:scrapes/scrape-[3-8] r=1.15 d=.34 sh=3000,-12', 'mt:default_dig_choppy.* g=-3 r=1.25', 'mw:wood_cracking_0* g=-6 at=.1 lp=5000', d=0.42, f=0.15)
E('item.hoe.till', 4, 'oc:FEETHmn_ShoeDirtWalk_OS_0* r=.95 d=.32 lp=5500', 'og:digging-underground/dig_underground_1 g=-4 @.2-1.4 r=1.2 d=.3 rj=.1 lp=4000', d=0.38, f=0.12)
E('item.bone_meal.use', 3, 'og:sow-seeds/sow_0 r=1.1 rj=.1 d=.5 sh=4000,-9', lambda i: 0.6 * mix(*[at(bell(1175 * k, .45, .5, .14) * .6, .07 * j) for j, k in enumerate((1, 1.25, 1.5))]), d=0.6, f=0.25)
E('block.beehive.shear', 2, 'vl:mcl_tools_shears_cut r=.95 rj=.05 sh=5000,-10', 'md:mud_0[27] g=-5 at=.12', d=0.6, f=0.15)
E('block.beehive.drip', 3, 'wt:bubble_0[12] r=.8 lp=1800', 'md:mud_1[0-4] g=-7 r=.8 lp=1500', d=0.4, L=-18)
E('block.beehive.enter', 2, 'cr:bug_0[34] r=.7 d=.3 lp=3500', 'mw:wood_misc_02 g=-8 at=.2', d=0.4, L=-18)
E('block.beehive.exit', 2, 'mw:wood_misc_02 g=-8', 'cr:bug_0[34] r=.75 d=.35 lp=3500 at=.05', d=0.45, L=-18)
E('block.beehive.work', 3, 'cr:bug_0[34] r=.5 d=.6 lp=2200 a=.1', 'md:mud_1[0-4] g=-9 r=.8 lp=1800', d=0.7, a=0.08, f=0.25, L=-21)
E('block.sweet_berry_bush.pick_berries', 3, 'oc:VEGELeaf_MovementThroughBushes_OS_01 #1-3 d=.24 r=1 sh=3000,-12', 'og:pop-sounds/pop[357] g=-4 r=1.1 at=.05', d=0.32)

# ---- Water and lava ----
E('item.bucket.fill', 3, 'wt:splash_1[0123] r=1 lp=6000 d=.6', 'wt:bubble_0[12] g=-3 r=1.1 at=.06', 'oc:METLImpt_BucketDrop_OS_01 g=-14 r=1.5 d=.3', d=0.7, f=0.3)
E('item.bucket.empty', 3, 'r1:splash_0[12] lp=6000 r=.95', 'wt:splash_0[2358] g=-3 lp=5500 d=.6', d=0.8, f=0.35)
E('item.bucket.fill_lava', 3, 'vl:default_place_node_lava r=1.2 rj=.08 d=.8 lp=3500', 'wt:bubble_0[12] g=-2 r=.7 lp=2500', 'mt:default_item_smoke g=-12 lp=5000', d=0.9, f=0.35)
E('item.bucket.empty_lava', 3, 'vl:default_place_node_lava r=1 rj=.08 lp=3000', 'wt:bubble_0[12] g=-3 r=.6 lp=2000', 'mt:default_item_smoke g=-10 r=.9 lp=5000', d=1.1, f=0.45)
E('item.bottle.fill', 3, 'vl:mcl_potions_bottle_fill r=1 rj=.07 sh=4000,-6', 'wt:bubble_0[12] g=-5 r=1.6', d=0.5, f=0.15)
E('item.bottle.empty', 3, 'vl:mcl_potions_bottle_pour r=1.1 rj=.07 sh=4000,-6 d=.7', d=0.7, f=0.2)
E('block.lava.pop', 4, 'og:bubble-sound-effects/bubbles-single[123] r=.7 lp=1800', 'wt:bubble_0[12] g=-3 r=.55 lp=1500', d=0.45, L=-15)
E('block.lava.ambient', 3, lambda i: resample(_file('oc:WATRBubl_WaterBubbles_LOOP_01', 2 + 8 * i, 2.2), .5), lambda i: .5 * _file('mt:env_sounds_lava.%d' % (i % 2 + 1), 0.6 + i * 1.7, 4.2), 'md:mud_1[0-9] g=-8 r=.45 lp=1200 at=.9', d=4.0, a=0.5, f=1.4, L=-18, hp=70, lp=2600)
E('block.lava.extinguish', 3, 'mt:default_item_smoke r=1 rj=.08 lp=7000', 'rp:spell_fire_06 g=-6 hp=1500 lp=7000 d=.6', d=0.7, f=0.35)
E('block.fire.extinguish', 3, 'mt:default_item_smoke r=1.15 rj=.08 lp=7500', 'og:fresh-meat/fresh_meat_006 g=-9 @.1-1.2 d=.5 hp=2000 lp=7000', d=0.6, f=0.3)
E('block.fire.ambient', 4, lambda i: _file('mt:fire_fire.%d' % (i % 3 + 1), 0.3 + 0.35 * i, 2.6), lambda i: 0.5 * filt(_file('og:fireplace-sound-loop/fire', 3 + 6 * i, 2.6), 'high', 700), d=2.5, a=0.25, f=0.8, L=-17, hp=170, lp=7500)
E('block.soul_fire.ambient', 3, lambda i: resample(_file('mt:fire_fire.%d' % (i % 3 + 1), 0.4, 2.0), .7), 'oc:VOXWhsp_WhispersCreepy_OS_01 g=-13 r=.75 @.4-5 d=2 lp=2500 a=.4', d=2.5, a=0.3, f=0.9, L=-18, hp=140, lp=5000)
E('block.campfire.crackle', 5, lambda i: _file('og:fireplace-sound-loop/fire', 2 + 5 * i, 2.2), lambda i: 0.35 * filt(_file('mt:fire_fire.%d' % (i % 3 + 1), 0.5, 2.0), 'low', 900), d=2.1, a=0.12, f=0.6, L=-18, hp=420, lp=8000)
E('block.furnace.fire_crackle', 5, lambda i: _file('og:fireplace-sound-loop/fire', 4 + 4.5 * i, 1.6), lambda i: 0.4 * _file('mt:default_furnace_active', 1 + i, 1.6), d=1.5, a=0.08, f=0.5, L=-18, hp=260, lp=7000)
same('block.blastfurnace.fire_crackle', 'block.furnace.fire_crackle', 0.85)
E('block.smoker.smoke', 3, 'mt:default_item_smoke r=.6 rj=.1 lp=3000 a=.1', lambda i: _file('og:fireplace-sound-loop/fire', 6 + 5 * i, 1.4) * .5, d=1.3, a=0.1, f=0.6, L=-19)
E('item.flintandsteel.use', 3, 'mt:fire_flint_and_steel r=1.1 rj=.07 sh=5000,-7 d=.35', 'rp:item_stone_0[234] g=-3 sh=4500,-7 d=.2', d=0.42, f=0.15)
E('item.firecharge.use', 3, 'rp:spell_fire_0[126] d=.8 lp=5500', 'og:catching-fire/flame_0 g=-2', d=0.9, f=0.4)
E('block.water.ambient', 4, lambda i: _file('mt:env_sounds_water.%d' % (i + 1), 0.8, 4.0), d=3.8, a=0.7, f=1.4, L=-20, lp=7000)
E('entity.generic.splash', 4, 'wt:splash_0[3578] d=1 lp=7500', 'og:water-splash-and-sand-footsteps/splash2_0 #1-3 g=-4 r=.9 lp=6000', 'oc:FGHTImpt_Kick_OS_0* g=-9 r=.9 lp=600 d=.3', d=1.1, f=0.45)
E('entity.generic.swim', 5, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1.5 d=.9 lp=4000', 'wt:loop_water_01 g=-8 d=.6 r=1.1 lp=4500 a=.1', d=0.9, a=0.06, f=0.4, L=-16)
same('entity.player.splash', 'entity.generic.splash')
same('entity.player.swim', 'entity.generic.swim')
E('entity.player.splash.high_speed', 3, 'wt:splash_0[15] r=.85 d=1.3 lp=7000', 'og:ocean-splash/cannon_miss_0 g=-2 rj=.08 d=1.4', d=1.5, f=0.6)
E('block.bubble_column.upwards_ambient', 3, lambda i: _file('oc:WATRBubl_WaterBubbles_LOOP_01', 1 + 7 * i, 3), d=2.8, a=0.4, f=1.0, L=-19, lp=5000)
E('block.bubble_column.whirlpool_ambient', 3, lambda i: resample(_file('oc:WATRFlow_River_LOOP_01', 2 + 9 * i, 2.4), .7), lambda i: .6 * resample(_file('oc:WATRBubl_WaterBubbles_LOOP_01', 3 + 7 * i, 2.2), .6), d=3, a=0.5, f=1.1, L=-19, lp=2200)
E('block.bubble_column.upwards_inside', 2, 'oc:WATRBubl_WaterBubbles_LOOP_01 @5-7 r=1.3 rj=.1', 'og:wind-whoosh-loop/wind_/woosh_/loop g=-6 d=1.2 lp=2000', d=1.3, a=0.15, f=0.6)
E('block.bubble_column.whirlpool_inside', 2, 'oc:WATRFlow_River_LOOP_01 @4-7 r=.6 rj=.1 lp=1800', 'oc:WATRBubl_WaterBubbles_LOOP_01 g=-5 @8-10 r=.6 lp=1600', d=1.6, a=0.2, f=0.7)
E('block.bubble_column.bubble_pop', 4, 'og:pop-sounds/pop[2-8] r=1.3 lp=4000', d=0.1, L=-19)

# ---- Explosions, weather ----
E('entity.generic.explode', 4, 'cb:explosion_crunch_00[0-3]* r=.9 lp=6000', 'cb:low_frequency_explosion_00[01]* g=-3', 'mt:tnt_explode g=-3 r=.95 rj=.08', 'og:cave-in/cave_in_-_starninjas_0 g=-12 @.3-3 r=1.2 lp=4000 at=.12 d=1.4 a=.05', d=2.0, f=1.0, L=-11)
E('entity.lightning_bolt.thunder', 3, lambda i: _thunder(i), d=6.5, f=3.0, L=-12, grp='weather', cat='weather')
E('entity.lightning_bolt.impact', 2, 'cb:explosion_crunch_00[04]* r=1.2 lp=7000', 'og:electricity-game-sound-pack/groundhit g=-3 lp=8000', 'cb:low_frequency_explosion_001* g=-2 r=1.2', d=1.3, f=0.7, L=-12, grp='weather', cat='weather')


def _file(ref, start, seconds):
    """A piece of a long recording, brought to an even loudness."""
    import os, dsp, recipe
    pack = recipe.files(ref.replace('_/', ' '))[0]
    recipe.USED.add(pack)
    x = load(os.path.join(recipe.ROOT, pack))
    a = int(start * SR) % max(1, len(x) - int(seconds * SR))
    x = x[a:a + int(seconds * SR)]
    return x * db(-14 - dsp.loudness(x, 400))


def _thunder(i):
    """The crack is near and bright, the roll long and dark, and no two alike."""
    crack = _file('cb:explosion_crunch_00%d*' % i, 0, 1.2)
    roll = _file('og:rain-long-thunder/rain-thunder', [2, 14, 27][i], 6.4)
    roll = filt(roll, 'low', 900, 3)
    low = resample(_file('r2:sfx100v2_thunder_01', 0, 5.0), [0.8, 0.92, 0.7][i])
    rumble = filt(_file('og:rumble-fx/rumble', 2 + 5 * i, 6.4), 'low', 200)
    n = len(rumble)
    return mix(crack * 0.5, at(fades(low, .05, 1), .1) * 1.0, roll * np.exp(-np.arange(len(roll)) / SR / 2.6) * 1.1, rumble * np.exp(-np.arange(n) / SR / 2.4) * .8)
