"""The End: the dragon and its crystals, shulkers and their boxes, portals, chorus, wings and fireworks."""
import numpy as np
from dsp import SR, at, bell, fades, filt, mix, noise, swell, tone
from recipe import E, group, same
from structures import T, clank, decay, drip, growl, hiss, room, slow, wind

group('end', 'hostile')


def V(mob, sound, n, *layers, **k):
    E(f'entity.{mob}.{sound}', n, *layers, **{'f': .14, 'L': -14, 'hp': 50, **k})


D, ROAR = 'ender_dragon', 'cr:roar_0*'
FLAP = 'og:dragon-flap-0/dragonflap #1-2'
FAR = dict(rv=(2.4, .4))
V(D, 'growl', 4, ROAR + ' r=.52 rj=.07 dr=1.6 lp=5200', 'cr:monster_0* g=-6 r=.45 rj=.05 lp=2600', lambda i: growl(46 + 5 * i, 2.4, 400 + i, 21, .7, 620) * .6, d=2.6, f=.9, L=-10, **FAR)
V(D, 'ambient', 4, 'cr:monster_0* r=.5 rj=.06 lp=3600', lambda i: growl(39 + 4 * i, 2.2, 410 + i, 15, .85, 480) * .6, d=2.3, f=.9, L=-12, **FAR)
V(D, 'hurt', 4, 'cr:roar_0* r=.78 rj=.06 dr=1.5 d=.7', 'cr:hurt_0* g=-7 r=.5', d=.85, f=.35, L=-10, rv=(1.5, .3))
V(D, 'flap', 6, FLAP + ' r=.62 rj=.1 dr=2', lambda i: wind(.55, 160, 420, 420 + i, .35) * .5, d=.75, f=.3, L=-14, lp=3500, rv=(1.4, .25))
V(D, 'shoot', 1, 'cr:roar_0* r=1.05 d=.6', lambda i: wind(.8, 1800, 260, 430, .08), d=.9, f=.4, L=-12, rv=(1.2, .3))
V(D, 'breathe', 2, lambda i: wind(2.6, 500, 1500, 433 + i, .25), 'cr:breath g=-2 r=.42 lp=3200', lambda i: growl(58, 2.6, 435 + i, 24, 1, 900) * .3, d=2.7, f=.9, L=-13, rv=(1.4, .3))
# It goes up in light: a long cry that breaks, and chimes over a deep swell.
V(D, 'death', 1, 'cr:roar_0* r=.42 dr=1.8 lp=4200', 'cr:roar_0* k=1 r=.5 g=-3 at=1.9 lp=3800', lambda i: growl(44, 6, 440, 12, .5, 520) * .7,
  lambda i: mix(*[at(bell(f, 3.2, .5, .9) * .28, 1.6 + .62 * j) for j, f in enumerate((262, 330, 392, 523, 659, 784, 1047))]), lambda i: filt(noise(8, 441), 'band', (200, 2600)) * swell(8, .7) * .35, d=9, f=2.6, L=-10, rv=(3, .5))
E('entity.dragon_fireball.explode', 3, 'bg:bang_0* r=.7 rj=.08 lp=4200', lambda i: wind(1.3, 900, 220, 445 + i, .06) * .6, d=1.6, f=.7, L=-11, rv=(1.6, .3))
E('entity.end_crystal.hum', 1, lambda i: mix(slow(196, 11, 448, .2) * .5, filt(noise(11, 449), 'band', (1800, 4200)) * .1 * (1 + .6 * np.sin(2 * np.pi * .5 * T(11)))), loop=(8, 3), kbps=40, L=-25, cat='effects')

