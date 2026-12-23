"""The Nether: its mobs, its portals and the air of its five biomes."""
import numpy as np
from dsp import SR, at, bell, fades, filt, looped, mix, noise, resample, reverb, shelf, swell, tone
from recipe import E, group, same
from world import _file
from monsters import bones, warped

group('nether', 'hostile')


def V(mob, sound, n, *layers, **k):
    E(f'entity.{mob}.{sound}', n, *layers, **{'f': 0.14, 'L': -14, 'hp': 70, **k})


# ---- Ghasts: a cat asleep in an enormous room, and the same cat scalded ----
MEW = 'og:cat-purr-meow/cat_softmew'
KIT = 'og:kitten-mew/kitten_mew-1'
FAR = dict(rv=(2.2, .5), lp=6000, f=0.8)
V('ghast', 'ambient', 5, MEW + ' #1-3 r=.84 rj=.12 vb=5,.02', KIT + ' g=-9 r=.55 rj=.1 at=.2', d=1.6, L=-13, **{**FAR, 'f': .5})
V('ghast', 'hurt', 4, 'an:animalia_cat_hurt r=1.25 rj=.12', 'og:baby-animals-sounds-pack/Bleat g=-10 r=1.2 @0-.4', d=0.7, L=-13, rv=(1.6, .4), lp=7000)
V('ghast', 'death', 2, 'an:animalia_cat_hurt r=.9 rj=.05', KIT + ' g=-3 r=.7 at=.15 gl=-6', d=1.5, L=-13, **{**FAR, 'f': .6})
V('ghast', 'warn', 2, KIT + ' r=1.1 rj=.08 gl=5 dr=2 d=.55', d=0.6, L=-13, rv=(1.2, .35))
V('ghast', 'shoot', 3, 'cb:Fire_/Spell_/Impact_/3* r=1.15 rj=.06 d=1 hp=120', 'an:animalia_cat_hurt g=-7 r=1.4 d=.3', 'rp:spell_fire_07 g=-2 r=.9', d=1.1, f=0.45, L=-12)
V('happy_ghast', 'ambient', 4, 'cr:cute_0[2389] r=.62 rj=.05 vb=4,.015', KIT + ' g=-8 r=.6 rj=.08 lp=3500', d=1.2, cat='friendly', rv=(1.0, .35), lp=5000)
V('happy_ghast', 'hurt', 3, 'cr:cute_0[179] r=.7 rj=.06 d=.5', 'an:animalia_cat_hurt g=-8 r=.8 lp=4000', d=0.6, cat='friendly', rv=(.7, .3))
V('happy_ghast', 'death', 2, 'cr:cute_02 r=.42 rj=.04', MEW + ' #1 g=-4 r=.55', d=1.6, f=0.6, cat='friendly', rv=(1.2, .4))
V('happy_ghast', 'riding', 1, 'og:windy-ambient-noise/windy_ambiance_0 @10-15 r=1 lp=2500', d=3.0, a=0.8, f=1.2, L=-20, cat='friendly')
V('happy_ghast', 'harness_goggles_down', 2, 'kr:handleSmallLeather* r=.85', 'ku:switch1[79] g=-6 r=1.2 at=.12', d=0.4, cat='friendly')
V('happy_ghast', 'harness_goggles_up', 2, 'kr:handleSmallLeather* r=1.1', 'ku:switch1[79] g=-6 r=1.5 at=.08', d=0.36, cat='friendly')
V('happy_ghast', 'equip', 2, 'kr:beltHandle* r=.85 sh=3000,-12', 'kr:cloth[13] g=-1 r=.8', d=0.55, cat='friendly')
V('happy_ghast', 'unequip', 2, 'kr:beltHandle* r=1.05 sh=3000,-12', 'kr:cloth[13] g=-3 r=1.05', d=0.45, cat='friendly')
V('ghastling', 'ambient', 4, 'cr:cute_0[2389] r=1.15 rj=.06', KIT + ' g=-7 r=1.25 rj=.08', d=0.55, cat='friendly', rv=(.5, .25))
V('ghastling', 'hurt', 3, 'cr:cute_0[179] r=1.4 rj=.06 d=.3', d=0.34, cat='friendly')
V('ghastling', 'death', 2, 'cr:cute_02 r=.85 rj=.05', KIT + ' g=-5 r=1 gl=-6', d=0.8, f=0.3, cat='friendly')
V('ghastling', 'spawn', 1, 'og:pop-sounds/pop1 r=.8', 'cr:cute_08 g=-1 r=1.2 at=.12', 'wt:bubble_01 g=-5 r=1.1', d=0.8, f=0.25, cat='friendly', rv=(.6, .3))
E('block.dried_ghast.ambient', 3, KIT + ' g=-4 r=.62 rj=.1 lp=1800', 'og:windy-ambient-noise/windy_ambiance_0 @10-12 g=-14 lp=1500 d=.7', d=0.8, a=0.05, f=0.3, L=-20, cat='effects')
E('block.dried_ghast.ambient_water', 3, 'og:bubble-sound-effects/bubbles-single[123] r=.9', KIT + ' g=-9 r=.8 rj=.1 lp=2500', d=0.7, f=0.25, L=-18, cat='effects')
E('block.dried_ghast.transition', 2, 'og:bubble-sound-effects/bubbles-loop2-amp @0-.9 r=.9', 'cr:cute_0[79] g=-6 r=.8 lp=3500 at=.2', d=1.0, f=0.35, L=-17, cat='effects')

