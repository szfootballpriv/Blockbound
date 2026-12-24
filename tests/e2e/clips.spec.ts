import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { collectErrors, createWorld, waitIdle } from './helpers';

/** The clip system: the last stretch of the game, saved as a film that really plays. */
test('clips are off at first, are chosen in Options and give a film with what was on screen', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, renderScale: 0.5 })); });
  await createWorld(page, { seed: 'clips', mode: 'creative' });
  await waitIdle(page);
  await page.keyboard.press('KeyK');
  await expect(page.locator('.toast')).toContainText('Switch on Clips in Options first');
  expect(await page.evaluate(() => window.__blockbound!.clips.seconds)).toBe(0);

  await page.evaluate(() => window.__blockbound!.pause());
  await page.click('[data-action=options]');
  const button = page.locator('[data-setting=clips]');
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) { seen.push((await button.textContent())!); await button.click(); }
  expect(seen).toEqual(['Clips: OFF', 'Clips: Last 16 Seconds', 'Clips: Last 30 Seconds', 'Clips: Last 1 Minute', 'Clips: Last 3 Minutes', 'Clips: Last 5 Minutes']);
  await expect(button).toHaveText('Clips: OFF');
  await button.click();
  await page.click('[data-action=done]');
  await expect(page.locator('[data-action=clip]')).toHaveText('Save Clip (Last 16 Seconds)');
  await page.click('[data-screen=pause] [data-action=resume]');
  await page.waitForTimeout(24_000);

  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyK')]);
  expect(file.suggestedFilename()).toMatch(/^Blockbound \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/);
  await expect(page.locator('.toast')).toContainText('Clip saved: the last 16 seconds');
  const bytes = readFileSync((await file.path())!);
  const film = await page.evaluate(async (b64) => {
    const v = document.createElement('video');
    v.muted = true;
    v.src = URL.createObjectURL(await (await fetch(`data:video/mp4;base64,${b64}`)).blob());
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error(v.error?.message)); });
    v.currentTime = 8;
    await new Promise((ok) => { v.onseeked = ok; });
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    const x = c.getContext('2d')!; x.drawImage(v, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, colours = new Set<number>();
    for (let i = 0; i < d.length; i += 4) colours.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4);
    return { w: c.width, h: c.height, long: v.duration, colours: colours.size, picture: c.toDataURL('image/png') };
  }, bytes.toString('base64'));
  expect(film.h).toBe(720);
  expect(film.long).toBeGreaterThanOrEqual(15.5); expect(film.long).toBeLessThan(20);
  expect(film.colours).toBeGreaterThan(20);
  await test.info().attach('film', { body: Buffer.from(film.picture.split(',')[1], 'base64'), contentType: 'image/png' });
  expect(errors).toEqual([]);
});
