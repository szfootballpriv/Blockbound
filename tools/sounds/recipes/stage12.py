"""Stage 12: the creatures of the new biomes, and what caves and pale gardens have to say."""
from dsp import at, bell
from recipe import E, group, same
from monsters import RATTLE, V, Z, bones, shuffle

group('stage12', 'hostile')

# The parched: bones that a desert has dried, and sand in them.
V('parched', 'ambient', 4, lambda i: bones(i, 6, .6, 21, 1.18), 'mt:default_sand_footstep.* g=-5 r=.7 lp=5000', 'cr:breath g=-9 r=.8 hp=700', d=1.0, f=0.3)
V('parched', 'hurt', 3, lambda i: bones(i, 4, .14, 22, 1.15), 'mt:default_sand_footstep.* g=-5 r=1.1', d=0.42)
V('parched', 'death', 2, lambda i: bones(i, 12, .8, 23, 1.1), 'mt:default_sand_footstep.* g=-3 r=.55', d=1.2, f=0.4)
V('parched', 'step', 4, RATTLE + ' r=1.1 rj=.08', 'mt:default_sand_footstep.* g=-3 r=1 d=.15 lp=5000', d=0.17, f=0.06, L=-17)
# Frostbite: a zombie with ice in its throat.
V('frostbite', 'ambient', 4, 'og:zombie-moans/darsycho__zombie-moans_0 #1-7 r=1.05 rj=.04 hp=200', 'cb:Ice_/Spell_/Impact_/4* g=-11 r=1.3 lp=6000 d=.6', 'cr:breath g=-6 r=.7 hp=500', d=1.4, f=0.35, lp=6500)
V('frostbite', 'hurt', 3, Z + 'zombieYell[2378] r=1.02 rj=.04 hp=200', 'cb:Ice_/Spell_/Impact_/4* g=-8 r=1.5 d=.3', d=0.5)
V('frostbite', 'death', 2, Z + 'zombieDeath[134] r=.95 rj=.03 hp=160', 'cb:Ice_/Spell_/Impact_/4* g=-5 r=1', d=1.3, f=0.45)
V('frostbite', 'step', 4, 'oc:FEETHmn_ShoeSnowRun_OS_0* r=.85 d=.2 lp=4500', 'og:dog-o-sfx/thump g=-4 r=1 rj=.1', d=0.22, f=0.08, L=-16)
same('entity.zombie.converted_to_frostbite', 'entity.skeleton.converted_to_stray', 0.85)

# The creaking: old wood that bends, twists and gives.
WOOD, BREAK = 'mw:wood_slam_0[1-4]', 'mw:wood_breaking_0[12]'
CREAK = 'mt:doors_door_open'
V('creaking', 'ambient', 4, CREAK + ' r=.42 rj=.08', BREAK + ' g=-12 r=.6 lp=3000 d=.8', d=1.5, f=0.4, rv=(.8, .25), L=-17)
V('creaking', 'activate', 1, CREAK + ' r=.34', BREAK + ' g=-4 r=.7 at=.25 d=.8', d=1.6, f=0.4, rv=(1., .3))
V('creaking', 'deactivate', 1, CREAK + ' r=.55 lp=3500', 'mt:doors_door_close g=-3 r=.5 at=.4', d=1.4, f=0.4, rv=(1., .3))
V('creaking', 'freeze', 2, WOOD + ' r=.7 d=.25', CREAK + ' g=-5 r=.9 d=.35', d=0.5, f=0.15)
V('creaking', 'unfreeze', 2, CREAK + ' r=.75 rj=.06 d=.5', BREAK + ' g=-9 r=1 d=.3', d=0.6, f=0.2)
V('creaking', 'attack', 3, 'oc:SWSH_Swoosh_OS_0[25] r=.8 d=.4 lp=4500', WOOD + ' g=-2 r=.8 at=.1 d=.3', d=0.5)
V('creaking', 'sway', 3, CREAK + ' r=.6 rj=.08 d=.7', WOOD + ' g=-6 r=1.1 d=.2', d=0.7, f=0.25)
same('entity.creaking.hurt', 'entity.creaking.sway', 1.15)
V('creaking', 'twitch', 1, BREAK + ' r=.75 d=1.4', CREAK + ' g=-3 r=.5', CREAK + ' g=-4 r=.8 at=.7', d=2.0, f=0.4, rv=(.8, .25))
V('creaking', 'death', 1, 'mw:wood_falling_0[2-4] r=.8', BREAK + ' g=-2 r=.8', d=1.6, f=0.4, rv=(.8, .25))
V('creaking', 'spawn', 1, 'mw:wood_falling_0[2-4] g=-4 r=.6 lp=3000', CREAK + ' r=.4 at=.2', d=1.8, a=0.05, f=0.4, rv=(1., .3))
V('creaking', 'step', 4, WOOD + ' r=1.3 rj=.08 d=.12 lp=4500', 'og:dog-o-sfx/thump g=-4 r=.9 rj=.1', d=0.18, f=0.07, L=-17)