S = 'shulker'
box = lambda f, i, d=.3: mix(clank(f, d, .05, 460 + i) * .35, drip(f * .45, .16, .7) * .8, filt(noise(.12, 461 + i), 'low', 900) * decay(.12, .02))
V(S, 'ambient', 5, lambda i: mix(growl(150 + 22 * i, .5, 465 + i, 31, 1.15, 1700) * .5, *[at(drip(330 + 60 * j + 25 * i, .13, 1.5) * .5, .1 * j) for j in range(3)]), 'cr:misc_0* g=-8 r=.7 lp=2600', d=.75, f=.25, rv=(.5, .2))
V(S, 'hurt', 4, lambda i: mix(growl(230 + 25 * i, .32, 470 + i, 40, .7, 2400), box(420, i) * .6), d=.4, L=-13)
V(S, 'hurt_closed', 4, lambda i: box(300 + 30 * i, 474 + i, .4), 'mw:misc_0* g=-9 r=.8', d=.42, L=-13)
V(S, 'death', 3, lambda i: mix(growl(210 - 15 * i, .8, 478 + i, 36, .45, 2000), at(box(250, i), .45)), d=1, f=.35, L=-13)
V(S, 'open', 4, lambda i: mix(box(340 + 20 * i, 480 + i, .22) * .6, wind(.25, 500, 1400, 482 + i, .4) * .5), d=.35, L=-19)
V(S, 'close', 4, lambda i: mix(wind(.2, 1300, 500, 486 + i, .4) * .4, at(box(260 + 20 * i, 487 + i, .3), .08)), d=.42, L=-18)
V(S, 'shoot', 3, lambda i: mix(tone(620 + 40 * i, .35, 'tri', 2.1) * decay(.35, .1), wind(.45, 700, 2600, 490 + i, .1)), d=.5, L=-14, rv=(.6, .25))
V('shulker_bullet', 'hit', 3, lambda i: mix(bell(880 + 90 * i, .35, .6, .06) * .6, filt(noise(.3, 494 + i), 'band', (300, 2600)) * decay(.3, .05)), d=.4, L=-14)
V('shulker_bullet', 'hurt', 2, lambda i: mix(bell(1150 + 120 * i, .3, .6, .05) * .7, hiss(.2, 1500, 6000, 497 + i, .1)), d=.32, L=-15)
same(f'entity.{S}.teleport', 'entity.enderman.teleport', .9)

group('end', 'effects')
E('block.shulker_box.open', 1, lambda i: mix(box(320, 500, .25) * .7, at(wind(.35, 400, 1300, 501, .4) * .5, .03)), d=.5, L=-18)
E('block.shulker_box.close', 1, lambda i: mix(wind(.25, 1200, 420, 502, .5) * .4, at(box(230, 503, .35), .14)), d=.55, L=-17)
E('block.end_portal.spawn', 1, 'vl:mcl_portals_open_end_portal r=.9', lambda i: mix(filt(noise(5, 508), 'low', 300) * decay(5, 1.2) * 1.5, *[at(bell(f, 3, .5, .8) * .25, .2 + .16 * j) for j, f in enumerate((131, 196, 262, 311, 392))]), d=5.2, f=1.8, L=-10, rv=(3, .5))
E('block.end_gateway.spawn', 1, lambda i: mix(wind(1.6, 2600, 180, 510, .1), filt(noise(1.8, 511), 'low', 420) * decay(1.8, .4) * 1.8, at(bell(392, 1.6, .5, .5) * .4, .15)), d=2.2, f=.8, L=-12, rv=(2, .4))
E('block.end_gateway.use', 2, 'vl:mcl_portals_teleport r=.85 rj=.05 d=1.1 lp=5200', lambda i: tone(180, .9, 'tri', 3.2) * swell(.9, .25) * .3, d=1.2, f=.5, L=-14)
E('block.chorus_flower.grow', 4, 'kr:cloth* r=.75 g=-3', lambda i: drip(240 + 45 * i, .3, 2.2) * .7, d=.4, L=-20)
E('block.chorus_flower.death', 3, 'kr:cloth* r=.6', lambda i: drip(420 - 40 * i, .35, .45) * .7, d=.45, L=-19)
same('item.chorus_fruit.teleport', 'entity.enderman.teleport', 1.1)
E('item.bottle.fill_dragonbreath', 2, lambda i: mix(wind(.7, 500, 1900, 515 + i, .5) * .7, at(bell(1568, .4, .4, .08) * .3, .45)), d=.8, L=-17)
E('item.armor.equip_elytra', 4, 'kr:cloth* r=.85 rj=.06', FLAP + ' g=-6 r=1.5 d=.25', d=.45, L=-17)
E('item.elytra.flying', 1, 'og:windy-ambient-noise/windy_ambiance_0 @4-16 r=1.25 hp=120', lambda i: filt(noise(12, 518), 'band', (300, 1700)) * (1 + .35 * np.sin(2 * np.pi * .37 * T(12))) * .5, loop=(8, 2), kbps=56, L=-18)
E('entity.firework_rocket.launch', 2, lambda i: mix(wind(1.4, 700, 4200, 520 + i, .12), filt(noise(.12, 521), 'low', 700) * decay(.12, .02)), d=1.5, f=.6, L=-15)
E('entity.firework_rocket.shoot', 2, lambda i: wind(.5, 500, 1800, 524 + i, .1), d=.5, L=-17)
E('entity.firework_rocket.blast', 3, 'bg:fw_0[1-6] r=1.1 rj=.08', d=.9, f=.45, L=-11, rv=(1.4, .3))
E('entity.firework_rocket.large_blast', 3, 'bg:fw_0[1-6] r=.78 rj=.06', lambda i: filt(noise(1, 527 + i), 'low', 240) * decay(1, .18) * 1.4, d=1.4, f=.6, L=-9, rv=(1.8, .35))
E('entity.firework_rocket.twinkle', 2, lambda i: mix(*[at(filt(noise(.02, 530 + 40 * i + j), 'high', 2500) * decay(.02, .005) * np.random.default_rng(j + 9 * i).uniform(.3, 1), .05 + np.random.default_rng(77 * i + j).uniform(0, 1.2)) for j in range(38)]), d=1.4, f=.5, L=-18, rv=(.8, .25))
for n in ('blast', 'large_blast', 'twinkle'):
    E(f'entity.firework_rocket.{n}_far', 2, *(['bg:fw_0[1-6] r=.7 lp=1100'] if n != 'twinkle' else [lambda i: filt(noise(1.2, 570 + i), 'band', (900, 2600)) * swell(1.2, .3) * .4]), d=1.3, f=.6, L=-19, rv=(2.4, .5))

