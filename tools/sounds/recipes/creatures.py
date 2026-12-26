"""Stage 12: the Wither, and the rest of the creatures (allay, copper golem, nautilus, sniffer, camel husk, zombie horse, illusioner)."""
import numpy as np
from dsp import at, bell, filt, mix, noise, resample, swell, tone
from recipe import E, group, same
from structures import clank, decay, growl, hiss, wind

MOAN = 'og:undead-moans/undead-[1-4]'


def V(mob, what, n, *layers, **k):
    k.setdefault('L', -14)
    E(f'entity.{mob}.{what}', n, *layers, **k)


group('creatures1', 'hostile')
# The Wither: something very large, a long way down a well.
V('wither', 'ambient', 4, MOAN + ' r=.42 rj=.04 lp=2400', lambda i: growl(48 + 6 * i, 1.9, 401 + i, 17, .8, 700) * .8, d=2.1, f=.7, L=-12, rv=(1.8, .4))
V('wither', 'hurt', 4, MOAN + ' r=.72 rj=.06 d=.7 lp=3600', lambda i: growl(96 + 9 * i, .6, 411 + i, 29, .7, 1700), d=.8, f=.3, L=-11, rv=(1.2, .3))
V('wither', 'death', 1, MOAN + ' r=.32 lp=2600', lambda i: growl(72, 3.4, 421, 13, .3, 1200), lambda i: at(wind(2.4, 1400, 200, 422, .2), .8) * .7, d=4.4, f=1.6, L=-10, rv=(2.4, .45))
V('wither', 'shoot', 4, lambda i: mix(wind(.7, 1600, 240, 431 + i, .08), growl(120 + 10 * i, .5, 435 + i, 41, .5, 1600) * .6), 'rp:spell_fire_07 g=-6 r=.7', d=.85, f=.35, L=-12, rv=(1.1, .25))
V('wither', 'spawn', 1, lambda i: mix(filt(noise(1.4, 441), 'low', 420) * decay(1.4, .35) * 1.6, at(growl(54, 4.2, 442, 11, 1.25, 1500), .15) * 1.2, at(wind(3.6, 160, 1800, 443, .5), .2) * .6), d=5.0, f=1.8, L=-9, rv=(2.8, .5))
V('wither', 'break_block', 3, lambda i: filt(noise(.7, 451 + i), 'low', 900) * decay(.7, .16) * 1.4, 'mt:default_dig_cracky.* g=-1 r=.55 rj=.08', 'mw:wood_slam_0[1-4] g=-5 r=.5', d=.9, f=.35, L=-11, rv=(1.0, .25))

# A camel husk is a camel that has been dead for a while; a zombie horse a horse.
for what in ('ambient', 'hurt', 'death', 'sit', 'stand', 'dash', 'dash_ready', 'eat', 'step'):
    same(f'entity.camel_husk.{what}', f'entity.camel.{what}', .74)
V('zombie_horse', 'ambient', 3, 'an:animalia_horse_idle.[13] r=.62 rj=.05 lp=3200', MOAN + ' g=-7 r=.7 lp=1800', d=1.9, f=.5)
V('zombie_horse', 'hurt', 3, 'an:animalia_horse_hurt r=.72 rj=.05 lp=4200', MOAN + ' g=-9 r=.9 d=.7', d=1.0, f=.3)
V('zombie_horse', 'death', 2, 'an:animalia_horse_death r=.62 rj=.04 lp=3600', MOAN + ' g=-6 r=.6', d=2.0, f=.6)
V('zombie_horse', 'angry', 2, 'oc:ANMLHors_HorseNeigh_OS_01 r=.68 rj=.05 lp=3600', d=1.8, f=.4)
same('entity.zombie_horse.eat', 'entity.horse.eat', .8)

# The illusioner has an evoker's voice, a little higher.
for what in ('ambient', 'hurt', 'death', 'cast_spell'):
    same(f'entity.illusioner.{what}', f'entity.evoker.{what}', 1.1)
V('illusioner', 'mirror_move', 3, lambda i: mix(*[at(bell(700 * k, .4, .8, .09), .04 * j) for j, k in enumerate((2, 1.5, 1.2, 1))], hiss(.4, 1800, 8000, 471 + i) * .5), d=.6, f=.2)
V('illusioner', 'prepare_mirror', 1, lambda i: mix(*[at(bell(330 * k, 1, .9, .3) * swell(1, .4), .18 * j) for j, k in enumerate((1, 1.19, 1.41, 1.68))]), d=1.6, f=.5)
V('illusioner', 'prepare_blindness', 1, lambda i: mix(*[at(bell(440 * k, 1, .7, .35) * swell(1, .3), .2 * j) for j, k in enumerate((1.6, 1.26, 1, .8))], wind(1.2, 2200, 300, 475, .5) * .6), d=1.7, f=.6)

