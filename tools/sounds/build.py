#!/usr/bin/env python3
"""
Builds the game's sounds from licensed recordings.

    SOUND_SOURCES=<clones, see sources.json> python3 -I tools/sounds/build.py [--only regex] [--wav dir]

Writes src/audio/bank/<group>.mp3 (all sounds of a group, one after the other,
each its own little MP3), src/audio/bank/index.json (where each is),
src/audio/names.ts and docs/AUDIO_CREDITS.md. With --only nothing in the
game changes; with --wav the chosen sounds are also written as files.
"""
import argparse, hashlib, importlib, json, os, pickle, re, subprocess, sys, wave
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, 'recipes')]
import numpy as np
import dsp, licences, recipe

GAME = os.path.dirname(os.path.dirname(HERE))
for m in ('blocks', 'world', 'player', 'animals', 'monsters', 'nether', 'wildlife', 'redstone', 'structures', 'end', 'stage12', 'creatures', 'rest'):
    if os.path.exists(f'{HERE}/recipes/{m}.py'):
        importlib.import_module(m)
CACHE = os.environ.get('SOUND_CACHE', '/tmp/blockbound-sounds')
CODE = hashlib.sha1(b''.join(open(f'{HERE}/{f}', 'rb').read() for f in ('dsp.py', 'recipe.py'))).hexdigest()


def text(s, seen=()):
    """What a layer says, helpers it calls included, so that a change anywhere is noticed."""
    if isinstance(s, str):
        return s
    c = s.__code__
    helpers = [s.__globals__[n] for n in c.co_names if n not in seen and getattr(s.__globals__.get(n), '__module__', '') == s.__module__ and hasattr(s.__globals__.get(n), '__code__')]
    consts = [k for k in c.co_consts if not hasattr(k, 'co_code')]
    inner = [(k.co_code, [q for q in k.co_consts if not hasattr(q, 'co_code')]) for k in c.co_consts if hasattr(k, 'co_code')]
    return repr((c.co_code, consts, inner, c.co_names, [(''.join(text(v) if callable(v) else repr(v) for v in (c if isinstance(c, (list, tuple)) else [c]))) for c in (q.cell_contents for q in s.__closure__ or ())], s.__defaults__)) + ''.join(text(h, (*seen, *c.co_names)) for h in helpers)


def key(ev):
    return hashlib.sha1((CODE + ev.name + str(ev.n) + '|'.join(text(s) for s in ev.layers) + repr(sorted(ev.k.items()))).encode()).hexdigest()


def encode(x, rate):
    stereo = x.ndim == 2
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(dsp.SR), '-ac', '2' if stereo else '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k',
                        '-compression_level', '0', '-id3v2_version', '0', '-write_id3v1', '0', '-f', 'mp3', '-'], input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return r.stdout


