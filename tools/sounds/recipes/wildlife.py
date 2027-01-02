"""The big wild animals, and the sounds of boats with engines."""
import numpy as np
from dsp import SR, at, fades, filt, mix, noise
from recipe import E, group
from animals import V, _clicks, hooves, paws

group('wildlife', 'friendly')


def _roar(f0, f1, d, rough, seed):
    """The chest under a roar: a low voice that breaks up, rising and dying away."""
    def make(i):
        rng = np.random.default_rng(seed + i)
        n = int(d * SR)
        t = np.linspace(0, 1, n)
        w = np.interp(np.arange(n), np.linspace(0, n, 16), rng.uniform(-1, 1, 16))
        f = (f0 + (f1 - f0) * np.sin(np.pi * np.minimum(1, t * 1.15)) ** .8) * (1 + .04 * w)
        ph = 2 * np.pi * np.cumsum(f) / SR
        x = sum(np.sin(ph * h + h) / h ** .8 for h in range(1, 14))
        x *= 1 - rough * .5 * (1 + np.sin(ph / 2 + 2 * w))
        x = x + filt(noise(d, seed + i), 'band', (300, 1800)) * 1.4 * rough
        env = np.minimum(1, t / .12) * np.minimum(1, (1 - t) / .45) ** 1.3
        return filt(x * env, 'low', 1500) * .1
    return make


def _trumpet(d, top, seed):
    """An elephant's trumpet: brass that leaps up, tears and falls."""
    def make(i):
        rng = np.random.default_rng(seed + i)
        n = int(d * SR)
        t = np.linspace(0, 1, n)
        w = np.interp(np.arange(n), np.linspace(0, n, 30), rng.uniform(-1, 1, 30))
        k = top * (1 + .06 * rng.uniform(-1, 1))
        f = np.interp(t, [0, .09, .3, .62, .85, 1], [.52, .93, 1, .96, .74, .5]) * k * (1 + .012 * w + .008 * np.sin(2 * np.pi * 27 * t * d))
        ph = 2 * np.pi * np.cumsum(f) / SR
        x = sum(np.sin(ph * h) * a for h, a in zip(range(1, 12), (.8, 1, .95, .8, .65, .5, .38, .28, .2, .13, .08)))
        x *= 1 + .5 * np.sin(ph / 2) * np.interp(t, [0, .35, .7, 1], [.2, .4, 1, 1])
        x += filt(noise(d, seed + i), 'band', (900, 5000)) * np.interp(t, [0, .1, .6, 1], [1, .5, .7, 1.2])
        env = np.minimum(1, t / .05) * np.minimum(1, (1 - t) / .28)
        return filt(np.tanh(x * env * .55), 'low', 5200) * .4
    return make


