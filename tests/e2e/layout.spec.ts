import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, standOnFlatGround, waitIdle } from './helpers';

/**
 * Stage 4: the HUD and every container screen at common desktop window sizes.
 * Nothing may leave the window, HUD pieces may not overlap each other, and a
 * screen's slots may not overlap. (Phones in landscape are covered by the
 * mobile project's own tests.)
 */

const SIZES = [
  { width: 800, height: 600 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

// Only the page over the world is measured here: the world behind it may be coarse, or drawing it at 2560x1440 without a graphics card takes all the time there is.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 4 })); });
});

type Box = { x: number; y: number; width: number; height: number };

async function boxes(page: Page, sel: string): Promise<Box[]> {
  return page.locator(sel).evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }));
}

function inside(b: Box, w: number, h: number): boolean {
  return b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;
}

function overlap(a: Box, b: Box): boolean {
  const e = 0.5; // sub-pixel touching is not overlap
  return a.x + e < b.x + b.width && b.x + e < a.x + a.width && a.y + e < b.y + b.height && b.y + e < a.y + a.height;
}

async function checkScreen(page: Page, name: string, size: { width: number; height: number }): Promise<void> {
  const panel = (await boxes(page, '.inventory-panel'))[0];
  expect(panel, name).toBeTruthy();
  expect(inside(panel, size.width, size.height), `${name} panel inside ${size.width}x${size.height}`).toBe(true);
  const slots = await boxes(page, '[data-testid=inventory-screen] .inv-slot');
  expect(slots.length, name).toBeGreaterThanOrEqual(36);
  for (const s of slots) expect(inside(s, size.width, size.height), `${name} slot inside`).toBe(true);
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
    expect(overlap(slots[i], slots[j]), `${name} slots ${i} and ${j} overlap at ${size.width}x${size.height}`).toBe(false);
  }
  // Slots are big enough to hit with a mouse.
  for (const s of slots) expect(s.width, name).toBeGreaterThanOrEqual(24);
}

