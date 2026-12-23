"""
How a sound is written down.

    E('block.stone.break', 4, 'mt:default_dig_cracky.* r=.9', 'bf:*rock_falling_0* g=-8 d=.2', d=.35)

An event has a name (vanilla's, where vanilla has one), a number of variants
and layers. A layer is "pack:files options", or a function of the variant
number returning samples. `files` is matched against the file names of the
pack; variant i takes the i-th match. Options: `@a-b` cut out seconds a to b;
`#n` the n-th separate sound in the recording, `#*` all of them as files of
their own (`#2-5` a range); r= speed (and pitch), rj= how far the variants
spread about it; p= semitones, t= tempo, without touching the other; g= dB;
lp= hp= bp=lo,hi filters; sh=freq,dB high shelf; d= length; at= start; a= f=
fade in, out; e= decay; dr= drive; gl= pitch glide; vb=rate,depth vibrato;
rg=freq,mix ring modulation; tr=rate,depth tremolo; rv=seconds,mix room; rev.
"""
import fnmatch, functools, os
import numpy as np
import dsp

PACKS = {
    'oc': 'Meta-open-sound/corpora/oculus-audio-pack/ogg',
    'mt': 'minetest_game/mods',
    'vl': 'VoxeLibre/mods',
    'an': 'animalia/sounds',
    'r1': 'z-opengameart-sound-effect-10/100-cc0-sfx',
    'r2': 'z-opengameart-sound-effect-9/100-cc0-sfx-2',
    'mw': 'z-opengameart-sound-effect-10/100-cc0-metal-and-wood-sfx',
    'bf': 'z-opengameart-sound-effect-10/75-cc0-breaking-falling-hit-sfx',
    'cr': 'z-opengameart-sound-effect-10/80-cc0-creature-sfx',
    'c2': 'z-opengameart-sound-effect-10/80-cc0-creture-sfx-2',
    'rp': 'z-opengameart-sound-effect-10/80-cc0-rpg-sfx',
    'wt': 'z-opengameart-sound-effect-10/40-cc0-water-splash-slime-sfx',
    'md': 'z-opengameart-sound-effect-10/25-cc0-mud-sfx',
    'lp': 'z-opengameart-sound-effect-10/30-cc0-sfx-loops',
    'bg': 'z-opengameart-sound-effect-9/25-cc0-bang-firework-sfx',
    'kr': 'z-opengameart-kenney-sound-effect/50-rpg-sound-effects',
    'ki': 'z-opengameart-kenney-sound-effect/interface-sounds',
    'ku': 'z-opengameart-kenney-sound-effect/51-ui-sound-effects-buttons-switches-and-clicks',
    'cb': 'z-opengameart-sound-effect/150-combat-sound-effects',
}
# 'og:folder/file' looks in any folder of the OpenGameArt mirrors.
ROOT = os.environ.get('SOUND_SOURCES', '')
RANK = {'.wav': 0, '.flac': 1, '.ogg': 2, '.mp3': 3}
EVENTS, ALIAS = {}, {}
GROUP = 'player'
CAT = 'effects'


def group(name, cat):
    global GROUP, CAT
    GROUP, CAT = name, cat


@functools.lru_cache(maxsize=None)
def listing(rel):
    out = []
    for d, dirs, files in os.walk(os.path.join(ROOT, rel)):
        dirs[:] = sorted(x for x in dirs if x != '.git')
        out += [os.path.relpath(os.path.join(d, f), ROOT) for f in sorted(files) if os.path.splitext(f)[1].lower() in RANK]
    return out


@functools.lru_cache(maxsize=None)
def folder(name):
    for repo in sorted(os.listdir(ROOT)):
        if repo.startswith('z-opengameart') and os.path.isdir(os.path.join(ROOT, repo, name)):
            return f'{repo}/{name}'
    raise SystemExit(f'no folder {name}')


@functools.lru_cache(maxsize=None)
def files(ref):
    pack, pat = ref.split(':', 1)
    if pack == 'og':
        name, pat = pat.split('/', 1)
        rel = folder(name)
    else:
        rel = PACKS[pack]
    best = {}
    for f in listing(rel):
        stem, ext = os.path.splitext(os.path.basename(f))
        if fnmatch.fnmatchcase(stem, pat) and (stem not in best or RANK[ext.lower()] < RANK[os.path.splitext(best[stem])[1].lower()]):
            best[stem] = f
    if not best:
        raise SystemExit(f'nothing matches {ref}')
    return [best[k] for k in sorted(best, key=lambda s: (s.rstrip('0123456789'), len(s), s))]


