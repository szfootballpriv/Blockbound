import { expect, test, type Page } from '@playwright/test';
import { untilGone, blockAt, collectErrors, createWorld, ensurePointerLock, fillHotbar, look, standOnFlatGround, state, waitIdle, waitPlaying } from './helpers';

async function canvasVariety(page: Page): Promise<number> {
  // Count distinct colours in a downscaled screenshot of the 3D view.
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 600 } });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 64; c.height = 30;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, 64, 30);
    const d = ctx.getImageData(0, 0, 64, 30).data;
    const set = new Set<number>();
    for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3));
    return set.size;
  }, buf.toString('base64'));
}

test('main menu, world creation, loading screen and HUD', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('.logo')).toHaveText('BLOCKBOUND');
  await expect(page.locator('[data-action=singleplayer]')).toBeVisible();
  await page.click('[data-action=singleplayer]');
  await expect(page.locator('.world-empty')).toContainText('No worlds yet');
  await page.click('[data-action=create]');
  await page.fill('#world-name', 'Menu Test');
  await page.fill('#world-seed', '424242');
  await page.click('[data-screen=create] [data-action=create]');
  await expect(page.locator('[data-screen=loading]')).toBeVisible();
  await waitPlaying(page);
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('[data-testid=hotbar] .slot')).toHaveCount(9);
  await waitIdle(page);
  expect(await canvasVariety(page)).toBeGreaterThan(40); // a real rendered scene, not a flat colour
  const meta = await page.evaluate(() => window.__blockbound!.game!.meta);
  expect(meta.seed).toBe(424242);
  expect(meta.name).toBe('Menu Test');
  expect(errors).toEqual([]);
});

test('same seed generates the same terrain in the browser; other seeds differ', async ({ page }) => {
  // Three worlds are created and fully loaded one after another: 2.7-3 minutes on software rendering.
  test.setTimeout(300_000);
  // Hash freshly generated chunks from the page's own chunk workers. (The live
  // world keeps changing after load, like vanilla: grass spreads, snow falls,
  // springs flow, so it is not a fixed function of the seed.)
  const fingerprint = () => page.evaluate(async () => {
    const g = window.__blockbound!.game! as unknown as { pool: { generate(dimension: string, cx: number, cz: number, p: () => number, c: () => boolean): Promise<{ sections: (Uint16Array | null)[]; biomes: Uint8Array } | null> } };
    let h = 0x811c9dc5;
    for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) {
      const c = (await g.pool.generate('blockbound:overworld', cx, cz, () => 0, () => false))!;
      for (const s of c.sections) {
        if (!s) { h = Math.imul(h ^ 0xffff, 16777619); continue; }
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s[i], 16777619);
      }
      for (let i = 0; i < c.biomes.length; i++) h = Math.imul(h ^ c.biomes[i], 16777619);
    }
    return h >>> 0;
  });
  await createWorld(page, { name: 'Seed A', seed: 'consistency' });
  await waitIdle(page);
  const a = await fingerprint();
  await page.evaluate(() => window.__blockbound!.quitToTitle());
  await createWorld(page, { name: 'Seed A again', seed: 'consistency' });
  await waitIdle(page);
  expect(await fingerprint()).toBe(a);
  await page.evaluate(() => window.__blockbound!.quitToTitle());
  await createWorld(page, { name: 'Seed B', seed: 'different' });
  await waitIdle(page);
  expect(await fingerprint()).not.toBe(a);
});

