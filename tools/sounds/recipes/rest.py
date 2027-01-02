"""Stage 13: what Java has and the game had not yet: blocks that work, things that hang and stand, boats, tridents, horns and raids."""
import math
import numpy as np
import dsp
from dsp import at, bell, filt, mix, noise, swell, tone
from recipe import E, group, same
from blocks import mat

group('rest', 'effects')

BOOK, FLIP, WOOD, THUMP, CLOTH, POP = 'kr:bookPlace[1-3]', 'kr:bookFlip*', 'mw:wood_slam_0[1-4]', 'og:dog-o-sfx/thump', 'kr:cloth[1-4]', 'og:pop-sounds/pop[29]'
ROD = 'r1:wooden_0* r=1.5 rj=.12 d=.12'

mat('candle', ['md:mud_1[0-5] r=1.5 lp=5000 d=.12', 'ki:drop_00[1-4] g=-9 r=1.1 d=.1 lp=5000'], ['md:mud_1[0-5] r=1.7 lp=4500 d=.1', 'ki:drop_00[1-4] g=-11 r=1.3 d=.08 lp=4500'], d=0.2, sd=0.14)
E('block.candle.ambient', 3, lambda i: filt(noise(.35, 300 + i), 'band', (900, 3600)) * swell(.35, .2) * (.5 + .5 * np.sin(np.arange(int(.35 * dsp.SR)) / dsp.SR * (60 + 9 * i))), d=.35, f=.15, L=-28)
E('block.cake.add_candle', 3, 'md:mud_1[0-4] r=1.25 rj=.06 lp=3500 d=.16', CLOTH + ' g=-9 r=1.5 d=.1', d=.2, f=.08, L=-17)

mat('chiseled_bookshelf', ['mw:wood_hit_0* r=.95 d=.24', BOOK + ' g=-4 r=.9'], ['mw:wood_hit_0* r=1.25 d=.14 lp=5000'], d=0.32)
E('block.chiseled_bookshelf.insert', 4, BOOK + ' r=1 rj=.07', WOOD + ' g=-10 r=1.5 d=.1 at=.05', d=.3, f=.1, L=-15)
E('block.chiseled_bookshelf.pickup', 4, FLIP + ' r=1.05 rj=.06 sh=3500,-8 d=.22', CLOTH + ' g=-7 r=1.3 d=.16', d=.28, f=.1, L=-16)
E('block.chiseled_bookshelf.insert.enchanted', 4, BOOK + ' r=1 rj=.07', lambda i: at(mix(bell(1046 * (1 + .1 * i), .5, .4, .25), at(bell(1568 * (1 + .1 * i), .5, .4, .25), .06)) * .25, .05), d=.55, f=.3, L=-15)
E('block.chiseled_bookshelf.pickup.enchanted', 4, FLIP + ' r=1.05 rj=.06 sh=3500,-8 d=.22', lambda i: mix(bell(1568 * (1 + .08 * i), .5, .4, .25), at(bell(1046 * (1 + .08 * i), .5, .4, .25), .07)) * .25, d=.55, f=.3, L=-16)

E('block.crafter.craft', 1, 'mw:wood_hammer_0* r=1.1 d=.16', lambda i: at(filt(noise(.05, 7), 'band', (1400, 5200)) * np.exp(-np.linspace(0, 6, int(.05 * dsp.SR))), .1), 'kr:metalLatch g=-3 r=1.3 at=.08 d=.2', d=.34, f=.12, L=-14)
E('block.crafter.fail', 1, 'kr:metalLatch r=.8 d=.16', 'ku:click4 g=-3 r=.75', d=.24, f=.09, L=-16)

E('block.scaffolding.break', 4, 'r1:wooden_0* r=1.2 rj=.1 d=.22', 'mw:wood_cracking_0* g=-8 r=1.35 d=.18 sh=3500,-8', d=.28, f=.1, L=-15)
E('block.scaffolding.place', 4, 'r1:wooden_0* r=1.35 rj=.1 d=.18', 'mw:wood_hit_0* g=-6 r=1.5 d=.12', d=.24, f=.09, L=-15)
same('block.scaffolding.hit', 'block.scaffolding.step')
same('block.scaffolding.fall', 'block.scaffolding.step')
E('block.lightning_rod.strike', 1, lambda i: filt(noise(.5, 41), 'high', 1800) * np.exp(-np.linspace(0, 7, int(.5 * dsp.SR))), lambda i: mix(bell(520, .9, .8, .3), bell(782, .9, .6, .25)) * .4, d=.9, f=.4, L=-12)
E('block.straw_bed.rustle', 3, 'oc:FEETHmn_ShoeGrassWalk_OS_0* r=.85 d=.35 lp=6000', CLOTH + ' g=-8 r=.8', d=.42, f=.16, L=-17)

