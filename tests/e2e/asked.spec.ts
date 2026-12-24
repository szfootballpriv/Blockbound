import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, ensurePointerLock, look, waitIdle, waitPlaying } from './helpers';
import { S, pack, state } from './hands';
import { Touch } from './touch';

/** A superflat world made in the menu, and in it: coordinates, the crafting arrow, shift-click on what was made, sneaking held or switched on. */
const phone = () => test.info().project.name === 'mobile';
const press = (page: Page, sel: string) => (phone() ? page.tap(sel) : page.click(sel));
const size = (page: Page, sel: string) => page.evaluate((sel) => { const e = document.querySelector<HTMLElement>(sel)!, r = e.getBoundingClientRect(), slot = document.querySelector('.inv-slot')!.getBoundingClientRect().width / 18; return [Math.round(r.width / slot), Math.round(r.height / slot)]; }, sel);
const sneaking = (page: Page) => page.evaluate(() => { const b = window.__blockbound!; return { asked: b.input.sneak, server: b.game!.server.players.get(b.game!.playerId)!.sneaking }; });

test('superflat, coordinates, crafting arrow, sneak toggle', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  await page.goto('/'); await page.waitForSelector('[data-screen=main]');
  await press(page, '[data-action=singleplayer]'); await press(page, '[data-action=create]');
  const type = page.locator('[data-action=worldType]');
  await expect(type).toHaveText('World Type: Default');
  await press(page, '[data-action=worldType]'); await expect(type).toHaveText('World Type: Superflat');
  await shot('create');
  await press(page, '[data-screen=create] [data-action=create]');
  await waitPlaying(page); await waitIdle(page);
  const first = await state(page);
  expect(first.y).toBeCloseTo(-60, 1); // (on the bottom of the world, as in Java);
  expect(await page.evaluate(() => { const b = window.__blockbound!, w = b.game!.world; return [-64, -63, -62, -61, -60].map((y) => b.registry.blockName(w.getBlock(20, y, -20)).slice(11)); })).toEqual(['bedrock', 'dirt', 'dirt', 'grass_block', 'air']);

  // Where one is, and where one has gone.
  const coords = page.locator('[data-testid=coords]');
  await expect(coords).toHaveText(`X: ${Math.floor(first.x)}  Y: -60  Z: ${Math.floor(first.z)}`);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.server.mobs.spawning = false; for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m); g.server.teleport(g.server.players.get(g.playerId)!, -12.5, -60, 30.5); }); // (a slime's shove makes the view sway, too)
  await expect(coords).toHaveText('X: -13  Y: -60  Z: 30');
  await shot('flat');
  // It does not lie over anything else on the screen.
  expect(await page.evaluate(() => {
    const r = document.querySelector('.coords')!.getBoundingClientRect();
    return [...document.querySelectorAll('.touch-controls [data-btn], .dpad, .hotbar, .effects-hud > *')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; }).map((e) => e.className);
  })).toEqual([]);

  // The arrow beside the grid, and what is made goes to the front.
  await pack(page, [S('stone'), null, S('oak_log', 3)]);
  const bag = () => state(page).then((s) => s.slots.map((x, i) => (x?.item === 'blockbound:oak_planks' ? [i, x.count] : null)).filter(Boolean));
  if (phone()) await press(page, '[data-btn=inventory]'); else { await ensurePointerLock(page); await page.keyboard.press('KeyE'); }
  await page.waitForSelector('[data-testid=inventory-screen]');
  expect(await size(page, '.craft-area.small .arrow')).toEqual([16, 13]);
  expect(await size(page, '.craft-area.small .inv-slot.result')).toEqual([18, 18]);
  await shot('bag');
  if (!phone()) {
    await page.click('[data-testid=inventory-screen] .inv-slot[data-slot="2"]'); await page.click('[data-testid=inventory-screen] [data-menu-slot="1"]');
    await page.click('[data-testid=craft-result]', { modifiers: ['Shift'] });
    await expect.poll(bag).toEqual([[1, 12]]);
    await page.keyboard.press('KeyE');
  } else await page.evaluate(() => window.__blockbound!.game!.setState('playing'));

  // Sneaking: held, then switched on.
  if (phone()) {
    await page.reload(); await page.waitForSelector('[data-screen=main]'); await press(page, '[data-action=singleplayer]');
    await expect(page.locator('.world-list')).toContainText('Superflat');
    await page.locator('.world-list .world-entry').first().tap(); await press(page, '[data-action=play]'); await waitPlaying(page); await waitIdle(page);
    const t = new Touch(await page.context().newCDPSession(page));
    const box = (await page.locator('.dpad').boundingBox())!, mid = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await t.tap(1, ...mid); await expect.poll(() => sneaking(page)).toEqual({ asked: true, server: true });
    await t.tap(1, ...mid); await expect.poll(() => sneaking(page)).toEqual({ asked: false, server: false });
    await press(page, '[data-btn=pause]'); await press(page, '[data-screen=pause] [data-action=options]');
    const s = page.locator('[data-setting=toggleSneak]'); await expect(s).toHaveText('Sneak: Toggle'); await s.tap(); await expect(s).toHaveText('Sneak: Hold');
    await press(page, '[data-screen=options] [data-action=done]'); await press(page, '[data-action=resume]');
    await t.down(1, ...mid); await expect.poll(() => sneaking(page)).toEqual({ asked: true, server: true });
    await t.up(1); await expect.poll(() => sneaking(page)).toEqual({ asked: false, server: false });
  } else {
    await ensurePointerLock(page);
    await page.keyboard.down('ShiftLeft'); await expect.poll(() => sneaking(page)).toEqual({ asked: true, server: true });
    await page.keyboard.up('ShiftLeft'); await expect.poll(() => sneaking(page)).toEqual({ asked: false, server: false });
    await page.keyboard.press('Escape'); await press(page, '[data-screen=pause] [data-action=options]');
    for (const [k, name] of [['toggleSneak', 'Sneak'], ['toggleSprint', 'Sprint']]) { const s = page.locator(`[data-setting=${k}]`); await expect(s).toHaveText(`${name}: Hold`); await s.click(); await expect(s).toHaveText(`${name}: Toggle`); }
    await shot('options');
    await press(page, '[data-screen=options] [data-action=done]'); await press(page, '[data-action=resume]'); await ensurePointerLock(page);
    await page.keyboard.press('ShiftLeft'); await expect.poll(() => sneaking(page)).toEqual({ asked: true, server: true });
    // It outlasts the bag being looked into.
    await page.keyboard.press('KeyE'); await page.waitForSelector('[data-testid=inventory-screen]'); await page.keyboard.press('KeyE'); await ensurePointerLock(page);
    await expect.poll(() => sneaking(page)).toEqual({ asked: true, server: true });
    await page.keyboard.press('ShiftLeft'); await expect.poll(() => sneaking(page)).toEqual({ asked: false, server: false });
    await page.keyboard.press('ControlLeft'); expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(true);
    await page.keyboard.press('ControlLeft'); expect(await page.evaluate(() => window.__blockbound!.input.sprint)).toBe(false);
    // Off, the coordinates go.
    await page.keyboard.press('Escape'); await press(page, '[data-screen=pause] [data-action=options]'); await page.click('[data-setting=showCoords]');
    await press(page, '[data-screen=options] [data-action=done]'); await press(page, '[data-action=resume]'); await expect(coords).toBeHidden();
  }
  // The view leans over when one is hurt, or not at all.
  const lean = () => page.evaluate(async () => {
    const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!; p.stats.health = 20; p.stats.invulnerable = 0;
    g.server.damage(p, 1, 'cactus'); let most = 0;
    for (const t = performance.now(); performance.now() - t < 900;) { await new Promise((r) => requestAnimationFrame(r)); most = Math.max(most, Math.abs(g.renderer.camera.matrix.elements[1])); }
    return most;
  });
  expect(await lean()).toBeGreaterThan(0.05);
  if (phone()) { await press(page, '[data-btn=pause]'); await press(page, '[data-screen=pause] [data-action=options]'); } else { await page.keyboard.press('Escape'); await press(page, '[data-screen=pause] [data-action=options]'); }
  await page.locator('[data-setting=damageTilt] input').fill('0'); await expect(page.locator('[data-setting=damageTilt] .label')).toHaveText('Damage Tilt: OFF');
  await press(page, '[data-screen=options] [data-action=done]'); await press(page, '[data-action=resume]'); await page.waitForTimeout(1000);
  expect(await lean()).toBeLessThan(0.001);
  expect(errors).toEqual([]);
});