# The sulfur cube: a wet lump with gas in it.
V('sulfur_cube', 'hurt', 3, 'md:mud_1[0-4] r=.95 rj=.05', 'og:bubble-sound-effects/bubbles-single[12] g=-5 r=.8', d=0.4)
V('sulfur_cube', 'death', 2, 'md:mud_0[1-8] r=.7', 'og:bubble-sound-effects/bubbles-loop[23]-amp g=-5 @0-.8 r=.7', d=0.9, f=0.3)
V('sulfur_cube', 'absorb', 2, 'md:mud_0[1-8] r=.6 lp=3500', 'og:bubble-sound-effects/bubbles-single[12] g=-3 r=.5 at=.1', d=0.6)
V('sulfur_cube', 'eject', 2, 'og:bubble-sound-effects/bubbles-single[12] r=.9', 'md:mud_1[0-4] g=-4 r=1.2 at=.05', d=0.4)
V('sulfur_cube', 'bounce', 4, 'md:mud_1[0-4] r=1.15 rj=.08 lp=5000', 'og:dog-o-sfx/thump g=-2 r=1.3 rj=.1', d=0.26, L=-15)

group('stage12b', 'friendly')
# (Vanilla lets a mooshroom low like a cow.)
for what in ('ambient', 'hurt', 'death', 'step'): same(f'entity.mooshroom.{what}', f'entity.cow.{what}', 0.97)
same('entity.mooshroom.shear', 'entity.sheep.shear', 1.05)
same('entity.mooshroom.milk', 'entity.cow.milk', 1)
same('entity.mooshroom.suspicious_milk', 'entity.cow.milk', 0.8)
E('entity.mooshroom.convert', 1, 'mt:default_item_smoke r=.8 lp=6000', lambda i: at(bell(660, 1, .3, .4), .1) * .4, d=1.0, f=0.4, L=-15)
same('entity.mooshroom.eat', 'entity.generic.eat', 0.9)
same('entity.snow_golem.shear', 'entity.sheep.shear', 1.1)

