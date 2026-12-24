"""Redstone: note blocks, pistons, minecarts, slime and honey, and the small clicks of the rest."""
import numpy as np
from dsp import SR, at, bell, fades, filt, looped, mix, noise, resample, swell, tone, db
from recipe import E, group, same

group('redstone', 'effects')

# ---- Note blocks: every one is tuned so that note 12 (pitch 1) is an F sharp ----
FS = 369.994


def string(f, d, bright=0.5, damp=0.996, pick=0.13, seed=1):
    """A plucked string (Karplus and Strong), tuned to the cent."""
    n = int(d * SR)
    per = SR / f - 0.5
    k = int(per)
    frac = per - k
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(k + 2)
    x = filt(np.tile(x, 3), 'low', min(SR * 0.45, 900 + 9000 * bright))[-(k + 2):]
    gap = max(1, int(k * pick))
    x = x - np.roll(x, gap)
    buf = np.zeros(n + k + 2)
    buf[:k + 2] = x / (np.abs(x).max() or 1)
    # One round of the string at a time, all of it at once.
    i = k + 2
    while i < len(buf):
        e = min(len(buf), i + k)
        a = buf[i - k - 1:e - k - 1]
        b = buf[i - k:e - k]
        c = buf[i - k - 2:e - k - 2] if i - k - 2 >= 0 else a
        now = (1 - frac) * b + frac * a
        old = (1 - frac) * a + frac * c
        buf[i:e] = damp * 0.5 * (now + old)
        i = e
    return buf[:n]


def partials(f, d, amps, tau, spread=0.0):
    t = np.arange(int(d * SR)) / SR
    x = np.zeros(len(t))
    for i, a in enumerate(amps):
        h = i + 1
        x += a * np.sin(2 * np.pi * f * h * (1 + spread * h * h) * t) * np.exp(-t * (1 + 0.45 * i) / tau)
    return x


def brass(f, d, dull):
    t = np.arange(int(d * SR)) / SR
    lip = np.minimum(1, t / 0.045) * np.exp(-t / (d * 0.55))
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.6 * t) * np.minimum(1, t / 0.25)
    ph = 2 * np.pi * np.cumsum(f * vib) / SR
    x = np.zeros(len(t))
    for h in range(1, 13):
        x += np.sin(h * ph) * lip ** (1 + 0.32 * h * dull) / h ** 0.75
    return x * 0.25


E('block.note_block.harp', 1, lambda i: mix(partials(FS, 1.5, (1, .42, .2, .12, .05, .03), 0.42, 0.00012), filt(noise(0.012, 3), 'band', (900, 4000)) * 0.35), d=1.5, a=0.001, f=0.4)
E('block.note_block.bass', 1, lambda i: mix(string(FS / 4, 1.3, .25, .994, .2, 4), partials(FS / 4, 1.2, (.9, .35, .12), .4) * .8), d=1.3, lp=2600, f=0.4)
E('block.note_block.guitar', 1, lambda i: string(FS / 2, 1.5, .55, .9965, .17, 7), d=1.5, lp=6500, f=0.4)
E('block.note_block.banjo', 1, lambda i: mix(string(FS, 0.9, .95, .988, .08, 9), filt(noise(.03, 5), 'band', (500, 1600)) * .25), d=0.9, hp=250, f=0.25)
E('block.note_block.bell', 1, lambda i: bell(FS * 4, 1.6, .7, .55), d=1.6, f=0.5)
E('block.note_block.chime', 1, lambda i: mix(*[at(bell(FS * 4 * k, 1.7, 1.1, .5) * g, s) for k, g, s in ((1, 1, 0), (2.005, .3, .01), (1.0035, .5, .02))]), d=1.8, f=0.6)
E('block.note_block.xylophone', 1, lambda i: mix(partials(FS * 4, .5, (1, 0, .3), .09), filt(noise(.006, 6), 'band', (1500, 7000)) * .5), d=0.5, f=0.15)
E('block.note_block.iron_xylophone', 1, lambda i: mix(partials(FS, 1.3, (1, .05, 0, .28), .45), bell(FS * 4, .5, .4, .08) * .25), d=1.3, f=0.4)
E('block.note_block.cow_bell', 1, lambda i: mix(partials(FS * 2, .4, (1, .2), .09), partials(FS * 2 * 1.48, .4, (.7, .2), .07), filt(noise(.008, 7), 'band', (1000, 5000)) * .4), d=0.4, dr=2.0, hp=350, f=0.15)
E('block.note_block.flute', 1, lambda i: mix(partials(FS * 2, 1.0, (1, .22, .08, .02), 5) * swell(1.0, .08), filt(noise(1.0, 8), 'band', (700, 3200)) * swell(1.0, .05) * .1), d=1.0, a=0.03, f=0.3, vb=(5.2, .004))
E('block.note_block.didgeridoo', 1, lambda i: filt(mix(tone(FS / 4, 1.3, 'saw') * swell(1.3, .12), tone(FS / 4 * 1.006, 1.3, 'saw') * swell(1.3, .12) * .5), 'low', 700) * (1 + .35 * np.sin(2 * np.pi * 5 * np.arange(int(1.3 * SR)) / SR)), d=1.3, a=0.03, f=0.35)
E('block.note_block.bit', 1, lambda i: np.sign(np.sin(2 * np.pi * FS * np.arange(int(.7 * SR)) / SR)) * np.exp(-np.arange(int(.7 * SR)) / SR / .22) * .3, d=0.7, lp=9000, f=0.2, L=-16)
E('block.note_block.pling', 1, lambda i: mix(partials(FS, 1.3, (1, .7, .15, .45, .1, .18), .4), bell(FS * 4, .3, .8, .05) * .2), d=1.3, f=0.4)
E('block.note_block.basedrum', 1, 'vl:mesecons_noteblock_bass_drum', lambda i: tone(78, .3, 'sine', .55) * np.exp(-np.arange(int(.3 * SR)) / SR / .09), d=0.4, f=0.12)
E('block.note_block.snare', 1, lambda i: mix(noise(.18, 11) * np.exp(-np.arange(int(.18 * SR)) / SR / .05), tone(190, .12, 'sine', .7) * np.exp(-np.arange(int(.12 * SR)) / SR / .03)), d=0.22, hp=150, f=0.08)
E('block.note_block.hat', 1, lambda i: filt(noise(.09, 12), 'high', 6500) * np.exp(-np.arange(int(.09 * SR)) / SR / .022), d=0.09, f=0.03, L=-17)
E('block.note_block.trumpet', 1, lambda i: brass(FS, 1.0, 1.0), d=1.0, a=0.01, f=0.25)
E('block.note_block.trumpet_exposed', 1, lambda i: brass(FS, 0.95, 1.5), d=0.95, lp=5200, a=0.01, f=0.25)
E('block.note_block.trumpet_weathered', 1, lambda i: brass(FS / 2, 0.95, 1.2), d=0.95, lp=3600, a=0.015, f=0.25)
E('block.note_block.trumpet_oxidized', 1, lambda i: brass(FS / 2, 0.9, 2.0), d=0.9, lp=2200, a=0.02, f=0.25)

