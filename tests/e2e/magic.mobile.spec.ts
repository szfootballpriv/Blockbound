import { expect, test, type Page } from '@playwright/test';
import { createTouchWorld } from './touch';
import { collectErrors, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 7 on a phone in landscape: every new screen fits and works by touch, on a small one too. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
});

const SMALL = { width: 568, height: 320 };
const player = (page: Page) => page.evaluate(() => {
  const p = window.__blockbound!.game!.server.players.get('local')!;
  return { level: p.stats.xp.level, health: p.stats.health, effects: [...p.stats.effects.keys()] as string[], slots: p.inventory.slots.map((s) => (s ? { item: s.item.slice(11), count: s.count, ench: s.ench, name: s.name } : null)) };
});
async function fits(page: Page, selector: string): Promise<void> {
  const view = page.viewportSize()!;
  for (const el of await page.locator(selector).all()) {
    if (!(await el.isVisible())) continue;
    const r = (await el.boundingBox())!, what = await el.evaluate((e) => e.outerHTML.slice(0, 90));
    expect(r.x, what).toBeGreaterThanOrEqual(-0.5);
    expect(r.y, what).toBeGreaterThanOrEqual(-0.5);
    expect(r.x + r.width, what).toBeLessThanOrEqual(view.width + 0.5);
    expect(r.y + r.height, what).toBeLessThanOrEqual(view.height + 0.5);
  }
}