group('end', 'ambient')
# Nothing lives there, and it is heard: a deep tone that never settles, and thin air.
E('ambient.the_end.loop', 1, lambda i: mix(slow(49, 23, 580, .05), slow(73.4, 23, 581, .04) * .45, filt(noise(23, 582), 'band', (500, 1500)) * .16 * (1 + .7 * np.sin(2 * np.pi * .07 * T(23)))), **room(0, -27))
E('ambient.the_end.additions', 4, lambda i: mix(tone((220, 207, 247, 185)[i], 4.2, 'sine', .94) * swell(4.2, .5) * .5, at(bell((880, 831, 988, 740)[i], 2.4, .4, .7) * .12, 1.1), at(wind(3, 900, 260, 585 + i, .5) * .22, .4)), d=4.6, f=1.8, L=-24, rv=(3.2, .55))
E('ambient.the_end.mood', 3, lambda i: mix(growl(34 + 3 * i, 4, 590 + i, 6, .8, 300), tone(98, 4, 'tri', .84) * swell(4, .6) * .25), d=4.4, f=1.6, L=-20, rv=(3.2, .5))
E('ambient.end_city.loop', 1, lambda i: mix(slow(110, 23, 595, .06) * .5, slow(164.8, 23, 596, .05) * .22, filt(noise(23, 597), 'low', 240) * .7), **room(0, -29))

group('end', 'weather')
# The flash in the sky, half a second or more after it is seen: something vast and far off gives way.
E('weather.end_flash', 3, lambda i: mix(filt(noise(6, 600 + i), 'low', 190 + 30 * i) * swell(6, .16) * 1.5, tone((41, 37, 46)[i], 6, 'sine', .8) * swell(6, .2) * .8, at(bell((294, 262, 330)[i], 3.6, .35, .6) * .1, .7), wind(6, 260, 900, 604 + i, .3) * .18), d=6, f=2.6, L=-17, rv=(3.2, .5))