# ---- Pistons: a wooden thump with stone sliding on stone ----
E('block.piston.extend', 3, 'oc:MOTRSrvo_Servo_OS_01 r=1.1 rj=.05 d=.3 lp=3800 g=-4', 'mw:wood_slam_0[24] r=.9 d=.22 at=.06', 'oc:MECHLvr_LeverPull_OS_0[123] g=-5 r=.72 lp=4500 d=.3', 'mw:wood_hit_0[789] g=-3 r=.7 d=.18', 'og:scrapes/scrape-4 g=-11 r=.9 d=.24 lp=3500 at=.02', d=0.42, lp=6500, f=0.14)
E('block.piston.contract', 3, 'oc:MOTRSrvo_Servo_OS_02 r=.95 rj=.05 d=.3 lp=3400 g=-4', 'mw:wood_close_0[12] r=.8 d=.25 at=.1', 'oc:MECHLvr_LeverPull_OS_0[456] g=-5 r=.66 lp=4000 d=.3', 'mw:wood_slam_0[24] g=-4 r=.95 d=.2 at=.07', 'og:scrapes/scrape-8 g=-11 r=.8 d=.24 lp=3200', d=0.44, lp=6000, f=0.14)

# ---- Small clicks ----
E('block.dispenser.dispense', 2, 'ku:click4 r=1.05', 'oc:MECHSwtch_SwitchSmallOn_OS_01 g=-4 r=.8 d=.12', 'mt:default_dig_cracky.* g=-9 r=1.3 d=.1', d=0.16)
same('block.dispenser.fail', 'block.dispenser.dispense', 1.0)
E('block.dispenser.launch', 3, 'kr:cloth[24] r=1.5 d=.14 g=-3', 'oc:WHSH_WhooshSmall_OS_0[123] g=-2 r=1.2 d=.25', 'ku:click4 g=-5 r=.95', d=0.32, f=0.1)
same('block.comparator.click', 'block.lever.click', 1.0)
same('block.tripwire.click_on', 'block.lever.click', 1.0)
same('block.tripwire.click_off', 'block.lever.click', 1.0)
same('block.tripwire.attach', 'block.lever.click', 1.0)
E('block.tripwire.detach', 3, 'kr:cloth[24] r=1.7 d=.1', lambda i: string(FS * 1.5 * (1 + .06 * i), .25, .7, .97, .1, 20 + i) * .6, d=0.26, f=0.08)
E('block.redstone_torch.burnout', 2, 'vl:tnt_ignite @0-.5 g=-2 r=1.25 rj=.06 a=.01', lambda i: filt(noise(.45, 30 + i), 'high', 2500) * np.exp(-np.arange(int(.45 * SR)) / SR / .12), d=0.5, f=0.25)