group('creatures2', 'friendly')


def chirp(i, notes, d=.16, step=.13, tau=.09):
    """Little glass voices, one after the other."""
    return mix(*[at(mix(bell(1050 * k * (1 + .012 * i), d * 2.4, .55, tau), tone(1050 * k * (1 + .012 * i), d, 'sine', 1.04) * swell(d, .3) * .5), step * j) for j, k in enumerate(notes)])


A = ((1, 1.26, 1.5), (1.5, 1.26, 1.68), (1.12, 1.5, 1.33), (1.68, 1.5, 2))
V('allay', 'ambient_without_item', 4, lambda i: chirp(i, A[i]), d=.7, f=.25, L=-20, rv=(1.0, .35))
V('allay', 'ambient_with_item', 4, lambda i: chirp(i, tuple(k * 1.12 for k in A[(i + 1) % 4]) + (2.24,), step=.1), d=.8, f=.3, L=-19, rv=(1.0, .35))
V('allay', 'hurt', 2, lambda i: chirp(i, (1.6, 1.2), d=.1, step=.07, tau=.05), d=.3, L=-16)
V('allay', 'death', 2, lambda i: chirp(i, (1.5, 1.26, 1, .75), step=.16, tau=.2), d=1.3, f=.5, L=-16, rv=(1.3, .4))
V('allay', 'item_given', 2, lambda i: chirp(i, (1.26, 1.68, 2), step=.08), d=.6, f=.2, L=-17)
V('allay', 'item_taken', 2, lambda i: chirp(i, (1.68, 1.26), step=.1), d=.5, f=.2, L=-17)
V('allay', 'item_thrown', 2, lambda i: mix(chirp(i, (2, 1.68), step=.05, d=.08, tau=.05), wind(.25, 900, 2600, 481 + i, .3) * .4), d=.35, L=-18)
E('block.amethyst_block.resonate', 3, lambda i: mix(bell((880, 988, 1175)[i], 1.6, .9, .5), bell((880, 988, 1175)[i] * 1.5, 1.6, .5, .4) * .5), d=1.7, f=.6, L=-17, rv=(1.4, .4))

# The copper golem: a kettle with a clockwork in it.
V('copper_golem', 'step', 4, lambda i: clank(620 + 55 * i, .14, .035, 501 + i) * .7, 'oc:FEETHmn_ShoeMetalWalk_OS_0* g=-5 r=1.35 rj=.06 d=.14', d=.18, f=.06, L=-18)
V('copper_golem', 'hurt', 3, lambda i: clank(480 + 60 * i, .4, .11, 511 + i), 'oc:METLImpt_MetalHitSurface_OS_0[1-5] g=-3 r=1.25 d=.3', d=.45, f=.15)
V('copper_golem', 'death', 1, lambda i: mix(clank(420, .7, .2, 521), at(clank(310, .7, .22, 522), .22), at(clank(240, .9, .3, 523), .5)), d=1.4, f=.5)
V('copper_golem', 'spin', 2, lambda i: mix(*[at(clank(1500 + 120 * (j % 3), .05, .012, 531 + j + 9 * i) * .5, .045 * j) for j in range(11)]), d=.6, f=.12, L=-19)
V('copper_golem', 'item_get', 2, lambda i: clank(900 + 90 * i, .16, .04, 541 + i), 'kr:dropLeather g=-6 r=1.3', d=.25, L=-18)
V('copper_golem', 'item_drop', 2, lambda i: clank(700 + 70 * i, .16, .04, 545 + i), 'kr:dropLeather g=-5 r=1.1', d=.25, L=-18)
V('copper_golem', 'no_item_get', 1, lambda i: mix(clank(520, .12, .03, 549), at(clank(430, .14, .03, 550), .12)), d=.35, L=-18)
V('copper_golem', 'become_statue', 1, lambda i: mix(clank(380, .6, .25, 551), at(tone(190, 1.1, 'tri', .7) * swell(1.1, .1) * .4, .05)), 'mt:default_dig_metal g=-3 r=.6', d=1.3, f=.4)
same('entity.copper_golem.shear', 'entity.sheep.shear', 1.2)
V('copper_golem', 'spawn', 1, lambda i: mix(clank(300, .5, .2, 561), at(clank(620, .4, .12, 562), .16), at(clank(930, .4, .1, 563), .3)), d=1.0, f=.35, L=-16)
E('block.amethyst_block.chime', 3, lambda i: mix(*[at(bell((1175, 1319, 1480)[i] * k, 1.4, .8, .45), .07 * j) for j, k in enumerate((1, 1.26, 1.5, 2))]), d=1.7, f=.6, L=-16, rv=(1.4, .4))
# Copper chests: a lid of sheet metal, looser as it ages, and grating once it is green.
for name, k, rust in (('copper_chest', 1, 0), ('copper_chest_weathered', .86, .35), ('copper_chest_oxidized', .74, .7)):
    E(f'block.{name}.open', 2, lambda i, k=k, rust=rust: mix(clank(520 * k + 40 * i, .3, .06, 571 + i) * .7, at(filt(noise(.32, 575 + i), 'band', (900 * k, 3200 * k)) * swell(.32, .35) * (.25 + rust), .04)), f'mt:default_chest_open g=-5 r={1.12 * k:.2f} rj=.04', d=.6, f=.2, L=-17)
    E(f'block.{name}.close', 2, lambda i, k=k: mix(clank(400 * k + 30 * i, .4, .1, 581 + i), at(clank(700 * k, .2, .04, 583 + i) * .5, .05)), f'mt:default_chest_close g=-4 r={1.08 * k:.2f} rj=.04', d=.55, f=.2, L=-16)