# ---- Lions, tigers, leopards, cheetahs ----
V('lion', 'ambient', 4, 'og:bear-growls/bear_0* r=.72 rj=.05 lp=2200', 'vl:mobs_mc_bear_random.* g=-5 r=.85 dr=2 lp=2200 d=1.2', d=1.3, f=0.4, hp=45)
V('lion', 'warning', 3, _roar(70, 165, 2.5, .75, 610), 'og:bear-growls/bear_0* g=-1 r=.55 t=.75 rj=.04 lp=2600 at=.15', 'og:cc0-deep-monster-roar/monster_roar g=-7 r=1.5 @0-3.4 hp=70 lp=2200', d=2.6, f=0.7, L=-12, hp=45)
V('lion', 'attack', 3, 'og:monster-snarls/monster-snarl-attack #1-3 r=.8 d=.7 lp=4500', 'og:bear-growls/bear_0* g=-2 r=.85 d=.6', d=0.75, f=0.2, L=-13, hp=60)
V('lion', 'hurt', 3, 'og:bear-growls/bear_0* r=1.02 rj=.07 d=.55', 'vl:mobs_mc_bear_hurt.1 g=-4 r=.88', d=0.6, f=0.2, hp=60)
V('lion', 'death', 2, 'vl:mobs_mc_bear_death.1 r=.74 rj=.04', 'og:bear-growls/bear_02 g=-4 r=.6 lp=2500', d=1.7, f=0.6, hp=50)
paws('lion', r=.72, soft=1)
V('tiger', 'ambient', 4, 'og:monster-snarls/monster-snarls_0 #1-4 r=.92 rj=.04 lp=2600 d=1.2', 'og:cat-purr-meow/cat_purractive_loop g=-6 @.5-3 r=1.3 d=1.1', d=1.2, f=0.4, hp=45)
V('tiger', 'warning', 3, _roar(95, 215, 1.6, .85, 630), 'og:monster-snarls/monster-snarls-2_0 #1-2 g=-1 r=.78 rj=.05 d=1.6 lp=4200', 'og:bear-growls/bear_0* g=-5 r=.75 lp=2600', d=1.7, f=0.5, L=-12, hp=55)
V('tiger', 'attack', 3, 'og:monster-snarls/monster-snarl-attack #4-6 r=.88 d=.6 lp=5000', 'vl:mobs_mc_bear_attack.* g=-4 r=1 d=.5', d=0.65, f=0.2, L=-13, hp=65)
V('tiger', 'hurt', 3, 'og:monster-snarls/monster-snarl-5 #1-3 r=.95 d=.5 lp=4500', 'og:bear-growls/bear_01 g=-5 r=1.2 d=.4', d=0.55, f=0.2, hp=70)
V('tiger', 'death', 2, 'og:monster-snarls/monster-snarls_0 #2-3 r=.7 rj=.04 lp=2600', 'vl:mobs_mc_bear_death.1 g=-5 r=.9', d=1.5, f=0.6, hp=50)
paws('tiger', r=.75, soft=2)
# A leopard saws: the same rough breath in and out, over and over.
_SAW = [lambda i, j=j: at(fades(filt(noise(.2, 700 + i * 9 + j), 'band', (180, 900)) * (1 + .8 * np.sin(2 * np.pi * (46 if j % 2 else 38) * np.arange(int(.2 * SR)) / SR)) * (.5 if j % 2 else .32), .05, .1), .24 * j) for j in range(6)]
V('leopard', 'ambient', 4, *_SAW, 'og:cat-purr-meow/cat_purractive_loop g=-8 @.5-3 r=1.5 d=1.4', d=1.5, f=0.2, hp=60, L=-16)
V('leopard', 'warning', 3, 'og:monster-snarls/monsters-snarls-3_0 #1-3 r=1 d=1 lp=5000', 'vl:mobs_mc_cat_hiss g=-8 r=.7', d=1.1, f=0.35, L=-13, hp=80)
V('leopard', 'attack', 3, 'og:monster-snarls/monsters-snarls-3_0 #4-6 r=1.15 d=.5 lp=5500', d=0.5, f=0.18, L=-13, hp=80)
V('leopard', 'hurt', 3, 'og:monster-snarls/monster-snarl-5 #4-6 r=1.2 d=.4 lp=5500', 'vl:mobs_mc_ocelot_hurt g=-7 r=.7 lp=5000', d=0.45, hp=80)
V('leopard', 'death', 2, 'og:monster-snarls/monster-snarl-5 #7-8 r=.85 d=1 lp=4500', 'vl:mobs_mc_ocelot_hurt g=-8 r=.55 lp=4000', d=1.0, f=0.4, hp=70)
paws('leopard', r=.9, soft=4, L=-17)
# A cheetah does not roar: it chirps like a bird, and purrs.
V('cheetah', 'ambient', 4, 'an:animalia_goldfinch.* r=.62 rj=.05 d=.3 lp=6000', 'og:cat-purr-meow/cat_softmew #1 g=-5 r=1.35 d=.3', 'og:cat-purr-meow/cat_purractive_loop g=-3 @.5-3 r=1.6 d=1.1 at=.2', d=1.2, f=0.4, L=-17, hp=50)
V('cheetah', 'warning', 2, 'vl:mobs_mc_cat_hiss r=.72 rj=.05 sh=4500,-8', 'og:monster-snarls/monsters-snarls-3_0 #2-3 g=-6 r=1.4 d=.8', d=0.95, f=0.3, hp=90)
V('cheetah', 'attack', 3, 'og:monster-snarls/monsters-snarls-3_0 #1-3 r=1.45 d=.4 lp=6000', 'vl:mobs_mc_cat_hiss g=-9 r=1 d=.3', d=0.42, f=0.15, hp=90)
V('cheetah', 'hurt', 3, 'an:animalia_cat_hurt r=.78 rj=.06', 'og:monster-snarls/monster-snarl-5 #2-4 g=-7 r=1.5 d=.35', d=0.5, hp=90)
V('cheetah', 'death', 2, 'an:animalia_cat_hurt r=.55 rj=.04', 'og:monster-snarls/monster-snarl-5 #5-6 g=-7 r=1.05 d=.8', d=1.0, f=0.4, hp=80)
paws('cheetah', r=1, soft=3, L=-17)

