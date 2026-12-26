"""
Two pieces written for this game and played by this script: the End, and the
fight with its dragon. Nothing in them is recorded or taken from elsewhere.

    MUSIC_SOURCES=folder python3 -I tools/sounds/compose.py     # writes blockbound-end.wav and blockbound-dragon.wav there
"""
import os, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from dsp import SR, filt, noise, reverb

OUT = os.environ.get('MUSIC_SOURCES') or sys.exit('MUSIC_SOURCES: where to put them')
R = np.random.default_rng(1112)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)


class Page:
    """Two channels to write on."""
    def __init__(self, seconds):
        self.x = np.zeros((int(seconds * SR), 2))

    def put(self, s, at, pan=0.0, vol=1.0):
        a = int(at * SR)
        if a >= len(self.x):
            return
        s = s[:len(self.x) - a]
        self.x[a:a + len(s), 0] += s * vol * np.cos((pan + 1) * np.pi / 4)
        self.x[a:a + len(s), 1] += s * vol * np.sin((pan + 1) * np.pi / 4)


def pad(n, d, bright=6, det=.0035):
    """A choir of slow voices, each a little off."""
    t = np.arange(int(d * SR)) / SR
    x = np.zeros(len(t))
    for v in range(5):
        f = hz(n) * (1 + R.uniform(-det, det))
        vib = .0025 * np.sin(2 * np.pi * R.uniform(3.4, 4.8) * t + R.uniform(0, 6))
        ph = 2 * np.pi * f * (t + vib / 6) + R.uniform(0, 6)
        for h in range(1, bright + 1):
            x += np.sin(ph * h) / h ** 1.9
    a = min(d * .42, 5)
    return x / 5 * np.minimum(1, t / a) ** 1.5 * np.minimum(1, (d - t) / a) ** 1.5


def glass(n, d=6.0, tau=1.6):
    t = np.arange(int(d * SR)) / SR
    x = sum(a * np.sin(2 * np.pi * hz(n) * r * t) * np.exp(-t / (tau / r ** .8)) for r, a in ((1, 1), (2.003, .32), (3.01, .16), (5.4, .06)))
    return x * np.minimum(1, t / .006)


def low(n, d, tau=1.2):
    t = np.arange(int(d * SR)) / SR
    return (np.sin(2 * np.pi * hz(n) * t) + .35 * np.sin(4 * np.pi * hz(n) * t) + .12 * np.sin(6 * np.pi * hz(n) * t)) * np.minimum(1, t / .02) * np.exp(-t / tau)


def drum(f, d, tau, drop=.55, dirt=.4, lp=700):
    t = np.arange(int(d * SR)) / SR
    ph = 2 * np.pi * np.cumsum(f * (drop + (1 - drop) * np.exp(-t / .035))) / SR
    return np.sin(ph) * np.exp(-t / tau) + filt(noise(d, int(f)), 'low', lp) * np.exp(-t / .03) * dirt


def saw(n, d, lp, a=.02, rel=.08):
    t = np.arange(int(d * SR)) / SR
    x = np.zeros(len(t))
    for v in (-.004, 0, .0045):
        x += 2 * ((hz(n) * (1 + v) * t + R.uniform()) % 1) - 1
    return filt(x / 3, 'low', lp) * np.minimum(1, t / a) * np.minimum(1, (d - t) / rel)


