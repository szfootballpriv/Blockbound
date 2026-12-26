import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle, waitPlaying } from './helpers';

/** Stage 7 with a real keyboard and mouse: experience, enchanting, the anvil, the grindstone, brewing and potions. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
});

type Stack = { item: string; count: number; damage?: number; name?: string; ench?: Record<string, number> };
const S = (item: string, count = 1, more: Partial<Stack> = {}): Stack => ({ item: `blockbound:${item}`, count, ...more });
/** Put these in the hotbar and bag (everything else out). */
const pack = (page: Page, slots: (Stack | null)[], level = 0) => page.evaluate(([slots, level]) => {
  const s = window.__blockbound!.game!.server, p = s.players.get('local')!;
  p.inventory.slots.fill(null);
  (slots as (Stack | null)[]).forEach((x, i) => { p.inventory.slots[i] = x as never; });
  if (level) p.stats.xp.level = level as number;
  p.sent.invDirty = true;
}, [slots, level] as const);
/** A block two steps ahead at eye level, looked at. */
async function facing(page: Page, block: string): Promise<{ x: number; y: number; z: number }> {
  const at = await page.evaluate((block) => {
    const g = window.__blockbound!.game!, r = window.__blockbound!.registry, x = Math.floor(g.physics.x), y = Math.floor(g.physics.y + 0.01), z = Math.floor(g.physics.z) - 2;
    g.world.setBlock(x, y, z, r.blockId('blockbound:oak_planks'));
    g.world.setBlock(x, y + 1, z, r.blockId(`blockbound:${block}`));
    return { x, y: y + 1, z };
  }, block);
  await look(page, 0, -10);
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!, t = g.interaction.target; return t && window.__blockbound!.registry.blockName(t.block); })).toContain(block);
  return at;
}
const open = async (page: Page, area: string) => { await ensurePointerLock(page); await page.mouse.click(640, 360, { button: 'right' }); await expect(page.locator(`[data-testid=${area}]`)).toBeVisible(); };
const close = async (page: Page, area: string) => { await page.keyboard.press('e'); await expect(page.locator(`[data-testid=${area}]`)).toBeHidden(); };
const hot = (page: Page, i: number) => page.locator('[data-hotbar] .inv-slot').nth(i);
const inv = (page: Page) => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.inventory.slots as (Stack | null)[]);
const me = (page: Page) => page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; return { level: p.stats.xp.level, health: p.stats.health, effects: [...p.stats.effects.keys()], cursor: p.inventory.cursor as Stack | null }; });

