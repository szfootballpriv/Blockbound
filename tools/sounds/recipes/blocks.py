"""What blocks are made of: breaking, placing, walking. Mining and landing use the steps, slowed, as in Java."""
from recipe import E, group, same

group('blocks', 'effects')

SHAPE = dict(f=0.09, L=-15)


def mat(name, brk, step, place=None, n=4, steps=5, d=0.34, sd=0.22, **k):
    """A material: `brk` and `step` are lists of layers. Placing sounds like breaking, a touch shorter, unless told."""
    b = f'block.{name}'
    low = k.pop('low', 1)
    step_level = k.pop('SL', -15)
    k = {**SHAPE, 'hp': 70 * low, 'lp': 8500, **k}
    E(f'{b}.break', n, *brk, d=d, **k)
    # Boots on a studio floor boom; without their lowest octave they are steps.
    E(f'{b}.step', steps, *step, d=sd, f=0.07, L=step_level, hp=125 * low, lp=8000)
    if place:
        E(f'{b}.place', n, *place, d=min(d, 0.3), **k)
    else:
        same(f'{b}.place', f'{b}.break')
    same(f'{b}.hit', f'{b}.step')
    same(f'{b}.fall', f'{b}.step')


# ---- Earth and stone ----
STONE = ['mt:default_dig_cracky.* sh=4500,-5 k=0', 'bf:bfh1_rock_falling_0[1-4] g=-7 lp=6500 d=.26 at=.012']
STONE_STEP = ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1.12 d=.16 hp=130', 'r2:sfx100v2_footstep_0* g=-4 r=1.1 rj=.12 hp=900 lp=7000 d=.12', 'rp:stones_0* #* g=-8 hp=1200 lp=6500 d=.09']
mat('stone', STONE, STONE_STEP, d=0.3)
mat('gravel', ['mt:default_gravel_dug.* sh=3500,-12 r=.8', 'mt:default_gravel_dig.* g=-1 sh=3500,-9 r=.92'],
    ['oc:FEETHmn_ShoeDirtRun_OS_0* d=.24', 'mt:default_gravel_dig.* g=-8 lp=6000 r=1.15 rj=.1 d=.14'], sd=0.26)
