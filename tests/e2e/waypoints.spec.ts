import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, waitIdle, waitPlaying } from './helpers';

/** Waypoints: made on their screen, seen in the world with how far they are, found again after the world was left; where one died is among them. */
const phone = () => test.info().project.name === 'mobile';
const press = (page: Page, sel: string) => (phone() ? page.tap(sel) : page.click(sel));
const list = (page: Page) => page.evaluate(() => window.__blockbound!.game!.waypoints.map((w) => ({ name: w.name, x: Math.floor(w.x), hidden: !!w.hidden, death: !!w.death, colour: w.colour })));
async function open(page: Page): Promise<void> {
  if (phone()) { await page.tap('[data-btn=pause]'); await page.tap('[data-action=waypoints]'); }
  else { await ensurePointerLock(page); await page.keyboard.press('KeyB'); }
  await page.waitForSelector('[data-screen=waypoints]');
}

test('waypoints', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  await createWorld(page, { mode: 'creative' }); await waitIdle(page);
  await open(page);
  await expect(page.locator('[data-testid=waypoints]')).toContainText('No waypoints yet');
  await press(page, '[data-action=new]');
  await page.fill('[data-field=name]', 'Home <b>');
  await press(page, '[data-colour="4"]');
  await shot('edit');
  // It all fits on the screen.
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-screen=waypoint-edit] button, [data-screen=waypoint-edit] input')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < 0 || r.left < 0 || r.right > innerWidth + 1; }).length)).toBe(0);
  await press(page, '[data-action=save]');
  await expect(page.locator('.wp-row')).toHaveCount(1);
  await expect(page.locator('.wp-row')).toContainText('Home <b>');
  // One further off, to look at.
  await press(page, '[data-action=new]');
  await page.fill('[data-field=name]', 'Far Tower');
  const z = await page.evaluate(() => Math.floor(window.__blockbound!.game!.physics.z));
  await page.fill('[data-at=z]', String(z - 60));
  await press(page, '[data-colour="1"]'); await press(page, '[data-action=save]');
  await expect(page.locator('.wp-row')).toHaveCount(2);
  await shot('list');
  await press(page, '[data-screen=waypoints] [data-action=back]');
  if (phone()) await press(page, '[data-action=resume]');
  await waitPlaying(page);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.yaw = 0; g.pitch = 0.05; });
  const looked = page.locator('.wp-mark.looked');
  await expect(looked).toHaveText(/Far Tower.*(59|60|61) m/);
  // The sign is where the place is: nearly in the middle of the picture.
  const at = await looked.evaluate((e) => { const r = e.querySelector('i')!.getBoundingClientRect(); return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight]; });
  expect(Math.abs(at[0] - 0.5)).toBeLessThan(0.06); expect(Math.abs(at[1] - 0.5)).toBeLessThan(0.2);
  await shot('world');

  // Behind one it is not drawn, and hidden it is nowhere.
  await page.evaluate(() => { window.__blockbound!.game!.yaw = Math.PI; });
  await expect(looked).toHaveCount(0);
  await open(page);
  await press(page, '.wp-row:has-text("Far Tower") [data-do=hide]');
  await expect(page.locator('.wp-row:has-text("Far Tower")')).toHaveClass(/off/);
  // To the other at once: in creative that is allowed.
  await press(page, '.wp-row:has-text("Far Tower") [data-do=go]');
  await expect.poll(() => page.evaluate(() => Math.floor(window.__blockbound!.game!.physics.z))).toBe(z - 60);
  await waitPlaying(page); await waitIdle(page);

  // Dying leaves one.
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.send({ t: 'command', text: 'gamemode survival' }); g.send({ t: 'command', text: 'kill @s' }); });
  await page.waitForSelector('.death-screen:not(.hidden)');
  expect((await list(page)).filter((w) => w.death)).toMatchObject([{ name: 'Last Death' }]);
  await page.waitForTimeout(1200);
  await press(page, '.death-screen button');
  await waitPlaying(page);
  // Left and opened again, they are all there.
  const before = await list(page);
  expect(before).toHaveLength(3);
  await page.evaluate(() => window.__blockbound!.game!.save());
  await page.reload(); await page.waitForSelector('[data-screen=main]');
  await press(page, '[data-action=singleplayer]'); const entry = page.locator('.world-list .world-entry').first(); await (phone() ? entry.tap() : entry.click()); await press(page, '[data-action=play]');
  await waitPlaying(page);
  expect(await list(page)).toEqual(before);
  expect(errors).toEqual([]);
});