test('HUD and container screens fit and do not overlap at 800x600 to 2560x1440', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage4-layout' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  const X = Math.floor(spot.x), H = spot.y, Z = Math.floor(spot.z);
  // Wear a full set so the armor bar shows; low air so the bubbles show too.
  await page.evaluate(([X, H, Z]) => {
    const app = window.__blockbound!;
    const g = app.game!;
    const p = g.server.players.get('local')!;
    p.inventory.armor = ['helmet', 'chestplate', 'leggings', 'boots'].map((k) => ({ item: `blockbound:iron_${k}`, count: 1 }));
    for (const it of ['furnace', 'iron_ingot', 'bread', 'oak_planks', 'cobblestone', 'diamond_sword', 'torch', 'bone_meal', 'bow']) p.inventory.add(`blockbound:${it}`, 5);
    p.sent.invDirty = true;
    g.world.setBlock(X, H, Z - 1, app.registry.blockId('blockbound:crafting_table'));
    g.world.setBlock(X, H + 1, Z - 1, app.registry.blockId('blockbound:furnace'));
    g.server.tick();
  }, [X, H, Z]);

  const aim = (x: number, y: number, z: number) => page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!;
    const p = g.physics;
    const dx = x - p.x, dy = y - (p.y + g.eyeAt()), dz = z - p.z;
    window.__blockbound!.input.takeLook();
    g.yaw = Math.atan2(-dx, -dz);
    g.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }, [x, y, z]);

  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    await ensurePointerLock(page);
    // HUD: hotbar, hearts, food and armor all on screen, none on top of another.
    await page.evaluate(() => { const p = window.__blockbound!.game!.server.players.get('local')!; p.stats.air = 150; });
    await page.waitForTimeout(200);
    const hud: Record<string, Box> = {};
    for (const id of ['hotbar', 'hearts', 'food', 'armor']) {
      const b = (await boxes(page, `[data-testid=${id}]`))[0];
      expect(b, `${id} visible at ${size.width}x${size.height}`).toBeTruthy();
      expect(inside(b, size.width, size.height), `${id} inside`).toBe(true);
      hud[id] = b;
    }
    const names = Object.keys(hud);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
      expect(overlap(hud[names[i]], hud[names[j]]), `${names[i]} overlaps ${names[j]} at ${size.width}x${size.height}`).toBe(false);
    }
    await page.screenshot({ path: test.info().outputPath(`hud-${size.width}x${size.height}.png`) });

    // Inventory.
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-testid=armor-slots]')).toBeVisible();
    await page.waitForTimeout(300);
    await checkScreen(page, 'inventory', size);
    const preview = (await boxes(page, '[data-testid=player-preview]'))[0];
    const armorCol = (await boxes(page, '[data-testid=armor-slots]'))[0];
    const craft = (await boxes(page, '[data-testid=crafting-2x2]'))[0];
    expect(overlap(preview, armorCol) || overlap(preview, craft), 'player preview overlaps a slot column').toBe(false);
    await page.screenshot({ path: test.info().outputPath(`inventory-${size.width}x${size.height}.png`) });
    await page.keyboard.press('KeyE');
    await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

    // Crafting table.
    await ensurePointerLock(page);
    await aim(X + 0.5, H + 0.3, Z);
    await page.waitForTimeout(150);
    await page.mouse.down({ button: 'right' }); // no mouse move: under pointer lock it would turn the camera
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('[data-testid=crafting-3x3]')).toBeVisible();
    await checkScreen(page, 'crafting table', size);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

    // Furnace.
    await ensurePointerLock(page);
    await aim(X + 0.5, H + 1.5, Z);
    await page.waitForTimeout(150);
    await page.mouse.down({ button: 'right' }); // no mouse move: under pointer lock it would turn the camera
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('[data-testid=furnace]')).toBeVisible();
    await checkScreen(page, 'furnace', size);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();

    // Pause menu: every button inside the window and apart.
    await page.evaluate(() => document.exitPointerLock());
    await expect(page.locator('[data-screen=pause]')).toBeVisible();
    const buttons = await boxes(page, '[data-screen=pause] button');
    expect(buttons.length).toBeGreaterThan(2);
    for (const b of buttons) expect(inside(b, size.width, size.height), 'pause button inside').toBe(true);
    for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) expect(overlap(buttons[i], buttons[j]), 'pause buttons overlap').toBe(false);
    await page.click('[data-screen=pause] [data-action=resume]');
    await expect(page.locator('[data-screen=pause]')).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('the table, anvil, grindstone, brewing stand, smithing table and loom fit at the same sizes, and the experience bar stays clear of its neighbours', async ({ page }) => {
  test.setTimeout(360_000); // six screens at every size, drawn without a graphics card
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'stage4-layout' });
  await waitIdle(page);
  await standOnFlatGround(page);
  const place = (block: string) => page.evaluate((block) => {
    const app = window.__blockbound!, g = app.game!, p = g.server.players.get('local')!, S = (item: string, count = 1) => ({ item: `blockbound:${item}`, count });
    const x = Math.floor(g.physics.x), y = Math.floor(g.physics.y + 0.01), z = Math.floor(g.physics.z) - 2;
    g.world.setBlock(x, y, z, app.registry.blockId('blockbound:oak_planks'));
    g.world.setBlock(x, y + 1, z, app.registry.blockId(`blockbound:${block}`));
    p.inventory.slots.fill(null);
    [S('diamond_sword'), S('lapis_lazuli', 9), S('water_potion'), S('nether_wart'), S('blaze_powder')].forEach((s, i) => { p.inventory.slots[i] = s; });
    p.inventory.armor = ['helmet', 'chestplate', 'leggings', 'boots'].map((k) => S(`iron_${k}`));
    p.stats.xp.level = 30;
    p.sent.invDirty = true;
    app.input.takeLook();
    g.yaw = 0; g.pitch = -10 * Math.PI / 180;
  }, block);
  const parts: Record<string, string> = { enchanting_table: '[data-offer]', anvil: '.anvil-name', grindstone: '[data-menu-slot="2"]', brewing_stand: '[data-testid=brew-ingredient]', smithing_table: '[data-menu-slot="3"]', loom: '[data-menu-slot="3"]' };
  for (const block of Object.keys(parts)) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await place(block);
    await ensurePointerLock(page);
    await page.waitForTimeout(300);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await expect(page.locator('[data-menu-slot="0"]')).toBeVisible();
    // Something in it, so that everything it can show is there.
    await page.locator('[data-hotbar] .inv-slot').nth(block === 'brewing_stand' ? 2 : 0).click({ modifiers: ['Shift'] });
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.waitForTimeout(250);
      await checkScreen(page, block, size);
      const own = await boxes(page, parts[block]), slots = await boxes(page, '[data-testid=inventory-screen] .inv-slot');
      expect(own.length, block).toBeGreaterThan(0);
      for (const b of own) {
        expect(inside(b, size.width, size.height), `${block} at ${size.width}x${size.height}`).toBe(true);
        if (!parts[block].includes('slot') && !parts[block].includes('brew')) for (const s of slots) expect(overlap(b, s), `${block}: a slot lies over its controls at ${size.width}x${size.height}`).toBe(false);
      }
      if (size.width === 800 || size.width === 1920) await page.screenshot({ path: test.info().outputPath(`${block}-${size.width}.png`) });
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  }
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const bar = (await boxes(page, '[data-testid=xp-bar]'))[0];
    expect(inside(bar, size.width, size.height)).toBe(true);
    for (const id of ['hotbar', 'hearts', 'food', 'armor']) expect(overlap(bar, (await boxes(page, `[data-testid=${id}]`))[0]), `experience bar over ${id} at ${size.width}x${size.height}`).toBe(false);
  }
  expect(errors).toEqual([]);
});
