import { expect, test } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { NETHER, S, blockAt, face, pack, put, state, toPlatform } from './hands';
import { Touch } from './touch';

/** Living in the Nether, on a computer and on a phone: netherite made by hand, water that boils, a bed that blows up, and a respawn anchor that works. */
test('netherite, boiling water, a bed and a respawn anchor', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const press = async (sel: string) => { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); };
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null;
  let locked = false;
  const use = async () => {
    if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); }
    else { if (!locked) { await page.evaluate(() => document.querySelector('canvas')!.requestPointerLock?.()); await page.waitForTimeout(300); locked = true; } await page.mouse.click(640, 360, { button: 'right' }); }
    await page.waitForTimeout(350);
  };
  const pick = async (i: number) => { await page.evaluate((i) => { window.__blockbound!.game!.selectSlot?.(i); }, i); if (!mobile) await page.keyboard.press(`Digit${i + 1}`); else await page.locator('.hotbar .slot').nth(i).tap(); await page.waitForTimeout(200); };
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await createWorld(page, { name: 'Depths', seed: 'depths' });
  await waitIdle(page);

  await toPlatform(page);

  // A smithing table: the pieces in with shift-clicks or taps, and an enchanted netherite sword out.
  await pack(page, [null, S('netherite_upgrade_smithing_template'), S('diamond_sword', 1, { damage: 50, ench: { sharpness: 5 } }), S('netherite_ingot', 2)]);
  await put(page, 8, 101, 6, 'smithing_table');
  await face(page, [8.5, 100, 8.5], 8.5, 101.5, 7);
  await use();
  await expect(page.locator('[data-testid=smithing]')).toBeVisible();
  for (const [i, name] of ['template', 'base', 'material'].entries()) {
    const from = page.locator('[data-hotbar] .inv-slot').nth(i + 1), to = page.locator(`[data-testid=smith-${name}]`);
    if (mobile) { await from.tap(); await to.tap(); } else await from.click({ modifiers: ['Shift'] });
  }
  await expect(page.locator('[data-testid=smith-output] img').first()).toBeVisible();
  await shot('smithing');
  if (mobile) { await page.locator('[data-testid=smith-output]').tap(); await page.locator('[data-main] .inv-slot').nth(4).tap(); } else await page.locator('[data-testid=smith-output]').click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await state(page)).slots.find((s) => s?.item === 'blockbound:netherite_sword')).toMatchObject({ damage: 50, ench: { sharpness: 5 } });
  await press('[data-close]');
  await expect(page.locator('[data-testid=smithing]')).toBeHidden();
  expect((await state(page)).slots.reduce((n, s) => n + (s?.item === 'blockbound:netherite_ingot' ? s.count : 0), 0)).toBe(1);
  await put(page, 8, 101, 6, 'air');
  locked = false;

  // Water goes up in steam.
  await pack(page, [S('water_bucket'), S('glowstone', 4), null, S('white_bed')]);
  await pick(0);
  await face(page, [8.5, 100, 8.5], 8.5, 100, 5.5);
  await use();
  await expect.poll(async () => (await state(page)).slots[0]?.item).toBe('blockbound:bucket');
  expect(await blockAt(page, 8, 100, 5)).toBe('air');

  // An anchor: charged by hand twice, then used.
  await put(page, 8, 100, 6, 'respawn_anchor');
  await face(page, [8.5, 100, 8.5], 8.5, 100.5, 7);
  await pick(1);
  await use(); await expect.poll(() => blockAt(page, 8, 100, 6)).toBe('respawn_anchor_1');
  await use(); await expect.poll(() => blockAt(page, 8, 100, 6)).toBe('respawn_anchor_2');
  expect((await state(page)).slots[1]!.count).toBe(2);
  await pick(2); await use();
  await expect.poll(async () => (await state(page)).spawn).toEqual({ x: 8, y: 100, z: 6, dimension: NETHER });
  await shot('anchor');

  // A bed used here blows up, and kills. The anchor brings the player back, one charge poorer.
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, id = window.__blockbound!.registry.blockId; s.world.setBlock(14, 100, 14, id('blockbound:netherrack')); s.world.setBlock(14, 100, 12, id('blockbound:netherrack')); });
  await face(page, [12.5, 100, 14.5], 12.5, 100, 12.5);
  await pick(3); await use();
  await expect.poll(() => page.evaluate(() => { const g = window.__blockbound!.game!, r = window.__blockbound!.registry; for (let x = 10; x < 15; x++) for (let z = 9; z < 15; z++) if (r.blockName(g.world.getBlock(x, 100, z)).includes('bed')) return true; return false; })).toBe(true);
  await use();
  await expect.poll(async () => (await state(page)).dead).toBe(true);
  await expect(page.locator('body')).toContainText('was killed by [Intentional Game Design]');
  await shot('bed');
  await expect(page.locator('[data-testid=respawn]')).toBeEnabled();
  await press('[data-testid=respawn]');
  await expect.poll(async () => (await state(page)).dead).toBe(false);
  await page.waitForTimeout(800);
  const back = await state(page);
  expect(back.dim).toBe(NETHER);
  expect(Math.hypot(back.x - 8.5, back.z - 6.5)).toBeLessThan(1.8);
  expect(back.health).toBe(20);
  await expect.poll(() => blockAt(page, 8, 100, 6)).toBe('respawn_anchor_1');
  await shot('back');
  expect(errors).toEqual([]);
});
