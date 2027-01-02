"""The animals and the people: real ones where there are any."""
import numpy as np
from dsp import SR, at, bell, fades, filt, mix, noise, resample, reverb, swell, tone
from recipe import E, group, same
from world import _file

group('animals', 'friendly')


def V(mob, sound, n, *layers, **k):
    E(f'entity.{mob}.{sound}', n, *layers, **{'f': 0.12, 'L': -15, 'hp': 80, **k})


def paws(mob, n=5, r=1.0, soft=0, L=-15):
    """Paws: a soft thump and a little earth."""
    V(mob, 'step', n, f'og:dog-o-sfx/thump r={1.3 * r} rj=.12 d=.13', f'oc:FEETHmn_ShoeDirtRun_OS_0* g={-4 - soft} r={1.25 * r} d=.13 lp=4000', d=0.15, f=0.05, L=L, hp=110)


def hooves(mob, n=5, r=1.0, L=-14):
    """Hooves: a hollow knock over earth."""
    V(mob, 'step', n, f'mw:wood_hit_0[789] r={1.05 * r} rj=.1 d=.12 lp=4500', f'oc:FEETHmn_ShoeDirtRun_OS_0* g=-3 r={r} d=.16 lp=4000', d=0.18, f=0.06, L=L, hp=100)