test('walking, sprinting, jumping, gravity and collision with real keyboard input', async ({ page }) => {
  await createWorld(page, { seed: 'movement' });
  await waitIdle(page);
  const start = await standOnFlatGround(page);
  await ensurePointerLock(page);
  await look(page, 0, 0); // face -Z, where the ground is flat
  await page.waitForTimeout(300);
  let s = await state(page);
  expect(s.onGround).toBe(true);
  expect(s.y).toBe(start.y);

  // Walk forward 0.5 s (the flat run is 4 blocks long).
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  s = await state(page);
  const walked = start.z - s.z;
  expect(walked).toBeGreaterThan(1.2);
  expect(walked).toBeLessThan(3.6);
  expect(Math.abs(s.x - start.x)).toBeLessThan(0.05);

  // Jump: rises ~1.25 and lands back on the ground.
  const y0 = s.y;
  let maxY = y0;
  await page.keyboard.down('Space');
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(40); maxY = Math.max(maxY, (await state(page)).y); }
  await page.keyboard.up('Space');
  await page.waitForTimeout(800);
  s = await state(page);
  expect(maxY - y0).toBeGreaterThan(0.9);
  expect(maxY - y0).toBeLessThan(1.3);
  expect(s.y).toBe(y0);
  expect(s.onGround).toBe(true);

  // Sprinting is faster than walking (measured on a stone runway we build).
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const id = window.__blockbound!.registry.blockId('blockbound:stone');
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z), y = 200;
    for (let z = pz - 40; z <= pz + 2; z++) for (let x = px - 1; x <= px + 1; x++) {
      g.world.setBlock(x, y, z, id);
      for (let yy = y + 1; yy < y + 4; yy++) g.world.setBlock(x, yy, z, 0);
    }
    Object.assign(g.physics, { x: px + 0.5, y: y + 1, z: pz + 0.5, vx: 0, vy: 0, vz: 0 });
  });
  await page.waitForTimeout(400);
  const measure = async (sprint: boolean) => {
    const a = await state(page);
    if (sprint) await page.keyboard.down('ControlLeft');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1000);
    await page.keyboard.up('KeyW');
    if (sprint) await page.keyboard.up('ControlLeft');
    await page.waitForTimeout(400);
    return a.z - (await state(page)).z;
  };
  const walk = await measure(false);
  const sprint = await measure(true);
  expect(sprint / walk).toBeGreaterThan(1.15);

  // Collision: a wall stops the player.
  const wallZ = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const id = window.__blockbound!.registry.blockId('blockbound:stone');
    const px = Math.floor(g.physics.x), pz = Math.floor(g.physics.z) - 3;
    for (let y = 201; y < 204; y++) for (let x = px - 1; x <= px + 1; x++) g.world.setBlock(x, y, pz, id);
    return pz;
  });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  s = await state(page);
  expect(s.z).toBeCloseTo(wallZ + 1 + 0.3, 3);
  expect(s.y).toBe(201);
});

test('mouse look changes the view and respects sensitivity', async ({ page }) => {
  await createWorld(page, { seed: 'look' });
  await ensurePointerLock(page);
  await look(page, 0, 0);
  const before = await state(page);
  await page.mouse.move(740, 410, { steps: 5 });
  await page.waitForTimeout(200);
  const after = await state(page);
  expect(after.yaw).toBeLessThan(before.yaw); // moving right turns right (yaw decreases)
  expect(after.pitch).toBeLessThan(before.pitch); // moving down looks down
  // Default sensitivity: 0.15 degrees per pixel (vanilla curve).
  expect(((before.yaw - after.yaw) * 180) / Math.PI).toBeCloseTo(15, 0);
});

