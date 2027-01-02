import { expect, type Page } from '@playwright/test';

export interface PlayerState {
  x: number; y: number; z: number; yaw: number; pitch: number; onGround: boolean; flying: boolean;
  selected: number; state: string;
  target: { x: number; y: number; z: number; nx: number; ny: number; nz: number; block: string } | null;
  slots: ({ item: string; count: number } | null)[];
}

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  // (Where it came from goes to the log: the message alone rarely tells.)
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGE ERROR', e.stack?.slice(0, 3000)); });
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text());
  });
  return errors;
}

export async function createWorld(page: Page, opts: { name?: string; seed?: string; mode?: 'survival' | 'creative' | 'hardcore'; flat?: boolean; query?: string } = {}): Promise<void> {
  await page.goto('/' + (opts.query ?? ''));
  await page.waitForSelector('[data-screen=main]');
  await page.click('[data-action=singleplayer]');
  await page.waitForSelector('[data-screen=worlds]');
  await page.click('[data-action=create]');
  await page.fill('#world-name', opts.name ?? 'Test World');
  await page.fill('#world-seed', opts.seed ?? 'e2e-seed');
  // The Game Mode button cycles Survival, Hardcore, Creative (vanilla's order).
  const clicks = { survival: 0, hardcore: 1, creative: 2 }[opts.mode ?? 'survival'];
  for (let i = 0; i < clicks; i++) await page.click('[data-action=mode]');
  // (Without the villages a superflat world has in Java: tests want nothing but grass.)
  if (opts.flat) { await page.click('[data-action=worldType]'); await page.click('[data-action=structures]'); }
  await page.click('[data-screen=create] [data-action=create]');
  await waitPlaying(page);
}

export async function waitPlaying(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__blockbound?.game?.state === 'playing', null, { timeout: 90_000 });
}

/** Wait until chunk generation, meshing and uploads have settled. */
export async function waitIdle(page: Page): Promise<void> {
  // Let at least two frames run so streaming has reacted to any teleport.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForFunction(() => {
    const g = window.__blockbound?.game;
    return !!g && g.chunks.pendingCount === 0 && g.chunkRenderer.pendingWork === 0 && g.pool.pending === 0;
  }, null, { timeout: 120_000 });
}

export async function state(page: Page): Promise<PlayerState> {
  return page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const p = g.physics;
    const t = g.interaction.target;
    return {
      x: p.x, y: p.y, z: p.z, yaw: g.yaw, pitch: g.pitch, onGround: p.onGround, flying: p.flying,
      selected: g.inventory.selected, state: g.state, slots: g.inventory.slots,
      target: t ? { x: t.x, y: t.y, z: t.z, nx: t.nx, ny: t.ny, nz: t.nz, block: window.__blockbound!.registry.blockName(t.block) } : null,
    };
  });
}

export async function blockAt(page: Page, x: number, y: number, z: number): Promise<string> {
  return page.evaluate(([x, y, z]) => window.__blockbound!.registry.blockName(window.__blockbound!.game!.world.getBlock(x, y, z)), [x, y, z]);
}

/** Aim the camera precisely (degrees). Mouse-look itself is tested separately. */
export async function look(page: Page, yawDeg: number, pitchDeg: number): Promise<void> {
  await page.evaluate(([y, p]) => {
    const g = window.__blockbound!.game!;
    window.__blockbound!.input.takeLook();
    g.yaw = (y * Math.PI) / 180;
    g.pitch = (p * Math.PI) / 180;
  }, [yawDeg, pitchDeg]);
  await page.waitForTimeout(100);
}

/**
 * Make sure the pointer is locked and Playwright's virtual cursor rests at the
 * centre: under pointer lock every cursor move becomes a camera rotation, so
 * later clicks at (640, 360) must not move the mouse.
 */
export async function ensurePointerLock(page: Page): Promise<void> {
  await page.mouse.move(640, 360);
  await page.waitForTimeout(50);
  if (await page.evaluate(() => !!document.pointerLockElement)) return;
  await page.mouse.click(640, 360);
  await expect.poll(() => page.evaluate(() => !!document.pointerLockElement)).toBe(true);
}