# ---- Things that hang and stand ----
E('entity.painting.place', 3, 'mw:wood_hit_0* r=1.2 d=.16', CLOTH + ' g=-5 r=.9 d=.24', d=.28, f=.1, L=-15)
E('entity.painting.break', 3, WOOD + ' r=1.15 rj=.06 d=.2', CLOTH + ' g=-4 r=.8 d=.26', d=.34, f=.12, L=-15)
E('entity.item_frame.place', 3, 'mw:wood_hit_0* r=1.4 rj=.06 d=.14', 'kr:handleSmallLeather* g=-7 r=1.2 d=.18', d=.24, f=.09, L=-15)
E('entity.item_frame.break', 3, WOOD + ' r=1.5 rj=.06 d=.15', 'kr:dropLeather g=-5 r=1.3 d=.2', d=.28, f=.1, L=-15)
E('entity.item_frame.add_item', 3, 'kr:handleSmallLeather* r=1.3 d=.16', POP + ' g=-6 r=.9', d=.2, f=.08, L=-16)
E('entity.item_frame.remove_item', 3, 'kr:handleSmallLeather* r=1.05 d=.18', POP + ' g=-5 r=1.3', d=.2, f=.08, L=-16)
E('entity.item_frame.rotate_item', 4, 'ku:click4 r=1.15 rj=.08', 'mw:wood_hit_0* g=-8 r=1.9 d=.08', d=.13, f=.05, L=-17)
for what in ('place', 'break', 'add_item', 'remove_item', 'rotate_item'): same(f'entity.glow_item_frame.{what}', f'entity.item_frame.{what}', 1.12)
E('entity.armor_stand.place', 3, 'mt:default_dig_cracky.* r=.8 d=.16', WOOD + ' g=-1 r=1 d=.2', d=.3, f=.1, L=-14)
E('entity.armor_stand.fall', 3, WOOD + ' r=.85 rj=.06 d=.22', THUMP + ' g=-3 r=1', d=.3, f=.1, L=-15)
E('entity.armor_stand.hit', 3, WOOD + ' r=1.25 rj=.08 d=.16', d=.18, f=.07, L=-15)
E('entity.armor_stand.break', 3, 'mw:wood_breaking_0[12] r=1.3 rj=.05 d=.35', WOOD + ' g=-2 r=1', d=.42, f=.14, L=-14)
E('entity.cushion.place', 3, CLOTH + ' r=.8 rj=.06 lp=3000', THUMP + ' g=-5 r=1.1 lp=1500', d=.28, f=.1, L=-16)
E('entity.cushion.break', 3, CLOTH + ' r=1.05 rj=.06 lp=3800', CLOTH + ' g=-4 r=.7 at=.05', d=.3, f=.1, L=-16)

# ---- Boats ----
E('entity.boat.paddle_water', 8, 'oc:BOATRow_RowboatOarRowing_OS_0[1-4] #1 r=1.25 rj=.1 d=.55 lp=4200', d=.55, a=.03, f=.22, L=-18)
E('entity.boat.paddle_land', 6, WOOD + ' r=.95 rj=.1 d=.16 lp=3500', 'mt:default_gravel_dig.* g=-5 r=.85 d=.2 lp=4500', d=.26, f=.1, L=-18)

