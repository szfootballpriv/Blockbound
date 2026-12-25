import { expect as slowExpect, test, type Page } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import { createWorld, waitIdle } from './helpers';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Render Distance, moved in the options while one plays: alone, and on a server that gives everybody four chunks and more only when it has time. */
const expect = slowExpect.configure({ timeout: 90_000 });
/** How far all land is there, and how far any of it is drawn, in chunks. */
const seen = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, cx = Math.floor(g.physics.x / 16), cz = Math.floor(g.physics.z / 16);
  let whole = 20;
  for (let z = -20; z <= 20; z++) for (let x = -20; x <= 20; x++) { const d = Math.hypot(x, z); if (d < whole && !g.world.hasChunk(cx + x, cz + z)) whole = d; }
  return { whole, radius: g.chunkRenderer.radius, fog: window.__blockbound!.renderer.uniforms.uFogFar.value as number };
});
const slide = async (page: Page, to: number) => {
  await page.keyboard.press('Escape');
  await page.click('[data-screen=pause] [data-action=options]');
  await page.locator('[data-setting=renderDistance] input').fill(String(to));
  const label = await page.locator('[data-setting=renderDistance]').innerText();
  await page.click('[data-screen=options] [data-action=done]');
  await page.click('[data-screen=pause] [data-action=resume]');
  return label;
};

test('alone', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })); });
  await createWorld(page, { mode: 'creative', seed: 'view' });
  await waitIdle(page);
  const before = await seen(page);
  expect(before.whole).toBeLessThan(8);
  expect(await slide(page, 9)).toContain('Render Distance: 9 chunks');
  await expect.poll(async () => (await seen(page)).whole).toBeGreaterThanOrEqual(9);
  const far = await seen(page);
  expect(far.radius).toBe(9);
  expect(far.fog).toBeGreaterThan(before.fog * 2);
  await slide(page, 2);
  await expect.poll(async () => (await seen(page)).whole).toBeLessThan(7);
  expect((await seen(page)).fog).toBeLessThan(before.fog);
});

test.describe('on a server', () => {
  let app: OnlineApp, a: WebPlayer;
  test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp({ maxView: 5 }); a = await WebPlayer.open(app.web, 'Ines'); });
  test.afterAll(async () => { await a?.close(); await app?.stop(); });
  test('beyond what everybody gets', async () => {
    test.setTimeout(240_000);
    await a.signUp();
    const info = await a.ask<ServerInfo>('createServer', { name: 'Far Out', visibility: 'public', rules: { mode: 'creative', difficulty: 'peaceful' } });
    await a.joinByCode(info.id);
    await a.playing();
    const before = await seen(a.page);
    expect(before.whole).toBeLessThan(8);
    await slide(a.page, 9);
    await expect.poll(async () => (await seen(a.page)).whole).toBeGreaterThanOrEqual(9);
    await expect.poll(async () => (await seen(a.page)).fog).toBeGreaterThan(130);
    expect(await slide(a.page, 16)).toContain('16 chunks (12 here)');
    await slide(a.page, 3);
    await expect.poll(async () => (await seen(a.page)).whole).toBeLessThan(8);
    await expect.poll(async () => (await seen(a.page)).fog).toBeLessThan(60);
    expect(a.errors).toEqual([]);
  });
});
