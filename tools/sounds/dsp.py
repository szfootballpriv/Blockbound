"""The sound workbench: loads recordings, shapes them, and mixes layers into one sound."""
import functools, hashlib, math, os, subprocess
import numpy as np
from scipy import signal

SR = 44100


@functools.lru_cache(maxsize=400)
def load(path, stereo=False):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2' if stereo else '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    if stereo:
        x = x.reshape(-1, 2)
    return x - x.mean(0)


def db(v):
    return 10 ** (v / 20)


def envelope(x, ms=5):
    n = max(1, int(SR * ms / 1000))
    m = np.abs(x) if x.ndim == 1 else np.abs(x).max(1)
    k = len(m) // n
    return m[:k * n].reshape(k, n).max(1) if k else np.array([m.max() if len(m) else 0.0]), n


def runs(x, floor=-32, gap=0.08):
    """The separate sounds in a recording: stretches above `floor` dB of its peak, parted by `gap` seconds of quiet."""
    e, n = envelope(x)
    on = e > e.max() * db(floor)
    out, start, quiet = [], None, 0
    for i, v in enumerate(on):
        if v:
            if start is None:
                start = i
            quiet = 0
        elif start is not None:
            quiet += 1
            if quiet * n >= gap * SR:
                out.append((start * n, (i - quiet + 1) * n))
                start = None
    if start is not None:
        out.append((start * n, len(x)))
    return out


def trim(x, floor=-38, lead=0.002):
    """Cut the silence before a sound (keeping 2 ms) and after it."""
    if not len(x):
        return x
    e, n = envelope(x, 2)
    on = np.nonzero(e > e.max() * db(floor))[0]
    if not len(on):
        return x
    a = max(0, on[0] * n - int(lead * SR))
    return x[a:min(len(x), (on[-1] + 2) * n)]


def fades(x, a=0.0, f=0.0):
    x = x.copy()
    na, nf = min(len(x), int(a * SR)), min(len(x), int(f * SR))
    shape = (lambda v: v[:, None]) if x.ndim == 2 else (lambda v: v)
    if na > 1:
        x[:na] *= shape(np.sin(np.linspace(0, math.pi / 2, na)) ** 2)
    if nf > 1:
        x[-nf:] *= shape(np.cos(np.linspace(0, math.pi / 2, nf)) ** 2)
    return x


def filt(x, kind, f, order=2):
    f = np.clip(np.asarray(f, dtype=float), 15, SR / 2 * 0.97)
    return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output='sos'), x, axis=0)


def shelf(x, f, gain):
    """High shelf: what is above f, louder or softer by `gain` dB."""
    lo = filt(x, 'low', f, 1)
    return lo + (x - lo) * db(gain)


def resample(x, rate):
    if abs(rate - 1) < 1e-4:
        return x
    if rate > 1:
        x = filt(x, 'low', SR / 2 / rate * 0.94, 6)
    t = np.arange(0, len(x) - 1, rate)
    i = t.astype(int)
    fr = t - i
    p = np.concatenate([x[:1], x, x[-1:], x[-1:]])
    a, b, c, d = p[i], p[i + 1], p[i + 2], p[i + 3]  # Catmull-Rom between samples
    return b + 0.5 * fr * (c - a + fr * (2 * a - 5 * b + 4 * c - d + fr * (3 * (b - c) + d - a)))