# ---- The trident ----
RING = lambda f, d, t, s: mix(bell(f, d, .9, t), bell(f * 1.51, d, .6, t * .8) * .6, filt(noise(d, s), 'band', (2200, 7000)) * np.exp(-np.linspace(0, 20, int(d * dsp.SR))) * .7)
E('item.trident.throw', 2, 'oc:WHSH_WhooshSmall_OS_0[123] r=.85 rj=.06 d=.4', lambda i: RING(620 + 40 * i, .35, .09, 90 + i) * .25, d=.42, f=.15, L=-14)
E('item.trident.hit', 3, 'oc:FGHTImpt_PunchHarder_OS_0* r=1.1 d=.25 hp=80', lambda i: RING(540 + 50 * i, .4, .12, 95 + i) * .5, d=.42, f=.16, L=-13)
E('item.trident.hit_ground', 3, 'mt:default_dig_cracky.* r=.75 d=.2', lambda i: RING(430 + 40 * i, .6, .2, 99 + i) * .5, d=.6, f=.25, L=-14)
E('item.trident.return', 3, 'oc:WHSH_WhooshSmall_OS_0[123] r=1.2 rj=.06 d=.3', lambda i: mix(bell(880 * (1 + .1 * i), .9, .5, .4), at(bell(1174 * (1 + .1 * i), .9, .5, .4), .09)) * .35, d=1., f=.5, L=-16)
for n, (r, d) in enumerate(((1.1, .9), (.95, 1.2), (.8, 1.6)), 1):
    E(f'item.trident.riptide_{n}', 1, lambda i, r=r, d=d, n=n: filt(noise(d, 110 + n), 'band', (260 * r, 2600 * r)) * swell(d, .18), f'oc:BOATRow_RowboatOarRowing_OS_01 #1 r={r * .8} g=-2 d=.9', 'oc:SWSH_Swoosh_OS_0[25] r=.7 g=-2', d=d, a=.02, f=d * .45, L=-12)
E('item.trident.thunder', 1, lambda i: mix(filt(noise(3.2, 121), 'low', 420) * np.exp(-np.linspace(0, 5, int(3.2 * dsp.SR))) * 2.2, filt(noise(.25, 122), 'high', 1500) * np.exp(-np.linspace(0, 9, int(.25 * dsp.SR)))), d=3.2, f=1.6, L=-9, rv=(2.2, .3))

# ---- The conduit ----
def deep(f, d, s):
    t = np.arange(int(d * dsp.SR)) / dsp.SR
    return mix(tone(f, d) * .6, tone(f * 1.5, d) * .3, tone(f * 2.01, d) * .2, filt(noise(d, s), 'low', 700) * .5) * (.75 + .25 * np.sin(2 * math.pi * 1.6 * t))
E('block.conduit.ambient', 1, lambda i: deep(98, 3.2, 131) * swell(3.2, .35), d=3.2, a=.3, f=1.1, L=-20)
E('block.conduit.ambient.short', 9, lambda i: mix(bell(392 * (1 + .09 * i), 1.1, .3, .5) * .5, filt(noise(1.1, 140 + i), 'band', (240, 1100)) * swell(1.1, .3) * .5), d=1.1, f=.5, L=-21)
E('block.conduit.deactivate', 1, lambda i: mix(bell(262, 1.6, .7, .6), at(bell(196, 1.4, .7, .6), .16), at(bell(131, 1.2, .7, .6), .34), filt(noise(1.7, 133), 'low', 900) * swell(1.7, .1) * .6), d=1.8, f=.7, L=-14)
E('block.conduit.attack.target', 3, 'og:bubble-sound-effects/bubbles-single[12] r=.7 rj=.1', lambda i: RING(300 + 45 * i, .5, .14, 136 + i) * .6, d=.55, f=.25, L=-14)

# ---- Horns ----
def horn(notes, seed=0, dark=1500, rough=.12):
    """A ram's horn: notes (pitch, seconds) slide into each other; the breath is heard at every beginning."""
    total = sum(d for _, d in notes)
    n = int(total * dsp.SR)
    f = np.concatenate([np.full(int(d * dsp.SR) + 1, p) for p, d in notes])[:n]
    f = np.pad(f, (0, n - len(f)), mode='edge')
    k = int(.05 * dsp.SR)
    f = np.convolve(np.pad(f, (k, k), mode='edge'), np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), 'valid')[:n]
    t = np.arange(n) / dsp.SR
    f = f * (1 + .006 * np.sin(2 * math.pi * 5.1 * t + seed) * np.minimum(1, t / .5))
    ph = 2 * math.pi * np.cumsum(f) / dsp.SR
    x = sum(np.sin(ph * h + .3 * h) * a for h, a in ((1, 1), (2, .72), (3, .5), (4, .3), (5, .2), (6, .12), (7, .07)))
    env, p = np.zeros(n), 0
    for _, d in notes:
        m = min(n - p, int(d * dsp.SR))
        u = np.linspace(0, 1, m)
        env[p:p + m] = np.minimum(1, u * d / .07) * (1 - .25 * u) * np.minimum(1, (1 - u) * d / .09 + .35)
        p += m
    breath = filt(np.random.default_rng(seed).standard_normal(n), 'band', (500, 2600)) * rough
    return filt(x * .22 + breath, 'low', dark + 900) * env * np.minimum(1, (total - t) / .6)

