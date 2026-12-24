import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** The recipe book at the 2x2 grid and at a table: what can be made and what cannot, laid out by a click or a tap. */
const expect = slowExpect.configure({ timeout: 10_000 });

const give = (page: Page, items: [string, number][]) => page.evaluate((items) => {
  const p = window.__blockbound!.game!.server.players.get('local')!;
  p.inventory.slots.fill(null);
  items.forEach(([n, count], i) => { p.inventory.slots[i + 9] = { item: `blockbound:${n}`, count }; });
  p.sent.invDirty = true;
}, items);
const grid = (page: Page) => page.evaluate(() => window.__blockbound!.game!.server.players.get('local')!.menu!.slots.map((s) => (s ? `${s.item.split(':')[1]}:${s.count}` : '-')).join(' '));

test('the recipe book: every recipe, red what cannot be made, laid out by a click; kept open and searched', async ({ page }, info) => {
  test.setTimeout(240_000);
  const phone = info.project.name === 'mobile', press = (sel: string) => (phone ? page.locator(sel).tap() : page.locator(sel).click());
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'recipes' });
  await waitIdle(page);
  await give(page, [['oak_log', 3], ['stick', 5], ['coal', 4], ['cobblestone', 20], ['iron_ingot', 2]]);
  await page.evaluate(() => window.__blockbound!.openInventory());
  await expect(page.getByTestId('crafting-2x2')).toBeVisible();
  await expect(page.getByTestId('recipe-book')).toBeHidden();
  await press('[data-testid=recipe-toggle]');
  await expect(page.getByTestId('recipe-book')).toBeVisible();
  // Planks can be made and are on a plain slot; a table, for which the logs are not yet planks, on a red one.
  await expect(page.locator('[data-testid=recipe-list] [data-recipe=oak_planks]')).not.toHaveClass(/cannot/);
  await expect(page.locator('[data-testid=recipe-list] [data-recipe=crafting_table]')).toHaveClass(/cannot/);
  await expect(page.locator('[data-recipe=wooden_pickaxe]')).toHaveCount(0); // too big for this grid
  await page.screenshot({ path: info.outputPath('book-2x2.png') });
  await press('[data-testid=recipe-list] [data-recipe=oak_planks]');
  await expect.poll(() => grid(page)).toBe('oak_planks:4 oak_log:1 - - -');
  await press('[data-testid=recipe-list] [data-recipe=oak_planks]');
  await expect.poll(() => grid(page)).toBe('oak_planks:4 oak_log:2 - - -');
  // What it cannot make goes back out of the grid and shows faintly where it belongs.
  await press('[data-testid=recipe-list] [data-recipe=crafting_table]');
  await expect.poll(() => grid(page)).toBe('- - - - -');
  await expect(page.locator('[data-testid=crafting-2x2] .inv-slot.ghost')).toHaveCount(5);
  await page.screenshot({ path: info.outputPath('ghost.png') });
  // Only what can be made.
  await press('[data-testid=recipe-filter]');
  await expect(page.locator('[data-testid=recipe-list] .recipe.cannot:not(.hidden)')).toHaveCount(0);
  await expect(page.locator('[data-testid=recipe-list] [data-recipe=torch]')).toBeVisible();
  await press('[data-testid=recipe-filter]');
  await page.evaluate(() => window.__blockbound!.closeInventory());

  // At a table: still open, and with everything.
  await standOnFlatGround(page);
  if (!phone) await ensurePointerLock(page);
  await look(page, 0, -25);
  await page.evaluate(() => {
    const A = window.__blockbound!, g = A.game!, x = Math.floor(g.physics.x), y = Math.floor(g.physics.y + 0.01), z = Math.floor(g.physics.z) - 2;
    g.world.setBlock(x, y, z, A.registry.blockId('blockbound:crafting_table'));
    g.send({ t: 'placeBlock', x, y, z, face: 2 });
  });
  await expect(page.getByTestId('crafting-3x3')).toBeVisible();
  await expect(page.getByTestId('recipe-book')).toBeVisible();
  await page.locator('.recipe-search').fill('pickaxe');
  await expect(page.locator('[data-recipe=stone_pickaxe]')).not.toHaveClass(/cannot/);
  await expect(page.locator('[data-recipe=iron_pickaxe]')).toHaveClass(/cannot/);
  await page.screenshot({ path: info.outputPath('book-3x3.png') });
  if (phone) await press('[data-recipe=stone_pickaxe]'); else await page.locator('[data-recipe=stone_pickaxe]').click({ modifiers: ['Shift'] });
  await expect.poll(() => grid(page)).toBe(phone ? 'stone_pickaxe:1 cobblestone:1 cobblestone:1 cobblestone:1 - stick:1 - - stick:1 -' : 'stone_pickaxe:1 cobblestone:2 cobblestone:2 cobblestone:2 - stick:2 - - stick:2 -');
  // Several recipes in one place: a right click, or holding it down, shows them all.
  await page.locator('.recipe-search').fill('planks');
  if (phone) {
    await page.locator('[data-testid=recipe-list] .recipe.many').dispatchEvent('touchstart');
    await expect(page.getByTestId('recipe-choice')).toBeVisible();
  } else await page.locator('[data-testid=recipe-list] .recipe.many').click({ button: 'right' });
  expect(await page.getByTestId('recipe-choice').locator('.recipe').count()).toBeGreaterThanOrEqual(8);
  await page.screenshot({ path: info.outputPath('choice.png') });
  await press('[data-testid=recipe-choice] [data-recipe=oak_planks]');
  await expect.poll(() => grid(page)).toBe('oak_planks:4 oak_log:1 - - - - - - - -');
  // It is all there still: nothing lost, nothing made out of nothing.
  await page.evaluate(() => window.__blockbound!.closeInventory());
  const all = await page.evaluate(() => { const n: Record<string, number> = {}; for (const s of window.__blockbound!.game!.server.players.get('local')!.inventory.slots) if (s) n[s.item.split(':')[1]] = (n[s.item.split(':')[1]] ?? 0) + s.count; return n; });
  expect(all).toEqual({ oak_log: 3, stick: 5, coal: 4, cobblestone: 20, iron_ingot: 2 });
  expect(errors).toEqual([]);
});