/** Cobwebs, set by hand: one click or tap, one web, however long the finger rests on it. */
test('one click or tap sets one cobweb; F3 tells what is slow; dynamic resolution can be switched off', async ({ page }) => {
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), press = (s: string) => (mobile ? page.tap(s) : page.click(s));
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await createWorld(page, { seed: 'webs', mode: 'creative' }); await waitIdle(page);
  const at = await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, q = s.players.get(g.playerId)!, x = Math.floor(q.x), z = Math.floor(q.z), stone = window.__blockbound!.registry.blockId('blockbound:stone');
    s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) s.world.setBlock(x + a, 150, z + b, stone);
    s.teleport(q, x + 0.5, 151, z + 0.5); g.send({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:cobweb', count: 64 } });
    return [x, 151, z];
  });
  const count = () => page.evaluate(([x, y, z]) => { const w = window.__blockbound!.game!.server.world, web = window.__blockbound!.registry.blockId('blockbound:cobweb'); let n = 0; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (let h = 0; h < 6; h++) if (w.getBlock(x + a, y + h, z + b) === web) n++; return n; }, at);
  await waitIdle(page);
  if (!mobile) { await ensurePointerLock(page); await page.evaluate(() => window.addEventListener('mousemove', (e) => e.stopImmediatePropagation(), true)); }
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null, { width, height } = page.viewportSize()!;
  for (const [i, ms] of (mobile ? [40, 120] : [40, 120, 200, 240]).entries()) {
    await look(page, i * 80, -45);
    if (touch) await touch.tap(1, width * 0.6, height * 0.5, ms); else { await page.mouse.down({ button: 'right' }); await page.waitForTimeout(ms); await page.mouse.up({ button: 'right' }); }
    await page.waitForTimeout(500);
    expect(await count(), `${ms} ms`).toBe(i + 1);
  }
  if (!mobile) {
    await page.keyboard.press('F3');
    await expect(page.locator('.debug')).toContainText(/Frame: every [\d.]+ ms, the game's own work [\d.]+ ms {1,2}Picture \d+x\d+/);
    await expect(page.locator('.debug')).toContainText('Graphics card: none in use');
    await page.keyboard.press('F3');
  }
  // Switched off, the picture has all its pixels, whatever the pace.
  await page.evaluate(() => window.__blockbound!.pause?.()); if (!mobile && !(await page.locator('[data-action=options]').isVisible())) await page.keyboard.press('Escape');
  await press('[data-action=options]'); await expect(page.locator('[data-setting=dynamicResolution]')).toHaveText('Dynamic Resolution: ON');
  await press('[data-setting=dynamicResolution]'); await expect(page.locator('[data-setting=dynamicResolution]')).toHaveText('Dynamic Resolution: OFF');
  expect(await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('#game-canvas')!; return Math.abs(c.width - innerWidth * Math.min(devicePixelRatio, 2)); })).toBeLessThan(2);
  expect(errors).toEqual([]);
});
