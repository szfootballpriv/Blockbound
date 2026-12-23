"""The monsters of the Overworld: people's groans, beasts and bones, bent until nobody lives in them any more."""
import numpy as np
from dsp import SR, at, bell, fades, filt, mix, noise, resample, reverb, shelf, stretch, swell, tone
from recipe import E, group, same
from world import _file

group('monsters', 'hostile')


def V(mob, sound, n, *layers, **k):
    E(f'entity.{mob}.{sound}', n, *layers, **{'f': 0.14, 'L': -14, 'hp': 75, **k})


def shuffle(mob, r=1.0, *more, L=-15):
    """Dragging feet: a flat foot and cloth over earth."""
    V(mob, 'step', 5, f'oc:FEETHmn_ShoeDirtWalk_OS_0* r={.85 * r} d=.2 lp=4000', f'og:dog-o-sfx/thump g=-4 r={1.05 * r} rj=.1', *more, d=0.22, f=0.08, L=L, hp=95)


Z = 'og:zombie-skeleton-monster-voice-effects/'
G = 'og:zombie-moans-01-by-emopreben/ZombieMoans_/-_/Track_/[567]_/-_/ZombieMoan[123]'

# ---- Zombies ----
# Java's zombie groans low and wet, through the nose.
V('zombie', 'ambient', 5, 'og:zombie-moans/darsycho__zombie-moans_0 #1-7 r=.95 rj=.04', 'og:undead-moans/undead-[1-4] g=-9 r=.85 lp=2500', d=1.5, f=0.35, lp=5500)
V('zombie', 'hurt', 4, Z + 'zombieYell[2378] r=.88 rj=.04', 'og:thwack-sounds/thwack-0[267] g=-9 r=1', d=0.55, lp=6000)
V('zombie', 'death', 3, Z + 'zombieDeath[134] r=.82 rj=.03', 'og:undead-moans/undead-2 g=-7 r=.9', d=1.2, f=0.4, lp=5000)
shuffle('zombie')
V('zombie', 'infect', 2, 'og:undead-moans/undead-1 r=.75 rj=.05 d=1.1', 'og:bubble-sound-effects/bubbles-single[12] g=-6 r=.6', d=1.3, f=0.5, lp=4000)
V('zombie', 'attack_wooden_door', 4, 'mw:wood_slam_0[1-4] r=.85 d=.4', 'oc:FGHTImpt_PunchHarder_OS_0* g=-3 r=.8 d=.3', 'mt:doors_door_close g=-7 r=.9 rj=.08', d=0.5, L=-12)
V('zombie', 'break_wooden_door', 2, 'mw:wood_breaking_0[12] r=.8 sh=4000,-9 d=.8', 'mw:wood_slam_0[13] g=-1 r=.8', 'mw:wood_falling_0[2-4] g=-4 at=.2 r=.9', d=1.1, f=0.35, L=-11)
V('zombie', 'destroy_egg', 2, 'vl:mcl_throwing_egg_impact r=.85 rj=.06 lp=6000', 'md:mud_1[0-4] g=-3 r=.9', d=0.5, f=0.18)
V('zombie', 'converted_to_drowned', 1, 'og:undead-moans/undead-3 #1 r=.8 lp=2200', 'og:bubble-sound-effects/bubbles-loop2-amp g=-4 @0-1.3 r=.8', d=1.6, f=0.5)
# The husk: dry as the sand it comes from, higher and hoarser.
V('husk', 'ambient', 5, 'og:undead-moans/undead-[1-4] r=1.05 rj=.04 hp=260', 'cr:breath g=-5 r=.8 lp=5000 hp=600', d=1.4, f=0.35, lp=5000)
V('husk', 'hurt', 4, Z + 'zombieYell[1567] r=1.02 rj=.04 hp=220', 'mt:default_sand_footstep.* g=-7 r=1', d=0.5, lp=6500)
V('husk', 'death', 2, Z + 'zombieDeath[24] r=.92 rj=.03 hp=200', 'og:undead-moans/undead-4 g=-5 r=.95 hp=250', d=1.2, f=0.4, lp=5500)
V('husk', 'step', 5, 'mt:default_sand_footstep.* r=.85 d=.22 lp=5000', 'og:dog-o-sfx/thump g=-4 r=1 rj=.1', d=0.24, f=0.08, L=-16)
same('entity.husk.converted_to_zombie', 'entity.zombie.converted_to_drowned', 1.1)
# The drowned gargle.
V('drowned', 'ambient', 5, 'og:zombie-moans/darsycho__zombie-moans_0 #1-7 r=.86 rj=.04 lp=2600 tr=17,.45', 'og:bubble-sound-effects/bubbles-loop[23]-amp g=-5 @.3-1.6 r=.75', d=1.5, f=0.4, rv=(.5, .2))
V('drowned', 'ambient_water', 4, 'og:zombie-moans/darsycho__zombie-moans_0 #2-6 r=.78 rj=.04 lp=1100', 'og:bubble-sound-effects/bubbles-loop[23]-amp g=-2 @.3-1.8 r=.8 lp=2500', d=1.6, f=0.5, rv=(.9, .35))
V('drowned', 'hurt', 3, Z + 'zombieYell[389] r=.8 rj=.04 lp=3000', 'md:mud_1[0-4] g=-4 r=.9', d=0.55)
V('drowned', 'hurt_water', 3, Z + 'zombieYell[389] r=.72 rj=.04 lp=1200', 'wt:bubble_0[12] g=-2 r=.8', d=0.6, f=0.2, rv=(.6, .3))
V('drowned', 'death', 2, Z + 'zombieDeath[13] r=.72 rj=.03 lp=2600', 'og:water-splash-and-sand-footsteps/drowning_0 #1-2 g=-3 r=.8', d=1.3, f=0.45)
V('drowned', 'death_water', 2, Z + 'zombieDeath[13] r=.66 rj=.03 lp=1100', 'og:bubble-sound-effects/bubbles-loop[23]-amp g=-1 @0-1.3 r=.8 lp=2500', d=1.4, f=0.5, rv=(.9, .35))
V('drowned', 'step', 5, 'r2:sfx100v2_footstep_wet_0* r=.9 d=.2 lp=4000', 'og:dog-o-sfx/thump g=-3 r=1 rj=.1', d=0.22, f=0.08, L=-16)
V('drowned', 'swim', 4, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1 d=.8 lp=2200', d=0.8, a=0.06, f=0.35, L=-19)
V('drowned', 'shoot', 2, 'oc:SWSH_Swoosh_OS_0[25] r=1 d=.4 lp=4500', 'wt:splash_0[69] g=-7 r=1.2', d=0.45)
# Half a villager still: the voice of one, held down.
V('zombie_villager', 'ambient', 5, 'vl:mobs_mc_villager.[3-7] r=.66 rj=.03 lp=2600 dr=2', 'og:undead-moans/undead-[1-4] g=-6 r=.85 lp=2500 d=1', d=1.2, f=0.35)
V('zombie_villager', 'hurt', 3, 'vl:mobs_mc_villager_hurt.* r=.72 rj=.05 dr=2.5 lp=4000', Z + 'zombieYell3 g=-7 r=.9', d=0.5)
V('zombie_villager', 'death', 2, 'vl:mobs_mc_villager_hurt.1 r=.45 rj=.03 dr=2 lp=3000', Z + 'zombieDeath[13] g=-5 r=.85', d=1.1, f=0.4)
shuffle('zombie_villager', 1.12)
V('zombie_villager', 'cure', 1, 'mt:default_item_smoke r=.8 lp=6000', 'vl:mobs_mc_villager_hurt.1 g=-3 r=.6 at=.2 tr=14,.6', 'og:bubble-sound-effects/bubbles-loop2-amp g=-5 @0-1.4', d=1.9, f=0.6)
V('zombie_villager', 'converted', 1, 'mt:default_item_smoke r=1 lp=6000', 'vl:mobs_mc_villager_accept.1 g=-1 r=.95 at=.45', lambda i: at(bell(784, 1, .3, .4), .3) * .4, d=1.5, f=0.5)

# ---- Bones ----
RATTLE = 'og:bones-rattle/[0-9]'


def bones(i, n, spread, seed, r=1.0):
    """A handful of bones knocking together."""
    rng = np.random.default_rng(seed * 50 + i)
    return mix(*[at(resample(_file(f'og:bones-rattle/{rng.integers(0, 10)}', 0, .2), r * rng.uniform(.8, 1.25)) * rng.uniform(.35, 1), t)
                 for t in np.sort(rng.uniform(0, spread, n))])


V('skeleton', 'ambient', 5, lambda i: bones(i, 7, .55, 1), 'vl:mobs_mc_skeleton_random.* g=-3 r=1 rj=.06', d=0.85, f=0.2, sh=(4500, -8))
V('skeleton', 'hurt', 4, lambda i: bones(i, 4, .14, 2, .9), 'vl:mobs_mc_skeleton_hurt g=-3 r=.9 rj=.06', d=0.42, sh=(4000, -9))
V('skeleton', 'death', 2, 'vl:mobs_mc_skeleton_death r=.95 rj=.04', lambda i: bones(i, 12, .8, 3, .85), d=1.1, f=0.3, sh=(4500, -7))
V('skeleton', 'step', 5, RATTLE + ' r=.85 rj=.08', 'og:dog-o-sfx/thump g=-7 r=1.4 rj=.1', d=0.16, f=0.06, L=-17, sh=(3500, -8))
same('entity.skeleton.shoot', 'entity.arrow.shoot', 0.98)
V('skeleton', 'converted_to_stray', 1, lambda i: bones(i, 14, .9, 9, .9), 'cb:Ice_/Spell_/Impact_/4* g=-4 lp=6000', d=1.6, f=0.5)
# The stray: the same bones in a cold wind.
V('stray', 'ambient', 5, lambda i: bones(i, 6, .7, 4, .72), 'og:windy-ambient-noise/windy_ambiance_0 g=-5 @8-9.4 r=1.2 hp=400 lp=3500 a=.3', 'cr:breath g=-8 r=.65 hp=500', d=1.2, a=0.02, f=0.4, rv=(.8, .3))
V('stray', 'hurt', 3, lambda i: bones(i, 4, .16, 5, .72), 'cr:breath g=-4 r=1.1 hp=600 d=.35', d=0.45, rv=(.5, .25))
V('stray', 'death', 2, lambda i: bones(i, 12, .9, 6, .68), 'cr:breath g=-3 r=.55 hp=350', d=1.3, f=0.4, rv=(.9, .35))
V('stray', 'step', 5, RATTLE + ' r=.7 rj=.08', 'oc:FEETHmn_ShoeSnowRun_OS_0* g=-3 r=1 d=.15 lp=4000', d=0.17, f=0.06, L=-17, sh=(3500, -8))
# The bogged: wet moss and mushrooms on them.
V('bogged', 'ambient', 5, lambda i: bones(i, 5, .6, 7, .62), 'md:mud_0[1-8] g=-5 r=.8 lp=3000', 'og:mutant-frog/mutant_frog-1 g=-8 r=.9 @0-.5 lp=1800', d=0.95, f=0.25, lp=5500)
V('bogged', 'hurt', 3, lambda i: bones(i, 4, .15, 8, .62), 'md:mud_1[0-4] g=-2 r=.9', d=0.42, lp=6000)
V('bogged', 'death', 2, lambda i: bones(i, 11, .8, 11, .6), 'md:mud_0[1-8] g=-2 r=.65 lp=3000', d=1.2, f=0.4, lp=5500)
V('bogged', 'step', 5, RATTLE + ' r=.65 rj=.08 lp=4500', 'r2:sfx100v2_footstep_wet_0* g=-3 r=1 d=.15 lp=3500', d=0.18, f=0.06, L=-17)
same('entity.bogged.shear', 'entity.sheep.shear', 1.05)

# ---- Things with too many legs ----
# Java's spider hisses and chitters, low for so small a thing.
V('spider', 'ambient', 4, 'vl:mobs_mc_spider_random r=1.15 rj=.08', 'c2:bug_0[5689] g=-6 r=.55 lp=5000', 'oc:HMNBrth_MaleBreathing_OS_01 #2-5 g=-6 r=1.3 hp=900 lp=5500 d=.6', d=0.8, f=0.2)
V('spider', 'hurt', 3, 'vl:mobs_mc_spider_hurt.* r=.72 rj=.06 sh=4000,-10', 'c2:bug_0[78] g=-5 r=.7 lp=5000', d=0.5)
V('spider', 'death', 2, 'vl:mobs_mc_spider_death r=.9 rj=.05', 'vl:mobs_mc_spider_hurt.3 g=-7 r=.55 sh=3500,-9', d=1.1, f=0.35)
V('spider', 'step', 5, lambda i: mix(*[at(resample(_file('mw:wood_cracking_0%d' % ((i + j) % 4 + 1), 0, .05), 1.2 + .12 * j), .045 * j) * (1 - .15 * j) for j in range(3)]), 'oc:FEETHmn_ShoeGrassRun_OS_0* g=-5 r=1.5 d=.12 lp=4000', d=0.17, f=0.05, L=-18, lp=5000)
V('cave_spider', 'ambient', 3, 'vl:mobs_mc_spider_random r=1.75 rj=.08', 'c2:bug_0[5689] g=-3 r=.9 lp=6500', d=0.55, f=0.15)
V('cave_spider', 'hurt', 3, 'vl:mobs_mc_spider_hurt.* r=1.05 rj=.06 sh=4500,-9', 'cr:bug_0[134] g=-4 r=1', d=0.36)
V('cave_spider', 'death', 2, 'vl:mobs_mc_spider_death r=1.4 rj=.05', 'vl:mobs_mc_spider_hurt.3 g=-6 r=.8 sh=4000,-9', d=0.8, f=0.25)
same('entity.cave_spider.step', 'entity.spider.step', 1.3, .8)
V('silverfish', 'ambient', 4, 'c2:bug_1[0-3] r=.95 rj=.05', 'og:hedgehog-examples/ex[13] g=-9 r=1.8 @.2-.9 d=.3 hp=500', d=0.36, L=-17)
V('silverfish', 'hurt', 3, 'cr:bug_0[24] r=1.15 rj=.06', 'og:thwack-sounds/thwack-0[27] g=-9 r=1.7', d=0.3, L=-16)
V('silverfish', 'death', 2, 'cr:bug_02 r=.75 rj=.05 gl=-5', 'md:mud_1[04] g=-5 r=1.3', d=0.5, f=0.18, L=-16)
V('silverfish', 'step', 4, 'og:hedgehog-examples/ex[135] r=2.2 @.2-.9 #* d=.12 hp=500 lp=7000', d=0.12, f=0.05, L=-21)
V('endermite', 'ambient', 4, 'c2:bug_0[6-9] r=1.25 rj=.05 rg=310,.45', d=0.3, L=-17, rv=(.3, .2))
V('endermite', 'hurt', 3, 'c2:bug_0[57] r=1.5 rj=.05 rg=420,.45', 'og:thwack-sounds/thwack-0[27] g=-9 r=1.8', d=0.26, L=-16)
V('endermite', 'death', 2, 'c2:bug_07 r=.85 rj=.05 rg=250,.5 gl=-7', 'vl:mobs_mc_enderman_teleport_src g=-7 r=1.7', d=0.5, f=0.2, L=-16)
V('endermite', 'step', 4, 'c2:bug_1[0-3] r=2.1 d=.09 lp=7000', d=0.1, f=0.04, L=-22)

# ---- Creeping, bouncing, laughing ----
# No creepers walk here yet; the hiss is that of TNT, a burning fuse.
V('slime', 'squish', 5, 'wt:slime_0[4-9] r=.82 rj=.05 lp=5000 d=.4', 'md:mud_1[0-4] g=-4 r=.75', d=0.42, f=0.15)
V('slime', 'jump', 4, 'og:slime-jump-effect/slime_jump r=.72 rj=.06', 'wt:slime_1[0356] g=-1 r=.85 lp=5000 d=.4', d=0.45, f=0.15)
V('slime', 'attack', 3, 'vl:green_slime_attack #1-3 r=.85 rj=.05 lp=6000', 'og:thwack-sounds/thwack-0[267] g=-5', d=0.42)
V('slime', 'hurt', 3, 'vl:green_slime_damage r=.75 rj=.08 lp=6000', 'c2:slime_0[1378] g=-1 r=.9 lp=5000 d=.35', d=0.4)
V('slime', 'death', 2, 'vl:green_slime_death r=.75 rj=.05 lp=5500', 'c2:slime_0[28] g=-3 r=.7', d=0.75, f=0.25)
for s in ('squish', 'jump', 'hurt', 'death'):
    same(f'entity.slime.{s}_small', f'entity.slime.{s}', 1.45, .8)
WITCH = 'vl:vl_witch_'
V('witch', 'ambient', 4, lambda i: _file('vl:vl_witch_laugh' + ('.2' if i > 1 else ''), [0, 1.2, .1, 1.4][i], 1.1), 'vl:mobs_mc_villager.[5-7] g=-16 r=1.15', d=1.0, f=0.25)
V('witch', 'hurt', 3, WITCH + 'hit.[12] r=1 rj=.05', d=0.55)
V('witch', 'death', 2, WITCH + 'death r=.92 rj=.04', d=1.4, f=0.4)
V('witch', 'drink', 3, 'og:bubble-sound-effects/bubbles-single[123] r=.85', 'wt:bubble_0[12] g=-3 r=.75 at=.1', WITCH + 'hit.2 g=-14 r=1.2 at=.2 d=.2', d=0.4, L=-16)
V('witch', 'throw', 3, 'oc:WHSH_WhooshSmall_OS_0* r=.9 hp=200', WITCH + 'hit.[12] g=-6 r=1.15 d=.25', d=0.36, L=-16)


# ---- Out of the End and out of the sky ----
def warped(x, seed, depth=.18):
    """A voice whose pitch slips about, as if the air were folded."""
    rng = np.random.default_rng(seed)
    n = len(x)
    k = np.interp(np.arange(n), np.linspace(0, n, 9), 1 + depth * rng.uniform(-1, 1, 9))
    pos = np.cumsum(k)
    pos *= (n - 1) / pos[-1]
    return np.interp(pos, np.arange(n), x)


def ender(ref, a, b, r, seed):
    """Backwards speech, half an octave down and folded over itself."""
    x = _file(ref, a, b - a)[::-1]
    x = resample(x, r)
    y = warped(x, seed)
    return mix(y, at(resample(y, .94), .035) * .6, at(resample(y, 1.5), .06) * .18)


MEN = [('oc:VOXMale_GroanCreepy_OS_01', .2, 1.3), ('oc:VOXMale_GroanCreepy_OS_01', 1.6, 2.8), ('oc:CREAHmn_OgreEffort_OS_01', 0, .8), ('oc:VOXFem_GroanCreepy_OS_01', .5, 1.5), ('oc:VOXMale_GroanCreepy_OS_01', 3, 4.2)]
V('enderman', 'ambient', 5, lambda i: ender(*MEN[i], .72 + .05 * i, i), d=1.3, a=0.03, f=0.4, rv=(.9, .35), lp=4500)
V('enderman', 'hurt', 4, lambda i: ender('oc:CREAHmn_OgreHurt_OS_0%d' % (i % 3 + 1), 0, .7, 1.05 + .06 * i, 20 + i), 'og:thwack-sounds/thwack-0[267] g=-9', d=0.6, f=0.2, rv=(.5, .3), lp=5500)
V('enderman', 'death', 2, lambda i: ender('oc:CREAHmn_OgreDeath_OS_0%d' % (i + 1), .1, 1.6, .8, 30 + i), d=1.7, f=0.6, rv=(1.2, .4), lp=4500)
V('enderman', 'scream', 2, lambda i: ender('oc:CREAHmn_TrollDeathScream_OS_01', .1 + .4 * i, 1.6 + .4 * i, .82, 40 + i), lambda i: ender('oc:CREAHmn_OgreDeathScream_OS_01', 0, 1.6, .7, 50 + i) * .7, d=1.9, f=0.6, rv=(1.1, .35), lp=6000)
V('enderman', 'stare', 1, lambda i: ender('oc:VOXWhsp_WhispersCreepy_OS_01', .3, 3.4, .75, 60), 'oc:DSGNDron_DroneCreepy_OS_01 g=-7 @6-10 r=1.4 a=1.5', d=3.6, a=0.6, f=0.9, L=-16, rv=(1.2, .4), lp=4500)
V('enderman', 'teleport', 3, 'vl:mobs_mc_enderman_teleport_src r=1 rj=.06', 'vl:mcl_portals_teleport g=-4 r=1.7 rj=.05 d=.6', lambda i: fades(tone(620 - 60 * i, .4, 'tri', .3), .004, .3) * .35, d=0.75, f=0.35, rv=(.6, .3))
V('phantom', 'ambient', 4, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 r=.62 rj=.05 lp=5000', 'og:solo-seagull-sound-effects/Seagull_/Ambient_/[3-6] g=-5 r=.5 lp=3500 d=1.2', d=1.3, f=0.45, rv=(1.0, .4))
V('phantom', 'swoop', 3, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 r=.85 rj=.06', 'oc:WHSH_WhooshMedium_OS_0* g=-1 r=.55 d=.9', d=1.1, f=0.4, rv=(.7, .3))
V('phantom', 'bite', 2, 'og:dog-o-sfx/chomp r=.8 rj=.05', 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 g=-5 r=1.1 d=.3', d=0.42)
V('phantom', 'flap', 4, 'og:dragon-flap-0/dragonflap #1-2 r=1.3 rj=.08 dr=2.5 hp=90', 'kr:cloth[13] g=-3 r=.7 lp=2500', d=0.5, f=0.2, L=-17)
V('phantom', 'hurt', 3, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 r=.95 rj=.08 d=.45', 'og:solo-seagull-sound-effects/Seagull_/Ambient_/[34] g=-6 r=.8 d=.4', d=0.5, rv=(.5, .3))
V('phantom', 'death', 2, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 r=.5 rj=.04 lp=4500', 'og:solo-seagull-sound-effects/Seagull_/Big_/Ambient g=-5 r=.45', d=1.6, f=0.6, rv=(1.0, .4))