group('stage12c', 'effects')
E('block.creaking_heart.idle', 3, 'og:dog-o-sfx/thump r=.45 rj=.04 lp=900', 'og:dog-o-sfx/thump g=-5 r=.4 at=.28 lp=900', CREAK + ' g=-12 r=.4 lp=2500', d=1.1, f=0.4, L=-19)
E('block.creaking_heart.hurt', 2, CREAK + ' r=.5 rj=.05', 'og:dog-o-sfx/thump r=.6 g=2', d=0.8, f=0.3, L=-15)
E('block.creaking_heart.spawn', 1, 'og:dog-o-sfx/thump r=.4 lp=1200', CREAK + ' g=-3 r=.36 at=.2', d=1.6, f=0.5, L=-15, rv=(.9, .3))
E('block.resin.place', 4, 'md:mud_1[0-4] r=1.2 rj=.06 lp=5500 d=.2', WOOD + ' g=-10 r=1.5 d=.1', d=0.24, f=0.08, L=-16)
E('block.big_dripleaf.tilt_down', 3, 'oc:SWSH_Swoosh_OS_0[25] r=.7 d=.35 lp=2600', 'md:mud_1[0-4] g=-9 r=1.3', d=0.4, f=0.15, L=-18)
E('block.big_dripleaf.tilt_up', 3, 'oc:SWSH_Swoosh_OS_0[25] r=1.05 d=.3 lp=3200', 'md:mud_1[0-4] g=-12 r=1.6', d=0.35, f=0.12, L=-19)
E('block.pointed_dripstone.drip_water', 6, 'og:bubble-sound-effects/bubbles-single[12] r=1.6 rj=.12 d=.12', d=0.2, f=0.08, L=-24, rv=(.6, .4))
same('block.pointed_dripstone.drip_water_into_cauldron', 'block.pointed_dripstone.drip_water', 0.8, 1.6)
E('block.pointed_dripstone.drip_lava', 4, 'md:mud_1[0-4] r=.9 lp=2000 d=.15', d=0.22, f=0.08, L=-24, rv=(.6, .35))
same('block.pointed_dripstone.drip_lava_into_cauldron', 'block.pointed_dripstone.drip_lava', 0.8, 1.6)
E('block.pointed_dripstone.land', 3, 'mt:default_break_glass.* g=-7 r=.6 lp=4000', 'mw:wood_slam_0[1-4] g=-6 r=1.1 lp=3000 d=.2', 'og:dog-o-sfx/thump r=.8', d=0.45, f=0.15, L=-13)
E('block.eyeblossom.open', 3, 'oc:SWSH_Swoosh_OS_0[25] r=1.3 d=.25 lp=3000 g=-6', lambda i: bell(523 * (1 + .12 * i), .5, .3, .4) * .3, d=0.6, f=0.3, L=-20)
E('block.eyeblossom.close', 3, 'oc:SWSH_Swoosh_OS_0[25] r=1 d=.25 lp=2400 g=-6', lambda i: bell(392 * (1 + .1 * i), .5, .3, .4) * .3, d=0.6, f=0.3, L=-20)
same('block.eyeblossom.open_long', 'block.eyeblossom.open', 0.8)
same('block.eyeblossom.close_long', 'block.eyeblossom.close', 0.8)
E('item.bucket.fill_powder_snow', 3, 'oc:FEETHmn_ShoeSnowRun_OS_0* r=.8 d=.3 lp=5000', 'oc:FEETHmn_ShoeSnowRun_OS_0* g=-3 r=1 at=.12 d=.3', d=0.5, f=0.15, L=-15)
E('item.bucket.empty_powder_snow', 3, 'oc:FEETHmn_ShoeSnowRun_OS_0* r=.7 d=.3 lp=4500', 'oc:FEETHmn_ShoeSnowRun_OS_0* g=-2 r=.75 at=.08 d=.3 lp=4000', d=0.45, f=0.15, L=-15)
# Sulfur cubes: hops, and what a blow and a push sound like with each kind of block inside.
same('entity.sulfur_cube.jump', 'entity.slime.jump', 0.92)
same('entity.sulfur_cube.squish', 'entity.slime.squish', 0.92)
same('entity.sulfur_cube.hit', 'entity.sulfur_cube.hurt')
same('entity.sulfur_cube.push', 'entity.sulfur_cube.bounce', 0.9, 0.7)
for kind, block, hit, push in (('regular', 'gravel', .8, .7), ('bouncy', 'wood', 1.1, 1.0), ('slow_bouncy', 'stone', .8, .75), ('slow_flat', 'metal', .8, .75), ('fast_flat', 'coral_block', .9, .9), ('light', 'wool', 1.2, 1.2), ('fast_sliding', 'glass', 1.2, 1.2), ('slow_sliding', 'fungus', .8, .8), ('high_resistance', 'soul_sand', .7, .7), ('sticky', 'honey_block', .8, .8), ('explosive', 'grass', .8, .8), ('hot', 'netherrack', .8, .8)):
    if kind == 'fast_sliding':
        same('entity.sulfur_cube.fast_sliding.hit', 'block.glass.step', hit); same('entity.sulfur_cube.fast_sliding.push', 'block.glass.step', push)
    else:
        same(f'entity.sulfur_cube.{kind}.hit', f'block.{block}.step', hit * .9, 1.6); same(f'entity.sulfur_cube.{kind}.push', f'block.{block}.step', push, 1.2)