test('experience from a bottle, then the table, the anvil and the grindstone, and all of it is still there after a reload', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'magic' });
  await waitIdle(page);
  await standOnFlatGround(page);
  // A bottle thrown at the ground: orbs, that fly to whoever threw it and fill the bar.
  await pack(page, [S('experience_bottle', 5)]);
  await page.keyboard.press('Digit1');
  await look(page, 0, -70);
  await ensurePointerLock(page);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await inv(page))[0]?.count).toBe(4);
  const filled = () => page.evaluate(() => { const x = window.__blockbound!.game!.server.players.get('local')!.stats.xp; return x.level + x.progress; });
  await expect.poll(filled).toBeGreaterThan(0);
  // (A bottle holds 3 to 11 points. Seven make the first level exactly, and the bar is empty again.)
  await expect.poll(() => page.evaluate(() => {
    const x = window.__blockbound!.game!.server.players.get('local')!.stats.xp, w = (q: string) => document.querySelector(q)!.getBoundingClientRect().width;
    return Math.abs(w('[data-testid=xp-bar] i') / w('[data-testid=xp-bar]') - x.progress) < 0.01 && (document.querySelector('[data-testid=xp-level]:not(.hidden)')?.textContent ?? '0') === String(x.level);
  })).toBe(true);

  // The table, with nothing round it: three offers, the third costs three levels and three lapis.
  await pack(page, [S('diamond_sword'), S('lapis_lazuli', 10), S('iron_pickaxe', 1, { damage: 200 }), S('iron_pickaxe', 1, { damage: 200, ench: { efficiency: 2 } }), S('enchanted_book', 1, { ench: { unbreaking: 2, vanishing_curse: 1 } })], 30);
  await facing(page, 'enchanting_table');
  await expect(page.locator('[data-testid=xp-level]')).toHaveText('30');
  await open(page, 'enchanting');
  await hot(page, 0).click();
  await page.locator('[data-testid=enchant-item]').click();
  await hot(page, 1).click();
  await page.locator('[data-testid=enchant-lapis]').click();
  const offer = page.locator('[data-testid=enchant-offer-2]');
  await expect(offer).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('table.png') });
  await offer.click();
  await expect.poll(async () => (await me(page)).level).toBe(27);
  await page.locator('[data-testid=enchant-item]').click();
  await hot(page, 0).click();
  await close(page, 'enchanting'); // the lapis comes back by itself
  let bag = await inv(page);
  expect(Object.keys(bag[0]!.ench!).length).toBeGreaterThan(0);
  expect(bag.reduce((n, s) => n + (s?.item === 'blockbound:lapis_lazuli' ? s.count : 0), 0)).toBe(7);
  // In the hotbar it shimmers.
  await page.keyboard.press('Digit1');
  await expect(page.locator('[data-testid=hotbar] .slot').first().locator('.foil')).toHaveCount(1);

  // The anvil: two worn picks into one, given a name.
  await facing(page, 'anvil');
  await open(page, 'anvil');
  await hot(page, 2).click(); await page.locator('[data-testid=anvil-a]').click();
  await hot(page, 3).click(); await page.locator('[data-testid=anvil-b]').click();
  await page.locator('[data-testid=anvil-name]').fill('Old Faithful');
  await expect(page.locator('[data-testid=anvil-cost]')).toContainText(/\d/);
  await expect(page.locator('[data-testid=anvil-output] img')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('anvil.png') });
  const before = (await me(page)).level;
  await page.locator('[data-testid=anvil-output]').click();
  await hot(page, 2).click();
  await close(page, 'anvil');
  bag = await inv(page);
  expect(bag[2]).toMatchObject({ item: 'blockbound:iron_pickaxe', name: 'Old Faithful', ench: { efficiency: 2 } });
  expect(bag[2]!.damage ?? 0).toBeLessThan(200);
  expect(bag[3]).toBeNull();
  expect((await me(page)).level).toBeLessThan(before);

  // The grindstone takes everything off a book but its curse, and gives a little experience back.
  await facing(page, 'grindstone');
  await ensurePointerLock(page);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect(page.locator('[data-menu-slot="2"]')).toBeVisible();
  await hot(page, 4).click({ modifiers: ['Shift'] });
  await page.locator('[data-menu-slot="2"]').click({ modifiers: ['Shift'] });
  await page.keyboard.press('e');
  await expect.poll(async () => (await inv(page)).filter((s) => s?.item === 'blockbound:enchanted_book').map((s) => s!.ench)).toEqual([{ vanishing_curse: 1 }]);

  // Save, quit, come back. (What experience still lies about comes in first.)
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.entities.orbs.size), { timeout: 30_000 }).toBe(0);
  const kept = await inv(page), level = (await me(page)).level;
  await page.keyboard.press('Escape');
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').first().click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  expect(await inv(page)).toEqual(kept);
  expect((await me(page)).level).toBe(level);
  expect(errors).toEqual([]);
});

