import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { Gallery, cleanName, clock, fileName, size } from '../../src/clips/Gallery';
import { DEFAULT_SETTINGS } from '../../src/game/settings';
import { MODS } from '../../src/ui/Mods';

const film = (n: number, of = 7) => new Blob([new Uint8Array(n).fill(of)], { type: 'video/mp4' });
const card = (where: string, at: number) => ({ where, at, seconds: 16, picture: 'data:image/jpeg;base64,xx' });

it('clips are kept with their films, newest first, through a closed and opened page; named and deleted one by one', async () => {
  const g = new Gallery();
  expect(await g.list()).toEqual([]);
  const a = await g.add(film(100, 1), card('My World', 1000)), b = await g.add(film(200, 2), card('PvP Bot', 3000)), c = await g.add(film(300, 3), card('My World', 2000));
  expect((await g.list()).map((x) => [x.id, x.where, x.bytes, x.name])).toEqual([[b, 'PvP Bot', 200, ''], [c, 'My World', 300, ''], [a, 'My World', 100, '']]);
  await g.rename(c, '  The  tiger\nfight  ');
  await g.remove(b);
  // Another page of the same browser.
  const later = new Gallery();
  expect((await later.list()).map((x) => [x.id, x.name])).toEqual([[c, 'The tigerfight'], [a, '']]);
  expect(new Uint8Array(await (await later.film(a))!.arrayBuffer())).toEqual(new Uint8Array(100).fill(1));
  expect((await later.film(c))!.size).toBe(300);
  expect(await later.film(b)).toBeNull();
  await later.rename(b, 'gone'); // one that is gone does not come back
  expect(await g.list()).toHaveLength(2);
});

it('a clip that cannot be kept leaves nothing behind, and says so', async () => {
  const g = new Gallery(), before = await g.list();
  const bad = { size: 5, arrayBuffer: () => null, toString() { return ''; } } as unknown as Blob; // (cannot be stored)
  await expect(g.add(bad, card('x', 1))).rejects.toBeTruthy();
  expect(await g.list()).toEqual(before);
});

it('names, times and sizes read well, and files get names every system takes', () => {
  expect(fileName({ name: 'What: a "hit"? <1/2>', at: 0 })).toBe('What a hit 1 2.mp4');
  expect(fileName({ name: '...', at: 0 })).toMatch(/^Blockbound \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/);
  expect(fileName({ name: '', at: Date.now() })).toMatch(/^Blockbound \d{4}-/);
  expect(cleanName('x'.repeat(90))).toHaveLength(40);
  expect([0.2, 16, 61, 300].map(clock)).toEqual(['0:01', '0:16', '1:01', '5:00']);
  expect([20, 5_400_000, 180_000_000, 2_340_000_000].map(size)).toEqual(['1 KB', '5.4 MB', '180 MB', '2.3 GB']);
});

it('every mod is a setting there is, and pressing it goes through all it can be and comes back', () => {
  for (const m of MODS) {
    expect(DEFAULT_SETTINGS).toHaveProperty(m.key);
    const first = DEFAULT_SETTINGS[m.key], seen = new Set<string>();
    let v = first, n = 0;
    do { seen.add(m.now(v)); v = m.next(v); n++; } while (v !== first && n < 12);
    expect(v).toBe(first);
    expect(seen.size).toBe(n);
  }
});
