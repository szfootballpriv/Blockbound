# How the sounds are made

`src/audio/bank/` is built, not edited. What each sound is made of stands in `recipes/`.

```bash
bash tools/sounds/fetch.sh ~/sound-sources                                   # the recordings, about 1.5 GB, at fixed commits
SOUND_SOURCES=~/sound-sources python3 -I tools/sounds/build.py               # banks, index.json, names.ts, AUDIO_CREDITS.md
SOUND_SOURCES=~/sound-sources python3 -I tools/sounds/build.py --only 'cow' --wav /tmp/cow   # hear some of them, changing nothing
```

Needs Python with numpy, and ffmpeg.

- `sources.json`: the collections, their addresses and commits. `licences.py`: whose recording each file is and under which
  licence. A recording it does not know stops the build, so nothing gets in without a licence and a credit.
- `recipe.py`, `dsp.py`: the words the recipes are written in: cut, layer, filter, pitch, fade, level.
- `music.json`, `music.py`: the pieces of music and where they come from.
- To add a sound: write it in a recipe under the name the game shall use, build, and play it by that name. A name that does
  not exist does not compile; `tests/unit/sound.test.ts` checks that every block, creature and screen names one that does.