# ---- Bears, hyenas, gorillas ----
V('bear', 'ambient', 4, 'vl:mobs_mc_bear_random.* r=.98 rj=.05 dr=2.5', 'og:bear-growls/bear_0* g=-6 r=.78 lp=2200 d=1', d=1.2, f=0.35, hp=50)
V('bear', 'warning', 3, 'og:bear-growls/bear_0* r=.8 rj=.05', 'vl:mobs_mc_bear_growl.* g=-1 r=.88 dr=2 d=1.5', _roar(85, 150, 1.5, .8, 650), d=1.6, f=0.45, L=-12, hp=50)
V('bear', 'attack', 3, 'vl:mobs_mc_bear_attack.* r=.88 rj=.05 d=.7', 'og:bear-growls/bear_0* g=-3 r=.95 d=.5', d=0.7, f=0.2, L=-13, hp=60)
V('bear', 'hurt', 3, 'vl:mobs_mc_bear_hurt.1 r=.86 rj=.07', 'og:bear-growls/bear_01 g=-5 r=.95 d=.5', d=0.65, f=0.2, hp=55)
V('bear', 'death', 2, 'vl:mobs_mc_bear_death.1 r=.8 rj=.04', 'og:bear-growls/bear_01 g=-6 r=.65', d=1.6, f=0.5, hp=50)
paws('bear', r=.66, soft=-1)
V('hyena', 'ambient', 4, 'og:some-animal-noise/* r=.62 rj=.06 lp=4500', 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-2 g=-7 r=.75 d=.8 lp=4500', d=1.3, f=0.35, L=-16)
V('hyena', 'warning', 3, 'og:witch-cackle/witch_cackle-1_0 r=.52 rj=.05 lp=5200', 'cr:barking_02 g=-4 r=1.05', 'cr:barking_01 g=-4 r=1.3 at=.42', d=1.5, f=0.4, L=-14)
V('hyena', 'attack', 3, 'og:dog-o-sfx/chomp r=.9 rj=.08', 'og:dog-growl/dog-growl g=-2 r=1.1 d=.35', d=0.4)
V('hyena', 'hurt', 3, 'cr:barking_01 r=1.35 rj=.07', 'vl:mobs_mc_wolf_hurt.1 g=-4 r=.85', d=0.42)
V('hyena', 'death', 2, 'vl:mobs_mc_wolf_death r=.78 rj=.04', 'og:some-animal-noise/* g=-8 r=.5 lp=3500 d=.9', d=1.1, f=0.4)
paws('hyena', r=.92)
V('gorilla', 'ambient', 4, 'og:gorilla-sounds/gorilla_grunt #1-4 r=.72 rj=.04 lp=3500', d=0.8, f=0.2, hp=60)
_BEAT = [f'og:dog-o-sfx/thump r={.95 + .06 * (j % 2)} g={-1 - .5 * (j % 3)} d=.16 at={.55 + .115 * j:.3f} k={j}' for j in range(8)]
V('gorilla', 'warning', 3, 'og:gorilla-sounds/gorilla_roar r=.74 rj=.05', *_BEAT, d=1.75, f=0.3, L=-12, hp=60)
V('gorilla', 'attack', 3, 'og:gorilla-sounds/gorilla_snarl_0[123] r=.8 d=.7', 'oc:FGHTImpt_PunchHarder_OS_0* g=-3 r=.8 d=.35 at=.12', d=0.8, f=0.2, L=-13, hp=60)
V('gorilla', 'hurt', 3, 'og:gorilla-sounds/gorilla_snarl_0[124] r=1 d=.5', d=0.55, f=0.18, hp=70)
V('gorilla', 'death', 2, 'og:gorilla-sounds/gorilla_snarl_0[34] r=.58 rj=.04', d=1.8, f=0.7, hp=50)
paws('gorilla', r=.7)

# ---- Bison, hippos, elephants, giraffes ----
V('bison', 'ambient', 4, 'og:yak-imitation/yak r=.78 rj=.07', 'cr:grunt_01 g=-9 r=.6 lp=1500', d=0.8, f=0.25, hp=45)
V('bison', 'warning', 3, 'an:animalia_horse_idle.2 r=.62 rj=.05 d=.7 lp=3500', 'og:yak-imitation/yak g=-1 r=.62 at=.35', 'oc:FEETHmn_ShoeDirtWalk_OS_0[13] g=-3 r=.7 at=.75', d=1.25, f=0.3, L=-13, hp=45)
V('bison', 'attack', 3, 'oc:FGHTImpt_PunchHarder_OS_0* r=.75 d=.4 hp=60', 'og:yak-imitation/yak g=-3 r=1', d=0.5, L=-12, hp=50)
V('bison', 'hurt', 3, 'an:animalia_cow_hurt r=.68 rj=.06', 'og:yak-imitation/yak g=-4 r=1.05', d=0.6, f=0.2, hp=50)
V('bison', 'death', 2, 'an:animalia_cow_death r=.66 rj=.04', 'og:yak-imitation/yak g=-5 r=.5', d=1.7, f=0.6, hp=45)
hooves('bison', r=0.68, L=-13)
# A crocodile hisses, and bellows so low that it is more felt than heard; its jaws shut like a trunk lid.
_HISS = lambda d, hi, seed: lambda i: fades(filt(noise(d, seed + i), 'band', (700, hi)) * np.minimum(1, np.linspace(0, 5, int(d * SR))), .02, d * .45) * .16
V('crocodile', 'ambient', 3, _HISS(1.0, 3000, 820), lambda i: _roar(34, 46, 1.1, .6, 830)(i) * .8, d=1.1, f=0.4, hp=40, L=-19)
V('crocodile', 'warning', 3, _roar(42, 78, 1.9, .85, 840), _HISS(1.5, 4200, 850), 'vl:mobs_mc_cat_hiss g=-7 r=.5 lp=3500', d=1.9, f=0.6, L=-13, hp=35)
V('crocodile', 'attack', 3, 'og:dog-o-sfx/chomp r=.55 rj=.06', 'oc:FGHTImpt_PunchHarder_OS_0* g=-2 r=.8 d=.3', _HISS(.35, 3800, 860), d=0.6, f=0.2, L=-12, hp=50)
V('crocodile', 'hurt', 3, 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-3 r=.6 d=.5 lp=3500', _HISS(.45, 3500, 870), d=0.55, f=0.2, hp=60)
V('crocodile', 'death', 2, _roar(70, 32, 1.9, .8, 880), _HISS(1.6, 2600, 890), d=1.9, f=0.8, hp=35)
paws('crocodile', r=.8, soft=1)
# A shark has no voice: water parting before something big, and then the teeth.
V('shark', 'ambient', 3, 'wt:bubble_0[12] r=.6 rj=.08 lp=1200', lambda i: fades(filt(noise(1.4, 900 + i), 'low', 340), .4, .7) * .4, d=1.4, a=0.2, f=0.6, hp=35, L=-21)
V('shark', 'warning', 2, lambda i: fades(filt(noise(1.7, 910 + i), 'low', 420), .7, .5) * .7, lambda i: _roar(30, 44, 1.6, .3, 920)(i) * .8, d=1.7, a=0.3, f=0.5, hp=32, L=-15)
V('shark', 'attack', 3, 'og:dog-o-sfx/chomp r=.6 rj=.06', 'wt:splash_0[1357] g=-3 r=.7 d=.6 lp=4500', 'oc:FGHTImpt_PunchHarder_OS_0* g=-4 r=.7 d=.3 lp=1500', d=0.7, f=0.25, L=-12, hp=45)
V('shark', 'hurt', 3, 'oc:FGHTImpt_PunchRegular_OS_0* r=.7 d=.3 lp=1800', 'wt:splash_0[69] g=-5 r=.8 lp=3000', d=0.5, f=0.2, hp=50)
V('shark', 'death', 2, 'wt:splash_0[1357] r=.55 d=1.4 lp=2600', lambda i: _roar(48, 28, 1.6, .3, 930)(i), d=1.6, f=0.7, hp=35)
# A hippo wheezes and then honks, lower and lower.
_HONK = [f'an:animalia_pig.1 r={r} g={g} at={t} d=.4 lp=1400' for r, g, t in ((.42, 0, 0), (.38, -2, .42), (.35, -4, .8), (.33, -6, 1.15))]
V('hippo', 'ambient', 4, *_HONK, 'og:foghorn-kinda-gross/foghorn_kinda_gross g=-8 r=.95 @0-1.2', d=1.6, f=0.35, hp=40)
V('hippo', 'warning', 3, 'og:foghorn-kinda-gross/foghorn_kinda_gross r=.85 rj=.05 @0-1.4', _roar(60, 110, 1.6, .7, 670), 'oc:HMNBrth_MaleBreathing_OS_01 #3-5 g=-6 r=.7 d=.6 lp=3000', d=1.7, f=0.5, L=-12, hp=40)
V('hippo', 'attack', 3, 'og:dog-o-sfx/chomp r=.6 rj=.07', 'an:animalia_pig_hurt g=-2 r=.45 d=.6 lp=2000', d=0.65, f=0.2, L=-12, hp=45)
V('hippo', 'hurt', 3, 'an:animalia_pig_hurt r=.46 rj=.07 lp=2600', 'cr:grunt_05 g=-5 r=.7', d=0.6, f=0.2, hp=45)
V('hippo', 'death', 2, 'an:animalia_pig_death r=.42 rj=.04 lp=2200', 'og:foghorn-kinda-gross/foghorn_kinda_gross g=-6 r=.7', d=1.7, f=0.6, hp=40)
paws('hippo', r=.62, soft=-2, L=-14)
V('elephant', 'ambient', 4, lambda i: _roar(27, 38, 1.8, .35, 690)(i) * 1.3, 'cr:grunt_0[124] g=-10 r=.45 lp=900', 'oc:HMNBrth_MaleBreathing_OS_01 #1-3 g=-9 r=.6 d=1 lp=1800', d=1.9, a=0.06, f=0.6, hp=32)
V('elephant', 'warning', 3, _trumpet(1.35, 560, 710), 'og:foghorn-kinda-gross/foghorn_kinda_gross g=-9 r=1.5', d=1.45, f=0.3, L=-12, hp=90, rv=(.9, .14))
V('elephant', 'attack', 3, _trumpet(.6, 470, 730), 'oc:FGHTImpt_PunchHarder_OS_0* g=0 r=.62 d=.45 hp=45', d=0.75, f=0.2, L=-12, hp=50)
V('elephant', 'hurt', 3, _trumpet(.5, 640, 750), 'cr:grunt_05 g=-6 r=.55', d=0.6, f=0.18, hp=60)
V('elephant', 'death', 2, lambda i: _trumpet(1.6, 380, 770)(i) * .7, _roar(80, 40, 2.1, .5, 780), d=2.3, f=0.9, hp=40, rv=(.9, .12))
V('elephant', 'step', 5, 'og:dog-o-sfx/thump r=.7 rj=.1 d=.24', 'oc:FEETHmn_ShoeDirtLand_OS_0* g=-1 r=.6 d=.3 lp=2200', d=0.3, f=0.1, L=-13, hp=60)
# Giraffes are all but silent: a snort, a low hum.
V('giraffe', 'ambient', 4, 'an:animalia_horse_idle.[23] r=.78 rj=.07 d=.6 lp=3800', lambda i: _roar(82, 98, .9, .1, 790)(i) * .5, d=0.9, f=0.3, L=-19, hp=60)
V('giraffe', 'warning', 2, 'an:animalia_horse_idle.2 r=.7 rj=.06 d=.7', 'og:yak-imitation/yak g=-5 r=1.2 at=.2', d=0.8, f=0.25, L=-15, hp=60)
V('giraffe', 'attack', 3, 'oc:SWSH_Swoosh_OS_0[35] r=.62 d=.4', 'oc:FGHTImpt_PunchHarder_OS_0* g=-1 r=.85 d=.35 at=.12', d=0.5, L=-13, hp=60)
V('giraffe', 'hurt', 3, 'an:animalia_horse_hurt r=.7 rj=.06 d=.5 lp=4500', d=0.55, f=0.2, hp=60)
V('giraffe', 'death', 2, 'an:animalia_horse_death r=.62 rj=.04 lp=3800', d=1.5, f=0.5, hp=50)
hooves('giraffe', r=0.8, L=-15)


# ---- Boats with engines ----
def _engine(d, fire, seed, body=(90, 900), hiss=.3, uneven=.25):
    """An engine turning over: `fire` strokes a second, no two alike, coming round again at the end."""
    def make(i):
        rng = np.random.default_rng(seed + i)
        n = int(d * SR)
        out = np.zeros(n + SR // 2)
        strokes = int(round(d * fire))
        for s in range(strokes):
            a = int((s + rng.uniform(-.06, .06)) * n / strokes) % n
            m = int(min(.35, 2.4 / fire) * SR)
            t = np.arange(m) / SR
            f = body[0] * (1 + rng.uniform(-.08, .08))
            g = 1 + rng.uniform(-uneven, uneven)
            hit = sum(np.sin(2 * np.pi * f * h * t * (1 - t * .6) + h) / h ** .55 for h in range(1, 8)) * .55 * np.exp(-t * fire * 1.5)
            puff = filt(rng.normal(0, 1, m), 'band', (body[0] * 1.5, body[1])) * np.exp(-t * fire * 2.2) * 1.2
            out[a:a + m] += (hit + puff) * g
        x = out[:n]
        x[:SR // 2] += out[n:]
        h = filt(np.resize(noise(d / 2, seed + 50), n), 'band', (700, 3200)) * hiss
        return np.tile(np.tanh((x + h) * .5), 2)[:int(n * 1.5)] * .4
    return make


group('vehicles', 'effects')
E('entity.motor_boat.engine', 1, _engine(3, 27, 810, (112, 1500), .35), loop=(3, 1), hp=60, lp=5200, L=-18)
E('entity.motor_boat.start', 2, _engine(1.4, 13, 820, (100, 1300), .2, .5), 'rp:chain_0* g=-10 r=1.4 d=.3', d=1.1, a=0.02, f=0.5, hp=60, L=-15)
E('entity.motor_boat.stop', 2, _engine(1.2, 9, 830, (90, 1000), .15, .5), d=0.8, f=0.6, hp=60, L=-17)
E('entity.expedition_boat.engine', 1, _engine(4, 7, 840, (58, 700), .22, .18), loop=(4, 1.2), hp=36, lp=3200, L=-17)
E('entity.expedition_boat.start', 2, _engine(1.8, 4, 850, (55, 800), .3, .4), 'og:iron-door/* g=-9 r=.8 d=.6', d=1.6, f=0.6, hp=36, L=-15)
E('entity.expedition_boat.stop', 2, _engine(1.6, 3.2, 860, (50, 600), .35, .4), d=1.3, f=0.8, hp=36, L=-16)
E('entity.submarine.engine', 1, _engine(4, 15, 870, (72, 420), .08, .08), loop=(4, 1.2), hp=36, lp=900, L=-19)
E('entity.submarine.hatch', 2, 'og:iron-door/* r=.95 rj=.05 d=.9', 'mt:default_chest_close g=-6 r=.7', d=0.95, f=0.3, hp=60, L=-15)


def _ping(i):
    n = int(2.2 * SR)
    t = np.arange(n) / SR
    return sum(np.sin(2 * np.pi * f * t) * a * np.exp(-t * k) for f, a, k in ((1180, 1, 3.2), (1184, .6, 2.4), (2362, .12, 7))) * np.minimum(1, t / .006) * .25


E('entity.submarine.ping', 1, _ping, d=2.2, f=0.8, hp=200, L=-20, rv=(1.6, .35))
E('entity.submarine.dive', 2, 'wt:bubble_0* g=0 r=.6', 'wt:bubble_0* g=-3 r=.8 at=.25 k=1', 'wt:bubble_0* g=-4 r=.7 at=.55 k=2', lambda i: fades(filt(noise(1.4, 880 + i), 'band', (200, 1400)), .15, .8) * .2, d=1.4, f=0.6, L=-17)
E('entity.vehicle.crash', 3, 'og:metal-impact-sounds/* r=.8 d=.5 lp=4500', 'mw:wood_hit_0[789] g=-5 r=.7', d=0.55, f=0.2, hp=60, L=-13)
E('entity.vehicle.scrape', 2, 'og:scrapes/scrape-[12] r=.8 d=.7 lp=3500', d=0.7, f=0.25, L=-17)
E('entity.vehicle.break', 2, 'og:metal-impact-sounds/* r=.6 d=.8 lp=4000', 'mw:wood_breaking_01 g=-2 r=.8 rj=.06', d=0.9, f=0.3, hp=50, L=-13)
E('entity.vehicle.place', 2, 'wt:splash_0[2] r=.75 rj=.06', 'og:metal-impact-sounds/* g=-10 r=.7 d=.3 lp=3000', d=0.8, f=0.3, L=-15)


# ---- Rhinos, jaguars, anacondas, orcas, eagles, blue whales ----
V('rhino', 'ambient', 4, 'oc:HMNBrth_MaleBreathing_OS_01 #2-5 g=-2 r=.62 d=.7 lp=2600', 'cr:grunt_0[15] g=-7 r=.55 rj=.06 lp=1500', d=0.95, f=0.3, hp=45, L=-18)
V('rhino', 'warning', 3, 'an:animalia_horse_idle.2 r=.52 rj=.05 d=.8 lp=3000', _roar(58, 96, 1.2, .7, 1010), 'oc:FEETHmn_ShoeDirtWalk_OS_0[13] g=-2 r=.6 at=.85', d=1.4, f=0.35, L=-12, hp=42)
V('rhino', 'attack', 3, 'oc:FGHTImpt_PunchHarder_OS_0* r=.62 d=.45 hp=50', 'an:animalia_pig_hurt g=-3 r=.42 d=.5 lp=1800', d=0.6, f=0.2, L=-12, hp=45)
V('rhino', 'hurt', 3, 'an:animalia_pig_hurt r=.4 rj=.06 lp=2200', _roar(80, 60, .5, .7, 1020), d=0.6, f=0.2, hp=45)
V('rhino', 'death', 2, 'an:animalia_pig_death r=.36 rj=.04 lp=2000', _roar(72, 34, 1.7, .7, 1030), d=1.8, f=0.7, hp=40)
paws('rhino', r=.6, soft=-2, L=-14)

# A jaguar saws and grunts, deeper and shorter than a leopard.
V('jaguar', 'ambient', 4, 'og:monster-snarls/monsters-snarls-3_0 #1-4 r=.68 rj=.05 lp=2000 d=1', 'og:cat-purr-meow/cat_purractive_loop g=-8 @.5-3 r=1.15 d=1.2', d=1.3, f=0.3, hp=50, L=-16)
V('jaguar', 'warning', 3, _roar(105, 190, 1.25, .95, 1040), 'og:monster-snarls/monsters-snarls-3_0 #1-3 g=-1 r=.8 d=1.2 lp=4200', d=1.35, f=0.4, L=-12, hp=60)
V('jaguar', 'attack', 3, 'og:monster-snarls/monster-snarl-attack #2-4 r=1 d=.55 lp=5000', 'og:dog-o-sfx/chomp g=-4 r=.8 rj=.06', d=0.55, f=0.18, L=-13, hp=70)
V('jaguar', 'hurt', 3, 'og:monster-snarls/monster-snarl-5 #2-4 r=1.05 d=.45 lp=5000', 'vl:mobs_mc_ocelot_hurt g=-8 r=.6 lp=4000', d=0.5, f=0.2, hp=70)
V('jaguar', 'death', 2, 'og:monster-snarls/monster-snarls_0 #1-2 r=.78 rj=.04 lp=3000', 'vl:mobs_mc_ocelot_hurt g=-9 r=.45 lp=3500', d=1.3, f=0.5, hp=55)
paws('jaguar', r=.82, soft=2)

V('anaconda', 'ambient', 3, _HISS(1.2, 5200, 1050), d=1.25, f=0.4, hp=300, L=-21)
V('anaconda', 'warning', 3, _HISS(1.8, 7000, 1060), 'vl:mobs_mc_cat_hiss g=-6 r=.75 lp=6000', d=1.8, f=0.5, L=-13, hp=250)
V('anaconda', 'attack', 3, _HISS(.4, 6500, 1070), 'og:dog-o-sfx/chomp r=.95 rj=.07', d=0.5, f=0.18, L=-13, hp=80)
V('anaconda', 'hurt', 3, _HISS(.5, 6000, 1080), 'og:small-dino-raspy-calls/small_dino_raspy_calls #1-3 g=-7 r=.9 d=.4 lp=4000', d=0.5, f=0.2, hp=150)
V('anaconda', 'death', 2, _HISS(1.8, 3800, 1090), _roar(64, 36, 1.4, .8, 1100), d=1.8, f=0.8, hp=60)


def _slither(i):
    """Scales over earth: a dry rustle that swells and passes."""
    d = .42
    x = filt(noise(d, 1110 + i), 'band', (900, 5200)) * (1 + .8 * np.sin(2 * np.pi * (17 + i) * np.linspace(0, d, int(d * SR))))
    return fades(x, .14, .24) * .3


V('anaconda', 'step', 4, _slither, d=0.42, f=0.15, L=-24, hp=300)


def _moan(f, d, seed, pulse=0., air=.1):
    """A whale far off in the sea: one long note that bends along the points in `f`, the sea's own echo behind it."""
    def make(i):
        rng = np.random.default_rng(seed + i)
        n = int(d * SR)
        t = np.linspace(0, 1, n)
        k = 1 + .09 * rng.uniform(-1, 1)
        w = np.interp(np.arange(n), np.linspace(0, n, 9), rng.uniform(-1, 1, 9))
        g = np.interp(t, np.linspace(0, 1, len(f)), f) * k * (1 + .018 * w)
        ph = 2 * np.pi * np.cumsum(filt(g - g[0], 'low', 8) + g[0]) / SR
        x = sum(np.sin(ph * h) * a for h, a in zip(range(1, 7), (1, .55, .3, .17, .1, .05)))
        if pulse:
            x *= 1 - .55 * (.5 + .5 * np.sin(2 * np.pi * pulse * t * d))
        x += filt(noise(d, seed + i), 'low', 500) * air
        env = np.minimum(1, t / .16) * np.minimum(1, (1 - t) / .3)
        x = x * env
        return mix(x * .3, at(filt(x, 'low', 700) * .12, .23), at(filt(x, 'low', 450) * .08, .51))
    return make


def _call(i, up=False):
    """An orca: a squeal that is pulsed so fast that it sounds like a voice, with a jump in it."""
    rng = np.random.default_rng(1200 + i)
    d = [.75, .6, .9, .7, .8][i % 5]
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    f = np.interp(t, [0, .12, .5, .55, .85, 1], [[520, 900, 980, 1500, 1420, 900], [700, 1250, 1100, 820, 900, 1300], [600, 760, 820, 1750, 1900, 1200], [950, 1350, 1300, 1000, 760, 620], [560, 700, 1150, 1250, 1700, 1800]][(i + up) % 5]) * (1 + .03 * rng.uniform(-1, 1))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(ph * h) / h ** .7 for h in range(1, 7)) * (1 + .35 * np.sin(ph / 6))
    return filt(x * np.minimum(1, t / .06) * np.minimum(1, (1 - t) / .2), 'band', (450, 7500)) * .13


def _blow(d, low, seed):
    """Breath at the surface: a burst through a hole as wide as an arm, and a rain of drops after it."""
    def make(i):
        n = int(d * SR)
        t = np.linspace(0, 1, n)
        x = filt(noise(d, seed + i), 'band', (low, 3200)) * np.minimum(1, t / .02) * np.exp(-t * 5.5)
        y = filt(noise(d, seed + 50 + i), 'high', 3500) * np.minimum(1, t / .25) * (1 - t) ** 2 * .25
        return (x + y) * .5
    return make


V('orca', 'ambient', 5, _call, lambda i: at(_clicks(i + 40, 12, .03, .014), .5) * .7, d=1.05, f=0.3, L=-17, rv=(.8, .35))
V('orca', 'warning', 3, lambda i: _call(i, True), lambda i: at(_call(i + 2), .45), lambda i: _clicks(i + 60, 40, .016, .009) * .8, d=1.45, f=0.4, L=-12, rv=(.7, .3))
V('orca', 'attack', 3, 'og:dog-o-sfx/chomp r=.72 rj=.06', 'wt:splash_0[1357] g=-4 r=.8 d=.6 lp=5000', lambda i: _call(i + 3) * .5, d=0.75, f=0.25, L=-12, hp=60)
V('orca', 'hurt', 3, lambda i: _call(i + 1)[:int(.45 * SR)], 'oc:FGHTImpt_PunchRegular_OS_0* g=-4 r=.75 d=.3 lp=2000', d=0.5, f=0.2, hp=70)
V('orca', 'death', 2, _moan((900, 760, 420, 260), 1.6, 1210, 0, .05), 'wt:splash_0[1357] g=-6 r=.6 d=1.2 lp=2600', d=1.8, f=0.7, hp=50)
V('orca', 'spout', 3, _blow(1.1, 260, 1220), d=1.1, f=0.4, L=-14, hp=120)

V('blue_whale', 'ambient', 4, lambda i: _moan([(62, 60, 58, 44), (74, 88, 84, 60), (52, 50, 66, 64), (90, 72, 58, 50)][i], 3.6, 1230, 0, .12)(i), lambda i: _moan((124, 120, 110, 90), 3.6, 1240, 0, 0)(i) * .35, d=4.0, a=0.3, f=1.2, L=-14, hp=34, rv=(1.2, .4))
V('blue_whale', 'warning', 2, _moan((48, 70, 120, 96, 52), 3.2, 1250, 9, .2), _roar(38, 70, 2.8, .4, 1260), d=3.4, f=1.0, L=-11, hp=32, rv=(1.0, .35))
V('blue_whale', 'attack', 3, 'wt:splash_0[1357] r=.45 rj=.05 d=1.4 lp=3000', 'oc:FGHTImpt_PunchHarder_OS_0* r=.45 d=.6 lp=1200', d=1.4, f=0.5, L=-10, hp=35)
V('blue_whale', 'hurt', 3, _moan((90, 130, 104), 1.1, 1270, 0, .1), 'oc:FGHTImpt_PunchRegular_OS_0* g=-5 r=.55 d=.4 lp=1200', d=1.3, f=0.5, hp=38, rv=(.8, .3))
V('blue_whale', 'death', 2, _moan((110, 84, 60, 44, 34), 4.2, 1280, 0, .15), d=4.6, f=1.6, L=-12, hp=30, rv=(1.4, .4))
V('blue_whale', 'spout', 3, _blow(2.1, 130, 1290), 'wt:splash_0[69] g=-8 r=.6 at=.7 lp=4000', d=2.2, f=0.8, L=-11, hp=60)


def _kleek(i, notes, first, last, top, seed):
    """An eagle: thin, piping notes in a run, each a little drop in pitch."""
    rng = np.random.default_rng(seed + i)
    out, t0 = [], 0.
    for j in range(notes):
        d = (.16 if j == 0 else .085) * rng.uniform(.9, 1.1)
        n = int(d * SR)
        t = np.linspace(0, 1, n)
        f = top * (1 - .05 * j / notes) * (1.12 - .3 * t) * rng.uniform(.97, 1.03)
        ph = 2 * np.pi * np.cumsum(f) / SR
        x = (np.sin(ph) + .4 * np.sin(2 * ph) + .16 * np.sin(3 * ph)) * (1 + .3 * np.sin(2 * np.pi * 190 * t * d)) + filt(noise(d, seed + i * 20 + j), 'band', (2000, 7000)) * .25
        out.append(at(x * np.sin(np.pi * t) ** .55 * .26, t0))
        t0 += first + (last - first) * j / max(1, notes - 1)
    return mix(*out)


V('eagle', 'ambient', 4, lambda i: _kleek(i, 5 + i % 3, .2, .1, 2900, 1300), d=1.1, f=0.2, L=-17, hp=500, rv=(.9, .3))
V('eagle', 'warning', 3, lambda i: _kleek(i, 9, .13, .075, 3300, 1310), d=1.15, f=0.2, L=-13, hp=500, rv=(.8, .25))
V('eagle', 'attack', 3, lambda i: _kleek(i, 2, .12, .1, 3500, 1320), 'og:dragon-flap-0/dragonflap #1-2 g=-3 r=1.7 d=.25 dr=2', d=0.4, L=-14, hp=200)
V('eagle', 'hurt', 3, lambda i: _kleek(i, 2, .09, .09, 2700, 1330), 'og:crow-caw/crow_caw g=-7 r=1.4 rj=.06 lp=6000', d=0.35, L=-15, hp=300)
V('eagle', 'death', 2, lambda i: _kleek(i, 4, .16, .26, 2300, 1340), 'og:crow-caw/crow_caw g=-6 r=.95 lp=5000', d=1.0, f=0.3, hp=250)
V('eagle', 'fly', 4, 'og:dragon-flap-0/dragonflap #1-2 r=1.55 d=.22 dr=2', 'kr:cloth4 g=-4 r=1.1 d=.2', d=0.24, L=-19)
V('eagle', 'step', 3, 'mw:wood_cracking_0* r=1.5 d=.05 lp=5000', d=0.06, f=0.03, L=-22)


# ---- Elephant seals ----
def _drum(beats, every, f0, seed, rough=.8):
    """A bull's call: no roar but a row of wet, hollow claps that come up out of his chest and ring in the trunk."""
    def make(i):
        rng = np.random.default_rng(seed + i)
        d = beats * every + .5
        x = np.zeros(int(d * SR))
        for b in range(beats):
            n = int(.34 * SR)
            t = np.arange(n) / SR
            f = f0 * (1 + .12 * rng.uniform(-1, 1)) * np.exp(-t * 2.2)
            ph = 2 * np.pi * np.cumsum(f) / SR
            y = sum(np.sin(ph * h + h) / h ** .6 for h in range(1, 12)) * (1 - rough * .5 * (1 + np.sin(ph / 3)))
            y = filt(y, 'band', (90, 900)) + filt(noise(.34, seed + 20 * i + b), 'band', (250, 1700)) * 1.1 * np.exp(-t * 26)
            y *= np.minimum(1, t / .008) * np.exp(-t * 11)
            at0 = int((b * every + rng.uniform(0, .04)) * SR)
            x[at0:at0 + n] += y[:max(0, len(x) - at0)] * (.55 + .45 * np.sin(np.pi * (b + .7) / beats))
        return mix(x * .22, at(filt(x, 'low', 900) * .07, .11))
    return make


V('elephant_seal', 'ambient', 4, _drum(3, .36, 118, 1410), 'oc:HMNBrth_MaleBreathing_OS_01 #2-5 g=-8 r=.6 d=.8 lp=2200', d=1.5, f=0.35, hp=45, L=-17)
V('elephant_seal', 'warning', 3, _drum(6, .3, 128, 1420), _roar(66, 118, 1.9, .9, 1430), d=2.2, f=0.5, hp=45, L=-11)
V('elephant_seal', 'attack', 3, _drum(1, .3, 140, 1440), 'oc:FGHTImpt_PunchHarder_OS_0* g=-3 r=.55 d=.45 hp=50', 'og:dog-o-sfx/chomp g=-6 r=.62 rj=.06', d=0.6, f=0.2, hp=45, L=-12)
V('elephant_seal', 'hurt', 3, _roar(150, 105, .55, .9, 1450), 'an:animalia_pig_hurt g=-5 r=.48 d=.5 lp=2000', d=0.6, f=0.2, hp=50)
V('elephant_seal', 'death', 2, _roar(120, 44, 1.9, .9, 1460), 'an:animalia_pig_death g=-6 r=.4 lp=1700', d=2, f=0.8, hp=42)


def _heave(i):
    """A ton of blubber that drops on its belly and slides a little."""
    d = .5
    n = int(d * SR)
    t = np.arange(n) / SR
    thump = np.sin(2 * np.pi * np.cumsum(70 * np.exp(-t * 7)) / SR) * np.exp(-t * 13)
    drag = filt(noise(d, 1470 + i), 'band', (350, 2600)) * np.interp(t, [0, .09, .2, d], [0, .2, .5, 0])
    return fades(thump * .5 + drag * .22, .004, .2)


V('elephant_seal', 'step', 4, _heave, d=0.5, f=0.15, L=-17, hp=40)


# ---- Snow leopards ----
# They cannot roar: they puff through the nose at each other, and yowl over the valleys.
def _chuff(i):
    """Short soft snorts in a row, the lips fluttering."""
    d = .62
    n = int(d * SR)
    t = np.arange(n) / SR
    x = filt(noise(d, 1480 + i), 'band', (180, 1500)) * (1 + np.sin(2 * np.pi * (26 + 2 * i) * t))
    env = sum(np.exp(-((t - c) / .045) ** 2) for c in (.08, .24, .41))
    return fades(x * env, .01, .1) * .35


V('snow_leopard', 'ambient', 4, _chuff, 'og:cat-purr-meow/cat_purractive_loop g=-9 @.5-3 r=1.3 d=1', d=1.05, f=0.25, hp=70, L=-17)
V('snow_leopard', 'warning', 3, 'og:monster-snarls/monsters-snarls-3_0 #1-3 r=1.22 d=1 lp=5600', 'vl:mobs_mc_cat_hiss g=-2 r=.82', d=1.1, f=0.35, L=-13, hp=90)
V('snow_leopard', 'attack', 3, 'og:monster-snarls/monsters-snarls-3_0 #4-6 r=1.32 d=.45 lp=6000', 'og:dog-o-sfx/chomp g=-8 r=1.05 rj=.06', d=0.5, f=0.18, L=-13, hp=90)
V('snow_leopard', 'hurt', 3, 'og:monster-snarls/monster-snarl-5 #4-6 r=1.36 d=.4 lp=6000', 'vl:mobs_mc_ocelot_hurt g=-5 r=.82 lp=5500', d=0.45, hp=90)
V('snow_leopard', 'death', 2, 'og:monster-snarls/monster-snarl-5 #7-8 r=1 d=1 lp=5000', 'vl:mobs_mc_ocelot_hurt g=-6 r=.66 lp=4500', d=1.0, f=0.4, hp=80)
paws('snow_leopard', r=.95, soft=6, L=-19)
