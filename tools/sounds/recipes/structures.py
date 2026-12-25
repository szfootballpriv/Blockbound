"""Villages, temples and what lives in them: bells, copper, sculk, golems, illagers, guardians, the warden and the breeze."""
import numpy as np
from dsp import SR, at, bell, fades, filt, mix, noise, resample, reverb, swell, tone
from recipe import E, group, same

group('structures', 'effects')


def T(d):
    return np.arange(int(d * SR)) / SR


def decay(d, tau):
    return np.exp(-T(d) / tau)


def hiss(d, lo, hi, seed=1, up=0.3):
    return filt(noise(d, seed), 'band', (lo, hi)) * swell(d, up)


def gong(f, d, tau, parts=((1, 1), (2.0, .7), (2.4, .55), (3.01, .4), (4.17, .3), (5.43, .2), (6.79, .12)), beat=.6):
    """A cast bell: hum, prime, third, fifth and up, each beating a little."""
    t = T(d)
    x = np.zeros(len(t))
    for r, a in parts:
        x += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / (tau / r ** .6)) * (1 + .12 * np.sin(2 * np.pi * beat * r * t))
    return x * np.minimum(1, t / .002)


def clank(f, d, tau, seed=1):
    """Heavy metal on metal."""
    r = np.random.default_rng(seed)
    x = np.zeros(int(d * SR))
    for k in range(9):
        x += np.sin(2 * np.pi * f * (1 + k * r.uniform(.6, 1.5)) * T(d) + r.uniform(0, 6)) * np.exp(-T(d) / (tau / (1 + k * .5))) / (1 + k * .3)
    return x + filt(noise(d, seed), 'band', (900, 5000)) * decay(d, .012) * 1.6


def growl(f, d, seed=1, rough=34, bend=.85, lp=900):
    """A throat too big for its breath."""
    w = tone(f, d, 'saw', bend) * (1 + .7 * np.sin(2 * np.pi * rough * T(d) + 2 * np.sin(2 * np.pi * 3 * T(d))))
    return filt(w + noise(d, seed) * .5, 'low', lp) * swell(d, .25)