/** Find a spot near spawn with flat ground in front (-Z) and stand there. */
export async function standOnFlatGround(page: Page): Promise<{ x: number; y: number; z: number }> {
  const spot = await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    const w = g.world;
    const s = g.meta.spawn!;
    const ground = ['grass_block', 'dirt', 'stone', 'sand', 'gravel', 'snow_block', 'sandstone'].map((n) => `blockbound:${n}`);
    const solid = (x: number, y: number, z: number) => ground.includes(window.__blockbound!.registry.blockName(w.getBlock(x, y, z)));
    // (In thick forest the next clearing can be some way off.)
    for (let r = 0; r < 64; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const x = Math.floor(s.x) + dx, z = Math.floor(s.z) + dz;
      const h = w.getHeight(x, z);
      if (h <= 0) continue;
      let ok = true;
      for (let k = 0; k <= 4 && ok; k++) {
        if (w.getHeight(x, z - k) !== h || !solid(x, h - 1, z - k)) ok = false;
        for (let y = h; y < h + 8 /* (no branches within reach overhead) */; y++) if (w.getBlock(x, y, z - k) !== 0) ok = false;
      }
      if (ok) return { x: x + 0.5, y: h, z: z + 0.5 };
    }
    // None at all: a clearing is made where the world begins.
    const sw = g.server.world, id = window.__blockbound!.registry.blockId, x0 = Math.floor(s.x), z0 = Math.floor(s.z);
    let y0 = sw.getHeight(x0, z0);
    while (y0 > 63 && !solid(x0, y0 - 1, z0)) y0--;
    for (let x = x0 - 3; x <= x0 + 3; x++) for (let z = z0 - 7; z <= z0 + 3; z++) {
      for (let y = y0 + 12; y >= y0; y--) if (sw.getBlock(x, y, z) !== 0) sw.setBlock(x, y, z, 0);
      sw.setBlock(x, y0 - 1, z, id('blockbound:grass_block'));
    }
    return { x: x0 + 0.5, y: y0, z: z0 + 0.5, made: true };
  });
  expect(spot).not.toBeNull();
  if ('made' in spot!) await expect.poll(() => page.evaluate((s) => window.__blockbound!.game!.world.getBlock(Math.floor(s.x), s.y - 1, Math.floor(s.z)) === window.__blockbound!.registry.blockId('blockbound:grass_block') && window.__blockbound!.game!.world.getBlock(Math.floor(s.x), s.y, Math.floor(s.z)) === 0, spot!)).toBe(true);
  await page.evaluate((s) => {
    const g = window.__blockbound!.game!;
    Object.assign(g.physics, { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, flying: false });
    // Wandering animals or monsters must not step between the player and the blocks a test aims at:
    // mobs have their own tests, which spawn exactly the mobs they need.
    g.server.mobs.spawning = false;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
  }, spot!);
  await page.waitForTimeout(300);
  return spot!;
}

/**
 * Fill the hotbar (creative only) with the blocks the building tests use:
 * new worlds start with an empty inventory, as in vanilla.
 */
export const BUILD_HOTBAR = ['grass_block', 'dirt', 'stone', 'cobblestone', 'oak_log', 'oak_planks', 'glass', 'bricks', 'sand'];
export async function fillHotbar(page: Page, items: string[] = BUILD_HOTBAR): Promise<void> {
  await page.evaluate((items) => {
    const g = window.__blockbound!.game!;
    items.forEach((item, slot) => g.send({ t: 'creativeSetSlot', slot, stack: { item: `blockbound:${item}`, count: 1 } }));
  }, items);
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.inventory.slots.slice(0, 9).filter(Boolean).length)).toBe(items.length);
}

/** Waits until a block has been broken, looking every frame, so that a test can let go of the button in time. */
export async function untilGone(page: Page, x: number, y: number, z: number): Promise<void> {
  await page.waitForFunction(([x, y, z]) => window.__blockbound!.game!.world.getBlock(x, y, z) === 0, [x, y, z], { polling: 'raf', timeout: 5000 });
}