test('touch: enchant, use the anvil and the grindstone, brew, drink and throw', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page), full = page.viewportSize()!;
  const touch = await createTouchWorld(page, 'survival', 'magic');
  await waitIdle(page);
  await standOnFlatGround(page);
  await page.evaluate(() => {
    const p = window.__blockbound!.game!.server.players.get('local')!, inv = p.inventory;
    const S = (item: string, count = 1, more = {}) => ({ item: `blockbound:${item}`, count, ...more });
    [S('diamond_sword'), S('lapis_lazuli', 10), S('water_potion'), S('nether_wart', 2), S('blaze_powder', 2), S('swiftness_potion'), S('splash_strong_healing_potion'), S('iron_axe', 1, { damage: 100, ench: { efficiency: 1 } })].forEach((s, i) => { inv.slots[i] = s as never; });
    p.stats.xp.level = 30;
    p.sent.invDirty = true;
  });
  const hot = (i: number) => page.locator('[data-hotbar] .inv-slot').nth(i);
  /** A block ahead, opened with a tap on it. */
  const open = async (block: string) => {
    await page.evaluate((block) => {
      const g = window.__blockbound!.game!, r = window.__blockbound!.registry, x = Math.floor(g.physics.x), y = Math.floor(g.physics.y + 0.01), z = Math.floor(g.physics.z) - 2;
      g.world.setBlock(x, y, z, r.blockId('blockbound:oak_planks'));
      g.world.setBlock(x, y + 1, z, r.blockId(`blockbound:${block}`));
    }, block);
    await look(page, 0, -10);
    await page.waitForTimeout(300);
    await touch.tap(1, full.width / 2, full.height / 2);
    await expect(page.locator('[data-menu-slot="0"]')).toBeVisible();
  };
  const small = async () => { await page.setViewportSize(SMALL); await page.waitForTimeout(250); await fits(page, '.inv-slot, [data-close], [data-offer], .anvil-name'); };
  const large = async () => { await page.setViewportSize(full); await page.waitForTimeout(250); };
  const shut = async () => { await page.locator('[data-close]').tap(); await expect(page.locator('[data-menu-slot="0"]')).toBeHidden(); };

  await open('enchanting_table');
  await fits(page, '.inv-slot, [data-close], [data-offer]');
  await hot(0).tap(); await page.locator('[data-testid=enchant-item]').tap();
  await hot(1).tap(); await page.locator('[data-testid=enchant-lapis]').tap();
  await small();
  await page.screenshot({ path: test.info().outputPath('table-small.png') });
  await large();
  // (On touch the first tap may only show what it would give.)
  const offer = page.locator('[data-testid=enchant-offer-2]');
  await offer.tap();
  if ((await player(page)).level === 30) { await page.waitForTimeout(400); if ((await player(page)).level === 30) await offer.tap(); }
  await expect.poll(async () => (await player(page)).level).toBe(27);
  await page.locator('[data-testid=enchant-item]').tap(); await hot(0).tap();
  await shut();
  expect(Object.keys((await player(page)).slots[0]!.ench!).length).toBeGreaterThan(0);

  await open('anvil');
  await hot(0).tap(); await page.locator('[data-testid=anvil-a]').tap();
  await page.locator('[data-testid=anvil-name]').fill('Sting');
  await fits(page, '.inv-slot, [data-close], .anvil-name');
  await small(); await large();
  await expect(page.locator('[data-testid=anvil-output] img')).toBeVisible();
  await page.locator('[data-testid=anvil-output]').tap(); await hot(0).tap();
  await shut();
  expect((await player(page)).slots[0]!.name).toBe('Sting');

  await open('grindstone');
  await hot(7).tap(); await page.locator('[data-menu-slot="0"]').tap();
  await fits(page, '.inv-slot, [data-close]');
  await page.locator('[data-menu-slot="2"]').tap(); await hot(7).tap();
  await shut();
  expect((await player(page)).slots[7]).toMatchObject({ item: 'iron_axe' });
  expect((await player(page)).slots[7]!.ench).toBeUndefined();

  await open('brewing_stand');
  for (const [i, to] of [[2, 'brew-bottle-0'], [3, 'brew-ingredient'], [4, 'brew-fuel']] as const) { await hot(i).tap(); await page.locator(`[data-testid=${to}]`).tap(); }
  await fits(page, '.inv-slot, [data-close]');
  await small();
  await page.screenshot({ path: test.info().outputPath('brewing-small.png') });
  await large();
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!; return g.server.blockEntities.standAt(Math.floor(g.physics.x), Math.floor(g.physics.y + 0.01) + 1, Math.floor(g.physics.z) - 2)!.items[0]?.item; }), { timeout: 90_000 }).toBe('blockbound:awkward_potion');
  await shut();

  // The item button drinks while it is held, and throws at a touch.
  await look(page, 180, 0);
  await page.locator('[data-testid=hotbar] .slot').nth(5).tap();
  const btn = page.locator('.btn-use');
  await expect(btn).toBeVisible();
  const r = (await btn.boundingBox())!, x = r.x + r.width / 2, y = r.y + r.height / 2;
  await touch.down(3, x, y);
  await expect.poll(async () => (await player(page)).effects, { timeout: 30_000 }).toEqual(['speed']);
  await touch.up(3);
  await expect(page.locator('[data-testid=effects-hud] [data-effect=speed] img')).toBeVisible();
  await fits(page, '.effect-icon');
  await page.screenshot({ path: test.info().outputPath('drunk.png') });
  // The icons keep clear of the buttons.
  const icon = (await page.locator('.effect-icon').first().boundingBox())!;
  for (const b of await page.locator('.touch-btn').all()) {
    if (!(await b.isVisible())) continue;
    const q = (await b.boundingBox())!;
    expect(icon.x < q.x + q.width && q.x < icon.x + icon.width && icon.y < q.y + q.height && q.y < icon.y + icon.height).toBe(false);
  }
  await page.evaluate(() => { window.__blockbound!.game!.server.players.get('local')!.stats.health = 6; });
  await page.locator('[data-testid=hotbar] .slot').nth(6).tap();
  await look(page, 180, -88);
  await expect(btn).toBeVisible();
  await touch.tap(4, x, y);
  await expect.poll(async () => (await player(page)).health).toBeGreaterThanOrEqual(12);
  expect(errors).toEqual([]);
});