mat('grass', ['oc:FEETHmn_ShoeGrassRun_OS_0* r=.92 lp=7500', 'og:rpg-sound-effect-pack/grass_1 g=-6 r=.95 rj=.15 lp=7000', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=-7 r=.9 k=2'],
    ['oc:FEETHmn_ShoeGrassRun_OS_0* lp=7000 d=.26', 'oc:FEETHmn_ShoeGrassWalk_OS_0* g=-6 lp=6000 d=.24 k=1'], steps=6, sd=0.28, d=0.36)
mat('sand', ['og:water-splash-and-sand-footsteps/sand_footsteps_0 #2-7 lp=6500 r=.95', 'mt:default_sand_footstep.* g=-3 r=.9'],
    ['mt:default_sand_footstep.* lp=6000', 'og:water-splash-and-sand-footsteps/sand_footsteps_0 #3-8 g=-8 lp=5000 r=1.2 d=.2'], sd=0.26, d=0.36)
mat('snow', ['oc:FEETHmn_ShoeSnowRun_OS_0* r=.9 lp=7500', 'oc:FEETHmn_ShoeSnowWalk_OS_0* g=-5 d=.32 lp=6500', 'mt:default_snow_footstep.* g=-6'],
    ['oc:FEETHmn_ShoeSnowRun_OS_0* lp=6500', 'mt:default_snow_footstep.* g=-3 r=1.1'], sd=0.27, d=0.4)
mat('wool', ['kr:cloth[1-4] r=.95 lp=3500 d=.26', 'oc:CLOTHMvmt_ClothingMovement_OS_0* g=-7 d=.24 lp=5000', 'og:dog-o-sfx/thump g=-6 r=1.3 rj=.1'],
    ['kr:cloth[1-4] r=1.15 lp=3000 d=.2', 'og:dog-o-sfx/thump g=-8 r=1.6 rj=.12 d=.12'], d=0.3)

# Deeper stone: heavier and duller than stone. Tuff is soft and grainy, calcite rings a little.
mat('deepslate', ['mt:default_dig_cracky.* r=.74 sh=3000,-7 k=0', 'og:breaking-rock/* g=-7 r=.95 lp=4500 d=.3', 'bf:bfh1_rock_falling_0[1-4] g=-9 r=.8 lp=4500 d=.28 at=.012'],
    ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=.88 d=.2 hp=100 lp=5000', 'rp:stones_0* #* g=-9 r=.85 hp=900 lp=4500 d=.1'], d=0.36, sd=0.22)
mat('deepslate_bricks', ['mt:default_dig_cracky.* r=.84 sh=3500,-6 k=0', 'og:10-impactshield-blocks/impact.[268] g=-9 r=1.1 lp=4000 d=.2', 'bf:bfh1_rock_falling_0[1-4] g=-9 r=1 lp=5500 d=.26 at=.012'],
    ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=.98 d=.17 hp=110 lp=6000', 'rp:stones_0* #* g=-12 hp=900 lp=5000 d=.08'], d=0.32, sd=0.2)
mat('tuff', ['mt:default_dig_cracky.* r=.95 sh=3000,-10 k=0', 'mt:default_gravel_dig.* g=-6 sh=3500,-10 r=1.05'],
    ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1 d=.17 hp=120 lp=5000', 'mt:default_gravel_dig.* g=-12 lp=5000 r=1.3 d=.12'], d=0.32, sd=0.2)
mat('calcite', ['bf:bfh1_rock_falling_0[1-4] g=-8 r=1.35 lp=7000 d=.24 at=.012', 'mt:default_dig_cracky.* r=1.25 sh=5000,-6 k=0', 'r2:sfx100v2_glass_0[1246] g=-13 r=.8 lp=5000 d=.2'],
    ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1.3 d=.14 hp=140', 'r2:sfx100v2_glass_0[1246] g=-16 r=.85 lp=4500 d=.1'], d=0.28, sd=0.17)

# ---- Wood ----
mat('wood', ['mt:default_dig_choppy.* r=1.05', 'mw:wood_hit_0[1346] g=-6 lp=5500 d=.2', 'mw:wood_cracking_0* g=-13 lp=6000 at=.02'],
    ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.25 hp=110', 'r2:sfx100v2_footstep_wood_0* g=-5 r=1.2 d=.16', 'mw:wood_hit_0[1346] g=-9 r=1.2 hp=900 lp=6000 d=.07'], steps=6, d=0.3)
mat('ladder', ['mw:wood_misc_0[1358] d=.22 lp=6000', 'mt:default_dig_choppy.* g=-5 r=1.35'],
    ['mw:wood_misc_0[1358] r=1.1 d=.15 lp=5000', 'oc:FEETHmn_ShoeWoodRun_OS_0* g=-3 r=1.4'], n=3, d=0.26)
mat('bamboo', ['r1:wooden_0* r=1.35 d=.22', 'mw:wood_cracking_0* g=-6 r=1.1', 'mt:default_dig_choppy.* g=-7 r=1.7'],
    ['r1:wooden_0* r=1.7 rj=.1 d=.14', 'oc:FEETHmn_ShoeWoodRun_OS_0* g=-4 r=1.8'], d=0.26, sd=0.18)
E('block.bamboo_sapling.break', 3, 'oc:FEETHmn_ShoeGrassRun_OS_0* r=1.3 d=.16 sh=3500,-8', 'mw:wood_cracking_0* g=-5 r=1.1 sh=3500,-9', d=0.22, L=-16)
same('block.bamboo_sapling.place', 'block.bamboo_sapling.break', 0.9)
same('block.bamboo_sapling.hit', 'block.bamboo_sapling.break', 1.3)
mat('shelf', ['mw:wood_falling_0[2-4] d=.26 lp=5000', 'mt:default_dig_choppy.* g=-3 r=.95'], ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.15', 'mw:wood_misc_0[1358] g=-10 d=.12 lp=4500'], n=3)
mat('hanging_sign', ['mt:default_dig_choppy.* r=1.15', 'rp:chain_0* g=-7 d=.3 sh=5000,-7 at=.015'], ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.3', 'rp:chain_0* g=-12 r=1.1 d=.14 sh=5000,-7'], n=3, d=0.36)

# ---- Plants ----
RUSTLE = 'oc:VEGELeaf_MovementThroughBushes_OS_01 #* d=.3 r=.9 sh=3000,-12'
mat('crop', ['oc:FEETHmn_ShoeGrassRun_OS_0* r=1.25 d=.17 sh=3500,-9', 'og:rpg-sound-effect-pack/grass_1 g=-5 r=1.2 rj=.15 sh=3500,-7'], ['oc:FEETHmn_ShoeGrassRun_OS_0* r=1.4 d=.13 lp=8000'], d=0.24, sd=0.16, SL=-17)
mat('hard_crop', ['oc:FEETHmn_ShoeGrassRun_OS_0* r=1.05 d=.2 sh=3500,-8', 'mw:wood_cracking_0* g=-4 r=.8 sh=3500,-9'], ['oc:FEETHmn_ShoeGrassWalk_OS_0* r=1.3 d=.16 lp=7000', 'mw:wood_cracking_0* g=-12 r=1.2 lp=5000'], d=0.28)
mat('sweet_berry_bush', [RUSTLE, 'mw:wood_cracking_0* g=-8 r=1 sh=3500,-8'], [RUSTLE + ' r=1.2'], n=3, steps=3, d=0.32)
mat('vine', ['oc:VEGELeaf_MovementThroughBushes_OS_01 #* d=.24 r=.8 lp=4500', 'oc:FEETHmn_ShoeGrassWalk_OS_0* g=-5 r=.9 lp=4000'], ['oc:VEGELeaf_MovementThroughBushes_OS_01 #* d=.2 r=.95 lp=4500 k=2'], d=0.3)
mat('wet_grass', ['oc:FEETHmn_ShoeGrassWalk_OS_0* lp=3500 r=.85', 'wt:slime_0[4-6] g=-6 lp=3000 r=1.1', 'wt:bubble_0* g=-10 r=1.5'], ['r2:sfx100v2_footstep_wet_0* lp=4500 d=.2', 'oc:FEETHmn_ShoeGrassWalk_OS_0* g=-6 lp=3000'], d=0.34)
mat('roots', ['oc:FEETHmn_ShoeGrassWalk_OS_0* r=.75 lp=4200 d=.26', 'og:tree-creaking/tree_creak_0 #* g=-12 r=1.6 d=.18'], ['oc:FEETHmn_ShoeGrassRun_OS_0* r=.85 lp=3800 d=.2'], d=0.3)
mat('nether_sprouts', ['oc:FEETHmn_ShoeGrassRun_OS_0* r=1.55 lp=6000 d=.14', 'md:mud_0[68] g=-8 r=1.6'], ['oc:FEETHmn_ShoeGrassRun_OS_0* r=1.6 lp=5500 d=.12'], d=0.2, sd=0.14, SL=-17)
mat('fungus', ['md:mud_1[0-5] r=1.25 lp=5000', 'og:squish-sounds-effects/squish_0[2-5] g=-7 r=1.3 d=.16'], ['md:mud_1[0-5] r=1.4 lp=4000 d=.14'], d=0.24, sd=0.16)
mat('weeping_vines', ['oc:VEGELeaf_MovementThroughBushes_OS_01 #* d=.22 r=.7 lp=3500', 'md:mud_0[1-8] g=-6 r=1.2 lp=4000 d=.2'], ['oc:VEGELeaf_MovementThroughBushes_OS_01 #* d=.2 r=.85 lp=3500'], d=0.3)
mat('cobweb', ['kr:cloth[1-4] r=1.4 hp=500 d=.2', 'og:various-paper-sound-effects/paper_ripped_-_1 g=-8 r=.8 rj=.15 lp=5000 d=.22'], ['kr:cloth[1-4] r=1.6 hp=500 d=.16'], n=3, steps=4, d=0.26, SL=-18)
E('block.lily_pad.place', 3, 'r2:sfx100v2_footstep_wet_0* r=1.1 lp=5000', 'wt:splash_0[69] g=-7 r=1.2 lp=5000', d=0.3)
E('block.nether_wart.break', 4, 'md:mud_0[1-8] r=1.35 lp=6000 d=.18', 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-7 r=1.2 d=.14 lp=5000', d=0.24)
E('item.nether_wart.plant', 3, 'md:mud_1[0-5] r=1.1 lp=4500 d=.18', 'mt:default_sand_footstep.* g=-5 d=.2', d=0.26)
E('item.crop.plant', 4, 'oc:FEETHmn_ShoeDirtRun_OS_0* r=1.1 d=.2 lp=5000', 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-6 r=1.3 d=.14', d=0.26)
mat('frogspawn', ['wt:slime_0[1-7] r=1.3 d=.2', 'og:pop-sounds/pop[1-7] g=-8 r=1.2'], ['wt:slime_0[1-7] r=1.45 d=.14 lp=6000'], d=0.24, sd=0.16)

# ---- Glass, ice, light ----
E('block.glass.break', 4, 'mt:default_break_glass.* sh=4500,-12 d=.6 r=.95', 'bf:bfh1_glass_breaking_0* g=-3 sh=4500,-10 r=.95 d=.5', 'mt:default_dig_cracky.* g=-9 r=1.3 d=.1', d=0.62, f=0.25, L=-14)
E('block.glass.place', 4, 'r2:sfx100v2_glass_0[1246] lp=6000 d=.16', 'mt:default_dig_cracky.* g=-2 r=1.35 lp=6500 d=.16', d=0.2, L=-16)
E('block.glass.step', 5, 'oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1.35 d=.14', 'r2:sfx100v2_glass_0[1246] g=-10 r=1.15 lp=6500 d=.1', d=0.17, L=-15)
same('block.glass.hit', 'block.glass.step')
same('block.glass.fall', 'block.glass.step')
mat('ice', ['mt:default_ice_dug d=.45 rj=.15', 'mt:default_ice_dig.* g=-3', 'mt:default_break_glass.* g=-9 r=.8 sh=6000,-8 d=.35'], ['mt:default_ice_footstep.* lp=8000', 'oc:FEETHmn_ShoeConcreteWalk_OS_0* g=-7 r=1.3 d=.12'], d=0.45, f=0.15)
mat('shroomlight', ['md:mud_1[0-5] r=1.1 lp=4500', 'r2:sfx100v2_glass_0[1246] g=-13 r=.8 lp=5000 d=.2', 'kr:cloth[1-4] g=-4 r=1.2 d=.18'], ['md:mud_1[0-5] r=1.25 lp=3800 d=.16', 'kr:cloth[1-4] g=-3 r=1.4 d=.14'], d=0.28)

# ---- Metal ----
mat('metal', ['mt:default_dig_metal r=1 rj=.1 sh=3500,-9', 'mw:metal_hit_0[1356] g=-5 d=.2 sh=3500,-9', 'mt:default_dig_cracky.* g=-5 r=1.4 lp=6000'],
    ['oc:FEETHmn_ShoeMetalRun_OS_0* r=1.35 d=.18', 'mw:metal_hit_0[1356] g=-13 r=1.1 lp=5000 d=.08'], d=0.28)
mat('iron', ['oc:METLImpt_MetalHitSurface_OS_0[1-5] d=.3 lp=6000 e=.12', 'mt:default_dug_metal.* g=-3 d=.28 lp=6000'],
    ['oc:FEETHmn_ShoeMetalRun_OS_0* r=1.15 d=.2', 'mw:metal_hit_0[1356] g=-11 r=.85 lp=4500 d=.09'], d=0.32)
mat('anvil', ['oc:METLImpt_MetalHitSurface_OS_0[1-5] r=.8 d=.45 e=.2', 'og:metal-impact-sounds/thud[23] g=-2'], ['oc:FEETHmn_ShoeMetalWalk_OS_0* r=1.05 d=.24', 'mw:metal_hit_0[1356] g=-9 r=.75 lp=4000 d=.12'], n=3, d=0.5)
mat('spawner', ['mw:metal_sheet_0[1-5] d=.28 sh=5000,-6', 'mt:default_dig_cracky.* g=-4 r=.95', 'rp:chain_0* g=-12 d=.25 sh=5000,-8'], ['oc:FEETHmn_ShoeMetalRun_OS_0* r=1.25 d=.2', 'mw:metal_sheet_0[1-5] g=-14 r=1.2 d=.1'], d=0.36)
mat('lantern', ['kr:metalLatch rj=.12 sh=3500,-10', 'mw:metal_hit_02 g=-9 r=.9 rj=.15 d=.14 sh=3500,-10', 'og:metal-impact-sounds/clink[1-3]* g=-1 d=.2'], ['og:metal-impact-sounds/clink[1-3]* r=1.2 rj=.12 d=.14 lp=7000', 'oc:FEETHmn_ShoeMetalRun_OS_0* g=-4 r=1.6 d=.12'], d=0.26, sd=0.17)
mat('chain', ['rp:chain_0* d=.34 sh=3000,-14 r=.9', 'mw:keys_0[1-7] g=-9 d=.25 sh=3000,-12', 'og:metal-impact-sounds/clink[1-3]* g=-5 d=.2'], ['rp:chain_0* r=1.1 d=.17 sh=3000,-13', 'oc:FEETHmn_ShoeMetalRun_OS_0* g=-4 r=1.5 d=.12'], d=0.36)

# ---- The Nether ----
mat('netherrack', ['bf:bfh1_rock_falling_0[1-4] r=.85 lp=4200 d=.26', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-5 lp=3500 d=.24 r=1.3', 'md:mud_1[0-5] g=-10 lp=3000'],
    ['oc:FEETHmn_ShoeDirtRun_OS_0* r=.85 lp=3800 d=.2', 'mt:default_sand_footstep.* g=-6 r=.8 d=.2', 'oc:FEETHmn_ShoeConcreteWalk_OS_0* g=-5 r=1.1 d=.12'], steps=6, d=0.32)
mat('nylium', ['bf:bfh1_rock_falling_0[1-4] r=.9 lp=3800 d=.24', 'md:mud_0[1-8] g=-4 r=1.05 lp=4500 d=.24', 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-8 r=.85 lp=4500 d=.24'],
    ['oc:FEETHmn_ShoeGrassRun_OS_0* r=.8 lp=4000 d=.22', 'md:mud_1[0-5] g=-7 r=1.2 lp=3500 d=.16'], steps=6, d=0.32, sd=0.24)
mat('nether_ore', ['bf:bfh1_rock_falling_0[1-4] r=.95 lp=5000 d=.26', 'mt:default_dig_cracky.* g=-3 r=.85', 'r2:sfx100v2_glass_0[1246] g=-13 r=1.3 d=.1'], ['oc:FEETHmn_ShoeDirtRun_OS_0* r=.95 lp=4500 d=.2', 'oc:FEETHmn_ShoeConcreteWalk_OS_0* g=-3 r=1.15 d=.14'], d=0.32)
mat('nether_gold_ore', ['bf:bfh1_rock_falling_0[1-4] r=.95 lp=5000 d=.26', 'rp:item_coins_0* g=-9 r=.8 d=.16 lp=6000', 'mt:default_dig_cracky.* g=-4 r=.85'], ['oc:FEETHmn_ShoeDirtRun_OS_0* r=.95 lp=4500 d=.2', 'mw:metal_hit_0[1356] g=-15 r=1.3 lp=5000 d=.07', 'oc:FEETHmn_ShoeConcreteWalk_OS_0* g=-4 r=1.1 d=.14'], d=0.32)
mat('nether_bricks', ['oc:CERMImpt_CeramicSmallImpact_OS_01 #* r=.75 rj=.12 d=.2 lp=5500', 'mt:default_dig_cracky.* g=-1 r=.95', 'og:breaking-rock/rock_break_0 g=-4 r=1.1 rj=.12 d=.24'],
    ['oc:FEETHmn_ShoeConcreteRun_OS_0* r=1.15 d=.15', 'oc:CERMImpt_CeramicSmallImpact_OS_01 #* g=-15 r=.9 rj=.15 d=.08 lp=5000'], d=0.32)
mat('soul_sand', ['og:water-splash-and-sand-footsteps/sand_footsteps_0 #2-7 lp=2800 r=.7 d=.34', 'md:mud_0[1-8] g=-4 r=.8 lp=2500 d=.3', 'oc:VOXWhsp_WhispersCreepy_OS_01 g=-15 @.4-5 r=.8 d=.3 a=.04'],
    ['mt:default_sand_footstep.* r=.7 lp=2800', 'md:mud_1[0-5] g=-4 r=.85 lp=2400 d=.2'], d=0.4, sd=0.28)
mat('soul_soil', ['oc:FEETHmn_ShoeDirtRun_OS_0* r=.7 lp=2600 d=.32', 'mt:default_sand_footstep.* g=-3 r=.65 lp=2400'], ['oc:FEETHmn_ShoeDirtRun_OS_0* r=.75 lp=2400 d=.24', 'og:dog-o-sfx/thump g=-9 r=1.2 rj=.1 d=.12'], d=0.36, sd=0.26)
mat('basalt', ['mt:default_dig_cracky.* r=.75', 'og:moving-boulder/boulder_drop_0 g=-3 r=1.5 rj=.12 d=.26', 'bf:bfh1_rock_falling_0[1-4] g=-8 r=1.1 lp=5000 d=.22'], ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=.95 d=.18', 'rp:stones_0* #* g=-11 r=.8 lp=4500 d=.1'], steps=6, d=0.34)
mat('bone_block', ['og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] r=1.45 d=.24', 'og:bones-rattle/[0-9] g=-4 d=.14', 'mt:default_dig_choppy.* g=-6 r=1.6'], ['og:bones-rattle/[0-9] r=.85 d=.14', 'oc:FEETHmn_ShoeConcreteWalk_OS_0* g=-2 r=1.4 d=.12'], d=0.28)
mat('wart_block', ['og:squish-sounds-effects/squish_0[2-5] r=.8 lp=3500 d=.26', 'kr:cloth[1-4] g=-3 r=.9 d=.24 lp=3000'], ['md:mud_1[0-5] r=.95 lp=3000 d=.18', 'kr:cloth[1-4] g=-2 r=1.1 d=.16 lp=2800'], d=0.32)
mat('stem', ['mt:default_dig_choppy.* r=.85', 'md:mud_0[1-8] g=-6 r=1.1 lp=3500 d=.2', 'mw:wood_hit_0[1346] g=-9 r=.85 lp=4000 d=.2'], ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.05', 'md:mud_1[0-5] g=-9 r=1.3 lp=3500 d=.12'], d=0.32)
mat('nether_wood', ['mt:default_dig_choppy.* r=.92', 'r1:wooden_0* g=-6 r=.9 d=.24', 'mw:wood_hit_0[1346] g=-8 r=.9 lp=4500 d=.2'], ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.12', 'r1:wooden_0* g=-10 r=1.05 d=.14 lp=3500'], d=0.32)
mat('nether_wood_hanging_sign', ['mt:default_dig_choppy.* r=.95', 'rp:chain_0* g=-7 r=.85 d=.32 sh=5000,-8 at=.015'], ['oc:FEETHmn_ShoeWoodWalk_OS_0* r=1.1', 'rp:chain_0* g=-12 r=.95 d=.15 sh=5000,-8'], n=3, d=0.38)
mat('ancient_debris', ['og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] r=.95 d=.3 lp=4000', 'oc:METLImpt_MetalHitSurface_OS_0[1-5] g=-7 r=.8 d=.22 lp=3500 e=.08', 'mt:default_dig_cracky.* g=-3 r=.75'], ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=.95 d=.18', 'mw:metal_hit_0[1356] g=-13 r=.65 lp=3500 d=.12'], d=0.38)
mat('netherite_block', ['oc:METLImpt_MetalHitSurface_OS_0[1-5] r=.62 d=.42 lp=4500 e=.16', 'og:metal-impact-sounds/thud[23] g=-1 r=.8', 'mt:default_dug_metal.* g=-7 r=.75 d=.3'], ['oc:FEETHmn_ShoeMetalWalk_OS_0* r=.95 d=.22', 'mw:metal_hit_0[1356] g=-9 r=.6 lp=3500 d=.14'], d=0.46)
mat('lodestone', ['mt:default_dig_cracky.* r=.8', 'og:metal-impact-sounds/bing1 g=-9 r=.7 rj=.08 d=.4 lp=5000 e=.09', 'og:moving-boulder/boulder_drop_0 g=-4 r=1.4 d=.24'], ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1 d=.18', 'mw:metal_hit_0[1356] g=-12 r=.8 lp=4500 d=.12'], n=3, d=0.42)
mat('gilded_blackstone', ['mt:default_dig_cracky.* r=.85', 'rp:item_coins_0* g=-7 r=.7 d=.2 lp=6500', 'bf:bfh1_rock_falling_0[1-4] g=-7 d=.24 lp=5500'], ['oc:FEETHmn_ShoeConcreteWalk_OS_0* r=1.05 d=.17', 'rp:item_coins_0* g=-15 r=.9 d=.08 lp=6500'], d=0.36)

# ---- The rest ----
mat('coral_block', ['md:mud_0[1-8] r=.95 lp=4500 d=.26', 'kr:cloth[1-4] g=-6 r=1.2 d=.2'], ['md:mud_1[0-5] r=1.1 lp=4000 d=.17'], d=0.3)  # honeycomb, as in Java
mat('dried_ghast', ['og:various-paper-sound-effects/paper_crushed_-_[12] #* r=.8 lp=4500 d=.3 rj=.12', 'og:bones-rattle/[0-9] g=-8 r=.7'], ['og:various-paper-sound-effects/paper_sound_-_[1-3] r=.9 lp=4000 d=.2 rj=.12'], n=3, steps=4, d=0.34)
E('block.scaffolding.step', 5, 'r1:wooden_0* r=1.5 rj=.12 d=.12', 'oc:FEETHmn_ShoeWoodRun_OS_0* g=-2 r=1.6', d=0.16)
E('block.powder_snow.step', 5, 'oc:FEETHmn_ShoeSnowWalk_OS_0* lp=4000 r=.9 d=.28', d=0.3, L=-17)
