import { expect, test } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { collectErrors, createWorld, waitIdle } from './helpers';

/** The clip system: the last stretch of the game, saved as a film that really plays. */
test('clips are off at first, are chosen in Mods, give a film with what was on screen and stay in the Gallery, to be shared, named and deleted', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, renderScale: 0.5 })); });
  await createWorld(page, { seed: 'clips', mode: 'creative' });
  await waitIdle(page);
  await page.keyboard.press('KeyK');
  await expect(page.locator('.toast')).toContainText('Switch on Clips in Mods first');
  expect(await page.evaluate(() => window.__blockbound!.clips.seconds)).toBe(0);

  await page.evaluate(() => window.__blockbound!.pause());
  await page.click('[data-action=mods]');
  const button = page.locator('[data-setting=clips]');
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) { seen.push((await button.getAttribute('aria-label'))!); await button.click(); }
  expect(seen).toEqual(['Clips: OFF', 'Clips: 16 Seconds', 'Clips: 30 Seconds', 'Clips: 1 Minute', 'Clips: 3 Minutes', 'Clips: 5 Minutes']);
  await expect(button).toHaveAttribute('aria-label', 'Clips: OFF');
  await button.click();
  await page.click('[data-action=done]');
  await expect(page.locator('[data-action=clip]')).toHaveText('Save Clip (Last 16 Seconds)');
  await page.click('[data-screen=pause] [data-action=resume]');
  await page.waitForTimeout(24_000);

  await page.keyboard.press('KeyK');
  await expect(page.locator('.toast')).toContainText('Clip saved: the last 16 seconds. It is in your Gallery.');
  // It is there after the page was loaded again, in the menu before any world.
  await page.evaluate(() => window.__blockbound!.pause());
  await page.click('[data-screen=pause] [data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-screen=main] [data-action=gallery]');
  await expect(page.locator('.gal-card')).toHaveCount(1);
  await expect(page.locator('.gal-card')).toContainText(/^0:1[6-9]/);
  await expect(page.getByTestId('gallery-sum')).toContainText('1 clip, ');
  await page.screenshot({ path: test.info().outputPath('gallery.png') });
  await page.click('.gal-card');
  const video = page.getByTestId('film');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(15);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoHeight)).toBe(720);
  await page.screenshot({ path: test.info().outputPath('clip.png') });
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=download]')]);
  expect(file.suggestedFilename()).toMatch(/^Blockbound \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/);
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

  // Shared: the device's own sheet is handed the whole film, under the name it was given, straight from the press.
  // (No sheet comes up in a browser without a screen, so the test stands in for the device.)
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; size: number; type: string; pressed: boolean }[] };
    w.shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d: ShareData) => !!d.files?.length });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => { const f = d.files![0]; w.shared.push({ name: f.name, size: f.size, type: f.type, pressed: navigator.userActivation.isActive }); } });
  });
  await page.reload();
  await page.click('[data-screen=main] [data-action=gallery]');
  await page.click('.gal-card');
  await page.fill('.gal-name', 'Tiger fight');
  await page.click('[data-action=share]');
  expect(await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)).toEqual([{ name: 'Tiger fight.mp4', size: statSync((await file.path())!).size, type: 'video/mp4', pressed: true }]);
  await page.click('[data-screen=clip] [data-action=back]');
  await expect(page.locator('.gal-card')).toContainText('Tiger fight');
  // Deleted: asked first.
  await page.click('.gal-card');
  await page.click('[data-action=delete]');
  await expect(page.locator('[data-action=delete]')).toHaveText('Really Delete?');
  await page.click('[data-action=delete]');
  await expect(page.getByTestId('gallery')).toContainText('No clips yet.');
  expect(errors).toEqual([]);
});