# The nautilus: air in the chambers of a shell.
def shell(i, f, d=.8):
    return filt(tone(f * (1 + .07 * i), d, 'tri', .82) * swell(d, .25) + filt(noise(d, 561 + i), 'band', (f * 1.5, f * 5)) * swell(d, .3) * .5, 'low', 1500)


V('nautilus', 'ambient', 4, lambda i: shell(i, 210), 'og:bubble-sound-effects/bubbles-single[12] g=-6 r=.7 rj=.1', d=.95, f=.3, L=-18, rv=(1.4, .45))
same('entity.nautilus.ambient_land', 'entity.nautilus.ambient', 1.25)
V('nautilus', 'hurt', 3, lambda i: shell(i, 340, .35), 'mw:wood_hit_0[1346] g=-5 r=1.5 d=.1', d=.42, f=.12, L=-15)
V('nautilus', 'death', 2, lambda i: resample(shell(i, 260, 1.0), .7), 'og:bubble-sound-effects/bubbles-loop[23]-amp g=-6 @0-1', d=1.5, f=.5, L=-15)
V('nautilus', 'dash', 2, 'wt:splash_0[1357] r=.7 d=.9 lp=2600', lambda i: wind(.8, 300, 1400, 571 + i, .12), d=.95, f=.35, L=-14)
V('nautilus', 'dash_ready', 1, lambda i: shell(0, 420, .4), d=.45, L=-19)
V('nautilus', 'eat', 3, 'og:goblin-feast/goblinseating rj=.08 @2-2.4 r=1.05 d=.3 lp=3500', 'wt:bubble_0[12] g=-6 r=1.2', d=.34, L=-17)
V('nautilus', 'swim', 4, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1.5 d=.6 lp=2400', d=.6, a=.05, f=.25, L=-21)
same('item.armor.equip_nautilus', 'item.armor.equip_iron', 1.15)
same('entity.zombie_nautilus.ambient_land', 'entity.nautilus.ambient', .9)
for what in ('ambient', 'hurt', 'death', 'dash', 'dash_ready', 'eat', 'swim'):
    same(f'entity.zombie_nautilus.{what}', f'entity.nautilus.{what}', .72)

# The sniffer: a very large nose.
def snuff(i, d=.22, f=700, seed=590):
    return filt(noise(d, seed + i), 'band', (f * .5, f * 2.6)) * swell(d, .55)


V('sniffer', 'idle', 4, lambda i: growl(118 + 12 * i, 1.0, 581 + i, 21, 1.1, 800) * .8, lambda i: at(snuff(i, .3, 520), .5) * .5, d=1.2, f=.35, L=-17)
V('sniffer', 'hurt', 3, lambda i: growl(190 + 15 * i, .45, 585 + i, 27, .8, 1500), d=.5, f=.15, L=-14)
V('sniffer', 'death', 1, lambda i: growl(150, 1.5, 589, 19, .45, 1200), d=1.6, f=.5, L=-14)
V('sniffer', 'scenting', 3, lambda i: mix(*[at(snuff(i + j, .18, 640 + 60 * j), .24 * j) for j in range(3)]), d=.85, f=.15, L=-17)
V('sniffer', 'sniffing', 3, lambda i: mix(*[at(snuff(i + j, .11, 900 + 40 * j, 611), .13 * j) for j in range(5)]), d=.8, f=.12, L=-17)
V('sniffer', 'searching', 3, lambda i: mix(snuff(i, .3, 760, 621), at(growl(140, .4, 625 + i, 24, 1.1, 900) * .5, .3)), d=.8, f=.2, L=-18)
V('sniffer', 'digging', 2, 'mt:default_gravel_dig.* g=-1 r=.75 rj=.1', 'mt:default_gravel_dig.* g=-2 r=.6 at=.12', 'mt:default_gravel_dig.* g=-3 r=.85 at=.25', lambda i: at(snuff(i, .25, 560, 631), .1) * .6, d=.6, f=.2, L=-16)
V('sniffer', 'digging_stop', 1, 'mt:default_gravel_dig.* r=.7', lambda i: at(snuff(0, .3, 520, 641), .1), d=.6, f=.2, L=-17)
V('sniffer', 'drop_seed', 1, lambda i: mix(growl(170, .4, 645, 22, 1.4, 1100) * .7, at(bell(660, .5, .3, .15), .25) * .4), d=.8, f=.25, L=-16)
V('sniffer', 'happy', 3, lambda i: growl(150 + 14 * i, .8, 651 + i, 16, 1.5, 1300), d=.9, f=.25, L=-16)
V('sniffer', 'eat', 3, 'og:rabbit-eating/RabbitEating #1 r=.6 @2-8 d=.45 lp=3500', d=.45, L=-16)
V('sniffer', 'step', 4, 'oc:FEETHmn_ShoeDirtRun_OS_0* g=-1 r=.7 rj=.06 d=.22 lp=2600', 'og:dog-o-sfx/thump g=-2 r=.75 rj=.08', d=.26, f=.1, L=-15)
E('block.sniffer_egg.plop', 2, 'md:mud_1[0-4] r=.9', 'og:bubble-sound-effects/bubbles-single[12] g=-4 r=.7', d=.4, f=.12, L=-16)
E('block.sniffer_egg.crack', 3, 'mt:default_dig_cracky.* r=1.5 rj=.1 d=.2 lp=7000', 'vl:mcl_throwing_egg_impact g=-8 r=.8', d=.3, f=.1, L=-16)
E('block.sniffer_egg.hatch', 1, 'vl:mcl_throwing_egg_impact r=.7', 'mt:default_dig_cracky.* g=-2 r=1.2', lambda i: at(growl(260, .5, 661, 20, 1.3, 1500) * .5, .2), d=.9, f=.3, L=-15)

group('creatures3', 'effects')
E('block.beacon.activate', 1, lambda i: mix(*[at(bell(220 * k, 1.8, .8, .7), .16 * j) for j, k in enumerate((1, 1.5, 2, 3))], wind(1.8, 200, 2400, 671, .7) * .5), d=2.4, f=.9, L=-14, rv=(1.8, .4))
E('block.beacon.deactivate', 1, lambda i: mix(*[at(bell(220 * k, 1.6, .7, .6), .14 * j) for j, k in enumerate((3, 2, 1.5, 1))], wind(1.6, 2000, 160, 672, .1) * .5), d=2.2, f=.9, L=-14, rv=(1.8, .4))
E('block.beacon.power_select', 1, lambda i: mix(*[at(bell(330 * k, 1.4, .9, .5), .1 * j) for j, k in enumerate((1, 1.25, 1.5, 2, 3))]), d=1.9, f=.7, L=-14, rv=(1.6, .4))


for what in ('hurt', 'death'):  # monsters without a voice of their own (giants)
    same(f'entity.hostile.{what}', f'entity.player.{what}', .8)


def hum(i):
    d = 6.5
    out = []
    for j, (k, v) in enumerate(((1, 1), (1.5, .6), (2, .5), (3.01, .3))):
        x = tone(110 * k, d, 'sine', 1)
        out.append(x * (1 + .3 * np.sin(np.linspace(0, 6.283 * (j + 1), len(x)))) * v)
    return mix(*out)


E('block.beacon.ambient', 1, hum, d=6.5, a=.6, f=.9, L=-24)