def wind(d, f0, f1, seed=1, up=.3):
    """Air that rises or falls: noise through a moving gap."""
    x, n = noise(d, seed), int(d * SR)
    parts, step = np.zeros(n), max(1, n // 12)
    for i in range(12):
        c = f0 * (f1 / f0) ** (i / 11)
        a, b = max(0, (i - 1) * step), min(n, (i + 2) * step)
        w = np.zeros(n)
        w[a:b] = np.hanning(b - a)
        parts += filt(x, 'band', (c * .7, min(c * 1.4, 16000))) * w
    return parts * swell(d, up)


def drip(f, d=.12, up=1.6, seed=0):
    return tone(f, d, 'sine', up) * decay(d, d * .3)


# ---- Bells ----
E('block.bell.use', 2, lambda i: gong(262, 3.2, 1.1), 'vl:mcl_bells_bell_stroke g=-3', d=3.2, f=1.2, L=-12)
E('block.bell.resonate', 1, lambda i: mix(gong(131, 3, 1.8) * swell(3, .5), at(gong(523, 2.4, 1) * .4, .5)), d=3.0, a=.3, f=1.2, L=-15)

# ---- Copper, candles, pots, sand ----
E('block.copper_bulb.turn_on', 1, lambda i: mix(clank(900, .14, .02, 3) * .5, bell(1400, .25, .5, .06)), d=.25, L=-19)
E('block.copper_bulb.turn_off', 1, lambda i: mix(clank(700, .14, .02, 4) * .5, bell(950, .25, .5, .06)), d=.25, L=-19)
for k, f in (('open', 1.0), ('close', .85)):
    E(f'block.copper_door.{k}', 2, lambda i, f=f: mix(clank(330 * f, .5, .07, 5 + i), hiss(.3, 700, 2600, 8 + i) * .5), d=.5, f=.15, L=-16)
    same(f'block.copper_trapdoor.{k}', f'block.copper_door.{k}', 1.25)
E('item.axe.scrape', 2, lambda i: mix(*[at(hiss(.11, 1800, 7500, 20 + i * 3 + j, .2), j * .11) for j in range(3)]), d=.4, L=-16)
E('item.axe.wax_off', 2, lambda i: mix(*[at(hiss(.1, 900, 3800, 30 + i * 3 + j, .2), j * .1) for j in range(3)]), d=.36, L=-17)
E('item.shovel.flatten', 4, 'mt:default_gravel_dug.* r=.95 lp=5200', 'mt:default_gravel_dig.* g=-4 lp=4000 r=.8', d=.35, f=.12, L=-15)
E('item.brush.brushing.sand', 4, lambda i: mix(*[at(hiss(.16, 2600, 9000, 40 + i * 2 + j, .4), j * .19) for j in range(2)]), d=.42, L=-20)
E('item.brush.brushing.gravel', 4, lambda i: mix(*[at(hiss(.16, 1300, 6000, 50 + i * 2 + j, .4), j * .19) for j in range(2)]), d=.42, L=-19)
E('item.brush.brushing.sand.complete', 2, 'mt:default_sand_footstep.* r=1.1', lambda i: at(bell(1900, .3, .4, .07) * .5, .08), d=.4, L=-15)
E('block.candle.extinguish', 2, lambda i: hiss(.22, 2500, 9000, 60 + i, .06), d=.22, L=-22)
E('block.decorated_pot.insert', 2, lambda i: mix(bell(520 + 40 * i, .3, .5, .05), filt(noise(.05, 61), 'band', (500, 2500)) * decay(.05, .01)), d=.3, L=-17)
E('block.decorated_pot.insert_fail', 2, lambda i: mix(bell(390, .25, .4, .04), at(bell(410, .2, .4, .03), .1)), d=.35, L=-18)
E('block.decorated_pot.shatter', 3, lambda i: mix(filt(noise(.3, 65 + i), 'band', (900, 7000)) * decay(.3, .04), *[at(bell(800 + 330 * ((j * 7 + i) % 5), .22, .6, .04) * .4, .02 * j) for j in range(7)]), d=.5, L=-13)
E('block.sponge.absorb', 2, 'og:bubble-sound-effects/bubbles-single[12] r=.8', lambda i: wind(.4, 2400, 500, 70 + i, .15), d=.5, L=-16)
E('block.end_portal_frame.fill', 1, lambda i: mix(clank(240, .5, .12, 6), at(bell(880, .8, .8, .25) * .6, .05)), d=.9, f=.3, L=-14)
E('ui.cartography_table.take_result', 1, lambda i: mix(hiss(.2, 1500, 7000, 75, .2), at(hiss(.18, 1200, 5000, 76, .2), .22)), d=.42, L=-18)
E('item.book.page_turn_map', 2, lambda i: hiss(.24, 1300, 6500, 77 + i, .35), d=.24, L=-19)
E('entity.ender_eye.launch', 1, lambda i: mix(wind(.45, 500, 2400, 80), tone(420, .4, 'sine', 1.9) * swell(.4) * .3), d=.45, L=-16)
E('entity.ender_eye.death', 1, lambda i: mix(*[bell(1300 * k, .6, .8, .1) for k in (1, 1.27, 1.81)], filt(noise(.1, 82), 'high', 3000) * decay(.1, .02)), d=.6, L=-15)
E('block.conduit.activate', 1, lambda i: mix(gong(196, 1.8, .8), wind(1.4, 300, 1600, 83) * .5), d=1.8, f=.7, L=-14)
E('item.totem.use', 1, 'vl:mcl_totems_totem', d=2.4, f=.8, L=-10)
E('item.ominous_bottle.dispose', 1, lambda i: mix(filt(noise(.25, 84), 'band', (1500, 8000)) * decay(.25, .04), growl(90, .9, 85) * .8), d=1, f=.4, L=-14)

# ---- Sculk ----
E('block.sculk.break', 4, lambda i: mix(filt(noise(.3, 88 + i), 'band', (250, 2600)) * decay(.3, .05) * 1.2, *[at(drip(500 + 120 * ((i + j) % 4), .09, 1.8), j * .045) * .6 for j in range(4)]), d=.4, L=-15)
E('block.sculk.step', 4, lambda i: mix(filt(noise(.14, 90 + i), 'band', (300, 2400)) * decay(.14, .03), drip(420 + 60 * i, .1, 1.7) * .5), d=.18, L=-20)
E('block.sculk.spread', 3, lambda i: mix(*[at(drip(300 + 90 * ((i * 3 + j * 2) % 7), .12, 2.0), j * .06) for j in range(6)]), d=.55, L=-17)
E('block.sculk.charge', 3, lambda i: mix(*[at(drip(700 + 130 * ((i + j) % 5), .08, 1.5), j * .05) for j in range(5)]), d=.4, L=-19)
E('block.sculk_sensor.clicking', 4, lambda i: mix(*[at(bell(1500 + 210 * ((i * 2 + j * 3) % 6), .06, .5, .012), j * .055) for j in range(8)]), d=.55, L=-16)
E('block.sculk_sensor.clicking_stop', 3, lambda i: mix(*[at(bell(1100 - 90 * j, .06, .5, .012), j * .07) for j in range(4)]), d=.35, L=-20)
E('block.sculk_catalyst.bloom', 2, lambda i: mix(*[at(drip(240 + 80 * j, .3, 2.2), j * .07) for j in range(6)], wind(.8, 300, 1500, 95 + i) * .5), d=.9, f=.3, L=-15)
E('block.sculk_shrieker.shriek', 1, lambda i: filt(mix(tone(520, 2.6, 'saw', 1.35) * swell(2.6, .3), tone(533, 2.6, 'saw', 1.31) * swell(2.6, .35), tone(1060, 2.6, 'saw', 1.2) * swell(2.6, .5) * .5) * (1 + .8 * np.sin(2 * np.pi * 27 * T(2.6))) + noise(2.6, 97) * swell(2.6, .4), 'band', (350, 4200)), d=2.6, f=.8, L=-11, rv=(1.6, .3))

for w, r, v in (('place', .95, .9), ('hit', .7, .4), ('fall', .8, .8)):
    same(f'block.sculk.{w}', 'block.sculk.break', r, v)
E('block.copper.break', 3, lambda i: mix(clank(420 + 40 * i, .4, .07, 310 + i), filt(noise(.12, 311), 'band', (600, 4000)) * decay(.12, .025)), d=.42, L=-14)
E('block.copper.step', 4, lambda i: mix(clank(510 + 45 * i, .16, .025, 314 + i) * .6, filt(noise(.1, 315 + i), 'band', (400, 2600)) * decay(.1, .02)), d=.18, L=-19)
for w, r, v in (('place', 1.05, .9), ('hit', .8, .35), ('fall', .85, .8)):
    same(f'block.copper.{w}', 'block.copper.break', r, v)

# ---- Trial chambers ----
E('block.trial_spawner.spawn_mob', 3, lambda i: mix(wind(.5, 500, 2600, 100 + i), clank(420, .3, .05, 101) * .4), d=.55, L=-15)
E('block.trial_spawner.about_to_spawn_item', 1, lambda i: mix(wind(1.4, 260, 1800, 104, .8), tone(130, 1.4, 'saw', 1.8) * swell(1.4, .8) * .15), d=1.4, L=-17)
E('block.trial_spawner.spawn_item', 2, lambda i: mix(clank(700, .3, .06, 105 + i) * .6, bell(1200, .3, .5, .07)), d=.35, L=-16)
E('block.trial_spawner.detect_player', 1, lambda i: mix(*[at(bell(660 * k, .5, .6, .14), s) for k, s in ((1, 0), (1.26, .1), (1.5, .2))]), d=.8, f=.25, L=-15)
E('block.trial_spawner.ominous_activate', 1, lambda i: mix(growl(70, 1.6, 107), gong(110, 1.8, .7) * .7), d=1.8, f=.6, L=-13)
E('block.trial_spawner.open_shutter', 1, lambda i: mix(clank(260, .5, .08, 108), at(clank(310, .4, .06, 109) * .7, .16)), d=.6, L=-14)
E('block.trial_spawner.close_shutter', 1, lambda i: mix(clank(310, .4, .06, 110) * .7, at(clank(230, .5, .09, 111), .16)), d=.65, L=-14)
E('block.trial_spawner.eject_item', 3, lambda i: mix(drip(320, .14, 2.4), clank(800, .16, .03, 112 + i) * .5), d=.25, L=-15)
E('block.trial_spawner.ambient', 3, lambda i: mix(wind(1.1, 200, 420, 115 + i, .5), clank(190, .5, .1, 116 + i) * .12), d=1.1, f=.4, L=-23)
E('block.vault.insert_item', 1, lambda i: mix(clank(880, .2, .03, 120), at(clank(520, .3, .05, 121), .14)), d=.45, L=-14)
E('block.vault.insert_item_fail', 1, lambda i: mix(clank(300, .2, .03, 122), at(clank(280, .2, .03, 123), .12)), d=.35, L=-15)
E('block.vault.activate', 1, lambda i: mix(bell(740, .6, .7, .16), at(bell(988, .6, .7, .16), .09)), d=.7, L=-17)
E('block.vault.deactivate', 1, lambda i: mix(bell(988, .5, .7, .12), at(bell(740, .5, .7, .14), .09)), d=.6, L=-18)
same('block.vault.open_shutter', 'block.trial_spawner.open_shutter', 1.1)
same('block.vault.close_shutter', 'block.trial_spawner.close_shutter', 1.1)
same('block.vault.eject_item', 'block.trial_spawner.eject_item', 1.15)
E('entity.wind_charge.wind_burst', 3, lambda i: mix(filt(noise(.7, 130 + i), 'low', 1400) * decay(.7, .12) * 1.4, wind(.8, 2600, 300, 133 + i, .04)), d=.8, f=.3, L=-11)
E('entity.wind_charge.throw', 2, lambda i: wind(.3, 700, 2200, 136 + i, .3), d=.3, L=-17)
E('item.mace.smash_air', 3, lambda i: mix(wind(.4, 1800, 400, 140 + i, .05), clank(300, .35, .05, 141 + i) * .7), d=.45, L=-12)
E('item.mace.smash_ground', 3, lambda i: mix(filt(noise(.6, 143 + i), 'low', 700) * decay(.6, .09) * 2, clank(170, .6, .1, 144 + i) * .7, tone(70, .5, 'sine', .5) * decay(.5, .12) * 1.6), d=.7, f=.25, L=-9)
E('item.mace.smash_ground_heavy', 2, lambda i: mix(filt(noise(1.1, 147 + i), 'low', 520) * decay(1.1, .2) * 2.2, clank(120, .9, .18, 148 + i) * .7, tone(52, .9, 'sine', .45) * decay(.9, .22) * 2), d=1.2, f=.5, L=-7)

# ---- Ambience ----
group('structures', 'ambient')


def room(parts, L=-25, d=20):
    return dict(loop=(d, 3), wide=1, kbps=40, L=L)


def slow(f, d, seed, rate=.09):
    t = T(d)
    r = np.random.default_rng(seed)
    x = np.zeros(len(t))
    for k in range(5):
        x += np.sin(2 * np.pi * f * (1 + k * .5 + r.uniform(-.01, .01)) * t + r.uniform(0, 6)) * (1 + np.sin(2 * np.pi * rate * r.uniform(.6, 1.5) * t + r.uniform(0, 6))) / (1 + k)
    return x * .3


E('ambient.monument.loop', 1, lambda i: mix(slow(58, 23, 1), filt(noise(23, 2), 'low', 260) * 1.2, slow(174, 23, 3, .05) * .12), **room(0, -25))
E('ambient.ancient_city.loop', 1, lambda i: mix(slow(41, 23, 4, .06), filt(noise(23, 5), 'low', 150) * 1.6, slow(97.5, 23, 6, .04) * .25), **room(0, -25))
E('ambient.stronghold.loop', 1, lambda i: mix(filt(noise(23, 7), 'band', (120, 420)) * (1 + .5 * np.sin(2 * np.pi * .08 * T(23))), slow(73, 23, 8) * .3), **room(0, -29))
E('ambient.trial_chambers.loop', 1, lambda i: mix(slow(98, 23, 9, .11) * .6, filt(noise(23, 10), 'band', (300, 900)) * .35 * (1 + .6 * np.sin(2 * np.pi * .13 * T(23)))), **room(0, -28))
E('ambient.temple.loop', 1, lambda i: mix(filt(noise(23, 11), 'band', (180, 700)) * .6 * (1 + .7 * np.sin(2 * np.pi * .06 * T(23))), slow(110, 23, 12, .05) * .15), **room(0, -29))
E('ambient.mansion.loop', 1, lambda i: mix(slow(65, 23, 13, .05) * .7, filt(noise(23, 14), 'low', 300) * .6), **room(0, -29))
E('ambient.mineshaft.additions', 4, lambda i: mix(growl(60 + 9 * i, 1.6, 150 + i, 11, .7, 700) * .7, *[at(clank(900 + 170 * i, .2, .02, 151 + j) * .25, .3 + .31 * j) for j in range(3)]), d=1.8, f=.7, L=-22, rv=(1.8, .45))
E('ambient.ancient_city.additions', 4, lambda i: mix(growl(38 + 4 * i, 3, 155 + i, 9, .8, 420), at(wind(1.8, 700, 200, 156 + i, .5) * .3, .6)), d=3.2, f=1.2, L=-22, rv=(2.6, .5))
E('ambient.trial_chambers.additions', 3, lambda i: mix(clank(140 + 40 * i, 1.2, .3, 160 + i) * .4, at(wind(1.2, 300, 1200, 161 + i, .5), .3)), d=1.8, f=.8, L=-23, rv=(2, .45))

# ---- Who lives there ----
group('structures', 'hostile')


def V(mob, sound, n, *layers, **k):
    E(f'entity.{mob}.{sound}', n, *layers, **{'f': .14, 'L': -14, 'hp': 60, **k})


E('entity.iron_golem.attack', 2, lambda i: mix(clank(180, .5, .09, 170 + i), filt(noise(.2, 171), 'low', 600) * decay(.2, .04)), d=.55, L=-12, cat='friendly')
E('entity.iron_golem.damage', 2, lambda i: clank(520, .4, .06, 173 + i), d=.6, L=-12, cat='friendly')
E('entity.iron_golem.hurt', 4, lambda i: clank(240 + 25 * i, .55, .1, 175 + i), d=.6, L=-13, cat='friendly')
E('entity.iron_golem.death', 1, lambda i: mix(clank(110, 1.4, .3, 180), at(clank(90, 1, .2, 181), .35)), d=1.8, f=.6, L=-11, cat='friendly')
E('entity.iron_golem.step', 4, lambda i: mix(filt(noise(.16, 183 + i), 'low', 420) * decay(.16, .035) * 1.6, clank(300, .14, .015, 184 + i) * .35), d=.2, L=-16, cat='friendly')
E('entity.iron_golem.repair', 1, lambda i: mix(clank(950, .5, .08, 187), at(clank(1150, .4, .07, 188) * .7, .12)), d=.6, L=-14, cat='friendly')
E('entity.snow_golem.shoot', 2, lambda i: wind(.2, 900, 2600, 190 + i, .3), d=.2, L=-18, cat='friendly')
E('entity.snow_golem.hurt', 3, 'mt:default_snow_footstep.* r=.8', lambda i: drip(300, .12, .7) * .4, d=.3, L=-15, cat='friendly')
E('entity.snow_golem.death', 1, 'mt:default_snow_footstep.* r=.6', lambda i: wind(.5, 1500, 300, 193, .1), d=.6, L=-15, cat='friendly')
E('entity.snow_golem.ambient', 2, lambda i: hiss(.4, 900, 4000, 195 + i, .5), d=.4, L=-24, cat='friendly')

V('creeper', 'primed', 1, lambda i: filt(noise(1.7, 200), 'band', (1800, 9500)) * np.linspace(.35, 1, int(1.7 * SR)), d=1.6, f=.1, L=-13)
V('creeper', 'hurt', 4, 'vl:mobs_mc_creeper_hurt r=.95 rj=.06', lambda i: hiss(.3, 1500, 7000, 201 + i, .15), d=.4)
V('creeper', 'death', 1, 'vl:mobs_mc_creeper_death r=.9', lambda i: wind(.7, 5000, 900, 206, .1), d=.8, f=.3)

VOX = {'pillager': ('vl:mobs_mc_pillager_grunt[12]', 'vl:mobs_mc_pillager_ow[12]', 1.0), 'vindicator': ('vl:mobs_mc_pillager_grunt[12]', 'vl:mobs_mc_pillager_ow[12]', .86), 'evoker': ('vl:mobs_mc_villager.[0-9]', 'vl:mobs_mc_villager_hurt*', .78)}
for mob, (say, ow, r) in VOX.items():
    V(mob, 'ambient', 4, f'{say} r={r} rj=.07', lambda i, r=r: growl(105 * r + 7 * i, .5, 210 + i, 24, .9, 1500) * .35, d=.8, f=.25, lp=6000)
    V(mob, 'hurt', 3, f'{ow} r={r * .97} rj=.06', d=.5, lp=6500)
    V(mob, 'death', 2, f'{ow} r={r * .8} rj=.05', lambda i, r=r: growl(120 * r, .9, 215 + i, 20, .55, 1300) * .5, d=1, f=.4, lp=5500)
    V(mob, 'celebrate', 2, f'{say} r={r * 1.18} rj=.06', d=.8, f=.2, lp=7000)
V('evoker', 'prepare_attack', 2, lambda i: mix(tone(330, 1.1, 'tri', 1.5) * swell(1.1, .7), tone(495, 1.1, 'tri', 1.5) * swell(1.1, .7) * .6, wind(1.1, 500, 3000, 220 + i, .7)), d=1.1, L=-13)
V('evoker', 'prepare_summon', 1, lambda i: mix(*[at(bell(440 * k, 1.2, .9, .4) * swell(1.2, .3), s) for k, s in ((1, 0), (.84, .25), (.67, .5))]), d=1.8, f=.6, L=-13)
V('evoker', 'cast_spell', 2, lambda i: mix(*[at(bell(900 * k, .5, .9, .12), .05 * j) for j, k in enumerate((1, 1.33, 1.5, 2))]), d=.7, L=-14)
V('evoker_fangs', 'attack', 3, lambda i: mix(clank(1300, .16, .02, 225 + i) * .6, filt(noise(.12, 226 + i), 'band', (700, 6000)) * decay(.12, .02) * 1.4, at(filt(noise(.14, 228 + i), 'band', (500, 3000)) * decay(.14, .03), .05)), d=.3, L=-13)
V('vex', 'ambient', 4, lambda i: mix(tone(880 + 90 * i, .5, 'tri', 1.12) * swell(.5, .3) * (1 + .5 * np.sin(2 * np.pi * 19 * T(.5))), hiss(.5, 2500, 9000, 230 + i) * .5), d=.55, L=-19)
V('vex', 'charge', 3, lambda i: filt(tone(620, .7, 'saw', 1.9) * swell(.7, .5) * (1 + .7 * np.sin(2 * np.pi * 31 * T(.7))) + noise(.7, 235 + i) * swell(.7, .5), 'band', (500, 6000)), d=.7, L=-14)
V('vex', 'hurt', 2, 'vl:mobs_mc_vex_hurt r=1.05 rj=.05', d=.5)
V('vex', 'death', 2, 'vl:mobs_mc_vex_death r=1 rj=.05', lambda i: tone(900, .6, 'tri', .4) * decay(.6, .2) * .4, d=.7, f=.2)
V('ravager', 'ambient', 3, lambda i: growl(62 + 5 * i, 1.3, 240 + i, 26, .85, 900), d=1.3, f=.4)
V('ravager', 'attack', 2, lambda i: mix(growl(85, .6, 243 + i, 31, .7, 1400), filt(noise(.2, 244), 'low', 600) * decay(.2, .05)), d=.65)
V('ravager', 'hurt', 3, lambda i: growl(98 + 8 * i, .55, 246 + i, 33, .75, 1500), d=.55)
V('ravager', 'death', 1, lambda i: growl(80, 1.7, 249, 22, .4, 1100), d=1.7, f=.6)
V('ravager', 'roar', 2, lambda i: mix(growl(70, 1.9, 250 + i, 28, 1.15, 1800) * 1.3, wind(1.8, 400, 1500, 252, .4) * .6), d=1.9, f=.6, L=-10)
V('ravager', 'step', 4, lambda i: filt(noise(.2, 255 + i), 'low', 380) * decay(.2, .05), d=.22, L=-15)
V('ravager', 'stunned', 1, lambda i: growl(110, 1, 259, 14, .6, 1200), d=1, f=.3)

for mob, r in (('guardian', 1), ('elder_guardian', .7)):
    V(mob, 'ambient', 3, f'vl:mobs_mc_guardian_random* r={.95 * r} rj=.08', lambda i, r=r: mix(*[at(drip(300 * r + 50 * j, .16, 1.9), .12 * j) for j in range(3)]) * .5, d=1.1, f=.4, rv=(.6, .2))
    V(mob, 'hurt', 3, f'vl:mobs_mc_guardian_hurt* r={r} rj=.07', d=.6, rv=(.5, .15))
    V(mob, 'death', 2, f'vl:mobs_mc_guardian_death r={r} rj=.05', d=1.1, f=.4, rv=(.6, .2))
    V(mob, 'flop', 2, lambda i, r=r: filt(noise(.16, 262 + i), 'band', (200 * r, 1600 * r)) * decay(.16, .035), d=.18, L=-17)
V('guardian', 'attack', 1, lambda i: mix(tone(240, 2.2, 'saw', 3.1) * np.linspace(.2, 1, int(2.2 * SR)), tone(246, 2.2, 'tri', 3.1) * np.linspace(.2, 1, int(2.2 * SR))) * (1 + .4 * np.sin(2 * np.pi * 22 * T(2.2))), d=2.2, lp=3800, L=-19)
V('elder_guardian', 'curse', 1, lambda i: mix(growl(55, 2.6, 268, 9, .9, 900), gong(82, 3, 1.4), wind(2.6, 300, 1700, 269, .6) * .4), d=3, f=1, L=-10, rv=(2, .35))

# The warden: a chest like a drum and a heart one hears through walls.
W = 'warden'
V(W, 'ambient', 4, lambda i: mix(growl(42 + 3 * i, 1.8, 270 + i, 13, .85, 700), at(mix(*[at(bell(700 + 90 * j, .05, .4, .01) * .3, .06 * j) for j in range(6)]), .5)), d=1.9, f=.6, L=-12)
V(W, 'agitated', 3, lambda i: growl(55 + 4 * i, 1.4, 274 + i, 19, .9, 1000), d=1.4, f=.4, L=-11)
V(W, 'angry', 3, lambda i: growl(66 + 4 * i, 1.4, 278 + i, 27, 1.1, 1500), d=1.4, f=.4, L=-10)
V(W, 'hurt', 3, lambda i: growl(74 + 5 * i, .8, 282 + i, 24, .75, 1300), d=.8, f=.25, L=-11)
V(W, 'death', 1, lambda i: mix(growl(60, 3, 286, 12, .35, 1000), at(wind(2, 900, 150, 287, .3) * .5, 1)), d=3.2, f=1.2, L=-10)
V(W, 'step', 4, lambda i: mix(filt(noise(.3, 288 + i), 'low', 260) * decay(.3, .07) * 1.8, tone(48, .3, 'sine', .6) * decay(.3, .08) * 1.3), d=.34, L=-12)
V(W, 'heartbeat', 1, lambda i: mix(tone(52, .22, 'sine', .7) * decay(.22, .06), at(tone(46, .26, 'sine', .7) * decay(.26, .07) * .8, .2)), d=.5, L=-12, hp=30)
V(W, 'sniff', 3, lambda i: mix(wind(.5, 500, 1900, 292 + i, .6), at(wind(.6, 600, 2300, 295 + i, .6), .55)), d=1.2, L=-13)
V(W, 'roar', 2, lambda i: mix(growl(58, 3, 298 + i, 24, 1.25, 1700) * 1.4, wind(2.8, 300, 1300, 299, .4) * .7), d=3, f=.9, L=-7, rv=(1.6, .25))
V(W, 'attack_impact', 2, lambda i: mix(filt(noise(.35, 302 + i), 'low', 700) * decay(.35, .06) * 2, tone(75, .35, 'sine', .5) * decay(.35, .08) * 1.6), d=.4, L=-9)
V(W, 'emerge', 1, 'mt:default_gravel_dug.* r=.5 lp=3000', lambda i: mix(*[at(filt(noise(.5, 305 + j), 'low', 500) * decay(.5, .1), .55 * j) for j in range(8)], growl(48, 4.6, 306, 9, 1.1, 700)), d=4.6, f=.8, L=-10)
V(W, 'dig', 1, lambda i: mix(*[at(filt(noise(.5, 315 + j), 'low', 600) * decay(.5, .1), .45 * j) for j in range(8)], growl(50, 4.2, 316, 9, .7, 600)), d=4.2, f=1, L=-11)
V(W, 'sonic_charge', 1, lambda i: mix(wind(1.7, 200, 2400, 325, .85), tone(60, 1.7, 'saw', 4) * np.linspace(0, .5, int(1.7 * SR))), d=1.7, L=-12)
V(W, 'sonic_boom', 1, lambda i: mix(filt(noise(1.6, 326), 'low', 1600) * decay(1.6, .2) * 1.8, tone(130, 1.5, 'sine', .3) * decay(1.5, .3) * 1.6, wind(1.2, 3000, 200, 327, .03)), d=1.7, f=.7, L=-6, rv=(1.8, .3))
V(W, 'listening', 2, lambda i: mix(*[at(drip(200 + 40 * j, .2, 1.4), .11 * j) for j in range(4)], growl(50, .7, 330 + i, 15, 1, 600) * .5), d=.8, L=-14)
V(W, 'tendril_clicks', 3, lambda i: mix(*[at(bell(820 + 110 * ((i + j * 2) % 5), .05, .4, .01), j * .05) for j in range(7)]), d=.45, L=-15)

V('breeze', 'ambient', 4, lambda i: wind(1.1, 420 + 60 * i, 900, 340 + i, .5), d=1.1, f=.4, L=-18)
V('breeze', 'hurt', 3, lambda i: mix(wind(.4, 1800, 700, 345 + i, .1), bell(1050 + 80 * i, .3, .5, .06) * .6), d=.45, L=-14)
V('breeze', 'death', 1, lambda i: mix(wind(1.2, 2400, 250, 349, .1), *[at(bell(1200 - 170 * j, .3, .5, .07) * .5, .1 * j) for j in range(5)]), d=1.3, f=.5)
V('breeze', 'inhale', 1, lambda i: wind(.8, 500, 2600, 350, .85), d=.8, L=-15)
V('breeze', 'shoot', 1, lambda i: mix(wind(.4, 2400, 600, 351, .05), drip(400, .2, .5)), d=.45, L=-13)
V('breeze', 'jump', 1, lambda i: wind(.5, 500, 1900, 352, .2), d=.5, L=-15)
V('breeze', 'land', 1, lambda i: mix(wind(.4, 1300, 300, 353, .06), filt(noise(.15, 354), 'low', 500) * decay(.15, .03)), d=.4, L=-16)
V('breeze', 'slide', 1, lambda i: wind(.7, 900, 1400, 355, .3), d=.7, L=-19)
V('breeze', 'deflect', 1, lambda i: mix(bell(1400, .4, .8, .09), wind(.3, 900, 2800, 356, .1)), d=.45, L=-13)
