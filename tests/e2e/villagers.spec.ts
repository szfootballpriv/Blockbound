import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 5 L: villagers and their trade, met with real mouse input. */

type Mobs = { mobs: { mobs: Map<number, { type: string; dying: boolean; flags: number; extra: { variant?: string } | null }> } };
const mobs = (page: Page) => page.evaluate(() => [...(window.__blockbound!.game! as unknown as Mobs).mobs.mobs.values()].filter((m) => !m.dying).map((m) => ({ type: m.type, flags: m.flags, variant: m.extra?.variant })));
/** A floor high up by day, with nothing on it. */
async function arena(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!, id = (n: string) => window.__blockbound!.registry.blockId(`blockbound:${n}`);
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(2500);
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z);
    for (let x = x0 - 8; x <= x0 + 8; x++) for (let z = z0 - 12; z <= z0 + 4; z++) g.world.setBlock(x, 139, z, id('oak_planks'));
    p.inventory.slots.fill(null);
    s.teleport(p, x0 + 0.5, 140, z0 + 0.5);
  });
  await waitIdle(page);
}
const put = (page: Page, item: string, count = 1, slot = 0) => page.evaluate(([item, count, slot]) => {
  const p = window.__blockbound!.game!.server.players.get('local')!;
  p.inventory.setSlot(slot as number, { item: `blockbound:${item}`, count: count as number });
  p.sent.invDirty = true;
}, [item, count, slot] as const);
const count = (page: Page, item: string) => page.evaluate((item) => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === `blockbound:${item}` ? s.count : 0), 0), item);
const block = (page: Page, name: string, dx: number, dz: number) => page.evaluate(([name, dx, dz]) => {
  const g = window.__blockbound!.game!, p = g.server.players.get('local')!;
  g.world.setBlock(Math.floor(p.x) + (dx as number), 140, Math.floor(p.z) + (dz as number), name === 'air' ? 0 : window.__blockbound!.registry.blockId(`blockbound:${name}`));
}, [name, dx, dz] as const);
const rightClick = (page: Page) => page.mouse.click(640, 360, { button: 'right' });

test('a villager takes up work, trades over the counter, is cured from being a zombie; its tools work for players', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'market' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await ensurePointerLock(page);
  await arena(page);
  await look(page, 0, 0);

  // It finds the composter by itself and becomes a farmer, dressed for it.
  await block(page, 'composter', 3, -4);
  await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get('local')!; g.server.mobs.spawn('villager', p.x, 140, p.z - 4); });
  await expect.poll(async () => (await mobs(page)).find((m) => m.type === 'villager')?.variant ?? '', { timeout: 30_000 }).toMatch(/^farmer:/);

  // Bring it to the counter with a known list, and buy bread with wheat sold first.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, p = g.server.players.get('local')!, m = [...g.server.mobs.mobs.values()].find((m) => m.type === 'villager')!;
    m.x = p.x; m.y = 140; m.z = p.z - 2; m.stopNavigation(); m.noAi = true;
    const o = (a: string, n: number, gives: string, k: number) => ({ a: { item: `blockbound:${a}`, count: n }, b: null, gives: { item: `blockbound:${gives}`, count: k }, uses: 0, maxUses: 2, xp: 2, mult: 0.05, demand: 0, special: 0 });
    m.trader!.offers = [o('wheat', 20, 'emerald', 1), o('emerald', 1, 'bread', 6)];
  });
  await put(page, 'wheat', 45, 9);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.type ?? null)).toBe('villager');
  await rightClick(page);
  const screen = page.locator('[data-testid=merchant]');
  await expect(screen).toBeVisible();
  await expect(page.locator('[data-merchant-title]')).toHaveText('Farmer - Novice');
  const offers = page.locator('[data-offers] .offer');
  await expect(offers).toHaveCount(2);
  await offers.nth(0).click();
  await expect(page.locator('[data-testid=trade-a] .count')).toHaveText('45');
  await page.locator('[data-testid=trade-output]').click({ modifiers: ['Shift'] });
  await expect.poll(() => count(page, 'emerald')).toBe(2);
  await expect(offers.nth(0)).toHaveClass(/off/); // sold out after two
  await offers.nth(1).click();
  await expect.poll(() => count(page, 'wheat')).toBe(5);
  await page.locator('[data-testid=trade-output]').click({ modifiers: ['Shift'] });
  await expect.poll(() => count(page, 'bread')).toBe(12);
  expect(await count(page, 'emerald')).toBe(0);
  await page.screenshot({ path: 'test-results/trade.png' });
  await page.keyboard.press('Escape');
  await expect(screen).toBeHidden();

  // A zombie villager weakened and fed a golden apple shakes, and is a villager again.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(18000);
    const z = s.mobs.spawn('zombie_villager', p.x, 140, p.z - 2);
    z.noAi = true; z.trader!.job = 'cleric'; z.addEffect('weakness', 1800, 0);
  });
  await ensurePointerLock(page);
  await look(page, 0, 0);
  await put(page, 'golden_apple', 1, await page.evaluate(() => window.__blockbound!.game!.inventory.selected));
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.interaction.entityTarget?.type ?? null)).toBe('zombie_villager');
  await rightClick(page);
  await expect.poll(async () => ((await mobs(page)).find((m) => m.type === 'zombie_villager')?.flags ?? 0) & 128).toBe(128);
  await expect.poll(() => count(page, 'golden_apple')).toBe(0);
  await page.evaluate(() => { for (const m of window.__blockbound!.game!.server.mobs.mobs.values()) if (m.trader) m.trader.cure = 20; });
  await expect.poll(async () => (await mobs(page)).map((m) => `${m.type} ${m.variant?.split(':')[0]}`).join()).toBe('villager cleric');

  // The stonecutter: stone in, a pattern chosen, the piece taken out.
  await page.evaluate(() => { const s = window.__blockbound!.game!.server; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); });
  await block(page, 'stonecutter', 0, -2);
  await look(page, 0, -42);
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!, t = g.interaction.target; return t ? t.block === window.__blockbound!.registry.blockId('blockbound:stonecutter') : false; })).toBe(true);
  await put(page, 'stone', 4, 9);
  await rightClick(page);
  await expect(page.locator('[data-testid=stonecutter]')).toBeVisible();
  await page.locator('[data-main] .inv-slot').first().click({ modifiers: ['Shift'] });
  const cuts = page.locator('[data-cuts] .cut');
  await expect.poll(() => cuts.count()).toBeGreaterThan(0);
  await cuts.first().click();
  await page.locator('[data-testid=cutter-output]').click();
  await expect(page.locator('[data-testid=cutter-input] .count')).toHaveText('3');
  await page.screenshot({ path: 'test-results/cutter.png' });
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});