# ---- Blazes: breath through hot iron ----
IRON = 'mw:metal_sheet_0[1346]'
V('blaze', 'ambient', 4, 'oc:HMNBrth_MaleBreathing_OS_01 #1-8 r=.62 lp=2600 d=1.2', IRON + ' g=-9 r=.6 lp=3500 at=.1', 'mw:misc_0[467] g=-12 r=.5 lp=2500', d=1.4, a=0.04, f=0.45, rv=(.8, .25))
V('blaze', 'burn', 3, 'mt:fire_small @1-5 r=1.2 rj=.08 d=1.4', 'og:synthesized-fire-sound-effect/fire_sound_effect_0 g=-6 @1-3', d=1.4, a=0.1, f=0.5, L=-18)
V('blaze', 'hurt', 4, 'mw:metal_hit_0[356] r=.75 rj=.05 lp=5000', 'mw:metal_sheet_05 g=-2 r=.9 rj=.08', 'cr:breath g=-6 r=.8', d=0.5, f=0.18)
V('blaze', 'death', 2, 'mw:metal_falling_01 r=.75 rj=.04 lp=5000 d=1.2', 'oc:HMNBrth_MaleBreathing_OS_01 #3-4 g=0 r=.45 lp=2200', 'mt:default_item_smoke g=-8 r=.7', d=1.5, f=0.6, rv=(.8, .25))
V('blaze', 'shoot', 3, 'cb:Fire_/Spell_/Impact_/5* r=1.4 rj=.06 d=.7 hp=130', 'rp:spell_fire_0[156] g=-6 r=.9 lp=6000', d=0.8, f=0.35, L=-13)

# ---- Wither skeletons: the bones again, an octave down, with stone in them ----
V('wither_skeleton', 'ambient', 4, lambda i: bones(i, 6, .7, 12, .5), 'vl:mobs_mc_skeleton_random.* g=-3 r=.62 lp=3500', 'cr:breath g=-8 r=.5', d=1.2, f=0.35, rv=(.8, .3))
V('wither_skeleton', 'hurt', 4, lambda i: bones(i, 4, .16, 13, .5), 'vl:mobs_mc_skeleton_hurt g=-4 r=.6 rj=.06 lp=4500', 'mw:wood_hit_08 g=-7 r=.6', d=0.5, rv=(.5, .25))
V('wither_skeleton', 'death', 2, lambda i: bones(i, 12, 1.0, 14, .48), 'vl:mobs_mc_skeleton_death g=-2 r=.6 rj=.04 lp=4000', d=1.6, f=0.5, rv=(1.0, .3))
V('wither_skeleton', 'step', 5, 'og:bones-rattle/[0-9] r=.5 rj=.08 lp=4500', 'og:dog-o-sfx/thump g=-2 r=.95 rj=.1', d=0.2, f=0.07, L=-16)

