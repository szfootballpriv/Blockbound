import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, fillHotbar, waitIdle } from './helpers';
import { plugIn, sticks, tap } from './pad';

/** Redstone, carts, commands and command blocks alone in a world, with real clicks and keys. */

/** A stone floor high up with nothing about; the player stands on it. */
async function stage(page: Page): Promise<{ x: number; y: number; z: number }> {
  const at = await page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, p = s.players.get('local')!, stone = b.registry.blockId('blockbound:stone')!;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.sim.time.day = 5000;
    const x = Math.floor(g.physics.x), z = Math.floor(g.physics.z), y = 150;
    for (let i = -14; i <= 14; i++) for (let k = -10; k <= 10; k++) s.world.setBlock(x + i, y - 1, z + k, stone);
    s.teleport(p, x + 0.5, y, z + 0.5);
    g.physics.flying = false;
    return { x, y, z };
  });
  await waitIdle(page);
  return at;
}
const put = (page: Page, x: number, y: number, z: number, name: string) => page.evaluate(([x, y, z, n]) => { const b = window.__blockbound!; b.game!.server.world.setBlock(x as number, y as number, z as number, b.registry.blockId(`blockbound:${n}`)!); }, [x, y, z, name] as const);
const name = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)).slice(11); }, [x, y, z] as const);
/** Stand there and look at that point. */
const aim = async (page: Page, x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
  await page.evaluate(([x, y, z, tx, ty, tz]) => {
    const b = window.__blockbound!, g = b.game!, dx = tx - x, dz = tz - z;
    g.server.teleport(g.server.players.get('local')!, x, y, z);
    b.input.takeLook(); g.yaw = Math.atan2(-dx, -dz); g.pitch = Math.atan2(ty - y - 1.62, Math.hypot(dx, dz));
  }, [x, y, z, tx, ty, tz] as const);
  await page.waitForTimeout(200);
};
const right = (page: Page) => page.mouse.click(640, 360, { button: 'right', delay: 40 });

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4, dynamicResolution: false })); }); });

test('by hand: dust, a repeater and a lamp; a piston that pushes the player; a ride in a minecart', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { mode: 'creative', seed: 'redstone' });
  const { x, y, z } = await stage(page);
  await fillHotbar(page, ['redstone', 'repeater', 'redstone_lamp', 'lever', 'sticky_piston', 'minecart', 'rail']);
  await ensurePointerLock(page);
  // A lever, dust, a repeater that points away from who sets it down, a lamp: laid to the north.
  const lay = async (key: number, k: number) => { await page.keyboard.press(`Digit${key}`); await aim(page, x + 0.5, y, z + 0.5 - k + 2.2, x + 0.5, y, z + 0.5 - k); await right(page); await expect.poll(() => name(page, x, y, z - k)).not.toBe('air'); };
  await lay(4, 0); await lay(1, 1); await lay(2, 2); await lay(3, 3);
  expect(await name(page, x, y, z - 2)).toMatch(/^repeater/);
  await aim(page, x + 1.9, y, z + 0.5, x + 0.5, y + 0.2, z + 0.5);
  await right(page);
  await expect.poll(() => name(page, x, y, z - 3)).toBe('redstone_lamp_lit');
  await right(page);
  await expect.poll(() => name(page, x, y, z - 3)).toBe('redstone_lamp');
  // A piston beside the player: they are shoved a block along, as the screen shows it, and stay there.
  await put(page, x + 5, y, z - 5, 'stone'); // (something to hold on to)
  await page.keyboard.press('Digit5');
  await aim(page, x + 8.5, y, z - 4.5, x + 6, y + 0.5, z - 4.5);
  await right(page);
  await expect.poll(() => name(page, x + 6, y, z - 5)).toMatch(/^sticky_piston/);
  await aim(page, x + 7.5, y, z - 4.5, x + 12, y + 1, z - 4.5);
  await put(page, x + 6, y, z - 6, 'redstone_block');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.x)).toBeGreaterThan(x + 8.25);
  expect(await page.evaluate(() => window.__blockbound!.game!.physics.x)).toBeLessThan(x + 8.7);
  await put(page, x + 6, y, z - 6, 'air');
  // Rails and a cart, set down and boarded by hand; off it goes with the keys.
  for (let i = -8; i <= 8; i++) await put(page, x + i, y, z + 6, 'rail_east_west');
  await page.keyboard.press('Digit6');
  await aim(page, x - 6.5, y, z + 8.5, x - 6.5, y + 0.05, z + 6.5);
  await right(page);
  await expect.poll(() => page.evaluate(() => [...window.__blockbound!.game!.server.mobs.mobs.values()].filter((m) => m.type === 'minecart').length)).toBe(1);
  await page.keyboard.press('Digit9');
  await aim(page, x - 6.5, y, z + 8.5, x - 6.5, y + 0.4, z + 6.5);
  await right(page);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount !== null)).toBe(true);
  await page.evaluate(() => { const b = window.__blockbound!; b.input.takeLook(); b.game!.yaw = -Math.PI / 2; b.game!.pitch = 0; });
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.x), { timeout: 20_000 }).toBeGreaterThan(x - 1);
  await page.screenshot({ path: test.info().outputPath('cart.png') });
  await page.keyboard.up('KeyW');
  await page.keyboard.press('ShiftLeft', { delay: 250 });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount === null)).toBe(true);
  expect(errors).toEqual([]);
});