def work(name):
    ev = recipe.EVENTS[name]
    p = f'{CACHE}/{key(ev)}'
    if os.path.exists(p):
        return name, pickle.load(open(p, 'rb'))
    recipe.USED.clear()
    out = []
    for i in range(ev.n):
        try:
            x = ev.make(i)
        except (SystemExit, Exception) as e:
            return name, f'{name}: {e or type(e).__name__}'
        if ev.k.get('loop'):  # a little of its own end before it and of its beginning after it, so that the coder's edges never show
            pad = int(0.1 * dsp.SR)
            full = np.concatenate([x[-pad:], x, x[:pad]])
        else:
            full = x
        out.append((encode(full, ev.k.get('kbps', 64)), len(x) / dsp.SR, x.astype(np.float32)))
    r = (out, sorted(recipe.USED))
    os.makedirs(CACHE, exist_ok=True)
    pickle.dump(r, open(p + f'.{os.getpid()}', 'wb'))
    os.replace(p + f'.{os.getpid()}', p)
    return name, r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--wav')
    ap.add_argument('--jobs', type=int, default=2)
    a = ap.parse_args()
    names = [n for n in recipe.EVENTS if not a.only or re.search(a.only, n)]
    with ProcessPoolExecutor(a.jobs) as ex:
        made = dict(ex.map(work, names, chunksize=4))
    wrong = [m for m in made.values() if isinstance(m, str)]
    if wrong:
        raise SystemExit('\n'.join(wrong))
    if a.wav:
        os.makedirs(a.wav, exist_ok=True)
        for n in names:
            for i, (_, _, x) in enumerate(made[n][0]):
                with wave.open(f'{a.wav}/{n}.{i + 1}.wav', 'wb') as w:
                    w.setnchannels(1 if x.ndim == 1 else 2); w.setsampwidth(2); w.setframerate(dsp.SR)
                    w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    if a.only:
        print(len(names), 'events,', sum(len(made[n][0]) for n in names), 'sounds')
        return
    for n, (of, _, _) in recipe.ALIAS.items():
        if of not in recipe.EVENTS:
            raise SystemExit(f'{n} is the same as {of}, which does not exist')
    bank = f'{GAME}/src/audio/bank'
    os.makedirs(bank, exist_ok=True)
    groups = list(dict.fromkeys(e.group for e in recipe.EVENTS.values()))
    data = {g: bytearray() for g in groups}
    cats = sorted({e.cat for e in recipe.EVENTS.values()})
    events, used, seconds = {}, set(), 0
    for n in names:
        ev, (out, src) = recipe.EVENTS[n], made[n]
        used |= set(src)
        cuts = []
        for mp3, d, _ in out:
            seconds += d
            cuts += [len(data[ev.group]), len(mp3), round(d, 3)]
            data[ev.group] += mp3
        events[n] = [groups.index(ev.group), cats.index(ev.cat), cuts] + ([1] if ev.k.get('loop') else [])
    for g in groups:
        open(f'{bank}/{g}.mp3', 'wb').write(data[g])
    for f in os.listdir(bank):
        if f.endswith('.mp3') and f[:-4] not in groups:
            os.remove(f'{bank}/{f}')
    json.dump({'groups': groups, 'categories': cats, 'events': events, 'same': {n: [o, p, v] for n, (o, p, v) in recipe.ALIAS.items()}}, open(f'{bank}/index.json', 'w'), separators=(',', ':'))
    allnames = sorted([*events, *recipe.ALIAS])
    with open(f'{GAME}/src/audio/names.ts', 'w') as f:
        f.write('// Written by tools/sounds/build.py; do not edit.\n/** Every sound of the game, by the name Java Edition gives it where it has it too. */\nexport const SOUND_NAMES = [\n  ' + '\n  '.join(f"'{n}'," for n in allnames) + '\n] as const;\nexport type SoundName = (typeof SOUND_NAMES)[number];\n')
    credits(used)
    print(f'{len(events)} events ({len(recipe.ALIAS)} more are others at another pitch), {sum(len(made[n][0]) for n in names)} sounds, {seconds:.0f} s;',
          ', '.join(f'{g} {len(data[g]) / 1e6:.2f} MB' for g in groups))


def credits(used):
    by = {}
    for f in sorted(used):
        who = licences.of(recipe.ROOT, f)
        by.setdefault(who, []).append(os.path.splitext(os.path.basename(f))[0])
    rows = sorted(by.items(), key=lambda kv: (kv[0][1].startswith('CC0'), kv[0][0].lower()))
    out = ['# Sounds: who made them', '', 'Every sound of BLOCKBOUND is built by `tools/sounds` from the recordings below, cut, layered, filtered and pitched to fit the game; a few (chimes, portals, some magic) are computed.',
           'None is taken from Minecraft. Works marked CC BY ask for this credit; those marked CC0 do not, and get it all the same.', '', '| Author | Licence | Source | Recordings used |', '| --- | --- | --- | --- |']
    for (who, lic, page, src), fs in rows:
        out.append(f'| {who} | [{lic}]({page}) | [source]({src}) | {len(fs)}: {", ".join(fs[:6])}{" …" if len(fs) > 6 else ""} |')
    music = f'{HERE}/music.json'
    if os.path.exists(music):
        out += ['', '## Music', '', '| Piece | Author | Licence | Source | Where it plays |', '| --- | --- | --- | --- | --- |']
        for m in json.load(open(music)):
            out.append(f"| {m['title']} | {m['author']} | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | {'[source](' + m['source'] + ')' if m['source'] else 'written for this game'} | {m['where']} |")
    open(f'{GAME}/docs/AUDIO_CREDITS.md', 'w').write('\n'.join(out) + '\n')


if __name__ == '__main__':
    main()