test('creative: break with left click, place with right click, no placing inside the player', async ({ page }) => {
  await createWorld(page, { seed: 'build', mode: 'creative' });
  await waitIdle(page);
  await fillHotbar(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);

  // Look straight down: target is the block under our feet.
  await look(page, 0, -89.9);
  let s = await state(page);
  expect(s.target).toMatchObject({ x: Math.floor(spot.x), y: spot.y - 1, z: Math.floor(spot.z), ny: 1 });

  // Right click on it would put a block inside the player: refused.
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(150);
  expect(await blockAt(page, Math.floor(spot.x), spot.y, Math.floor(spot.z))).toBe('blockbound:air');

  // Aim at the ground two blocks ahead and place the selected block (grass) on top of it.
  await look(page, 0, -35);
  s = await state(page);
  const t = s.target!;
  expect(t).not.toBeNull();
  await page.keyboard.press('Digit3'); // stone
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(150);
  const placed = [t.x + t.nx, t.y + t.ny, t.z + t.nz] as const;
  expect(await blockAt(page, ...placed)).toBe('blockbound:stone');

  // Break it again with a left click (instant in creative).
  await look(page, 0, -35);
  s = await state(page);
  expect([s.target!.x, s.target!.y, s.target!.z]).toEqual([...placed]);
  await page.mouse.click(640, 360, { button: 'left' });
  await page.waitForTimeout(150);
  expect(await blockAt(page, ...placed)).toBe('blockbound:air');

  // Breaking the block underneath makes the player fall (gravity).
  await look(page, 0, -89.9);
  await page.waitForTimeout(400); // creative break cooldown
  await page.mouse.click(640, 360, { button: 'left' });
  await page.waitForTimeout(800);
  s = await state(page);
  expect(s.y).toBeLessThan(spot.y);
  expect(s.onGround).toBe(true);

  // Middle click picks the targeted block into the hotbar.
  await page.mouse.click(640, 360, { button: 'middle' });
  await page.waitForTimeout(150);
  s = await state(page);
  expect(s.slots[s.selected]).not.toBeNull();
});

test('survival: hold to break with progress, block goes to inventory, placing consumes it', async ({ page }) => {
  await createWorld(page, { seed: 'survive' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  await look(page, 0, -35);
  let s = await state(page);
  const t = s.target!;
  const name = t.block;
  expect(['blockbound:grass_block', 'blockbound:dirt', 'blockbound:sand', 'blockbound:snow_block', 'blockbound:gravel']).toContain(name);

  // A quick click is not enough in survival.
  await page.mouse.click(640, 360);
  await page.waitForTimeout(200);
  expect(await blockAt(page, t.x, t.y, t.z)).toBe(name);

  // Holding shows crack progress and eventually breaks it (grass: 0.9 s).
  await page.mouse.down();
  await page.waitForTimeout(450);
  const midway = await page.evaluate(() => window.__blockbound!.game!.interaction.breaking?.progress ?? 0);
  expect(midway).toBeGreaterThan(0.2);
  expect(midway).toBeLessThan(1);
  // Let go at once: held on, the next block would break too.
  await untilGone(page, t.x, t.y, t.z);
  await page.mouse.up();
  expect(await blockAt(page, t.x, t.y, t.z)).toBe('blockbound:air');
  // The block pops out as a dropped item; walk over it to pick it up.
  // (Count only drops near this block: water elsewhere may be washing flowers away.)
  await expect.poll(() => page.evaluate((b) => [...window.__blockbound!.game!.server.entities.items.values()]
    .filter((e) => Math.hypot(e.x - b.x - 0.5, e.z - b.z - 0.5) < 2).length, t)).toBe(1);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await state(page)).slots.reduce((n, x) => n + (x?.count ?? 0), 0), { timeout: 4000 }).toBe(1);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  s = await state(page);
  await expect(page.locator('[data-testid=hotbar] .slot').first().locator('img')).toHaveCount(1);

  // Place it back: consumes the item.
  await look(page, 0, -35);
  const t2 = (await state(page)).target!;
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(200);
  expect(await blockAt(page, t2.x + t2.nx, t2.y + t2.ny, t2.z + t2.nz)).not.toBe('blockbound:air');
  s = await state(page);
  expect(s.slots.every((x) => x === null)).toBe(true);
  void spot;
});

