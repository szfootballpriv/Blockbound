import { expect, test, type Page } from '@playwright/test';
import { collectErrors, waitIdle } from './helpers';
import { createTouchWorld } from './touch';

/** Redstone, carts, commands and command blocks on a phone (Pixel 7 landscape), with fingers. */
const name = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)).slice(11); }, [x, y, z] as const);

test('touch: a lever, a cart, the chat with a command, the screen of a command block, and the creative pages', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
  const errors = collectErrors(page), touch = await createTouchWorld(page, 'creative', 'touch-redstone'), view = page.viewportSize()!;
  const inside = async (sel: string) => {
    let n = 0;
    for (const e of await page.locator(sel).all()) {
      if (!(await e.isVisible())) continue;
      n++;
      const r = (await e.boundingBox())!;
      expect(r.x, sel).toBeGreaterThanOrEqual(-0.5); expect(r.y, sel).toBeGreaterThanOrEqual(-0.5);
      expect(r.x + r.width, sel).toBeLessThanOrEqual(view.width + 0.5); expect(r.y + r.height, sel).toBeLessThanOrEqual(view.height + 0.5);
    }
    expect(n, sel).toBeGreaterThan(0);
  };
  const { x, y, z } = await page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, p = s.players.get('local')!, id = (n: string) => b.registry.blockId(`blockbound:${n}`)!;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.sim.time.day = 5000;
    const x = Math.floor(g.physics.x), z = Math.floor(g.physics.z), y = 150;
    for (let i = -12; i <= 12; i++) for (let k = -10; k <= 10; k++) s.world.setBlock(x + i, y - 1, z + k, id('stone'));
    s.world.setBlock(x, y, z - 2, id('lever')); s.world.setBlock(x, y, z - 3, id('redstone_lamp'));
    s.teleport(p, x + 0.5, y, z + 0.5); g.physics.flying = false;
    return { x, y, z };
  });
  await waitIdle(page);
  /** Look right at it and tap the middle of the screen. */
  const tapAt = async (sx: number, sz: number, tx: number, ty: number, tz: number) => {
    await page.evaluate(([x, y, z, tx, ty, tz]) => {
      const b = window.__blockbound!, g = b.game!, dx = tx - x, dz = tz - z;
      g.server.teleport(g.server.players.get('local')!, x, y, z);
      b.input.takeLook(); g.yaw = Math.atan2(-dx, -dz); g.pitch = Math.atan2(ty - y - 1.62, Math.hypot(dx, dz));
    }, [sx, y, sz, tx, ty, tz] as const);
    await page.waitForTimeout(300);
    await touch.tap(1, view.width / 2, view.height / 2);
  };
  await tapAt(x + 0.5, z + 0.5, x + 0.5, y + 0.25, z - 1.5);
  await expect.poll(() => name(page, x, y, z - 3)).toBe('redstone_lamp_lit');
  // A ride.
  await page.evaluate(([x, y, z]) => { const b = window.__blockbound!, s = b.game!.server; for (let i = -8; i <= 8; i++) s.world.setBlock(x + i, y, z + 6, b.registry.blockId('blockbound:rail_east_west')!); s.addCart('minecart', x - 5.5, y + 0.0625, z + 6.5); }, [x, y, z] as const);
  await tapAt(x - 5.5, z + 8.5, x - 5.5, y + 0.4, z + 6.5);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount !== null)).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: test.info().outputPath('cart.png') });
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!; const m = [...s.mobs.mobs.values()].find((m) => m.type === 'minecart')!; s.mobs.wreck(m); void p; });
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.mount === null)).toBe(true);
  // The chat: its button, the list of commands to tap, and sending.
  await page.tap('[data-btn=chat]');
  await expect(page.locator('.chat.open input')).toBeVisible();
  await page.locator('.chat.open input').pressSequentially(`/setblock ${x} ${y} ${z - 5} command_bl`);
  await expect(page.locator('.chat-menu')).toContainText('command_block');
  await inside('.chat.open input'); await inside('.chat-menu');
  await page.screenshot({ path: test.info().outputPath('chat.png') });
  await page.locator('.chat-menu [data-i]').filter({ hasText: /^\s*(blockbound:|minecraft:)?command_block\s*$/ }).tap(); // (the chain one is first)
  await page.locator('.chat.open input').pressSequentially('[facing=up]');
  await page.tap('.chat [data-send]');
  await expect.poll(() => name(page, x, y, z - 5)).toMatch(/^command_block/);
  if (await page.locator('.chat.open').count()) await page.locator('.chat.open input').press('Escape');
  await tapAt(x + 2.5, z - 4.5, x + 0.9, y + 0.5, z - 4.5);
  await expect(page.locator('[data-screen=command]')).toBeVisible();
  await inside('[data-screen=command] input'); await inside('[data-screen=command] button');
  await page.locator('#cmd-text').tap();
  await page.locator('#cmd-text').pressSequentially('time set mid');
  await expect(page.getByTestId('cmd-menu')).toContainText('midnight');
  await page.screenshot({ path: test.info().outputPath('command-block.png') });
  await page.locator('[data-testid=cmd-menu] [data-i]').first().tap();
  await expect(page.locator('#cmd-text')).toHaveValue('time set midnight');
  await page.tap('[data-set=auto]');
  await expect(page.locator('[data-set=auto]')).toHaveText('Always Active');
  await page.tap('[data-testid=cmd-done]');
  await expect(page.locator('[data-screen=command]')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.server.sim.time.day)).toBeGreaterThanOrEqual(18000);
  // The creative pages.
  await page.tap('[data-btn=inventory]');
  await page.tap('[data-creative=redstone]');
  await expect(page.locator('[data-page]')).toHaveText('Redstone Blocks');
  await inside('.creative-tabs button');
  await page.screenshot({ path: test.info().outputPath('creative.png') });
  expect(errors).toEqual([]);
});