test('brewing: water to awkward to swiftness, drunk, shown, washed away with milk; a splash heals', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'magic' });
  await waitIdle(page);
  await standOnFlatGround(page);
  await pack(page, [S('water_potion'), S('water_potion'), S('water_potion'), S('nether_wart', 2), S('sugar', 2), S('blaze_powder', 2), S('milk_bucket'), S('splash_strong_healing_potion')]);
  const at = await facing(page, 'brewing_stand');
  const stand = () => page.evaluate((a) => { const b = window.__blockbound!.game!.server.blockEntities.standAt(a.x, a.y, a.z)!; return { items: b.items.map((s) => s?.item.slice(11) ?? null), fuel: b.fuel, time: b.time }; }, at);
  await open(page, 'brewing');
  for (const i of [0, 1, 2, 3, 5]) await hot(page, i).click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await stand()).time).toBeGreaterThan(0);
  expect((await stand()).fuel).toBe(19);
  await page.screenshot({ path: test.info().outputPath('brewing.png') });
  // It takes its twenty seconds.
  await expect.poll(async () => (await stand()).items.slice(0, 3), { timeout: 90_000 }).toEqual(['awkward_potion', 'awkward_potion', 'awkward_potion']);
  // The second round goes on with the screen shut.
  await page.locator('[data-testid=brew-ingredient]').click({ modifiers: ['Shift'] });
  await hot(page, 4).click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await stand()).time).toBeGreaterThan(0);
  await close(page, 'brewing');
  await expect.poll(async () => (await stand()).items.slice(0, 3), { timeout: 90_000 }).toEqual(['swiftness_potion', 'swiftness_potion', 'swiftness_potion']);
  await open(page, 'brewing');
  await page.locator('[data-testid=brew-bottle-0]').click();
  await hot(page, 0).click();
  await close(page, 'brewing');
  await page.keyboard.press('Digit1');
  // Drinking takes holding the button; the icon comes up and one runs faster.
  await look(page, 180, 0);
  await ensurePointerLock(page);
  await page.mouse.down({ button: 'right' });
  await expect.poll(async () => (await me(page)).effects, { timeout: 30_000 }).toEqual(['speed']);
  await page.mouse.up({ button: 'right' });
  expect((await inv(page))[0]?.item).toBe('blockbound:glass_bottle');
  await expect(page.locator('[data-testid=effects-hud] [data-effect=speed] img')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.stats.speed ?? 1)).toBeCloseTo(1.2);
  await page.keyboard.press('e');
  await expect(page.locator('[data-testid=effects-list]')).toContainText('Speed');
  await page.screenshot({ path: test.info().outputPath('effects.png') });
  await page.keyboard.press('e');
  await page.keyboard.press('Digit7');
  await ensurePointerLock(page);
  await page.mouse.down({ button: 'right' });
  await expect.poll(async () => (await me(page)).effects, { timeout: 30_000 }).toEqual([]);
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('[data-testid=effects-hud]')).toBeHidden();
  // Healing thrown at one's own feet.
  await page.evaluate(() => { window.__blockbound!.game!.server.players.get('local')!.stats.health = 6; });
  await page.keyboard.press('Digit8');
  await look(page, 180, -88);
  await ensurePointerLock(page);
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(async () => (await me(page)).health).toBeGreaterThanOrEqual(12);
  expect((await inv(page))[7]).toBeNull();
  expect(errors).toEqual([]);
});

test('a match with potions: the same for both, more in the bag, and the bot drinks its own', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=pvp]');
  await page.locator('.pvp-presets button', { hasText: 'Potions' }).click();
  for (const [key, value] of [['ench', 'Maximum'], ['heals', '12'], ['drinks', 'Both'], ['splashes', 'Poison']]) await expect(page.locator(`[data-key=${key}] .val`)).toHaveText(value);
  while (!(await page.textContent('[data-key=level] .val'))!.includes('Expert')) await page.click('[data-key=level]');
  await page.click('[data-action=kit]');
  // Eleven healing potions besides the one that can be moved.
  await expect(page.locator('[data-testid=kit-editor] .extra')).toHaveCount(11);
  await page.click('[data-testid=kit-editor] [data-slot="8"]');
  await page.click('[data-testid=kit-editor] [data-slot="1"]');
  await expect(page.locator('[data-testid=kit-editor] [data-slot="1"]')).not.toHaveClass(/extra/);
  await page.click('[data-action=done]');
  await page.click('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'countdown', null, { timeout: 90_000 });
  const count = (who: string) => page.evaluate((who) => window.__blockbound!.game!.server.players.get(who)!.inventory.slots.filter((s) => s?.item.includes('potion')).length, who);
  expect(await count('local')).toBe(15);
  expect(await count('pvp-bot')).toBe(15);
  await page.waitForFunction(() => window.__blockbound!.session!.match.state.phase === 'fight', null, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => [...window.__blockbound!.game!.server.players.get('pvp-bot')!.stats.effects.keys()].length), { timeout: 60_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('match.png') });
  expect(await count('pvp-bot')).toBeLessThan(15);
  expect(errors).toEqual([]);
});