test('hotbar selection with number keys and mouse wheel; inventory screen', async ({ page }) => {
  await createWorld(page, { seed: 'hotbar', mode: 'creative' });
  // A new world's hotbar is empty, as in vanilla.
  expect((await state(page)).slots.every((x) => x === null)).toBe(true);
  await fillHotbar(page);
  await ensurePointerLock(page);
  await page.keyboard.press('Digit5');
  await page.waitForTimeout(100);
  expect((await state(page)).selected).toBe(4);
  await expect(page.locator('[data-testid=hotbar] .slot').nth(4)).toHaveClass(/selected/);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(100);
  expect((await state(page)).selected).toBe(5);
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(100);
  expect((await state(page)).selected).toBe(3);
  await expect(page.locator('.item-name')).toHaveText('Cobblestone');

  // Inventory (creative palette): put bricks into hotbar slot 1.
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeVisible();
  expect((await state(page)).state).toBe('inventory');
  await page.locator('[data-palette] [data-item="blockbound:white_wool"]').click();
  await page.locator('[data-hotbar] [data-slot="0"]').click();
  await page.waitForTimeout(100);
  let s = await state(page);
  expect(s.slots[0]).toEqual({ item: 'blockbound:white_wool', count: 64 });
  // Picked-up grass is on the cursor now (swap); trash it.
  await page.locator('[data-trash]').click({ force: true });
  await page.waitForTimeout(100);
  // Search filters the palette.
  await page.fill('.inv-search', 'brick');
  // Only items whose name contains "brick" remain (Bricks, Brick, ...).
  await expect(page.locator('[data-palette] [data-item="blockbound:bricks"]')).toHaveCount(1);
  const ids = await page.locator('[data-palette] .inv-slot').evaluateAll((els) => els.map((e) => e.getAttribute('data-item') ?? ''));
  expect(ids.length).toBeGreaterThanOrEqual(2);
  for (const id of ids) expect(id).toContain('brick');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=inventory-screen]')).toBeHidden();
  s = await state(page);
  expect(s.state).toBe('playing');
  await expect(page.locator('[data-testid=hotbar] .slot').first().locator('img')).toHaveCount(1);
});

test('survival inventory: move stacks between slots', async ({ page }) => {
  await createWorld(page, { seed: 'inv' });
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    g.server.players.get('local')!.inventory.add('blockbound:dirt', 20);
    g.send({ t: 'selectSlot', slot: 0 });
    g.send({ t: 'inventoryClick', slot: 0, button: 0, shift: false });
    g.send({ t: 'inventoryClick', slot: 0, button: 0, shift: false });
  });
  await ensurePointerLock(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('[data-main] .inv-slot')).toHaveCount(27);
  await page.locator('[data-hotbar] [data-slot="0"]').click();
  await page.locator('[data-main] [data-slot="20"]').click();
  await page.waitForTimeout(100);
  let s = await state(page);
  expect(s.slots[0]).toBeNull();
  expect(s.slots[20]).toEqual({ item: 'blockbound:dirt', count: 20 });
  await page.locator('[data-main] [data-slot="20"]').click({ button: 'right' });
  await page.locator('[data-hotbar] [data-slot="4"]').click();
  await page.waitForTimeout(100);
  s = await state(page);
  expect(s.slots[20]!.count + s.slots[4]!.count).toBe(20);
  expect(s.slots[4]!.count).toBe(10);
  await page.click('[data-close]');
  expect((await state(page)).state).toBe('playing');
});