def stretch(x, tempo=1.0, semis=0.0):
    """Change length or pitch alone (rubberband)."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af',
                        f'rubberband=tempo={tempo}:pitch={2 ** (semis / 12)}:formant=shifted', '-f', 'f32le', '-ar', str(SR), '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(r, dtype=np.float32).astype(np.float64)


def reverb(x, seconds, mix, dark=3500, seed=1):
    rng = np.random.default_rng(seed)
    n = int(SR * seconds)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 6.9 / seconds)
    ir = filt(filt(ir, 'low', dark), 'high', 150)
    ir[:int(0.008 * SR)] = 0
    ir /= math.sqrt((ir ** 2).sum())
    wet = signal.fftconvolve(np.concatenate([x, np.zeros(n)]), ir)[:len(x) + n]
    return np.concatenate([x, np.zeros(n)]) * (1 - mix * 0.5) + wet * mix


def shape(x, o, i, n):
    """Everything the options of a layer do to it, in a fixed order."""
    spread = (2 * i / (n - 1) - 1) if n > 1 else 0.0
    if 'rev' in o:
        x = x[::-1].copy()
    r = o.get('r', 1.0) * (1 + o.get('rj', 0.0) * spread)
    x = resample(x, r)
    if 'p' in o or 't' in o:
        x = stretch(x, o.get('t', 1.0), o.get('p', 0.0))
    if 'gl' in o:  # glide: the pitch runs from 1 to this factor over the sound
        k = np.linspace(1, o['gl'], len(x))
        pos = np.cumsum(k)
        pos = pos[pos < len(x) - 1]
        x = np.interp(pos, np.arange(len(x)), x)
    if 'vb' in o:  # vibrato: rate, depth
        rate, depth = o['vb']
        t = np.arange(len(x)) / SR
        x = np.interp(np.clip(np.arange(len(x)) + np.sin(2 * math.pi * rate * t) * depth * SR / (2 * math.pi * rate), 0, len(x) - 1), np.arange(len(x)), x)
    if 'dr' in o:
        pk = np.abs(x).max() or 1
        x = np.tanh(x / pk * o['dr']) * pk / math.tanh(o['dr'])
    if 'hp' in o:
        x = filt(x, 'high', o['hp'])
    if 'lp' in o:
        x = filt(x, 'low', o['lp'])
    if 'bp' in o:
        x = filt(x, 'band', o['bp'])
    if 'sh' in o:
        x = shelf(x, *o['sh'])
    if 'rg' in o:  # ring modulation: frequency, mix
        f, m = o['rg']
        x = x * (1 - m) + x * np.sin(2 * math.pi * f * np.arange(len(x)) / SR) * m
    if 'tr' in o:  # tremolo: rate, depth
        f, m = o['tr']
        x = x * (1 - m * (0.5 + 0.5 * np.sin(2 * math.pi * f * np.arange(len(x)) / SR)))
    if 'd' in o:
        x = x[:int(o['d'] * SR)]
    if 'e' in o:  # exponential decay
        x = x * np.exp(-np.arange(len(x)) / SR / o['e'])
    if 'a' in o or 'f' in o or 'd' in o:
        x = fades(x, o.get('a', 0.0), o.get('f', min(0.05, len(x) / SR * 0.3)))
    if 'rv' in o:
        x = reverb(x, *o['rv'], seed=7 + i)
    return x


def weight(x):
    """Roughly how the ear weighs it: less below 120 Hz, more about 2 to 5 kHz."""
    return shelf(filt(x, 'high', 120, 1), 1500, 4)


def loudness(x, ms=80):
    """The loudest 80 ms, weighted, in dB."""
    m = x if x.ndim == 1 else x.mean(1)
    w = weight(m) ** 2
    n = min(len(w), int(SR * ms / 1000))
    c = np.concatenate([[0], np.cumsum(w)])
    return 10 * math.log10(max(1e-12, ((c[n:] - c[:-n]) / n).max()))


def level(x, target):
    """Bring a sound to a loudness; peaks are rounded off by at most 4 dB, never clipped."""
    x = x * db(target - loudness(x))
    pk = np.abs(x).max()
    top = 0.89
    if pk > top * db(4):
        x = x * (top * db(4) / pk)
    if np.abs(x).max() > top:
        k = 0.6
        a = np.abs(x)
        over = a > k
        x = x.copy()
        x[over] = np.sign(x[over]) * (k + (top - k) * np.tanh((a[over] - k) / (top - k)))
    return x


# ---- Made rather than recorded: only for what has no recording in nature ----

def tone(f, d, kind='sine', bend=1.0):
    n = int(d * SR)
    k = f * bend ** (np.arange(n) / n)
    ph = 2 * math.pi * np.cumsum(k) / SR
    if kind == 'sine':
        return np.sin(ph)
    if kind == 'tri':
        return signal.sawtooth(ph, 0.5)
    # Saw and square are built from their overtones, so that none folds back as a whistle.
    x, h, top = np.zeros(n), 1, 9000 / max(k.max(), 1)
    while h <= top:
        x += np.sin(ph * h) / h
        h += 1 if kind == 'saw' else 2
    return x * 0.6


def bell(f, d, bright=1.0, tau=0.35):
    """A struck glass or metal bar: partials of a free bar, the high ones dying first."""
    t = np.arange(int(d * SR)) / SR
    x = np.zeros(len(t))
    for ratio, amp in ((1, 1), (2.756, 0.45 * bright), (5.404, 0.22 * bright), (8.93, 0.08 * bright)):
        if f * ratio < 18000:
            x += amp * np.sin(2 * math.pi * f * ratio * t) * np.exp(-t / (tau / ratio ** 0.7))
    return x * np.minimum(1, t / 0.0015)


def noise(d, seed=0):
    return np.random.default_rng(seed).standard_normal(int(d * SR)) * 0.3


def swell(d, up=0.3):
    n = int(d * SR)
    t = np.linspace(0, 1, n)
    return np.where(t < up, np.sin(t / up * math.pi / 2) ** 2, np.cos((t - up) / (1 - up) * math.pi / 2) ** 2)


def at(x, seconds):
    return np.concatenate([np.zeros(int(seconds * SR)), x])


def mix(*parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[:len(p)] += p
    return out


def looped(x, seconds, cross):
    """A seamless loop: its end melts into its beginning (equal power)."""
    n, c = int(seconds * SR), int(cross * SR)
    if len(x) < n + c:
        c = max(1, min(len(x) // 3, c))
        n = len(x) - c
    y = x[:n].copy()
    k = np.linspace(0, 1, c)
    a, b = np.sqrt(k), np.sqrt(1 - k)
    if x.ndim == 2:
        a, b = a[:, None], b[:, None]
    y[:c] = x[:c] * a + x[n:n + c] * b
    return y