# ---- TNT ----
E('entity.tnt.primed', 1, 'vl:tnt_ignite', d=2.6, f=0.5)

# ---- Slime and honey ----
E('block.slime_block.break', 4, 'vl:slimenodes_dug.1 r=.9 rj=.08', 'md:mud_0[1257] g=-2 r=.75 lp=3200', d=0.4, f=0.12)
E('block.slime_block.place', 4, 'vl:slimenodes_place.1 r=.95 rj=.08', 'md:mud_0[1257] g=-3 r=.85 lp=3500', d=0.36, f=0.12)
E('block.slime_block.step', 4, 'vl:slimenodes_step.* r=1 rj=.04', d=0.26, L=-18)
E('block.slime_block.hit', 4, 'vl:slimenodes_step.* r=.88 rj=.04', d=0.26, L=-17)
E('block.slime_block.fall', 3, 'vl:slimenodes_step.* r=.75 rj=.05', 'wt:bubble_0[12] g=-6 r=.8 lp=1800', d=0.34, L=-15)
E('block.honey_block.break', 4, 'md:mud_1[0-4] r=.72 rj=.06 lp=2600', 'vl:slimenodes_dug.1 g=-6 r=.7 rj=.06', d=0.5, f=0.15)
E('block.honey_block.place', 4, 'md:mud_1[0-4] r=.8 rj=.06 lp=2800', 'vl:slimenodes_place.1 g=-6 r=.75 rj=.06', d=0.44, f=0.14)
E('block.honey_block.step', 4, 'md:mud_1[0-4] r=.95 rj=.05 lp=3000 d=.24', d=0.26, L=-18)
E('block.honey_block.hit', 4, 'md:mud_1[0-4] r=.85 rj=.05 lp=2800 d=.24', d=0.26, L=-17)
E('block.honey_block.fall', 3, 'md:mud_1[0-4] r=.65 rj=.05 lp=2400', d=0.4, L=-15)
E('block.honey_block.slide', 4, 'md:mud_0[1257] r=.6 rj=.08 lp=2200 a=.05', 'md:mud_1[0-4] g=-5 r=.55 lp=1800', d=0.6, a=0.04, f=0.25, L=-17)

# ---- Minecarts ----
E('entity.minecart.riding', 1, 'mt:carts_cart_moving.1 r=.92 lp=5200 raw=1', lambda i: looped(filt(noise(3.4, 40), 'band', (90, 900)), 3.0, .3) * (1 + .5 * np.sign(np.sin(2 * np.pi * 3 * np.arange(int(3.0 * SR)) / SR))) * .35, lambda i: mix(*[at(filt(noise(.05, 50 + k), 'band', (700, 2600)) * np.exp(-np.arange(int(.05 * SR)) / SR / .012) * g, t) for k, (t, g) in enumerate(((.1, 1), (.22, .7), (1.1, 1), (1.22, .7), (2.1, 1), (2.22, .7)))]), loop=(3.0, .2), L=-18, cat='friendly')
E('entity.minecart.inside', 1, lambda i: looped(filt(noise(4.4, 60), 'low', 420), 4.0, .4) * .8, lambda i: mix(*[at(filt(noise(.09, 70 + k), 'band', (160, 1100)) * np.exp(-np.arange(int(.09 * SR)) / SR / .025) * g * 1.5, t) for k, (t, g) in enumerate([(j + o, q) for j in range(4) for o, q in ((.05, 1), (.19, .75), (.55, .8), (.69, .6))])]), loop=(4.0, .2), wide=1, L=-20, cat='friendly')
E('entity.minecart.inside.underwater', 1, lambda i: looped(filt(noise(4.4, 80), 'low', 210), 4.0, .4), loop=(4.0, .2), wide=1, L=-22, cat='friendly')
E('entity.zombie.attack_iron_door', 3, 'oc:METLImpt_MetalHitSurface_OS_0[14] r=.8 rj=.06 d=.5', 'mw:metal_slam_01 g=-4 r=.9 d=.4', d=0.55, f=0.2, cat='hostile')
E('block.iron_trapdoor.open', 4, 'mt:doors_steel_door_open r=1.35 rj=.06 lp=7000 d=.35', 'mw:metal_open_01 g=-6 r=1.25 d=.3', d=0.4, f=0.14)
E('block.iron_trapdoor.close', 4, 'mt:doors_steel_door_close r=1.35 rj=.06 d=.35', 'mw:metal_slam_01 g=-4 r=1.3 d=.3', d=0.4, f=0.14)