test('pause menu, options (FOV, render distance) and settings persistence', async ({ page }) => {
  await createWorld(page, { seed: 'pause' });
  await ensurePointerLock(page);
  await page.evaluate(() => document.exitPointerLock()); // what pressing Esc does in a real browser
  await expect(page.locator('[data-screen=pause]')).toBeVisible();
  expect((await state(page)).state).toBe('paused');
  await expect(page.locator('.crosshair')).toBeHidden(); // no crosshair over menus
  // Physics is frozen while paused.
  const y = (await state(page)).y;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyW');
  expect((await state(page)).y).toBe(y);

  await page.click('[data-screen=pause] [data-action=options]');
  await page.locator('[data-setting=fov] input').fill('90');
  await page.locator('[data-setting=renderDistance] input').fill('5');
  await expect(page.locator('[data-setting=fov] .label')).toHaveText('FOV: 90');
  // Every options control, including Done, fits on a 1280x720 screen without scrolling.
  const done = await page.locator('[data-screen=options] [data-action=done]').boundingBox();
  expect(done!.y + done!.height).toBeLessThanOrEqual(720);
  // The helpers have a screen of their own, one press away.
  await page.click('[data-screen=options] [data-action=mods]');
  await page.click('[data-setting=showFps]');
  await expect(page.getByRole('button', { name: 'FPS Counter: ON' })).toBeVisible();
  await page.click('[data-screen=mods] [data-action=done]');
  // Mouse and touch settings live on their own screen and return to Options.
  await page.click('[data-action=mouseTouch]');
  await expect(page.locator('[data-screen=mouse-touch] [data-setting=invertY]')).toHaveText('Invert Mouse: OFF');
  await expect(page.locator('[data-screen=mouse-touch] [data-setting=touchSensitivity]')).toBeVisible();
  await page.click('[data-screen=mouse-touch] [data-action=done]');
  await expect(page.locator('[data-screen=options]')).toBeVisible();
  await page.click('[data-action=done]');
  await page.click('[data-action=resume]');
  await page.waitForTimeout(300);
  await expect(page.locator('.crosshair')).toBeVisible();
  const fov = await page.evaluate(() => window.__blockbound!.renderer.camera.fov);
  expect(fov).toBeCloseTo(90, 0);
  expect(await page.evaluate(() => window.__blockbound!.game!.chunkRenderer.radius)).toBe(5);
  await expect(page.locator('.fps')).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('blockbound.settings')!));
  expect(stored).toMatchObject({ fov: 90, renderDistance: 5, showFps: true });
  await page.reload();
  await page.waitForSelector('[data-screen=main]');
  expect(await page.evaluate(() => window.__blockbound!.settings.fov)).toBe(90);
});

test('world saving and loading: blocks, position, rotation, inventory survive a full reload', async ({ page }) => {
  await createWorld(page, { name: 'Persistent', seed: 'persist', mode: 'creative' });
  await waitIdle(page);
  await fillHotbar(page);
  const spot = await standOnFlatGround(page);
  await ensurePointerLock(page);
  // Place a stone block and break the ground block next to us.
  await look(page, 0, -35);
  const t = (await state(page)).target!;
  await page.keyboard.press('Digit3');
  await page.mouse.click(640, 360, { button: 'right' });
  await page.waitForTimeout(150);
  const placed: [number, number, number] = [t.x + t.nx, t.y + t.ny, t.z + t.nz];
  expect(await blockAt(page, ...placed)).toBe('blockbound:stone');
  const broken: [number, number, number] = [Math.floor(spot.x) + 2, spot.y - 1, Math.floor(spot.z)];
  await page.evaluate(([x, y, z]) => window.__blockbound!.game!.send({ t: 'breakBlock', x, y, z }), broken);
  expect(await blockAt(page, ...broken)).toBe('blockbound:air');
  // Change inventory and orientation.
  await page.keyboard.press('Digit7');
  await look(page, 123, -20);
  const before = await state(page);

  // Save & quit through the pause menu, then reload the whole page.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-action=quit]');
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  await page.click('[data-action=singleplayer]');
  await expect(page.locator('.world-entry')).toHaveCount(1);
  await expect(page.locator('.world-entry .name')).toHaveText('Persistent');
  await page.locator('.world-entry').click();
  await page.click('[data-action=play]');
  await waitPlaying(page);
  const after = await state(page);
  expect(after.x).toBeCloseTo(before.x, 5);
  expect(after.y).toBeCloseTo(before.y, 5);
  expect(after.z).toBeCloseTo(before.z, 5);
  expect(after.yaw).toBeCloseTo(before.yaw, 5);
  expect(after.pitch).toBeCloseTo(before.pitch, 5);
  expect(after.selected).toBe(6);
  expect(after.slots).toEqual(before.slots);
  expect(await blockAt(page, ...placed)).toBe('blockbound:stone');
  expect(await blockAt(page, ...broken)).toBe('blockbound:air');
  const meta = await page.evaluate(() => window.__blockbound!.game!.meta);
  expect(meta.seedText).toBe('persist');
  expect(meta.playTime).toBeGreaterThan(0);
});