# ---- Magma cubes: slime with a crust ----
V('magma_cube', 'squish', 4, 'wt:slime_1[0356] r=.62 lp=3500 d=.45', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-5 r=.8 lp=3000 d=.35', 'mt:default_item_smoke g=-14 r=1.2', d=0.5, f=0.18)
V('magma_cube', 'jump', 3, 'og:slime-jump-effect/slime_jump r=.5 rj=.05', 'md:mud_1[0-4] g=-1 r=.6 lp=3000', 'mt:default_item_smoke g=-12 r=1 d=.4', d=0.55, f=0.2)
V('magma_cube', 'hurt', 3, 'vl:green_slime_damage r=.5 rj=.06 lp=4000', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-3 r=.95 d=.35', d=0.45)
V('magma_cube', 'death', 2, 'vl:green_slime_death r=.52 rj=.04 lp=4000', 'mt:default_item_smoke g=-6 r=.8 lp=5000', d=1.0, f=0.35)
for s in ('squish', 'hurt', 'death'):
    same(f'entity.magma_cube.{s}_small', f'entity.magma_cube.{s}', 1.4, .8)

# ---- Piglins: pigs that nearly speak ----
PIG = 'an:animalia_pig.[12]'
OINK = 'og:goblin-feast/goblinseating'
V('piglin', 'ambient', 5, PIG + ' r=.82 rj=.1', 'cr:grunt_0[1-5] g=-3 r=.85 rj=.06', d=0.6)
V('piglin', 'angry', 4, 'oc:ANMLFarm_PigSqueal_OS_0* r=.72 rj=.05 d=.55 lp=5500', 'cr:grunt_0[45] g=-3 r=.8 dr=2', d=0.65)
V('piglin', 'admiring_item', 3, 'cr:cute_0[2389] g=-4 r=.6 rj=.05 d=.6', PIG + ' r=1.05 rj=.08 gl=4', d=0.75, f=0.2)
V('piglin', 'jealous', 3, PIG + ' r=1.2 rj=.08 gl=5 d=.35', 'cr:grunt_0[123] g=-3 r=1.05 at=.2', d=0.65)
V('piglin', 'celebrate', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=1 rj=.06 @0-.35 lp=6500', PIG + ' g=0 r=1.15 rj=.08 at=.26', 'cr:grunt_04 g=-5 r=1.1 at=.5', d=0.95, f=0.2)
V('piglin', 'retreat', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=1.1 rj=.06 d=.6 lp=6500 tr=13,.5', d=0.65)
V('piglin', 'hurt', 4, 'an:animalia_pig_hurt r=.82 rj=.07', 'cr:hurt_0[145] g=-5 r=.9', d=0.45)
V('piglin', 'death', 2, 'an:animalia_pig_death r=.75 rj=.05', 'cr:grunt_05 g=-4 r=.75', d=1.0, f=0.35)
V('piglin', 'converted_to_zombified', 1, 'oc:ANMLFarm_PigSqueal_OS_01 r=.6 d=1 lp=4000 tr=11,.6', 'og:undead-moans/undead-1 g=-2 r=.8 at=.4', 'mt:default_item_smoke g=-9', d=1.9, f=0.6)
V('baby_piglin', 'ambient', 3, PIG + ' r=1.35 rj=.08', 'cr:cute_0[79] g=-7 r=1', d=0.42)
V('piglin', 'step', 5, 'mw:wood_hit_0[789] r=.9 rj=.08 d=.12 lp=4000', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=-2 r=.9 d=.18 lp=4000', d=0.2, f=0.07, L=-15, hp=100)
V('piglin_brute', 'ambient', 4, PIG + ' r=.6 rj=.06 dr=1.8', 'cr:grunt_0[1-5] g=-1 r=.62 rj=.05', d=0.85, f=0.2)
V('piglin_brute', 'angry', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=.5 rj=.05 d=.8 lp=4500 dr=2', 'og:bear-growls/bear_0* g=-4 r=.95 d=.7', d=0.9, f=0.25, L=-13)
V('piglin_brute', 'hurt', 3, 'an:animalia_pig_hurt r=.6 rj=.05', 'cr:hurt_0[145] g=-3 r=.68', d=0.55)
V('piglin_brute', 'death', 2, 'an:animalia_pig_death r=.55 rj=.04', 'cr:grunt_05 g=-2 r=.55', d=1.4, f=0.5)
V('piglin_brute', 'step', 5, 'mw:wood_hit_0[789] r=.72 rj=.08 d=.14 lp=3500', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=0 r=.75 d=.2 lp=3500', d=0.22, f=0.08, L=-14, hp=90)
same('entity.piglin_brute.converted_to_zombified', 'entity.piglin.converted_to_zombified', .8)
# Zombified: the pig is there, the wits are not.
V('zombified_piglin', 'ambient', 5, 'vl:mobs_mc_zombiepig_random.1 r=1 rj=.06 dr=2 hp=110', PIG + ' g=-3 r=.7 lp=2800 tr=15,.4', d=0.85, f=0.25)
V('zombified_piglin', 'angry', 3, 'vl:mobs_mc_zombiepig_war_cry.1 r=1.1 rj=.06 dr=2.5 hp=120', 'oc:ANMLFarm_PigSqueal_OS_0* g=-5 r=.65 d=.7 lp=4000', d=1.0, f=0.25, L=-13)
V('zombified_piglin', 'hurt', 3, 'vl:mobs_mc_zombiepig_hurt.* r=1.1 rj=.05 dr=2 hp=130', 'an:animalia_pig_hurt g=-5 r=.72 lp=4000', d=0.6)
V('zombified_piglin', 'death', 2, 'vl:mobs_mc_zombiepig_death.* r=.9', 'an:animalia_pig_death g=-4 r=.65 lp=3500', d=1.1, f=0.4)
same('entity.zombified_piglin.step', 'entity.zombie.step', .95)

# ---- Hoglins and zoglins: boars as big as a horse ----
V('hoglin', 'ambient', 4, PIG + ' r=.52 rj=.06 dr=2', 'og:bear-growls/bear_0* g=-6 r=1.05 d=.8 lp=3000', d=1.1, f=0.3, hp=55)
V('hoglin', 'angry', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=.45 rj=.05 lp=4500 dr=2.5 d=1', 'og:bear-growls/bear_0* g=-2 r=1.1', d=1.2, f=0.35, L=-13, hp=55)
V('hoglin', 'attack', 3, 'og:dog-o-sfx/chomp r=.62 rj=.05', 'oc:ANMLFarm_PigSqueal_OS_0* g=-3 r=.6 d=.35 lp=4500', 'oc:FGHTImpt_PunchHarder_OS_0* g=-2 r=.8 d=.35', d=0.55, L=-12)
V('hoglin', 'hurt', 3, 'an:animalia_pig_hurt r=.52 rj=.06 dr=1.8', 'vl:mobs_mc_bear_hurt.1 g=-5 r=1.2 d=.5', d=0.65, hp=60)
V('hoglin', 'death', 2, 'an:animalia_pig_death r=.45 rj=.04', 'og:bear-growls/bear_01 g=-3 r=.8 lp=3000', d=1.7, f=0.6, hp=55)
V('hoglin', 'retreat', 2, 'oc:ANMLFarm_PigSqueal_OS_0* r=.68 rj=.05 d=.9 lp=5000 tr=10,.5', PIG + ' g=-4 r=.6', d=1.0, f=0.3)
V('hoglin', 'converted_to_zombified', 1, 'oc:ANMLFarm_PigSqueal_OS_01 r=.4 lp=3000 tr=9,.6 d=1.4', 'og:undead-moans/undead-1 g=-2 r=.6 at=.5', 'mt:default_item_smoke g=-9 r=.8', d=2.3, f=0.8)
V('hoglin', 'step', 5, 'mw:wood_hit_0[789] r=.62 rj=.08 d=.16 lp=3000', 'oc:FEETHmn_ShoeDirtRun_OS_0* g=1 r=.68 d=.24 lp=3000', 'og:dog-o-sfx/thump g=-1 r=.8 rj=.08', d=0.26, f=0.1, L=-13, hp=70)
V('zoglin', 'ambient', 4, PIG + ' r=.46 rj=.05 dr=2.5 tr=13,.5 lp=3000', 'og:undead-moans/undead-[1-4] g=-4 r=.6 lp=2200 d=1.2', d=1.3, f=0.4, hp=55)
V('zoglin', 'angry', 3, 'oc:ANMLFarm_PigSqueal_OS_0* r=.4 rj=.05 lp=3500 dr=3 tr=17,.5 d=1.1', 'og:zombie-skeleton-monster-voice-effects/zombieDeath[13] g=-3 r=.6', d=1.3, f=0.4, L=-13, hp=55)
V('zoglin', 'attack', 3, 'og:dog-o-sfx/chomp r=.55 rj=.05', 'og:zombie-skeleton-monster-voice-effects/zombieYell[237] g=-3 r=.6 lp=4000', 'oc:FGHTImpt_PunchHarder_OS_0* g=-2 r=.75 d=.35', d=0.6, L=-12)
V('zoglin', 'hurt', 3, 'an:animalia_pig_hurt r=.46 rj=.05 dr=2.5 lp=3500', 'og:zombie-skeleton-monster-voice-effects/zombieYell[159] g=-5 r=.65', d=0.7, hp=60)
V('zoglin', 'death', 2, 'an:animalia_pig_death r=.4 rj=.04 lp=3000', 'og:undead-moans/undead-2 g=-2 r=.55', d=2.0, f=0.8, hp=55)
same('entity.zoglin.step', 'entity.hoglin.step', .92)

# ---- Striders: they warble, they purr, they shiver ----


def warble(i, f0, f1, d, rate, depth, seed=0):
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    k = (f0 + (f1 - f0) * t) * (1 + depth * np.sin(2 * np.pi * rate * d * t)) * (1 + .02 * i)
    ph = 2 * np.pi * np.cumsum(k) / SR
    x = np.sin(ph) + .45 * np.sin(2 * ph) + .2 * np.sin(3 * ph)
    return filt(x * np.sin(np.pi * t) ** .5 * (.75 + .25 * np.sin(2 * np.pi * rate * 2 * d * t)), 'low', 3500) * .25


V('strider', 'ambient', 5, lambda i: warble(i, 330 + 50 * i, 260 + 90 * (i % 2), .7 + .1 * i, 9 + i, .16), 'og:mutant-frog/mutant_frog-1 g=-6 r=1.25 rj=.1 @0-.7 lp=3000', 'cr:cute_0[2379] g=-9 r=.7', d=1.1, f=0.3, cat='friendly', rv=(.6, .25))
V('strider', 'happy', 4, lambda i: mix(warble(i, 420, 620, .35, 14, .1), at(warble(i, 520, 760, .4, 15, .1), .3)), 'cr:cute_0[2379] g=-6 r=.95', d=0.8, cat='friendly', rv=(.5, .25))
V('strider', 'retreat', 3, lambda i: warble(i, 640, 300, .7, 17, .22), 'cr:cute_0[179] g=-6 r=.8 tr=16,.6', d=0.8, cat='friendly', rv=(.5, .25))
V('strider', 'hurt', 3, lambda i: warble(i, 560, 360, .3, 18, .2), 'cr:cute_0[179] g=-4 r=.75 d=.3', 'og:mutant-frog/mutant_frog-1 g=-7 r=1.7 @0-.4', d=0.4, cat='friendly')
V('strider', 'death', 2, lambda i: warble(i, 480, 150, 1.1, 8, .2), 'og:mutant-frog/mutant_frog-1 g=-4 r=.95 @0-1', d=1.3, f=0.5, cat='friendly', rv=(.6, .3))
V('strider', 'eat', 3, 'og:7-eating-crunches/crunch.[2-7] r=.9 d=.25 lp=4000', 'og:mutant-frog/mutant_frog-1 g=-12 r=1.5 @0-.3', d=0.32, L=-16, cat='friendly')
V('strider', 'step', 4, 'og:dog-o-sfx/thump r=1.15 rj=.08', 'md:mud_1[0-4] g=-6 r=1.1 lp=2500 d=.14', d=0.16, f=0.06, L=-17, hp=100, cat='friendly')
V('strider', 'step_lava', 4, 'md:mud_0[1-8] r=.62 lp=1800 d=.35', 'wt:bubble_0[12] g=-5 r=.6 lp=1500', d=0.38, f=0.15, L=-17, cat='friendly')
same('entity.strider.saddle', 'item.saddle.equip')

# ---- Portals ----


def vortex(d, seed, low=62, sweep=.35):
    """What a portal is made of: tones a little apart that wander, and wind blown through them."""
    n = int(d * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    x = np.zeros(n)
    for j, m in enumerate((1, 1.498, 2.01, 2.99, 4.03, 5.98)):
        slow = np.interp(t, np.linspace(0, d, int(d * 1.4) + 3), rng.uniform(-1, 1, int(d * 1.4) + 3))
        ph = 2 * np.pi * np.cumsum(low * m * (1 + .035 * slow + sweep * .06 * np.sin(2 * np.pi * (.31 + .07 * j) * t + j))) / SR
        x += np.sin(ph + 1.2 * np.sin(ph * .5)) * (.6 + .4 * np.sin(2 * np.pi * (.5 + .23 * j) * t + rng.uniform(0, 6))) / (1 + j) ** .7
    air = noise(d, seed)
    out = np.zeros(n)
    step = 2048
    # Wind whose colour circles round, cut in short pieces that overlap.
    win = np.hanning(2 * step)
    for a in range(0, n - 2 * step, step):
        f = 700 + 520 * np.sin(2 * np.pi * .42 * a / SR + seed) + 170 * np.sin(2 * np.pi * 1.1 * a / SR) + 120
        out[a:a + 2 * step] += filt(air[max(0, a - 512):a + 2 * step], 'band', (f * .75, f * 1.35))[-2 * step:] * win
    return x * .16 + out * 1.6


group('nether', 'effects')
E('block.portal.ambient', 3, lambda i: vortex(5.2, 5 + i, 58 + 5 * i), d=5.0, a=0.9, f=1.6, L=-17, rv=(1.5, .3), lp=4200, hp=45)
E('block.portal.trigger', 1, lambda i: vortex(4.6, 21, 74, .9) * np.linspace(.35, 1, int(4.6 * SR)), lambda i: at(filt(warped(_file('oc:VOXWhsp_WhispersCreepyReverb_OS_01', .5, 3.2)[::-1], 3, .3), 'low', 2500), .8) * .5, d=4.6, a=1.2, f=0.9, L=-15, rv=(1.8, .35), lp=5000, hp=45)
E('block.portal.travel', 1, lambda i: vortex(6.5, 33, 49, 1.6), 'oc:MAGSpel_MagicSpell_OS_02 g=-2 r=.55 lp=3500', 'oc:DSGNDron_DroneCreepy_OS_02 g=-4 @10-17 r=.9 a=.8', lambda i: at(resample(_file('vl:mcl_portals_teleport', 0, 2.7), .5), .2) * .6, d=6.5, a=0.05, f=3.6, L=-13, rv=(2.4, .4), lp=5000, hp=40)
E('block.portal.light', 1, 'cb:Fire_/Spell_/Impact_/2* g=-1 r=1 d=1.6 hp=70', lambda i: vortex(2.6, 44, 66, 1) * swell(2.6, .15), 'oc:MAGSpel_MagicSpell_OS_01 g=-5 r=1.1', d=2.7, f=1.4, L=-14, rv=(1.4, .3))
E('block.portal.break', 2, 'mt:default_break_glass.* r=.62 rj=.05 sh=4000,-9', 'oc:MAGSpel_MagicSpell_OS_01 g=-6 r=.8 rev d=.9', lambda i: vortex(1.2, 50 + i, 90, 1.4) * np.linspace(1, 0, int(1.2 * SR)), d=1.3, f=0.6, L=-15, rv=(1.2, .3))

# ---- What the sand of the dead gives back ----
SOULS = [('oc:VOXFem_GroanCreepy_OS_01', .4, 1.6), ('oc:VOXMale_GroanCreepy_OS_01', 2.2, 3.4), ('oc:VOXWhsp_WhispersCreepy_OS_01', .5, 1.7), ('oc:VOXFem_GroanCreepy_OS_01', 2.0, 3.2), ('oc:VOXWhsp_WhispersCreepy_OS_01', 2.6, 3.8)]
E('particle.soul_escape', 5, lambda i: warped(_file(SOULS[i][0], SOULS[i][1], SOULS[i][2] - SOULS[i][1]), i, .12), d=1.2, a=0.2, f=0.6, L=-20, hp=350, lp=3200, rv=(1.6, .5))

# ---- The air of the Nether ----
# Every biome has a bed that never ends, things now and then, and once in a long while something worse.
group('ambience', 'ambient')


def air(ref, a, d, r=1.0, lp=6000, hp=30, g=0.0):
    """A stretch of a recording, slowed, for a bed."""
    x = resample(_file(ref, a, d * r + .2), r)
    x = filt(filt(x, 'low', lp), 'high', hp)
    return x / (np.sqrt(np.mean(x ** 2)) + 1e-9) * .08 * 10 ** (g / 20)


def surge(x, periods, depth, seed):
    """Louder and softer in long waves."""
    t = np.linspace(0, 1, len(x))
    rng = np.random.default_rng(seed)
    w = sum(np.sin(2 * np.pi * (p * t + rng.uniform(0, 1))) for p in periods) / len(periods)
    return x * (1 - depth / 2 + depth / 2 * w)


def bed(d, *parts):
    n = int(d * SR)
    return mix(*[p[:n] for p in parts])


T, C = 24, 5
N = T + C
DRONE1, DRONE2 = 'oc:DSGNDron_DroneCreepy_OS_01', 'oc:DSGNDron_DroneCreepy_OS_02'
WIND = 'og:windy-ambient-noise/windy_ambiance_0'
LAVA = 'mt:env_sounds_lava.2'


def lava(d, r, lp=900):
    """The lava seas, always somewhere below."""
    a = resample(_file(LAVA, .2, 6.6), r)
    x = np.concatenate([looped(a, len(a) / SR - 1.2, 1)] * 9)[:int(d * SR)]
    return filt(x, 'low', lp) / (np.sqrt(np.mean(x ** 2)) + 1e-9) * .08


def L(biome, *parts, **k):
    E(f'ambient.{biome}.loop', 1, lambda i: bed(N, *[p() for p in parts]), loop=(T, C), wide=1, kbps=80, L=k.pop('L', -23), **k)


L('nether_wastes', lambda: surge(air(DRONE2, 2, N, .62, 900, 32), (2, 3), .7, 1), lambda: lava(N, .8) * .8, lambda: surge(air(WIND, 5, N, .7, 1400, 90, -5), (3, 5), .9, 2))
L('crimson_forest', lambda: surge(air(DRONE1, 3, N, .55, 1300, 40, -2), (2, 3), .8, 3), lambda: lava(N, .62, 500) * .6,
  lambda: surge(air('oc:WINDVege_LightWindTreesBirds_LOOP_01', 8, N, .5, 1500, 120, -7), (4, 7), .9, 5))
L('warped_forest', lambda: surge(air(DRONE2, 20, N, 1.0, 2600, 140, -3), (2, 3), .8, 6), lambda: surge(_glass(N, 7), (3,), .5, 7), lambda: surge(air(WIND, 25, N, 1.1, 2600, 250, -8), (3, 4), .9, 8))
L('soul_sand_valley', lambda: surge(air(WIND, 2, N, .8, 2400, 110, 1), (3, 4), .9, 9), lambda: surge(_moan(N, 10), (2, 5), 1, 10), lambda: air(DRONE1, 12, N, .45, 420, 30, -4))
L('basalt_deltas', lambda: _rocks(N, 12), lambda: surge(air(WIND, 14, N, .55, 900, 45, -1), (2, 3), .7, 13), lambda: lava(N, .7, 1300))


def _glass(d, seed):
    """Far off, someone runs a wet finger round glasses."""
    rng = np.random.default_rng(seed)
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for f in (311, 370, 466, 554, 740, 932):
        gate = np.clip(np.interp(t, np.linspace(0, d, 12), rng.uniform(-1.2, 1, 12)), 0, 1)
        x += np.sin(2 * np.pi * f * t + 2.5 * np.sin(2 * np.pi * rng.uniform(.1, .3) * t)) * gate * (300 / f) ** .7
    return reverb(x, 2.5, .6, seed=seed)[:n] * .035


def _moan(d, seed):
    """Wind over the mouths of bones: noise ringing at a pitch that climbs and falls."""
    rng = np.random.default_rng(seed)
    n, step = int(d * SR), 4096
    win = np.hanning(2 * step)
    out = np.zeros(n)
    src = noise(d + .2, seed)
    k = np.linspace(0, d, 16)
    path = [(np.interp(np.arange(n), k * SR, rng.uniform(210, 470, 16)), 1.0), (np.interp(np.arange(n), k * SR, rng.uniform(330, 760, 16)), .5)]
    for f, g in path:
        for a in range(1024, n - 2 * step, step):
            out[a:a + 2 * step] += filt(src[a - 1024:a + 2 * step], 'band', (f[a] * .97, f[a] * 1.03))[-2 * step:] * win * g
    return reverb(out, 1.8, .5, seed=seed)[:n] * 1.6


def _rocks(d, seed):
    """Basalt cooling: ticks and cracks near and far, and ash sifting down."""
    rng = np.random.default_rng(seed)
    n = int(d * SR)
    out = np.zeros(n)
    for _ in range(46):
        x = resample(_file('og:deep-bone-crackbreak-sfx/Deep_/Break_/%d' % rng.integers(1, 7), 0, .5), rng.uniform(.45, 1.1))
        a = int(rng.uniform(0, d - 1.4) * SR)
        x = filt(x, 'low', rng.uniform(700, 3500)) * rng.uniform(.05, .5) ** 1.4
        x = x[:n - a]
        out[a:a + len(x)] += x
    ash = filt(noise(d, seed), 'band', (2500, 7000)) * .05
    return reverb(out, 1.4, .35, seed=seed)[:n] * .5 + ash


def A(biome, n, *layers, **k):
    E(f'ambient.{biome}.additions', n, *layers, **{'L': -19, 'a': 0.05, 'f': 0.8, 'rv': (2.6, .5), 'hp': 45, **k})


def M(biome, n, *layers, **k):
    E(f'ambient.{biome}.mood', n, *layers, **{'L': -17, 'a': 0.15, 'f': 1.5, 'rv': (3.0, .5), 'hp': 35, **k})


A('nether_wastes', 5, 'og:cc0-deep-monster-roar/monster_roar @.2-6.5 r=.8 rj=.2 lp=900 d=2.6', 'og:cave-in/cave_in_-_starninjas_0 g=-6 r=.45 lp=600 d=2.4', d=2.8, lp=1500)
A('crimson_forest', 5, 'og:gorilla-sounds/gorilla_roar r=.45 rj=.08 lp=1100', 'og:tree-creaking/tree_creak_0 #1-5 g=-3 r=.5 lp=1800', 'c2:bug_0[5689] g=-12 r=.35 at=.5', d=2.4, lp=2200)
A('warped_forest', 5, lambda i: warped(_file('oc:VOXWhsp_WhispersCreepyReverb_OS_01', .4 + i * 1.1, 1.9)[::-1], i, .35), lambda i: at(bell([466, 370, 554, 311, 622][i], 2, .3, .8), .4) * .3, d=2.4, lp=3800, hp=180)
A('soul_sand_valley', 5, lambda i: warped(_file(*(('oc:VOXFem_GroanCreepy_OS_01', .3 + .7 * i, 1.8) if i < 3 else ('oc:VOXMale_GroanCreepy_OS_01', .2 + 1.2 * (i - 3), 2.0))), 70 + i, .12), 'cr:howl g=-7 r=.4 rj=.1', d=2.6, a=0.4, f=1.2, lp=2400, hp=160)
A('basalt_deltas', 5, 'og:cave-in/cave_in_-_starninjas_0 r=.6 rj=.12 lp=1800 d=2', 'og:deep-bone-crackbreak-sfx/Deep_/Break_/[1-6] g=-1 r=.45 lp=2000', 'mt:default_item_smoke g=-9 r=.5 lp=2500 at=.6', d=2.6)
M('nether_wastes', 3, lambda i: vortex(4, 60 + i, 41, .5), 'oc:CREAMnstr_CreatureCreepyReverb_OS_0[123] g=-2 r=.55 lp=1200 d=4', d=4.2, lp=1800)
M('crimson_forest', 3, 'og:bear-growls/bear_0* r=.38 lp=900 rj=.06 d=3.5', 'oc:WOODFric_CreaksCreepyReverb_OS_0[12] g=-5 r=.6 lp=1800', d=4, lp=2000)
M('warped_forest', 3, lambda i: warped(resample(_file('oc:CREAMnstr_CreatureCreepy_OS_0%d' % (i + 1), 0, 1.9)[::-1], .6), 80 + i, .3), 'oc:MAGSpel_MagicSpell_OS_0[12] g=-5 r=.4 rev lp=2500', d=3.8, a=0.6, lp=3000)
M('soul_sand_valley', 3, lambda i: _moan(5, 90 + i) * swell(5, .5), 'oc:VOXWhsp_WhispersCreepy_OS_01 @.3-4.5 g=-3 r=.6 rj=.1 lp=2200', d=4.6, a=1, f=2, lp=2600)
M('basalt_deltas', 3, 'og:cave-in/cave_in_-_starninjas_0 r=.35 rj=.06 lp=700 d=4', 'oc:FGHTImpt_PunchHarder_OS_0* g=-4 r=.35 lp=500', d=4.4, lp=1500)
# Overworld caves (Java's ambient.cave): something in the dark that is not there when you look.
CAVE = ['oc:CREAMnstr_CreatureCreepyReverb_OS_01', 'oc:WOODFric_CreaksCreepyReverb_OS_01', 'oc:CREAMnstr_CreatureCreepyReverb_OS_02', 'oc:VOXWhsp_WhispersCreepyReverb_OS_01', 'oc:DSGNDron_DroneCreepy_OS_01', 'oc:CREAMnstr_CreatureCreepyReverb_OS_03', 'oc:METLImpt_MetalHitSurface_OS_04', 'oc:DSGNDron_DroneCreepy_OS_02']
E('ambient.cave', 8, lambda i: resample(_file(CAVE[i], [0, 0, 0, .3, 14, 0, 0, 30][i], 3.2), [.7, .55, .6, .6, .8, .7, .3, 1.1][i]), d=4.5, a=0.25, f=1.8, L=-17, rv=(3.2, .55), hp=45, lp=2600)
# Strongholds of the Nether hold their own silence.
L('nether_fortress', lambda: surge(air(DRONE1, 20, N, .5, 700, 34), (2, 3), .7, 14), lambda: surge(_iron(N, 15), (3,), .4, 15), lambda: lava(N, .7, 600) * .5)
L('bastion_remnant', lambda: surge(air(DRONE2, 34, N, .5, 800, 34, -2), (2, 3), .6, 16), lambda: _snorts(N, 17), lambda: lava(N, .85, 1100) * .9)


def _iron(d, seed):
    """Chains, a long way off, and wind in a stairwell."""
    rng = np.random.default_rng(seed)
    n = int(d * SR)
    out = np.zeros(n)
    for _ in range(9):
        x = filt(resample(_file('rp:chain_0%d' % rng.integers(1, 4), 0, .6), rng.uniform(.4, .7)), 'low', 1800) * rng.uniform(.1, .4)
        a = int(rng.uniform(0, d - 2) * SR)
        out[a:a + len(x)] += x[:n - a]
    return reverb(out, 3, .7, seed=seed)[:n] * .5


def _snorts(d, seed):
    """Somewhere behind the blackstone they live: grunts, hammering, a pig's laugh."""
    rng = np.random.default_rng(seed)
    n = int(d * SR)
    out = np.zeros(n)
    refs = ['an:animalia_pig.1', 'an:animalia_pig.2', 'cr:grunt_01', 'cr:grunt_03', 'mw:hammer_04', 'mw:wood_slam_02']
    for j in range(15):
        x = filt(resample(_file(refs[rng.integers(0, len(refs))], 0, .7), rng.uniform(.45, .75)), 'low', rng.uniform(500, 1300)) * rng.uniform(.1, .35)
        a = int(rng.uniform(0, d - 2) * SR)
        out[a:a + len(x)] += x[:n - a]
    return reverb(out, 2.4, .7, seed=seed)[:n] * .5


# ---- Weather and water around your ears ----
group('weather', 'weather')
RAIN = 'og:rain-on-window-loop/rain_on_window_loop'
E('weather.rain', 1, lambda i: air('wt:loop_rain', .1, 6.5, 1, 9000, 220), lambda i: air(RAIN, .3, 9.5, 1, 7000, 150, -4)[:int(6.5 * SR)], loop=(5.2, 1.2), wide=1, kbps=80, L=-20)
E('weather.rain.above', 1, lambda i: air(RAIN, .3, 9.5, .8, 1300, 90), lambda i: air('wt:loop_rain', .1, 6.5, .7, 1500, 90, -5), loop=(7.5, 1.5), wide=1, kbps=64, L=-22)
group('ambience', 'ambient')


def _deep(d, seed):
    rng = np.random.default_rng(seed)
    n = int(d * SR)
    out = np.zeros(n)
    for _ in range(26):
        x = resample(_file('og:bubble-sound-effects/bubbles-single%d' % rng.integers(1, 4), 0, .4), rng.uniform(.35, .8)) * rng.uniform(.05, .3)
        a = int(rng.uniform(0, d - 1.5) * SR)
        out[a:a + len(x)] += x[:n - a]
    return filt(out, 'low', 1400)


L('underwater', lambda: surge(air(WIND, 30, N, .5, 380, 35), (3, 4), .5, 18), lambda: air('oc:WATRBubl_WaterBubbles_LOOP_01', 1, 14, .5, 420, 40, -6), lambda: _deep(N, 19))
E('ambient.underwater.enter', 3, 'wt:splash_0[1357] r=.6 lp=1800 d=1', 'wt:bubble_0[12] g=-1 r=.7 lp=1500', d=1.1, f=0.4, L=-16)
E('ambient.underwater.exit', 3, 'wt:splash_0[2468] r=1.05 d=.7 lp=6000', d=0.75, f=0.3, L=-17)
E('ambient.underwater.additions', 5, 'og:bubble-sound-effects/bubbles-loop[23]-amp @.3-2 r=.5 rj=.1 lp=1200', 'cr:howl g=-9 r=.3 rj=.1 lp=700', d=2.2, a=0.3, f=0.9, L=-21, rv=(1.8, .4))