test('commands typed with Tab, and a command block set up on its screen; both outlast leaving the world', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { mode: 'creative', seed: 'commands', name: 'Orders' });
  const { x, y, z } = await stage(page);
  await ensurePointerLock(page);
  await page.keyboard.press('Slash');
  const line = page.locator('.chat.open input');
  await expect(line).toHaveValue('/');
  await page.keyboard.type('gamer');
  await expect(page.locator('.chat-menu .on')).toHaveText('gamerule');
  await page.keyboard.press('Tab');
  await expect(line).toHaveValue('/gamerule');
  await page.keyboard.type(' keep');
  await page.keyboard.press('Tab');
  await page.keyboard.type(' true');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('chat-log')).toContainText('keep_inventory');
  await ensurePointerLock(page);
  await page.keyboard.press('Slash');
  await page.keyboard.type(`setblock ${x} ${y} ${z - 3} command_block[facing=up]`);
  await page.keyboard.press('Enter');
  await expect.poll(() => name(page, x, y, z - 3)).toMatch(/^command_block/);
  await aim(page, x + 0.5, y, z + 0.5, x + 0.5, y + 0.5, z - 2);
  await ensurePointerLock(page);
  await right(page);
  await expect(page.locator('[data-screen=command]')).toBeVisible();
  await page.keyboard.type('give @p dia');
  await expect(page.getByTestId('cmd-menu')).toContainText('diamond');
  await page.keyboard.press('Escape');
  await page.keyboard.type('mond 3');
  await page.screenshot({ path: test.info().outputPath('command-block.png') });
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-screen=command]')).toBeHidden();
  await put(page, x + 1, y, z - 3, 'redstone_block');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots.reduce((n, s) => n + (s?.item === 'blockbound:diamond' ? s.count : 0), 0))).toBe(3);
  await ensurePointerLock(page);
  await right(page);
  await expect(page.getByTestId('cmd-out')).toHaveValue(/Gave 3/);
  await expect(page.getByTestId('cmd-text')).toHaveValue('give @p diamond 3');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen=command]')).toBeHidden();
  // Out, and in again.
  await page.keyboard.press('Escape');
  if (await page.locator('[data-action=quit]').isHidden()) await page.keyboard.press('Escape');
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]', { timeout: 60_000 });
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await page.locator('.world-entry').first().click();
  await page.click('[data-screen=worlds] [data-action=play]');
  await page.waitForFunction(() => window.__blockbound?.game?.state === 'playing', null, { timeout: 90_000 });
  await waitIdle(page);
  expect(await page.evaluate(([x, y, z]) => window.__blockbound!.game!.server.blockEntities.commandAt(x, y, z)?.command, [x, y, z - 3] as const)).toBe('give @p diamond 3');
  expect(await page.evaluate(() => window.__blockbound!.game!.server.gamerules.get('keep_inventory'))).toBe(true);
  expect(errors).toEqual([]);
});

test('controller: a lever flipped, a cart ridden, the creative pages turned', async ({ page }) => {
  const errors = collectErrors(page);
  await plugIn(page);
  await createWorld(page, { mode: 'creative', seed: 'pad-redstone' });
  const { x, y, z } = await stage(page);
  await sticks(page, 0.01, 0); await sticks(page);
  await put(page, x, y, z - 2, 'lever'); await put(page, x, y, z - 3, 'redstone_lamp');
  await aim(page, x + 0.5, y, z + 0.5, x + 0.5, y + 0.2, z - 1.5);
  await tap(page, 'lt');
  await expect.poll(() => name(page, x, y, z - 3)).toBe('redstone_lamp_lit');
  for (let i = -8; i <= 8; i++) await put(page, x + i, y, z + 6, 'rail_east_west');
  await page.evaluate(([x, y, z]) => { window.__blockbound!.game!.server.addCart('minecart', x - 5.5, y + 0.0625, z + 6.5); }, [x, y, z] as const);
  await aim(page, x - 5.5, y, z + 8.5, x - 5.5, y + 0.4, z + 6.5);
  await tap(page, 'lt');
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount !== null)).toBe(true);
  await page.evaluate(() => { const b = window.__blockbound!; b.input.takeLook(); b.game!.yaw = -Math.PI / 2; b.game!.pitch = 0; });
  await sticks(page, 0, -1);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.x), { timeout: 20_000 }).toBeGreaterThan(x);
  await sticks(page);
  await tap(page, 'r3'); // sneak: out
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount === null)).toBe(true);
  await tap(page, 'r3');
  await tap(page, 'y');
  await expect(page.locator('[data-creative=redstone]')).toBeVisible();
  const box = (await page.locator('[data-creative=redstone]').boundingBox())!;
  await page.evaluate(([x, y]) => { const p = (window.__blockbound as any).pad; p.x = x; p.y = y; }, [box.x + box.width / 2, box.y + box.height / 2] as const);
  await page.waitForTimeout(100);
  await tap(page, 'a');
  await expect(page.locator('[data-page]')).toHaveText('Redstone Blocks');
  await tap(page, 'b');
  await expect(page.getByTestId('inventory-screen')).toBeHidden();
  expect(errors).toEqual([]);
});