test('modified chunks survive being unloaded and reloaded while playing', async ({ page }) => {
  await createWorld(page, { seed: 'unload', mode: 'creative' });
  await waitIdle(page);
  const mark = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const id = window.__blockbound!.registry.blockId('blockbound:bricks');
    const x = Math.floor(g.physics.x) + 3, z = Math.floor(g.physics.z) + 3;
    g.world.setBlock(x, 150, z, id);
    return [x, 150, z] as [number, number, number];
  });
  // Fly far away so the chunk is unloaded (and saved), then come back.
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.physics.flying = true; g.physics.x += 800; g.physics.y = 150; });
  await page.waitForFunction(([x, z]) => !window.__blockbound!.game!.world.isLoadedAt(x, z), [mark[0], mark[2]]);
  const saved = await page.evaluate(() => window.__blockbound!.storage.listChunkKeys(window.__blockbound!.game!.meta.id).then((k) => k.size));
  expect(saved).toBeGreaterThan(0);
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.physics.x -= 800; });
  await page.waitForFunction(([x, z]) => window.__blockbound!.game!.world.isLoadedAt(x, z), [mark[0], mark[2]]);
  expect(await blockAt(page, ...mark)).toBe('blockbound:bricks');
  expect(await page.evaluate(() => window.__blockbound!.game!.chunks.loadedFromDisk)).toBeGreaterThan(0);
});

test('performance: streaming, draw calls and bounded memory while travelling', async ({ page }) => {
  await createWorld(page, { seed: 'perf', mode: 'creative' });
  await waitIdle(page);
  const t0 = Date.now();
  // Travel 40 chunks in 8 hops; the loaded set must stay bounded and meshes freed.
  const samples: { chunks: number; meshes: number; heap: number; geometries: number }[] = [];
  // What is still held, not what waits to be swept: that comes and goes between 200 and 400 MB by chance.
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => { const g = window.__blockbound!.game!; g.physics.flying = true; g.physics.x += 80; g.physics.y = 140; });
    await waitIdle(page);
    samples.push(await page.evaluate(() => {
      const g = window.__blockbound!.game!;
      return { chunks: g.world.chunkCount, meshes: g.chunkRenderer.stats().meshes, heap: 0, geometries: window.__blockbound!.renderer.info().geometries };
    }));
    await cdp.send('HeapProfiler.collectGarbage');
    samples.at(-1)!.heap = ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize;
  }
  const elapsed = Date.now() - t0;
  const r = 8 + 1 + 2; // render distance + load margin + unload hysteresis
  const maxChunks = Math.ceil(Math.PI * (r + 1) * (r + 1));
  for (const s of samples) expect(s.chunks).toBeLessThanOrEqual(maxChunks);
  const heaps = samples.map((s) => s.heap);
  expect(Math.min(...heaps)).toBeGreaterThan(0);
  expect(Math.max(...heaps)).toBeLessThan(120 * 1048576);
  expect(heaps.at(-1)!, 'nothing piles up on the way').toBeLessThan(heaps[0] * 1.3);
  const geos = samples.map((s) => s.geometries);
  expect(Math.max(...geos)).toBeLessThan(Math.min(...geos) * 2 + 200); // geometries are disposed, not leaked
  // Frame statistics with the view settled.
  const frame = await page.evaluate(async () => {
    const times: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const step = (t: number) => { times.push(t - last); last = t; if (times.length < 120) requestAnimationFrame(step); else res(); };
      requestAnimationFrame(step);
    });
    times.sort((a, b) => a - b);
    const info = window.__blockbound!.renderer.info();
    const st = window.__blockbound!.game!.chunkRenderer.stats();
    return { median: times[60], p95: times[114], calls: info.calls, triangles: info.triangles, sections: st.meshes, meshMB: st.bytes / 1048576 };
  });
  console.log('PERF', JSON.stringify({ travelMs: elapsed, samples, frame }));
  expect(frame.calls).toBeLessThan(frame.sections + 10); // frustum culling: never more draws than meshes
});