@functools.lru_cache(maxsize=None)
def pieces(ref, cut, run):
    """The files a layer chooses from, as (file, from, to) in samples."""
    out, had = [], 0
    for f in files(ref):
        x = dsp.load(os.path.join(ROOT, f))
        a, b = 0, len(x)
        if cut:
            a, b = int(cut[0] * dsp.SR), min(b, int(cut[1] * dsp.SR))
        if run:
            rs = [(a + s, a + e) for s, e in dsp.runs(x[a:b])]
            had += len(rs)
            if run != '*':
                lo, _, hi = run.partition('-')
                rs = rs[int(lo) - 1:int(hi or lo)]
            out += [(f, s, e) for s, e in rs]
        else:
            out.append((f, a, b))
    if not out:
        raise SystemExit(f'nothing left of {ref} {cut} {run} (it has {had} runs)')
    return out


def parse(text):
    ref, *opts = text.split()
    ref = ref.replace('_/', ' ')  # a space in a file name
    o, cut, run = {}, None, None
    for t in opts:
        if t[0] == '@':
            a, b = t[1:].split('-')
            cut = (float(a), float(b))
        elif t[0] == '#':
            run = t[1:]
        elif t == 'rev':
            o['rev'] = True
        else:
            k, v = t.split('=')
            o[k] = tuple(float(p) for p in v.split(',')) if ',' in v else float(v)
    return ref, cut, run, o


USED = set()


def layer(spec, i, n):
    if callable(spec):
        return spec(i)
    ref, cut, run, o = parse(spec)
    ps = pieces(ref, cut, run)
    k = int(o.pop('k', 0))
    f, a, b = ps[(i + k) % len(ps)]
    USED.add(f)
    x = dsp.load(os.path.join(ROOT, f))[a:b]
    if 'raw' not in o:
        x = dsp.trim(x, o.pop('fl', -38))
    x = dsp.shape(x, o, i, n)
    # Each layer starts from the same loudness, so that g= means the same for all.
    x = x * dsp.db(-14 - dsp.loudness(x) + o.get('g', 0))
    return dsp.at(x, o['at']) if o.get('at') else x


class Event:
    def __init__(self, name, n, layers, **k):
        self.name, self.n, self.layers, self.k = name, n, layers, k
        self.group, self.cat = k.pop('grp', GROUP), k.pop('cat', CAT)

    def make(self, i):
        k = self.k
        parts = [layer(s, i, self.n) for s in self.layers]
        x = parts[0] if parts[0].ndim == 2 else dsp.mix(*parts)
        o = {q: k[q] for q in ('hp', 'lp', 'sh', 'dr', 'tr', 'rg') if q in k}
        x = dsp.shape(x, o, 0, 1) if o else x
        if k.get('loop'):  # (seconds, seconds of crossfade); wide: the other ear hears it half a round later
            x = dsp.level(dsp.looped(x, *k['loop']), k.get('L', -20))
            return np.stack([x, np.roll(x, len(x) // 2)], 1) if k.get('wide') else x
        if 'd' in k:
            x = x[:int(k['d'] * dsp.SR)]
        x = dsp.trim(x, -46, 0.001)
        if 'rv' in k:
            x = dsp.reverb(x, *k['rv'], seed=3 + i)
        x = dsp.fades(x, k.get('a', 0.0006), k.get('f', min(0.12, len(x) / dsp.SR * 0.35)))
        return dsp.level(x, k.get('L', -14))


def E(name, n, *layers, **k):
    if name in EVENTS or name in ALIAS:
        raise SystemExit(f'{name} is there twice')
    EVENTS[name] = Event(name, n, layers, **k)


def same(name, of, pitch=1.0, volume=1.0):
    """An event that is another one, higher or lower, louder or softer."""
    if name in EVENTS or name in ALIAS:
        raise SystemExit(f'{name} is there twice')
    ALIAS[name] = (of, pitch, volume)
