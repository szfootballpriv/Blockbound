import { expect, test, type Page } from '@playwright/test';
import { waitIdle, waitPlaying } from './helpers';

/** Into worlds and out of them again when things go wrong: a second click, a save database the browser closed, a disk that is full. */
const scene = (page: Page) => page.evaluate(() => (window.__blockbound as unknown as { renderer: { scene: { children: unknown[] } } }).renderer.scene.children.length);
const worlds = (page: Page) => page.evaluate(async () => (await window.__blockbound!.storage.listWorlds()).map((w) => w.name).sort());
const create = async (page: Page, name: string, twice = false) => {
  await page.click('[data-screen=main] [data-action=singleplayer]');
  await page.click('[data-screen=worlds] [data-action=create]');
  await page.fill('#world-name', name); await page.fill('#world-seed', '12');
  await page.locator('[data-screen=create] [data-action=create]')[twice ? 'dblclick' : 'click']();
  await waitPlaying(page); await waitIdle(page);
};
const leave = async (page: Page) => {
  await page.evaluate(() => { document.exitPointerLock(); const a = window.__blockbound!; if (a.game!.state === 'playing') a.pause(); });
  await page.locator('[data-action=quit], [data-action=leave]').first().click();
};
const shutDatabase = (page: Page) => page.evaluate(() => (window.__blockbound!.storage as unknown as { db: IDBDatabase }).db.close());

test('one world for a double click, and nothing left of a world that could not be saved', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  const empty = await scene(page);
  await create(page, 'Twice', true);
  expect(await worlds(page)).toEqual(['Twice']);

  // The browser closes the database while they play: saving goes on all the same.
  await shutDatabase(page);
  await leave(page);
  await page.waitForSelector('[data-screen=main]');
  expect(await scene(page)).toBe(empty);
  await shutDatabase(page);
  await create(page, 'After');
  expect(await worlds(page)).toEqual(['After', 'Twice']);

  // No room to save at all: they are told, and the land of that world is not in the arena afterwards.
  await page.evaluate(() => { const st = window.__blockbound!.storage as unknown as { saveChunks: unknown; saveWorld: unknown }; st.saveChunks = st.saveWorld = () => Promise.reject(new DOMException('full', 'QuotaExceededError')); });
  await leave(page);
  await expect(page.locator('[data-screen=message]')).toContainText('no room left');
  expect(await scene(page)).toBe(empty);
  await page.click('[data-action=ok]');
  await page.click('[data-action=pvp]');
  await page.locator('[data-screen=pvp-setup] >> text=Fight!').dblclick();
  await waitPlaying(page); await waitIdle(page);
  const arena = await scene(page);
  await leave(page);
  await page.waitForSelector('[data-screen=main]');
  expect(await scene(page)).toBe(empty);
  expect(arena).toBeGreaterThan(empty);

  // And creating a world says why it cannot.
  await page.click('[data-action=singleplayer]'); await page.click('[data-action=create]'); await page.click('[data-screen=create] [data-action=create]');
  await expect(page.locator('[data-screen=message]')).toContainText('no room left');
});