test('Options > Music & Sounds > Sound Test lists every sound by group and plays the one pressed', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.click('[data-action=options]');
  await page.click('[data-action=sounds]');
  await page.click('[data-action=soundTest]');
  const groups: string[] = [], names = new Set<string>();
  for (let i = 0; i < 8; i++) {
    groups.push((await page.textContent('[data-action=group]'))!);
    const here = await page.locator('[data-sound]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.sound!));
    expect(here.length).toBeGreaterThan(0);
    for (const n of here) { expect(names.has(n)).toBe(false); names.add(n); }
    await page.click('[data-action=group]');
  }
  expect(groups).toEqual(['Block Materials', 'Other Blocks', 'Items', 'Player', 'Animals', 'Monsters', 'Surroundings', 'Menus & Matches'].map((g) => `Group: ${g}`));
  expect(names.size).toBeGreaterThanOrEqual(900);
  const played = () => page.evaluate(() => ({ ...window.__blockbound!.sound.played }));
  const before = await played();
  await page.click('[data-sound="block.grass.step"]');
  const after = await played();
  expect(after['block.grass.step'] ?? 0).toBe((before['block.grass.step'] ?? 0) + 1);
  // A sound button plays its sound, not the button click on top of it.
  expect(after['ui.button.click'] ?? 0).toBe(before['ui.button.click'] ?? 0);
  await page.click('[data-screen=sound-test] [data-action=done]');
  await expect(page.locator('[data-screen=sounds]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('fullscreen: the option and F11 turn it on and off, it is remembered and comes back with the next world', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  const full = () => page.evaluate(() => !!document.fullscreenElement);
  await page.click('[data-action=options]');
  const b = page.locator('[data-setting=fullscreen]');
  await expect(b).toHaveText('Fullscreen: OFF');
  await b.click();
  await expect(b).toHaveText('Fullscreen: ON');
  await expect.poll(full).toBe(true);
  await page.keyboard.press('F11');
  await expect(b).toHaveText('Fullscreen: OFF');
  await expect.poll(full).toBe(false);
  await page.keyboard.press('F11');
  await expect(b).toHaveText('Fullscreen: ON');
  await expect.poll(full).toBe(true);
  // After a reload the browser wants a click first: opening a world is one.
  await createWorld(page, { seed: 'full', mode: 'creative' });
  await expect.poll(full).toBe(true);
  await ensurePointerLock(page);
  // In the middle of playing: the game goes on and the mouse stays with it.
  await page.keyboard.press('F11');
  await expect.poll(full).toBe(false);
  await page.keyboard.press('F11');
  await expect.poll(full).toBe(true);
  // Left some other way (Esc, in browsers that insist): going on with the game brings it back.
  await page.evaluate(() => { document.exitPointerLock(); return document.exitFullscreen(); });
  await expect(page.locator('[data-screen=pause]')).toBeVisible();
  await page.click('[data-action=resume]');
  await expect.poll(full).toBe(true);
  expect((await state(page)).state).toBe('playing');
  // Turned off, it stays off.
  await page.evaluate(() => document.exitPointerLock());
  await page.click('[data-screen=pause] [data-action=options]');
  await page.click('[data-setting=fullscreen]');
  await expect.poll(full).toBe(false);
  await page.click('[data-screen=options] [data-action=done]');
  await page.click('[data-action=resume]');
  await page.waitForTimeout(300);
  expect(await full()).toBe(false);
  expect(errors).toEqual([]);
});

test('fullscreen that the page is not allowed is shown as such, and F11 is left to the browser', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }));
  await page.goto('/');
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=options]');
  await expect(page.locator('[data-setting=fullscreen]')).toHaveText('Fullscreen: Press F11');
  await expect(page.locator('[data-setting=fullscreen]')).toBeDisabled();
  expect(await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F11', cancelable: true })))).toBe(true);
});
