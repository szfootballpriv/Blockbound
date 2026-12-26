"""
Fits the music for the game: one loudness for all, no silence at either end,
long pieces faded out at `max` seconds, 96 kbit/s. All of it is CC0.

    MUSIC_SOURCES=folder python3 -I tools/sounds/music.py [ids: only these, the others stay as they are]

The folder holds the pieces as downloaded from the pages in music.json, named
as `file` there says (compose.py writes the game's own two). Writes src/audio/music/*.mp3 and src/audio/music.ts.
"""
import glob, json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))
ROOT = os.environ.get('MUSIC_SOURCES') or sys.exit('MUSIC_SOURCES: where the pieces are')
ONLY = sys.argv[1:]
OUT = f'{GAME}/src/audio/music'
LOUD = {'overworld': -20, 'nether': -21, 'menu': -20, 'disc': -17, 'end': -21, 'dragon': -18}


def probe(p):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True, check=True).stdout)


def fit(m):
    if ONLY and m['id'] not in ONLY:
        return {**m, 'seconds': round(probe(f'{OUT}/{m["id"]}.mp3'), 1), 'gain': 0, 'over': 0}
    src = glob.glob(f'{ROOT}/{m["file"]}')
    if len(src) != 1:
        raise SystemExit(f'{m["file"]}: {src}')
    p = f'{OUT}/{m["id"]}.mp3'
    trim = 'silenceremove=start_periods=1:start_threshold=-55dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse'
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', src[0], '-vn', '-af', trim + ',ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    loud, peak = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', r)[-1])
    gain = LOUD[m['group']] - loud
    # Quiet pieces with loud moments are lifted only as far as a soft limiter hides it.
    chain = f'{trim},volume={gain:.2f}dB' + (f',alimiter=limit=0.89:level=disabled:attack=8:release=120' if peak + gain > -1 else '')
    if m.get('max'):
        chain += f',atrim=0:{m["max"]},afade=t=out:st={m["max"] - 12}:d=12'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src[0], '-vn', '-map_metadata', '-1', '-af', chain, '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '96k', '-id3v2_version', '0', '-write_id3v1', '0', p], check=True)
    return {**m, 'seconds': round(probe(p), 1), 'gain': round(gain, 1), 'over': round(peak + gain, 1)}


def main():
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(2) as ex:
        ms = list(ex.map(fit, json.load(open(f'{HERE}/music.json'))))
    q = lambda s: "'" + s.replace("'", "\\'") + "'"
    with open(f'{GAME}/src/audio/music.ts', 'w') as f:
        f.write('// Written by tools/sounds/music.py; do not edit.\n/** The music of the game: all of it CC0, credits in docs/AUDIO_CREDITS.md. */\n'
                "export interface Piece { id: string; title: string; author: string; group: 'overworld' | 'nether' | 'menu' | 'disc' | 'end' | 'dragon'; seconds: number }\nexport const MUSIC: readonly Piece[] = [\n")
        for m in ms:
            f.write(f"  {{ id: {q(m['id'])}, title: {q(m['title'])}, author: {q(m['author'])}, group: {q(m['group'])}, seconds: {m['seconds']} }},\n")
        f.write('];\n')
    for m in ms:
        print(m['id'], m['seconds'], 's; gain', m['gain'], 'dB; peak would be', m['over'])


main()
