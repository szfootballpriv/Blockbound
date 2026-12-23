import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { Touch } from './touch';

/** Living in the Nether, on a computer and on a phone: netherite made by hand, water that boils, a bed that blows up, and a respawn anchor that works. */
const NETHER = 'blockbound:the_nether';
type Stack = { item: string; count: number; damage?: number; ench?: Record<string, number> };
const S = (item: string, count = 1, more: Partial<Stack> = {}): Stack => ({ item: `blockbound:${item}`, count, ...more });

const pack = (page: Page, slots: (Stack | null)[]) => page.evaluate((slots) => {
  const g = window.__blockbound!.game!, p = me(); function me() { return [...g.dimensions!.players()].find((q) => q.id === g.playerId)!; }
  p.inventory.slots.fill(null);
  slots.forEach((s, i) => { p.inventory.slots[i] = s as never; });
  p.sent.invDirty = true;
}, slots);
const state = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, p = [...g.dimensions!.players()].find((q) => q.id === g.playerId)!;
  return { dim: g.world.dimension.id, health: p.stats.health, dead: p.stats.dead, spawn: p.spawnPoint, slots: p.inventory.slots as (Stack | null)[], x: g.physics.x, y: g.physics.y, z: g.physics.z };
});
const blockAt = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => { const b = window.__blockbound!; return b.registry.blockName(b.game!.world.getBlock(x, y, z)).slice(11); }, [x, y, z]);
const put = (page: Page, x: number, y: number, z: number, name: string) => page.evaluate(([x, y, z, name]) => {
  const b = window.__blockbound!, g = b.game!;
  g.dimensions!.get(g.world.dimension.id)!.server.world.setBlock(x as number, y as number, z as number, b.registry.blockId(`blockbound:${name}`));
}, [x, y, z, name] as const);
/** Stand here and look there. */
const face = async (page: Page, from: [number, number, number], x: number, y: number, z: number) => {
  await page.evaluate(([from, x, y, z]) => {
    const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, [fx, fy, fz] = from as number[];
    s.teleport(s.players.get(g.playerId)!, fx, fy, fz);
    window.__blockbound!.input.takeLook();
    const dx = (x as number) - fx, dy = (y as number) - fy - 1.62, dz = (z as number) - fz;
    g.yaw = Math.atan2(-dx, -dz); g.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }, [from, x, y, z] as const);
  await page.waitForTimeout(400);
};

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

  // To the Nether, onto a platform of its own.
  await page.evaluate((id) => {
    const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!, there = g.dimensions!.get(id)!.server;
    g.server.mobs.spawning = there.mobs.spawning = false;
    g.dimensions!.travel(p, { to: id, x: 8, y: 100, z: 8, reach: 1, arrive: (s) => {
      const w = s.world, name = window.__blockbound!.registry.blockId;
      for (let x = 0; x < 17; x++) for (let z = 0; z < 17; z++) for (let y = 99; y < 106; y++) w.setBlock(x, y, z, y === 99 ? name('blockbound:obsidian') : 0);
      return { x: 8.5, y: 100, z: 8.5 };
    } });
  }, NETHER);
  await page.waitForFunction((id) => { const g = window.__blockbound!.game!; return g.world.dimension.id === id && !g.travelling; }, NETHER, { timeout: 90_000 });
  await page.waitForTimeout(1500);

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