def write(p, name, wet, room):
    x = p.x
    w = np.stack([reverb(x[:, c], room, 1.0)[:len(x)] if len(reverb(x[:1000, c], room, 1.0)) else x[:, c] for c in range(2)], 1)
    x = x * (1 - wet) + w * wet
    x = x / np.abs(x).max() * .8
    n = int(4 * SR)
    x[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    with wave.open(f'{OUT}/{name}.wav', 'wb') as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes((x * 32767).astype('<i2').tobytes())
    print(name, len(x) / SR, 's')


def the_end():
    """Four chords that never come home, a few notes far apart, and a long way between them."""
    p = Page(236)
    chords = [(38, 50, 57, 64, 65), (34, 46, 57, 62, 65), (41, 48, 55, 64, 69), (36, 48, 55, 62, 63), (38, 50, 53, 60, 69), (31, 43, 50, 58, 65)]
    at, i = 0.0, 0
    while at < 214:
        c, d = chords[i % len(chords)], 21
        for k, n in enumerate(c):
            p.put(pad(n, d, 7 if k else 4), at + k * .7, (-.7, .6, -.4, .45, 0)[k], (.55, .4, .32, .24, .17)[k])
        at += 15.5; i += 1
    scale = [62, 64, 65, 69, 70, 72, 74, 76, 77, 81]
    at, last = 9.0, 4
    while at < 220:
        for _ in range(int(R.integers(2, 6))):
            last = int(np.clip(last + R.integers(-2, 3), 0, len(scale) - 1))
            p.put(glass(scale[last] + (12 if R.random() < .18 else 0)), at, R.uniform(-.6, .6), R.uniform(.12, .26))
            at += float(R.choice([.75, 1.5, 1.5, 2.25, 3]))
        at += R.uniform(4, 9)
    air = filt(noise(236, 5), 'band', (350, 1200)) * (1 + .7 * np.sin(2 * np.pi * np.arange(int(236 * SR)) / SR / 17))
    p.put(air, 0, -.2, .05)
    write(p, 'blockbound-end', .42, 4.0)


def the_dragon():
    """Drums of 132 to the minute, a bass that will not let go, and horns over it."""
    beat = 60 / 132
    bars = 74
    p = Page(bars * 4 * beat + 5)
    boom, tom, tick = drum(62, .9, .32), drum(128, .35, .12, .7, .6, 1600), filt(noise(.05, 3), 'high', 5200) * np.exp(-np.arange(int(.05 * SR)) / SR / .012)
    roots = [38, 38, 34, 36, 38, 38, 41, 33]
    theme = [(0, 62, 1.5), (1.5, 65, .5), (2, 69, 2), (4, 68, 1.5), (5.5, 65, .5), (6, 62, 2), (8, 70, 1.5), (9.5, 69, .5), (10, 65, 2), (12, 64, 1), (13, 61, 1), (14, 57, 2)]
    for b in range(bars):
        t0, root, part = b * 4 * beat, roots[(b // 2) % 8], b // 8
        calm = part in (0, 5)
        for k in (0, 1.5, 2, 3) if not calm else (0,):
            p.put(boom, t0 + k * beat, 0, .75 if k in (0, 2) else .5)
        if not calm:
            for k, n in enumerate((0, .5, .75, 1, 1.5, 2.25, 2.5, 3, 3.25, 3.5, 3.75)):
                if (b * 5 + k * 3) % 7 < 4 + part % 3:
                    p.put(tom, t0 + n * beat, (-.5, .5, .1)[k % 3], .32)
            for k in range(8):
                p.put(tick, t0 + k * beat / 2, .35 * (-1) ** k, .1 + .06 * (k % 2))
        for k in range(8):
            if calm and k % 4:
                continue
            p.put(saw(root + (12 if k in (3, 6) else 0), beat * .48, 520 + 160 * (part % 4)), t0 + k * beat / 2, 0, .42)
        if b % 2 == 0:
            for k, n in enumerate((root + 12, root + 19, root + 24, root + 27 if root != 41 else root + 28)):
                p.put(pad(n, 8 * beat + 1.2, 6), t0, (-.6, .6, -.3, .3)[k], .17 if calm else .13)
        if b % 4 == 0 and part in (1, 2, 4, 6, 7, 8):
            up = 12 if part in (4, 8) else 0
            for s, n, d in theme:
                p.put(saw(n - 12 + up, d * beat * .96, 1500 + 200 * part, .05, .12), t0 + s * beat, -.25, .24)
                p.put(saw(n + (up if part != 7 else 7), d * beat * .96, 1100, .07, .12), t0 + s * beat, .3, .13)
        if b % 8 == 7:
            for k in range(8):
                p.put(tom, t0 + (2 + k / 4) * beat, k / 4 - 1, .25 + .05 * k)
    write(p, 'blockbound-dragon', .2, 1.8)


the_end()
the_dragon()