HORNS = (  # ponder, sing, seek, feel; and those of screaming goats: admire, call, yearn, dream
    [(174.6, 1.2), (207.7, .5), (174.6, 1.9)], [(196, .8), (246.9, .5), (293.7, 1.9)], [(146.8, .9), (220, 2.4)], [(164.8, 1.5), (146.8, .5), (123.5, 1.7)],
    [(261.6, .5), (329.6, .5), (392, 2.2)], [(220, .35), (220, .35), (329.6, 2.4)], [(246.9, 1.3), (233.1, .6), (185, 1.9)], [(185, .8), (277.2, .8), (246.9, .6), (185, 1.6)],
)
for n, notes in enumerate(HORNS):
    E(f'item.goat_horn.sound.{n}', 1, lambda i, notes=notes, n=n: horn(notes, 150 + n, 1500 if n < 4 else 2100, .12 if n < 4 else .2), d=sum(d for _, d in notes) + .1, f=.5, L=-11, rv=(2.4, .28), cat='player')
E('event.raid.horn', 3, lambda i: mix(horn([(98 * (1 + .06 * i), .6), (146.8 * (1 + .06 * i), 2.6)], 170 + i, 1300, .18), at(horn([(73.4 * (1 + .06 * i), 2.9)], 175 + i, 900, .1) * .7, .2)), d=3.3, f=.9, L=-9, rv=(2.8, .34), cat='hostile')

# ---- In the hand ----
E('item.spyglass.use', 1, 'kr:metalClick r=1.25 d=.14', 'kr:metalLatch g=-5 r=1.5 at=.07 d=.12', 'ki:scroll_002 g=-10 r=.9', d=.24, f=.08, L=-18)
E('item.spyglass.stop_using', 1, 'kr:metalLatch r=1.35 d=.12', 'kr:metalClick g=-4 r=1 at=.06 d=.14', d=.22, f=.08, L=-18)
E('item.bundle.insert', 3, 'kr:handleSmallLeather* r=1.2 rj=.06 d=.18', CLOTH + ' g=-5 r=1.3 d=.14', d=.2, f=.08, L=-17)
E('item.bundle.insert_fail', 1, 'kr:dropLeather r=.9 d=.16', THUMP + ' g=-6 r=1.2', d=.2, f=.08, L=-18)
E('item.bundle.remove_one', 3, 'kr:handleSmallLeather* r=1.45 rj=.06 d=.14', POP + ' g=-7 r=1.1', d=.18, f=.07, L=-17)
E('item.bundle.drop_contents', 3, 'kr:dropLeather r=1.05 d=.22', 'kr:handleSmallLeather* g=-2 r=.85 at=.04 d=.26', CLOTH + ' g=-4 r=.9', d=.34, f=.12, L=-15)
E('item.book.page_turn', 3, FLIP + ' r=1.1 rj=.06 sh=3500,-9 d=.26', d=.28, f=.1, L=-18)
E('item.book.put', 2, BOOK + ' r=.95 rj=.05', d=.28, f=.1, L=-15)

group('rest', 'ui')
E('ui.toast.out', 1, CLOTH + ' r=1.2 d=.2', 'oc:WHSH_WhooshSmall_OS_0[123] g=-7 r=1.4 d=.2', d=.24, f=.1, L=-22)
E('ui.toast.challenge_complete', 1, lambda i: mix(*[at(mix(bell(f, 2.2, .6, .7), tone(f, 1.6, 'tri') * swell(1.6, .05) * .25), .13 * j) for j, f in enumerate((392, 523.3, 659.3, 784, 1046.5))]), d=2.8, f=1.1, L=-13, rv=(1.8, .25))