# ---- The farm ----
V('pig', 'ambient', 4, 'an:animalia_pig.[12] r=1 rj=.07', 'vl:mobs_pig #1-2 g=-4 r=1 rj=.06', d=0.62)
V('pig', 'hurt', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=.85 rj=.06 d=.42 lp=6500', 'an:animalia_pig_hurt g=-3', d=0.42)
V('pig', 'death', 2, 'an:animalia_pig_death rj=.05', 'oc:ANMLFarm_PigSqueal_OS_0* g=-4 r=.72 lp=5500', d=0.8, f=0.25)
hooves('pig', r=1.1, L=-16)
V('pig', 'eat', 3, 'og:goblin-feast/goblinseating rj=.08 @0-.5 r=1 d=.4 lp=4500', d=0.4)
same('entity.pig.saddle', 'item.saddle.equip')
same('item.saddle.unequip', 'item.saddle.equip', .85)
V('baby_pig', 'ambient', 3, 'an:animalia_pig.[12] r=1.5 rj=.07', 'og:baby-animals-sounds-pack/Squeal g=-9 r=1.2 rj=.08 @0-.5', d=0.45)
V('cow', 'ambient', 4, 'an:animalia_cow r=.96 rj=.06', d=1.1, f=0.3)
V('cow', 'hurt', 3, 'an:animalia_cow_hurt r=1 rj=.07', 'vl:mobs_mc_cow_hurt g=-5 r=1.1', d=0.5)
V('cow', 'death', 2, 'an:animalia_cow_death r=.98 rj=.05', d=1.3, f=0.35)
V('cow', 'milk', 3, 'vl:mobs_mc_cow_milk r=1 rj=.07 sh=4000,-10 d=.7', 'oc:METLImpt_BucketDrop_OS_01 g=-15 r=1.6 d=.2', d=0.7, f=0.2)
hooves('cow', r=0.82)
V('baby_cow', 'ambient', 3, 'og:baby-animals-sounds-pack/Moo r=1 rj=.07', d=1.4, f=0.35)
V('sheep', 'ambient', 4, 'og:sheep-baa/sheep_baa r=1 rj=.05 lp=7000', d=0.9, f=0.2)
V('sheep', 'hurt', 3, 'an:animalia_sheep_hurt r=1 rj=.06', d=0.5)
V('sheep', 'death', 2, 'an:animalia_sheep_death r=.95 rj=.05', d=1.0, f=0.3)
V('sheep', 'shear', 2, 'vl:mcl_tools_shears_cut r=1 rj=.05 sh=4500,-12', 'kr:cloth1 g=-3 r=1.1', d=0.65, f=0.15)
hooves('sheep', r=1.0, L=-16)
V('baby_sheep', 'ambient', 3, 'og:baby-animals-sounds-pack/Baa r=1.05 rj=.06', d=1.0, f=0.25)
V('chicken', 'ambient', 5, 'oc:BIRDFowl_Chicken_OS_01 #1-8 r=1 rj=.05', 'vl:mobs_mc_chicken_buck.* g=-5 r=1 d=.5', d=0.5)
V('chicken', 'hurt', 3, 'an:animalia_chicken_hurt r=1 rj=.07', 'vl:mobs_mc_chicken_hurt g=-6 d=.3', d=0.4)
V('chicken', 'death', 2, 'an:animalia_chicken_death r=.95 rj=.05', 'vl:mobs_mc_chicken_hurt g=-4 r=.85', d=0.55, f=0.2)
V('chicken', 'egg', 3, 'vl:mobs_mc_chicken_lay_egg r=1.05 rj=.07', 'og:pop-sounds/pop[17] g=-4 r=.9', d=0.3)
V('chicken', 'step', 4, 'mw:wood_cracking_0* r=1.4 d=.06 lp=5000', 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-2 r=1.7 d=.1 lp=4500', d=0.11, f=0.04, L=-19)
V('baby_chicken', 'ambient', 4, 'og:baby-animals-sounds-pack/Peeps #1-2 r=1 rj=.09 lp=8000', 'vl:mobs_mc_chicken_child g=-6 r=1 rj=.06', d=0.4, L=-18)
V('rabbit', 'ambient', 4, 'vl:mobs_mc_rabbit_random.* r=.72 lp=6000', 'og:hedgehog-examples/ex[13] g=-6 r=1.6 @.2-1 d=.3 lp=5000', d=0.36, L=-19)
V('rabbit', 'hurt', 3, 'vl:mobs_mc_rabbit_hurt.* r=1.2 rj=.05', d=0.42)
V('rabbit', 'death', 3, 'vl:mobs_mc_rabbit_death.* r=1.05', d=0.55, f=0.2)
V('rabbit', 'jump', 4, 'og:dog-o-sfx/thump r=1.7 rj=.12 d=.1', 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-1 r=1.5 d=.12 lp=4500', d=0.14, L=-18)
V('rabbit', 'attack', 2, 'vl:mobs_mc_rabbit_attack.* r=1.2 d=.4', d=0.42)

# ---- Horses and their kin ----
V('horse', 'ambient', 3, 'an:animalia_horse_idle.[13] r=1 rj=.05', d=1.7, f=0.35)
V('horse', 'breathe', 3, 'an:animalia_horse_idle.[23] r=.92 rj=.08 lp=4500', d=0.9, f=0.3, L=-18)
V('horse', 'angry', 2, 'oc:ANMLHors_HorseNeigh_OS_01 r=1.05 rj=.06', d=1.5, f=0.35)
V('horse', 'hurt', 3, 'an:animalia_horse_hurt r=1.05 rj=.06', d=1.0, f=0.3)
V('horse', 'death', 2, 'an:animalia_horse_death r=.95 rj=.04', d=1.6, f=0.4)
V('horse', 'eat', 3, 'og:rabbit-eating/RabbitEating #1 r=.75 @1-6 d=.45 lp=3800', 'og:goblin-feast/goblinseating rj=.08 @1-1.5 g=-9 r=.85 d=.4 lp=3000', d=0.46, L=-17)
V('horse', 'gallop', 4, 'mw:wood_hit_0[789] r=.95 rj=.1 d=.14 lp=4500', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=-1 r=.85 d=.2 lp=4000', 'og:dog-o-sfx/thump g=-3 r=.95 rj=.1', d=0.22, L=-13)
V('horse', 'jump', 2, 'an:animalia_horse_idle.2 r=1.15 rj=.05 d=.4', 'og:dog-o-sfx/thump g=-3', d=0.45)
V('horse', 'land', 3, 'oc:FEETHmn_ShoeDirtLand_OS_0* r=.9 d=.35 lp=4000', 'mw:wood_hit_0[789] g=-4 r=.85 d=.16', d=0.36)
V('horse', 'step_wood', 5, 'mw:wood_hit_0[1346] r=.85 rj=.08 d=.16 lp=5000', 'oc:FEETHmn_ShoeWoodWalk_OS_0* g=-3', d=0.18, L=-14)
V('horse', 'armor', 2, 'vl:mcl_armor_equip_iron r=.8 rj=.05 sh=3500,-10', 'kr:dropLeather g=-3 r=.85', d=0.55, f=0.2)
hooves('horse', r=0.92)
V('baby_horse', 'ambient', 3, 'og:baby-animals-sounds-pack/Whinny r=1.05 rj=.06', d=1.4, f=0.35)
V('donkey', 'ambient', 3, 'og:donkey-bray/donkey_bray_-_starninjas_0 r=.97 rj=.05 lp=7000', d=1.8, f=0.35)
V('donkey', 'angry', 2, 'vl:mobs_mc_donkey_random.* r=1.1 rj=.05', d=1.0, f=0.3)
V('donkey', 'hurt', 3, 'vl:mobs_mc_donkey_hurt r=1.03 rj=.07', d=0.65, f=0.2)
V('donkey', 'death', 2, 'vl:mobs_mc_donkey_death r=.92 rj=.05', 'og:donkey-bray/donkey_bray_-_starninjas_0 g=-5 r=.8 @0-.9', d=1.1, f=0.35)
V('donkey', 'chest', 2, 'mt:default_chest_close r=1.15 rj=.05', 'kr:dropLeather g=-3', d=0.45)
V('mule', 'ambient', 3, 'vl:mobs_mc_donkey_random.* r=.85 rj=.05', 'an:animalia_horse_idle.3 g=-6 r=1.05 at=.35', d=1.4, f=0.35)
V('mule', 'angry', 2, 'oc:ANMLHors_HorseNeigh_OS_01 r=.88 rj=.05 @0-.9', 'vl:mobs_mc_donkey_hurt g=-3 r=.9 at=.4', d=1.1, f=0.3)
V('mule', 'hurt', 3, 'vl:mobs_mc_donkey_hurt r=.84 rj=.06', d=0.7, f=0.2)
V('mule', 'death', 2, 'vl:mobs_mc_donkey_death r=.78 rj=.05', 'an:animalia_horse_death g=-6 r=.9 d=1', d=1.2, f=0.4)
GHOSTLY = dict(rv=(1.1, .55), lp=4500)
V('skeleton_horse', 'ambient', 3, 'an:animalia_horse_idle.[13] r=.74 rj=.05', 'og:bones-rattle/[0-9] g=-5 r=.8 at=.12', d=1.6, f=0.5, L=-16, **GHOSTLY)
V('skeleton_horse', 'hurt', 3, 'an:animalia_horse_hurt r=.8 rj=.06 d=.6', 'vl:mobs_mc_skeleton_hurt g=-2 r=.9 d=.4', d=0.8, f=0.3, **GHOSTLY)
V('skeleton_horse', 'death', 2, 'an:animalia_horse_death r=.72 rj=.04', 'vl:mobs_mc_skeleton_death g=-2 r=.85', d=1.6, f=0.5, **GHOSTLY)
V('skeleton_horse', 'step', 5, 'og:bones-rattle/[0-9] r=.7 d=.14', 'mw:wood_hit_0[789] g=-3 r=1.1 d=.1 lp=4000', d=0.17, L=-16)
V('llama', 'ambient', 4, 'vl:mobs_mc_llama r=1 rj=.08', d=0.8, f=0.2)
V('llama', 'angry', 2, 'vl:mobs_mc_llama r=1.25 rj=.05', 'cr:grunt_04 g=-5 r=1.2 d=.4', d=0.6, f=0.2)
V('llama', 'hurt', 3, 'vl:mobs_mc_llama r=1.35 rj=.07 @0-.4', 'cr:hurt_01 g=-6 r=1.1', d=0.42)
V('llama', 'death', 2, 'vl:mobs_mc_llama r=.75 rj=.05', 'cr:grunt_05 g=-6 r=.9', d=1.0, f=0.35)
V('llama', 'spit', 2, 'cr:spit_0[13] r=1 rj=.05 lp=7000', d=0.45)
V('llama', 'eat', 3, 'og:rabbit-eating/RabbitEating #1 r=.85 @6-11 d=.4 lp=4000', d=0.4, L=-17)
V('llama', 'swag', 3, 'kr:cloth[13] r=.95 rj=.05', 'kr:clothBelt* g=-6 sh=3000,-12 d=.3', d=0.42)
same('entity.llama.chest', 'entity.donkey.chest', 1.1)
paws('llama', r=.85, soft=-2)
V('camel', 'ambient', 4, 'og:camel-groan/camel_01 @0-1.6 r=1 rj=.06', 'og:camel-groan/camel_02 g=-5 @.4-2 r=1.05 lp=3000', d=1.6, f=0.45, hp=60)
V('camel', 'hurt', 3, 'og:camel-groan/camel_01 @.2-.9 r=1.5 rj=.07', 'cr:grunt_01 g=-5 r=1.1 d=.4', d=0.5)
V('camel', 'death', 2, 'og:camel-groan/camel_01 @1.2-3.3 r=.9 rj=.04', d=2.0, f=0.6, hp=60)
V('camel', 'sit', 2, 'kr:dropLeather r=.7', 'oc:FEETHmn_ShoeDirtLand_OS_0* g=-2 r=.75 d=.6 lp=3000', 'cr:grunt_02 g=-6 r=.8 d=.5', d=0.8, f=0.3)
V('camel', 'stand', 2, 'cr:grunt_02 r=.9 d=.5', 'oc:CLOTHMvmt_ClothingMovement_OS_0[34] g=-3 r=.8 lp=3500', d=0.8, f=0.3)
V('camel', 'dash', 2, 'oc:SWSH_Swoosh_OS_0[35] r=.8 d=.6', 'cr:grunt_04 g=-3 r=.8 d=.5', 'oc:FEETHmn_ShoeDirtLand_OS_01 g=-5 d=.4 lp=3000', d=0.75, f=0.25)
V('camel', 'dash_ready', 1, 'an:animalia_horse_idle.2 r=.8 d=.5 lp=3500', d=0.5, f=0.15, L=-17)
V('camel', 'eat', 3, 'og:rabbit-eating/RabbitEating #1 r=.65 @2-8 d=.45 lp=3500', d=0.45, L=-17)
paws('camel', r=.7, soft=-1)

# ---- Wolves, foxes, cats ----
V('wolf', 'ambient', 4, 'oc:ANMLDog_DogBark_OS_0* r=1 rj=.06', 'vl:mobs_mc_wolf_bark.* g=-4 r=1.05', d=0.55)
V('wolf', 'growl', 3, 'og:dog-growl/dog-growl r=.92 rj=.07', 'vl:mobs_mc_wolf_growl g=-5 r=1 @.2-1.4', d=1.0, f=0.25)
V('wolf', 'hurt', 3, 'vl:mobs_mc_wolf_hurt.1 r=1 rj=.07 lp=6000', 'oc:ANMLDog_DogAttention_OS_01 g=-8 r=1.2 @0-.35', d=0.4)
V('wolf', 'death', 1, 'vl:mobs_mc_wolf_death r=.95', d=0.85, f=0.3)
V('wolf', 'pant', 2, 'oc:HMNBrth_MaleBreathing_OS_01 #3-4 r=2 d=.35 lp=5500 hp=400', 'oc:HMNBrth_MaleBreathing_OS_01 #5-6 r=2.1 d=.35 lp=5500 hp=400 at=.3', 'oc:HMNBrth_MaleBreathing_OS_01 #7-8 r=2 d=.35 lp=5500 hp=400 at=.6', d=0.95, f=0.2, L=-19)
V('wolf', 'whine', 2, 'oc:ANMLDog_DogAttention_OS_01 r=1.05 rj=.06', d=1.6, f=0.4, L=-17)
V('wolf', 'shake', 1, 'oc:CLOTHFlp_FlagFlapping_LOOP_01 @2-3.6 r=1.5 lp=5000 tr=11,.8', 'wt:splash_0[2] g=-9 r=1.1', d=1.05, a=0.03, f=0.3)
paws('wolf')
V('baby_wolf', 'ambient', 3, 'og:baby-animals-sounds-pack/Bark r=1.05 rj=.08', d=0.3)
V('fox', 'ambient', 4, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 r=1.15 rj=.08 d=.6 lp=6500', 'cr:cute_0[4567] g=-3 r=1.3', d=0.6)
V('fox', 'aggro', 3, 'og:dog-growl/dog-growl r=1.5 rj=.07', 'cr:cute_04 g=-6 r=1.1', d=0.45)
V('fox', 'bite', 3, 'og:dog-o-sfx/chomp r=1.4 rj=.08', 'og:dog-growl/dog-growl g=-6 r=1.7 d=.2', d=0.28)
V('fox', 'hurt', 3, 'vl:mobs_mc_wolf_hurt.1 r=1.35 rj=.08', 'cr:cute_05 g=-6 r=1.4', d=0.4)
V('fox', 'death', 2, 'vl:mobs_mc_wolf_death r=1.3 rj=.04', 'og:small-dino-raspy-calls/small_dino_raspy_calls #1 g=-6 r=.9 lp=5000', d=0.8, f=0.3)
V('fox', 'screech', 3, 'og:evil-screech-1/evil_screech_1 #1-3 r=1.15 d=1 lp=6000', 'og:baby-animals-sounds-pack/Bleat g=-6 r=.9 d=.8 lp=5000', d=1.0, f=0.3)
V('fox', 'sniff', 3, 'og:hedgehog-examples/ex[135] r=1.2 @.1-1 d=.6 lp=6000', d=0.6, L=-18)
V('fox', 'sleep', 3, 'oc:HMNBrth_MaleBreathing_OS_01 #1-3 r=1.35 d=.7 lp=3000', d=0.7, a=0.05, f=0.3, L=-22)
V('fox', 'eat', 3, 'og:goblin-feast/goblinseating rj=.08 @.5-.9 r=1.3 d=.3 lp=5000', d=0.3)
V('fox', 'spit', 2, 'cr:spit_0[13] r=1.3 lp=6000 d=.3', d=0.3)
V('cat', 'ambient', 4, 'an:animalia_cat_idle #1 r=1 rj=.07', d=0.8, f=0.2, L=-16)
V('cat', 'stray_ambient', 3, 'og:cat-purr-meow/cat_mewfood #1-2 r=.95 rj=.07 lp=7000', d=0.8, f=0.2, L=-16)
V('cat', 'beg_for_food', 2, 'og:cat-purr-meow/cat_mewfood r=1.08 rj=.05', d=1.2, f=0.25, L=-16)
V('cat', 'purr', 2, 'og:cat-purr-meow/cat_purractive_loop @.5-3.5 rj=.05 d=1.8', d=1.8, a=0.15, f=0.5, L=-19, hp=35)
V('cat', 'purreow', 2, 'og:cat-purr-meow/cat_mewpurr* r=1 d=1.4', d=1.4, f=0.35, L=-16, hp=50)
V('cat', 'hiss', 2, 'vl:mobs_mc_cat_hiss r=.95 rj=.06 sh=4500,-9', d=0.75, f=0.2)
V('cat', 'hurt', 3, 'an:animalia_cat_hurt r=1.05 rj=.07', d=0.5)
V('cat', 'death', 2, 'an:animalia_cat_hurt r=.72 rj=.04', 'og:cat-purr-meow/cat_softmew #1 g=-5 r=.8', d=0.8, f=0.3)
V('cat', 'eat', 3, 'og:goblin-feast/goblinseating rj=.08 @1.5-1.9 r=1.5 d=.26 lp=5000', d=0.26, L=-17)
V('baby_cat', 'ambient', 3, 'og:kitten-mew/kitten_mew-1 r=1 rj=.07', d=0.9, f=0.25, L=-16)
V('ocelot', 'ambient', 3, 'og:cat-purr-meow/cat_softmew #1-2 r=.86 rj=.06', 'an:animalia_cat_purr g=-6 r=1.2 d=.8', d=0.95, f=0.25, L=-16, hp=60)
V('ocelot', 'hurt', 2, 'vl:mobs_mc_ocelot_hurt r=1 rj=.06 lp=7000', d=0.45)
V('ocelot', 'death', 2, 'vl:mobs_mc_ocelot_hurt r=.72 rj=.04 lp=5500', 'an:animalia_cat_hurt g=-6 r=.65', d=0.8, f=0.3)

# ---- Wild ones ----
V('goat', 'ambient', 4, 'og:baby-animals-sounds-pack/Bleat r=.82 rj=.06 lp=6000', 'og:sheep-baa/sheep_baa g=-6 r=1.15 rj=.05 lp=6000', d=0.95, f=0.25)
V('goat', 'hurt', 3, 'og:baby-animals-sounds-pack/Bleat r=1.05 rj=.07 @0-.45 lp=6500', d=0.42)
V('goat', 'death', 2, 'og:baby-animals-sounds-pack/Bleat r=.68 rj=.04 lp=5000', d=1.2, f=0.4)
V('goat', 'eat', 3, 'og:rabbit-eating/RabbitEating #1 r=.95 @3-9 d=.36 lp=4200', d=0.36, L=-17)
V('goat', 'milk', 3, 'vl:mobs_mc_cow_milk r=1.12 rj=.07 sh=4000,-10 d=.6', d=0.6, f=0.2)
V('goat', 'long_jump', 3, 'cr:grunt_04 r=1.3 rj=.06 d=.3', 'oc:SWSH_Swoosh_OS_0[245] g=-4 r=1.2 d=.4 lp=4500', d=0.45)
V('goat', 'prepare_ram', 2, 'an:animalia_horse_idle.2 r=1.2 rj=.06 d=.4', 'oc:FEETHmn_ShoeDirtWalk_OS_0[13] g=-2 r=.9 at=.3', d=0.75, f=0.2)
V('goat', 'ram_impact', 3, 'oc:FGHTImpt_PunchHarder_OS_0* r=1 d=.35 hp=80', 'og:10-impactshield-blocks/impact.[268] g=-3 r=1.2 d=.3', d=0.42, L=-13)
V('goat', 'horn_break', 2, 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[25] r=1.3', 'mw:wood_breaking_01 g=-4 r=1.1 rj=.06 sh=3500,-9', d=0.55, f=0.15)
hooves('goat', r=1.2, L=-16)
V('polar_bear', 'ambient', 4, 'vl:mobs_mc_bear_random.* r=1.25 rj=.05 dr=2.5', 'og:bear-growls/bear_0* g=-8 r=.85 lp=2500 d=.9', d=1.1, f=0.3, hp=60)
V('polar_bear', 'warning', 3, 'og:bear-growls/bear_0* r=.92 rj=.05', 'vl:mobs_mc_bear_growl.* g=-3 r=1.1 dr=2 d=1.2', d=1.3, f=0.35, L=-13, hp=60)
V('polar_bear', 'hurt', 3, 'vl:mobs_mc_bear_hurt.1 r=1.05 rj=.08', 'og:bear-growls/bear_01 g=-6 r=1.15 d=.4', d=0.6, f=0.2, hp=60)
V('polar_bear', 'death', 2, 'vl:mobs_mc_bear_death.1 r=.92 rj=.04', d=1.3, f=0.4, hp=60)
V('polar_bear', 'ambient_baby', 3, 'vl:mobs_mc_bear_random.* r=2 rj=.06 dr=2.5', 'cr:cute_0[289] g=-4 r=.9', d=0.6)
paws('polar_bear', r=.75, soft=-1)
V('panda', 'ambient', 4, 'cr:cute_0[2378] r=.72 rj=.05', 'og:sheep-baa/sheep_baa g=-10 r=.8 lp=2500 d=.6', d=0.75, f=0.2)
V('panda', 'aggressive_ambient', 3, 'og:bear-growls/bear_0* r=1.3 rj=.05 d=.7', 'cr:cute_08 g=-6 r=.6', d=0.7, f=0.2)
V('panda', 'worried_ambient', 3, 'oc:ANMLDog_DogAttention_OS_01 r=.75 @0-1.1 rj=.05 lp=4000', d=1.0, f=0.3, L=-17)
V('panda', 'bite', 2, 'og:dog-o-sfx/chomp r=1 rj=.06', 'cr:grunt_04 g=-6 r=1.1 d=.25', d=0.35)
V('panda', 'eat', 4, 'og:7-eating-crunches/crunch.[1-7] r=.8 d=.32 lp=4200', 'mw:wood_cracking_0* g=-6 r=.9 lp=5000', d=0.34, L=-16)
V('panda', 'pre_sneeze', 1, 'og:sneeze/sneeze #1 r=1', d=0.45, L=-17)
V('panda', 'sneeze', 2, 'og:sneeze/sneeze #2 r=1.05 rj=.08', d=0.4)
V('panda', 'cant_breed', 2, 'cr:cute_0[23] r=.55 rj=.05', d=0.7, f=0.2)
V('panda', 'hurt', 3, 'cr:cute_0[179] r=.85 rj=.05 d=.35', 'cr:hurt_04 g=-6 r=1.1', d=0.4)
V('panda', 'death', 2, 'cr:cute_02 r=.45 rj=.04', 'cr:grunt_05 g=-5 r=.8', d=1.1, f=0.4)
paws('panda', r=.8, soft=-1)
V('armadillo', 'ambient', 4, 'og:hedgehog-examples/ex[0-5] r=1 @.2-1.4 d=.6 lp=5500', d=0.6, L=-18)
V('armadillo', 'eat', 3, 'og:7-eating-crunches/crunch.[2-7] r=1.3 d=.2 lp=5000', d=0.22, L=-17)
V('armadillo', 'hurt', 3, 'og:hedgehog-examples/ex3 r=1.6 @.3-.8 rj=.08', 'cr:cute_07 g=-4 r=1.3', d=0.34)
V('armadillo', 'hurt_reduced', 3, 'og:10-impactshield-blocks/impact.[258] r=1.5 d=.22', 'og:bones-rattle/[0-9] g=-5 r=.9', d=0.26)
V('armadillo', 'death', 2, 'cr:cute_07 r=.75 rj=.05', 'og:hedgehog-examples/ex4 g=-3 r=.9 @.2-1 lp=4500', d=0.8, f=0.3)
V('armadillo', 'roll', 2, 'og:scrapes/scrape-[12] r=1.8 d=.35 lp=5000', 'og:bones-rattle/[0-9] g=-3 r=1.1 at=.2', d=0.42)
V('armadillo', 'land', 2, 'og:10-impactshield-blocks/impact.[25] r=1.35 d=.2', 'og:dog-o-sfx/thump g=-3 r=1.4', d=0.24)
V('armadillo', 'peek', 2, 'og:hedgehog-examples/ex1 r=1.5 @.2-.7 rj=.06', d=0.3, L=-20)
V('armadillo', 'unroll_start', 2, 'og:scrapes/scrape-[12] r=2.1 d=.22 lp=5000', d=0.24, L=-18)
V('armadillo', 'unroll_finish', 2, 'og:bones-rattle/[0-9] r=1', 'og:dog-o-sfx/thump g=-4 r=1.6', d=0.2, L=-17)
V('armadillo', 'scute_drop', 2, 'og:bones-rattle/[2-5] r=1.3', 'og:pop-sounds/pop[17] g=-3', d=0.2)
V('armadillo', 'brush', 3, 'og:scrapes/scrape-[348] r=1.3 d=.4 sh=3000,-13', 'kr:cloth4 g=-5 r=1.1', d=0.45, f=0.15, L=-17)
V('armadillo', 'step', 4, 'og:bones-rattle/[0-9] g=-4 r=1.3 d=.06', 'og:dog-o-sfx/thump r=1.9 rj=.12 d=.09', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=-3 r=1.6 d=.1 lp=4000', d=0.12, f=0.04, L=-18)

# ---- Birds, bats, bees ----
V('parrot', 'ambient', 6, 'an:animalia_goldfinch.* r=.85 rj=.05 lp=8000', 'og:crow-caw/crow_caw g=-9 r=1.5 rj=.08 d=.3 lp=6000', d=0.45, L=-16)
V('parrot', 'hurt', 3, 'og:crow-caw/crow_caw r=1.65 rj=.07 lp=7000', d=0.32)
V('parrot', 'death', 2, 'og:crow-caw/crow_caw r=1.15 rj=.05 lp=6000', 'an:animalia_turkey_hurt g=-6 r=1.4', d=0.5, f=0.18)
V('parrot', 'eat', 3, 'og:7-eating-crunches/crunch.[2-7] r=1.6 d=.14 lp=6000', d=0.15, L=-18)
V('parrot', 'fly', 4, 'og:dragon-flap-0/dragonflap #1-2 r=2.6 d=.12 dr=2', 'kr:cloth4 g=-3 r=1.6 d=.12', d=0.14, L=-18)
V('parrot', 'step', 3, 'mw:wood_cracking_0* r=1.7 d=.05 lp=5000', d=0.06, f=0.03, L=-22)
V('bat', 'ambient', 4, 'og:bat-screeches/bat_0* #* r=1.1 rj=.06 d=.35 sh=5000,-9', d=0.35, L=-19, cat='ambient')
V('bat', 'hurt', 3, 'vl:mobs_mc_bat_hurt.* r=.75 sh=4500,-9', d=0.2, L=-17, cat='ambient')
V('bat', 'death', 2, 'vl:mobs_mc_bat_death r=.7 rj=.06 sh=4500,-9', d=0.35, L=-17, cat='ambient')
V('bat', 'takeoff', 2, 'og:dragon-flap-0/dragonflap #1-2 r=2.4 d=.14 dr=2', 'og:dragon-flap-0/dragonflap #1-2 r=2.7 d=.12 dr=2 at=.12 k=1', 'og:bat-screeches/bat_03 g=-9 r=1.2 d=.2 sh=5000,-9', d=0.4, L=-18, hp=280, cat='ambient')
V('bat', 'loop', 2, *[f'og:dragon-flap-0/dragonflap #1-2 r={2.5 + .1 * j} d=.09 dr=2 g={-2 * (j % 2)} at={.11 * j} k={j}' for j in range(8)], d=0.95, f=0.15, L=-22, hp=320, cat='ambient')


def _buzz(i, f, d, rough):
    """Wings beating: a buzzing tone that never quite holds its pitch."""
    rng = np.random.default_rng(40 + i)
    n = int(d * SR)
    w = np.interp(np.arange(n), np.linspace(0, n, 14), rng.uniform(-1, 1, 14))
    ph = 2 * np.pi * np.cumsum(f * (1 + .05 * w)) / SR
    x = sum(np.sin(ph * h) * a for h, a in ((1, .5), (2, 1), (3, .7), (4, .45), (5, .3), (6, .16), (8, .08)))
    return filt(x * (1 + rough * np.sin(ph / 2)) + filt(noise(d, i), 'band', (1500, 5000)) * .25, 'high', 180) * .2


V('bee', 'loop', 3, lambda i: _buzz(i, 205 + 12 * i, 1.7, .3), 'cr:bug_0[134] g=-11 r=.7 lp=4000', d=1.7, a=0.2, f=0.45, L=-22)
V('bee', 'loop_aggressive', 3, lambda i: _buzz(i, 290 + 16 * i, 1.4, .7), 'cr:bug_0[134] g=-7 r=.95 lp=5500', d=1.4, a=0.12, f=0.35, L=-19)
V('bee', 'hurt', 3, lambda i: fades(_buzz(i, 330, .5, .8), .005, .2), 'og:insect-sounds/insect[1-4] g=-8 r=.6 d=.25 lp=5000', d=0.3)
V('bee', 'death', 2, lambda i: _buzz(i, 230, .9, .8) * np.linspace(1, .1, int(.9 * SR)), 'og:insect-sounds/insect[02] g=-6 r=.45 lp=4000', d=0.8, f=0.35)
V('bee', 'sting', 2, 'og:thwack-sounds/thwack-0[27] r=1.6 d=.1', lambda i: _buzz(i, 420, .25, .8), d=0.26, L=-16)
V('bee', 'pollinate', 3, lambda i: _buzz(i, 180, .8, .2), 'og:pop-sounds/pop[468] g=-6 r=1.4 at=.3', d=0.75, a=0.08, f=0.25, L=-22)

# ---- In the water ----


def _whistle(i, shape):
    """A dolphin: a whistle that swoops, with its overtone."""
    d = [.42, .55, .36, .6, .48][i % 5]
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    f = {'up': 3200 + 3800 * t ** 1.6, 'arch': 3600 + 3000 * np.sin(np.pi * t), 'trill': 4300 + 900 * np.sin(2 * np.pi * (6 + i) * t) + 800 * t, 'fall': 6200 - 3200 * t}[shape]
    ph = 2 * np.pi * np.cumsum(f * (1 + .02 * i)) / SR
    return (np.sin(ph) + .18 * np.sin(2 * ph)) * np.sin(np.pi * t) ** .6 * .3


def _clicks(i, n, first, last):
    out, t = [], 0
    for j in range(n):
        b = np.random.default_rng(i * 100 + j).standard_normal(90) * np.exp(-np.arange(90) / 16)
        out.append(at(b * .5, t))
        t += first + (last - first) * j / n
    return filt(mix(*out), 'band', (1800, 9000))


V('dolphin', 'ambient', 5, lambda i: _whistle(i, ('up', 'arch', 'trill', 'fall', 'arch')[i]), lambda i: at(_clicks(i, 14, .035, .012), .25) * .8, d=0.8, f=0.2, L=-17, rv=(.5, .25))
V('dolphin', 'ambient_water', 4, lambda i: _clicks(i, 34, .04, .009), lambda i: at(_whistle(i, ('trill', 'up', 'arch', 'fall')[i]), .4) * .7, d=1.0, f=0.3, L=-18, rv=(.9, .4))
V('dolphin', 'hurt', 3, lambda i: _whistle(i, 'fall'), lambda i: _clicks(i, 9, .02, .01), d=0.4, L=-15)
V('dolphin', 'death', 2, lambda i: resample(_whistle(i, 'fall'), .55), lambda i: at(_clicks(i, 10, .02, .07), .2), d=1.0, f=0.4)
V('dolphin', 'attack', 2, 'og:dog-o-sfx/chomp r=1.3 rj=.05', lambda i: _clicks(i, 16, .012, .006), d=0.35)
V('dolphin', 'eat', 3, 'og:goblin-feast/goblinseating rj=.08 @2-2.4 r=1.1 d=.3 lp=4500', 'wt:bubble_0[12] g=-6 r=1.3', d=0.34)
V('dolphin', 'play', 2, lambda i: mix(_whistle(i, 'trill'), at(_whistle(i + 1, 'up'), .3)), d=0.95, f=0.2, L=-16, rv=(.5, .25))
V('dolphin', 'jump', 3, 'wt:splash_0[1357] r=.9 d=.9 lp=6500', d=0.95, f=0.35)
V('dolphin', 'splash', 3, 'wt:splash_0[1357] r=.8 d=1.1 lp=6000', 'oc:FGHTImpt_Kick_OS_0* g=-7 lp=700', d=1.1, f=0.4)
V('dolphin', 'swim', 4, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1.8 d=.6 lp=3500', d=0.6, a=0.05, f=0.25, L=-19)
V('squid', 'ambient', 4, 'md:mud_0[3459] r=.7 lp=1800', 'wt:bubble_0[12] g=-3 r=.75 lp=1800', d=0.6, f=0.2, L=-18)
V('squid', 'hurt', 3, 'vl:mobs_mc_squid_hurt.* r=1 rj=.06', 'md:mud_1[0-3] g=-5 r=.9', d=0.45)
V('squid', 'death', 2, 'vl:mobs_mc_squid_death.1 r=.85 rj=.05', 'md:mud_0[34] g=-4 r=.75', d=0.8, f=0.3)
V('squid', 'squirt', 3, 'cr:spit_0[23] r=.8 lp=4500', 'wt:splash_0[69] g=-3 r=.9 lp=4500', 'og:squish-sounds-effects/squish_0[25] g=-5 r=.8', d=0.6, f=0.2)
V('glow_squid', 'ambient', 3, 'md:mud_0[3459] r=.85 lp=2000', lambda i: bell(1047 * [1, 1.12, .9][i], .7, .3, .2) * .35, d=0.75, f=0.25, L=-18, rv=(.7, .35))
V('glow_squid', 'hurt', 3, 'vl:mobs_mc_squid_hurt.* r=1.2 rj=.06', lambda i: bell(1319, .4, .4, .1) * .3, d=0.45)
V('glow_squid', 'death', 2, 'vl:mobs_mc_squid_death.1 r=1 rj=.05', lambda i: bell(880, .8, .3, .25) * .3, d=0.85, f=0.3)
V('glow_squid', 'squirt', 2, 'cr:spit_0[23] r=.95 lp=5000', 'wt:splash_0[69] g=-3 r=1.05', lambda i: bell(1568, .4, .4, .12) * .3, d=0.55, f=0.2)
V('fish', 'flop', 5, 'vl:mobs_mc_squid_flop.[1-4] #* r=1.15 rj=.07 lp=6500 d=.2', d=0.22, L=-16)
V('fish', 'ambient', 3, 'og:bubble-sound-effects/bubbles-single[123] r=1.5 lp=4000', d=0.24, L=-22)
V('fish', 'hurt', 3, 'vl:mobs_mc_squid_flop.[134] r=1.35 d=.18', 'wt:bubble_0[12] g=-5 r=1.6', d=0.24)
V('fish', 'death', 2, 'vl:mobs_mc_squid_flop.[24] r=.95 d=.4', 'wt:bubble_0[12] g=-4 r=1.1', d=0.45, f=0.15)
for f, p in (('cod', 1), ('salmon', .85), ('tropical_fish', 1.3), ('puffer_fish', .95), ('tadpole', 1.6)):
    for s in ('ambient', 'flop', 'hurt', 'death'):
        same(f'entity.{f}.{s}', f'entity.fish.{s}', p)
V('puffer_fish', 'blow_up', 2, 'r2:sfx100v2_air_02 r=1.7 rj=.06 d=.35 lp=5000', 'wt:bubble_0[12] g=-3 r=.8', lambda i: fades(tone(180, .35, 'tri', 2.3) * swell(.35, .7), .02, .05) * .3, d=0.42)
V('puffer_fish', 'blow_out', 2, 'og:dog-o-sfx/raspberry r=1.5 rj=.06 d=.4 lp=4000', 'r2:sfx100v2_air_02 g=-4 r=1.4 d=.4 lp=5000', d=0.45)
V('puffer_fish', 'sting', 2, 'og:thwack-sounds/thwack-0[27] r=1.5 d=.12', 'wt:bubble_0[12] g=-4 r=1.7', d=0.22)
V('axolotl', 'idle_air', 4, 'vl:mobs_mc_axolotl1 r=1 rj=.08', d=0.6, L=-17)
V('axolotl', 'idle_water', 3, 'vl:mobs_mc_axolotl1 r=.9 rj=.08 lp=2500', 'wt:bubble_0[12] g=-3 r=1.2', d=0.65, L=-18)
V('axolotl', 'attack', 2, 'og:dog-o-sfx/chomp r=1.6 rj=.06', 'wt:splash_0[69] g=-5 r=1.3', d=0.34)
V('axolotl', 'hurt', 3, 'vl:mobs_mc_axolotl_hurt #2 r=1 rj=.07 sh=4500,-8 d=.5', d=0.5)
V('axolotl', 'death', 2, 'vl:mobs_mc_axolotl_hurt #2 r=.7 rj=.05 lp=4000', d=0.8, f=0.3)
V('axolotl', 'splash', 3, 'wt:splash_0[2368] r=1.3 d=.5 lp=6500', d=0.5, L=-17)
V('axolotl', 'swim', 3, 'oc:BOATRow_RowboatOarRowing_OS_0[1-3] #1 r=2.2 d=.4 lp=4000', d=0.4, a=0.04, L=-20)
V('turtle', 'ambient_land', 3, 'oc:HMNBrth_MaleBreathing_OS_01 #2-4 r=.7 d=1 lp=1800', 'cr:burp_01 g=-9 r=.6 lp=900', d=1.1, a=0.05, f=0.4, L=-18)
V('turtle', 'hurt', 3, 'og:10-impactshield-blocks/impact.[258] r=1.2 d=.2 g=-4', 'cr:hurt_05 r=.9 rj=.06 lp=3000', d=0.4)
V('turtle', 'death', 2, 'cr:hurt_05 r=.6 rj=.05 lp=2500', 'og:10-impactshield-blocks/impact.8 g=-6 r=.9 at=.3', d=1.0, f=0.35)
V('turtle', 'shamble', 5, 'mt:default_sand_footstep.* r=.75 lp=3500 d=.34', 'oc:FEETHmn_ShoeDirtWalk_OS_0* g=-6 r=.8 lp=2500 d=.3', d=0.36, f=0.12, L=-16)
V('turtle', 'swim', 4, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1.15 d=.8 lp=2800', d=0.8, a=0.06, f=0.35, L=-19)
V('turtle', 'lay_egg', 2, 'md:mud_0[34] r=1 lp=3500', 'og:pop-sounds/pop1 g=-2 r=.8 at=.12', d=0.4)
V('turtle', 'egg_crack', 4, 'vl:mcl_throwing_egg_impact r=1.25 rj=.08 d=.2 lp=6000', 'mw:wood_cracking_0* g=-5 r=1.3 lp=6000', d=0.24)
V('turtle', 'egg_break', 3, 'vl:mcl_throwing_egg_impact r=.95 rj=.07 lp=6000 d=.45', 'md:mud_1[0-4] g=-5', d=0.45, f=0.15)
V('turtle', 'egg_hatch', 2, 'vl:mcl_throwing_egg_impact r=1.1 rj=.06 d=.35 lp=6000', 'cr:cute_07 g=-4 r=1.5 at=.2', d=0.55, f=0.15)
V('frog', 'ambient', 6, 'og:ribbit-frog-sounds/ribbit_0* r=1 rj=.07 d=.8 lp=6000', d=0.8, f=0.2, L=-16)
V('frog', 'eat', 2, 'og:dog-o-sfx/nomnom r=1 rj=.06', 'md:mud_1[04] g=-5', d=0.35)
V('frog', 'hurt', 3, 'og:frog-croaks/croak_02 r=1.05 rj=.08', 'og:mutant-frog/mutant_frog-1 g=-9 r=1.6 d=.3', d=0.34)
V('frog', 'death', 2, 'og:frog-croaks/croak_04 r=.8 rj=.05', d=0.8, f=0.3)
V('frog', 'tongue', 3, 'og:clock-wind-sounds/singlewind[1-3] g=-9 r=1.8', 'og:squish-sounds-effects/squish_0[25] r=1.7 d=.14', 'oc:WHSH_WhooshSmall_OS_0* g=-1 r=1.6 d=.12', d=0.22)
V('frog', 'long_jump', 3, 'cr:cute_07 g=-9 r=.8', 'og:slime-jump-effect/slime_jump r=.8 rj=.08', 'oc:WHSH_WhooshMedium_OS_0* g=-3 r=1', d=0.32)
V('frog', 'lay_spawn', 2, 'md:mud_0[13] r=.9 lp=4000', 'wt:bubble_0[12] g=-3 r=1.2', d=0.5, f=0.15)
V('frog', 'step', 4, 'r2:sfx100v2_footstep_wet_0* r=1.4 d=.12 lp=4500', d=0.13, f=0.05, L=-18)
V('tadpole', 'grow_up', 1, 'wt:bubble_01 r=1.1', 'og:frog-croaks/croak_02 g=-4 r=1.4 at=.18', d=0.45)

# ---- People ----
V('villager', 'ambient', 7, 'vl:mobs_mc_villager.[1-7] r=.92 rj=.03 lp=5000', d=0.65, f=0.15)
V('villager', 'yes', 3, 'vl:mobs_mc_villager_accept.* r=.97 rj=.06', d=0.65, f=0.15)
V('villager', 'no', 3, 'vl:mobs_mc_villager_trade.[234] r=.82 rj=.04', d=0.75, f=0.15)
V('villager', 'trade', 3, 'vl:mobs_mc_villager_trade.[124] r=1.04 rj=.05', d=0.7, f=0.15)
V('villager', 'hurt', 3, 'vl:mobs_mc_villager_hurt.* r=.95 rj=.07', d=0.35)
V('villager', 'death', 2, 'vl:mobs_mc_villager_hurt.1 r=.6 rj=.04', 'vl:mobs_mc_villager.7 g=-6 r=.75', d=0.8, f=0.3)
V('villager', 'celebrate', 3, 'vl:mobs_mc_villager.[67] r=1.22 rj=.05', d=0.55)
V('baby_villager', 'ambient', 4, 'vl:mobs_mc_villager.[1-5] r=1.5 rj=.05', d=0.4)
WORK = {
    'farmer': ('oc:FEETHmn_ShoeGrassWalk_OS_0* lp=5000 d=.4', 'mt:default_dig_choppy.* g=-5 r=1.2'), 'librarian': ('kr:bookFlip* sh=3500,-9', 'kr:bookPlace* g=-4 at=.25'),
    'cleric': ('og:bubble-sound-effects/bubbles-loop2-amp @0-.9 r=1.1', 'r2:sfx100v2_glass_0[14] g=-9'), 'armorer': ('oc:METLImpt_HammerAnvil_OS_01 r=1.1 rj=.05 d=.5 sh=3500,-10', 'mt:default_item_smoke g=-12'),
    'weaponsmith': ('og:scrapes/scrape-[48] r=1.1 d=.6 lp=6500', 'oc:METLImpt_HammerAnvil_OS_01 g=-9 r=1.2 d=.4 at=.4'), 'toolsmith': ('mw:hammer_0[134] sh=3000,-10', 'mw:wood_hammer_0* g=-3 at=.22'),
    'mason': ('og:stonecutter-sfx/stonecutter_0 r=1.2 rj=.05 d=.7 sh=4500,-9',), 'butcher': ('mt:default_item_smoke r=.7 lp=3500 d=.6', 'og:woodcutting/woodcutting_0 g=-3 r=1.2 d=.3'),
    'shepherd': ('kr:clothBelt* sh=3000,-12', 'mw:wood_hit_0[78] g=-4 at=.3 d=.14'), 'leatherworker': ('kr:handleSmallLeather* r=.85', 'kr:dropLeather g=-3 at=.2'),
    'fisherman': ('wt:splash_0[69] r=1 d=.5 lp=6000', 'mw:wood_misc_0[13] g=-6 at=.2'), 'fletcher': ('og:scrapes/scrape-[35] r=1.5 d=.35 sh=3000,-13', 'og:thwack-sounds/thwack-0[27] g=-5 r=1.3 at=.35'),
    'cartographer': ('og:various-paper-sound-effects/paper_sound_-_[123] r=1 lp=6000', 'og:various-paper-sound-effects/paper_crushed_-_2 g=-8 r=1.3 lp=5000 at=.2'),
}
for job, layers in WORK.items():
    V('villager', f'work_{job}', 2, *layers, d=0.8, f=0.2, L=-17)
V('wandering_trader', 'ambient', 5, 'vl:mobs_mc_villager.[3-7] r=.78 rj=.04 lp=3800', 'vl:mobs_mc_villager.[1-5] g=-9 r=1.05 at=.18', d=0.8, f=0.2)
V('wandering_trader', 'yes', 3, 'vl:mobs_mc_villager_accept.* r=.8 rj=.05 lp=4000', d=0.8, f=0.2)
V('wandering_trader', 'no', 3, 'vl:mobs_mc_villager_trade.[234] r=.7 rj=.04 lp=3800', d=0.9, f=0.2)
V('wandering_trader', 'trade', 3, 'vl:mobs_mc_villager_trade.[124] r=.86 rj=.05 lp=4000', d=0.75, f=0.2)
V('wandering_trader', 'hurt', 3, 'vl:mobs_mc_villager_hurt.* r=.8 rj=.07 lp=4500', d=0.42)
V('wandering_trader', 'death', 2, 'vl:mobs_mc_villager_hurt.1 r=.52 rj=.04 lp=3500', d=0.8, f=0.3)
V('wandering_trader', 'drink_potion', 3, 'og:bubble-sound-effects/bubbles-single[123] r=.8', 'wt:bubble_0[12] g=-3 r=.7 at=.1', d=0.34, L=-17)
V('wandering_trader', 'disappeared', 1, 'vl:mcl_portals_teleport r=1.4 d=.7 lp=5000', d=0.75, f=0.35)
same('entity.wandering_trader.reappeared', 'entity.wandering_trader.disappeared', 1.25)
