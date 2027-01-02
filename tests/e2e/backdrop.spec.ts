import { expect, test } from '@playwright/test';
import { collectErrors, createWorld } from './helpers';

/** Views of the game glide by behind the menus; in a world there are none. */
test('views of the game behind the menus', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page), fetched: string[] = [];
  page.on('request', (r) => { if (r.url().endsWith('.webp')) fetched.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, renderScale: 0.5 })));
  await page.clock.install();
  await page.goto('/');
  const back = page.getByTestId('backdrop'), scene = back.locator('.scene'), press = (s: string) => (isMobile ? page.tap(s) : page.click(s));
  await expect(back).toBeVisible();
  await expect(scene).toHaveCount(1);
  /** The view covers the whole window, wherever it has glided to. */
  const covers = () => page.evaluate(() => { const r = document.querySelector('.backdrop .scene:last-child')!.getBoundingClientRect(); return r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight; });
  const at = (share: number) => page.evaluate((k) => { for (const a of document.querySelector('.backdrop .scene:last-child')!.getAnimations()) { a.pause(); a.currentTime = 20_000 * k; } }, share);
  const left = () => page.evaluate(() => document.querySelector('.backdrop .scene:last-child')!.getBoundingClientRect().left);
  const ways: number[] = [];
  for (const k of [0, 0.5, 1]) { await at(k); expect(await covers(), `at ${k}`).toBe(true); ways.push(await left()); }
  expect(Math.abs(ways[2] - ways[0])).toBeGreaterThan(page.viewportSize()!.width * 0.05);
  expect(Math.abs(ways[1] - (ways[0] + ways[2]) / 2)).toBeLessThan(2);
  expect(await page.evaluate(() => { const i = document.querySelector<HTMLImageElement>('.backdrop .scene')!; return i.naturalWidth / i.naturalHeight; })).toBeCloseTo(20 / 9, 2);
  // Only what is shown is fetched.
  expect(fetched).toHaveLength(1);
  await page.screenshot({ path: test.info().outputPath('main.png') });
  // After a while the next one is there instead.
  const name = () => scene.last().getAttribute('data-scene'), first = await name();
  await page.clock.runFor(16_500);
  await expect.poll(name).not.toBe(first);
  await page.clock.runFor(2_500);
  await expect(scene).toHaveCount(1);
  expect(fetched).toHaveLength(2);
  // The same view goes on behind the other screens, darker so that they can be read.
  const second = await name();
  await press('[data-action=options]');
  await expect(back).toHaveClass(/deep/);
  expect(await name()).toBe(second);
  await page.screenshot({ path: test.info().outputPath('options.png') });
  await press('[data-screen=options] [data-action=done]');
  await expect(back).not.toHaveClass(/deep/);
  await page.clock.resume();
  // In a world there is none of it, nor behind the game menu.
  await createWorld(page, { seed: 'views', mode: 'creative', flat: true });
  await expect(back).toBeHidden();
  const then = fetched.length;
  await page.evaluate(() => window.__blockbound!.pause());
  await expect(page.locator('[data-screen=pause]')).toBeVisible();
  await expect(back).toBeHidden();
  await press('[data-screen=pause] [data-action=options]');
  await expect(back).toBeHidden();
  await press('[data-screen=options] [data-action=done]');
  expect(fetched.length).toBe(then);
  // And back outside it is there again.
  await press('[data-screen=pause] [data-action=quit]');
  await expect(page.locator('[data-screen=main]')).toBeVisible({ timeout: 30_000 });
  await expect(back).toBeVisible();
  await expect(scene.last()).toBeVisible();
  expect(errors).toEqual([]);
});

test('without moving pictures where the computer is set so', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.backdrop .scene')).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelector('.backdrop .scene')!.getAnimations().map((a) => (a as CSSAnimation).animationName))).not.toContain('scene-glide');
  expect(await page.evaluate(() => { const r = document.querySelector('.backdrop .scene')!.getBoundingClientRect(); return Math.abs(r.left + r.right - innerWidth) < 2; })).toBe(true);
});

test('a wall of dirt where the pictures cannot be had', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/\.webp$/, (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('[data-screen=main]')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.backdrop')!).backgroundImage)).toContain('data:image');
  await expect(page.locator('.backdrop .scene')).toHaveCount(0);
  expect(errors).toEqual([]);
});
