import { expect, test } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';

/** What a clip lets one hear: the loudness of each tenth of a second of the saved film, and where the picture and the sound of one and the same moment lie in it. */
for (const way of ['encoder', 'recorder', 'encoder that fails', 'encoder that says nothing'] as const) test(`a clip has the sound of the game (by the browser's ${way})`, async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.addInitScript((w) => {
    // (As Safari before version 26: pictures can be encoded, sound can not.)
    if (w === 'recorder') delete (window as { AudioEncoder?: unknown }).AudioEncoder;
    // (One that says it can, and then can not: the recorder takes its place.)
    if (w.startsWith('encoder that')) (window as unknown as { AudioEncoder: unknown }).AudioEncoder = class {
      static isConfigSupported() { return Promise.resolve({ supported: true }); }
      state = 'unconfigured'; encodeQueueSize = 0;
      constructor(private o: { error: (e: Error) => void }) {}
      configure() { this.state = 'configured'; }
      encode() { if (w === 'encoder that fails') { this.state = 'closed'; setTimeout(() => this.o.error(new Error('no')), 20); } else this.encodeQueueSize++; }
      flush() { return Promise.resolve(); } close() { this.state = 'closed'; }
    };
    localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, renderScale: 0.5, clips: 16, music: 0, volume: 1 }));
  }, way);
  await createWorld(page, { seed: 'clips', mode: 'creative' });
  await waitIdle(page);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.clips.hears), { timeout: 20_000 }).toBe(way === 'encoder' ? way : 'recorder');
  await page.waitForTimeout(5000);
  // Three bells of the game's own, two seconds apart.
  const rang = await page.evaluate(async () => {
    const at: number[] = [], b = window.__blockbound!;
    for (let i = 0; i < 3; i++) { at.push(performance.now()); b.sound.play('entity.player.levelup' as never, { volume: 1 }); await new Promise((go) => setTimeout(go, 2000)); }
    return at;
  });
  const film = await page.evaluate(async () => {
    const c = (await window.__blockbound!.clips.clip())!, ctx = new AudioContext(), u = await c.file.arrayBuffer(), a = await ctx.decodeAudioData(u.slice(0)), d = a.getChannelData(0), step = Math.round(a.sampleRate / 20), loud: number[] = [];
    for (let i = 0; i + step <= d.length; i += step) { let s = 0; for (let k = 0; k < step; k++) s += d[i + k] ** 2; loud.push(Math.sqrt(s / step)); }
    // (The sound begins a little after the picture; what decodes it here leaves that pause out. The film says how long it is.)
    const v = new DataView(u); let lead = 0;
    for (let i = 0; i + 16 < v.byteLength && !lead; i++) if (v.getUint32(i) === 0x656c7374 && v.getUint32(i + 16) === 0xffffffff) lead = v.getUint32(i + 12) / 1000;
    return { start: c.start, lead, seconds: c.seconds, long: a.duration, loud };
  });
  const top = Math.max(...film.loud);
  expect(top).toBeGreaterThan(0.01);
  expect(Math.abs(film.lead + film.long - film.seconds)).toBeLessThan(0.8);
  // Each is heard in the film when it was heard in the game.
  for (const t of rang) {
    const want = (t - film.start) / 1000 - film.lead, i = Math.round(want * 20), before = Math.max(...film.loud.slice(Math.max(0, i - 12), i - 5)), after = Math.max(...film.loud.slice(i - 3, i + 9));
    expect(after, `the bell at ${want.toFixed(2)} s: ${film.loud.slice(i - 12, i + 16).map((v) => v.toFixed(3)).join(' ')}`).toBeGreaterThan(Math.max(before * 2, top * 0.2));
  }
  expect(errors).toEqual([]);
});
