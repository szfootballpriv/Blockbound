import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';

/**
 * The packed texture atlas (several tiles per array layer, used where a device
 * allows fewer array layers than there are tiles) must draw exactly what the
 * one with the fewest per layer draws (two here, since there are more tiles than
 * the 2048 layers of this browser). `?atlas=packed4` and `packed16` force more; the same wall of every static opaque cube block
 * is rendered both ways and compared pixel for pixel.
 */

/** Plants knocked loose by the clearing drop as items that bob and drift, and bees fly in from nests nearby: remove them. */
async function settle(page: Page): Promise<void> {
  await waitIdle(page);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    // Empty the nests first, or a bee comes out between this and the picture.
    const hives = (window.__blockbound!.game!.server.blockEntities as unknown as { hives: Map<string, { bees: unknown[] }> }).hives;
    for (const h of hives.values()) h.bees.length = 0;
    const e = window.__blockbound!.game!.server.entities;
    for (const it of [...e.items.values(), ...e.falling.values()]) e.remove(it);
    const mobs = window.__blockbound!.game!.server.mobs;
    for (const m of [...mobs.mobs.values()]) mobs.remove(m);
  });
  await page.waitForTimeout(800);
}

async function wallShot(page: Page, query: string): Promise<{ near: Buffer; far: Buffer; pack: number; blocks: number }> {
  await createWorld(page, { seed: 'atlas-check', mode: 'creative', query });
  await waitIdle(page);
  // Build only once spawn has settled: before that the spawn column may not be loaded yet.
  await expect.poll(() => page.evaluate(() => window.__blockbound!.game!.physics.onGround), { timeout: 60_000 }).toBe(true);
  // An autosave toast ("World saved") may pop up in one run and not the other, and so may the words "Click to play".
  await page.addStyleTag({ content: '.toast, .click-to-play { display: none !important; }' });
  const info = await page.evaluate(() => {
    const app = window.__blockbound!;
    const g = app.game!;
    const s = g.server;
    const w = g.world;
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(6000);
    s.gamerules.set('random_tick_speed', 0); // the clearing cuts trees, whose leaves would go one by one
    // Particles (falling leaves, dust) drift at random, so the two runs would never match:
    // move them off the camera's layer.
    g.particles.mesh.layers.set(31);
    // Opaque full cubes only (nothing see-through or swaying), and none that moves by itself;
    // sand and gravel would fall (and drop dust particles at random), and grass spreads onto dirt
    // (nylium likewise dies back to netherrack)
    // or dies under a block on random ticks.
    const cubes: number[] = [];
    for (let id = 1; id < app.registry.blockCount(); id++) {
      if (app.registry.opaque(id) && !app.registry.animated(id) && !/lava|command_block|(crimson|warped)_nylium|:(sand|red_sand|gravel|dirt|grass_block)$/.test(app.registry.blockName(id))) cubes.push(id);
    }
    const p = g.physics;
    const x0 = Math.floor(p.x), z0 = Math.floor(p.z), y0 = w.getHeight(x0, z0) + 8;
    let i = 0;
    for (let dy = -12; dy <= 12; dy++) for (let dx = -20; dx <= 20; dx++) {
      w.setBlock(x0 + dx, y0 + dy, z0 - 4, cubes[i++ % cubes.length]);
      // Clear a tunnel 30 blocks back too, for the far (mipmapped) shot.
      for (let dz = -3; dz <= 32; dz++) w.setBlock(x0 + dx, y0 + dy, z0 + dz, 0);
    }
    Object.assign(p, { x: x0 + 0.5, y: y0, z: z0 + 0.5, vx: 0, vy: 0, vz: 0, flying: true });
    app.input.takeLook();
    g.yaw = 0; g.pitch = 0;
    const r = (g as unknown as { renderer: { uniforms: { uAtlasPack: { value: number } } } }).renderer;
    return { pack: r.uniforms.uAtlasPack.value, blocks: Math.min(cubes.length, i), x0, y0, z0 };
  });
  await settle(page);
  const near = await page.screenshot();
  // 30 blocks back each block covers fewer pixels than it has texels, so the lower mip levels are sampled.
  await page.evaluate((z) => { window.__blockbound!.game!.physics.z = z; }, info.z0 + 30.5);
  await settle(page);
  const far = await page.screenshot();
  await page.evaluate(() => window.__blockbound!.quitToTitle());
  return { near, far, pack: info.pack, blocks: info.blocks };
}

test('the packed texture atlas draws the same pixels as the normal one', async ({ page }) => {
  test.setTimeout(420_000);
  // Dynamic resolution draws fewer pixels on a machine that cannot keep up: the runs would differ in that, not in the atlas.
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ dynamicResolution: false })));
  const errors = collectErrors(page);
  const normal = await wallShot(page, '');
  const packed4 = await wallShot(page, '?atlas=packed4');
  const packed16 = await wallShot(page, '?atlas=packed16');
  for (const [name, shot] of [['normal-near', normal.near], ['packed16-near', packed16.near], ['normal-far', normal.far], ['packed16-far', packed16.far], ['packed4-near', packed4.near], ['packed4-far', packed4.far]] as const) {
    writeFileSync(test.info().outputPath(`${name}.png`), shot);
  }
  expect(normal.pack).toBe(2);
  expect(packed4.pack).toBe(4);
  expect(packed16.pack).toBe(16);
  expect(normal.blocks).toBeGreaterThan(60);
  const compare = (a: Buffer, b: Buffer, crop: number) => page.evaluate(async ([a, b, crop]) => {
    const load = async (b64: string) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height };
    };
    const A = await load(a), B = await load(b);
    let differing = 0, total = 0, max = 0;
    // Only the middle of the frame (the wall) when cropping: clouds and swaying leaves move on their own.
    const x0 = Math.floor(A.w * crop), x1 = A.w - x0, y0 = Math.floor(A.h * crop), y1 = A.h - y0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * A.w + x) * 4;
      const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
      if (d > 0) differing++;
      total++;
      max = Math.max(max, d);
    }
    return { differing, total, max };
  }, [a.toString('base64'), b.toString('base64'), crop] as const);
  const near = await compare(normal.near, packed16.near, 0);
  const far = await compare(normal.far, packed16.far, 0.3);
  const near4 = await compare(normal.near, packed4.near, 0);
  const far4 = await compare(normal.far, packed4.far, 0.3);
  console.log('ATLAS', JSON.stringify({ near, far, near4, far4 }));
  // The wall must match close up (magnified texels) and far away (mip levels). A wrong half or
  // layer shows as whole wrong blocks (thousands of pixels); the far allowance covers single
  // pixel columns on block seams, where SwiftShader blends mip levels a shade differently for
  // the packed atlas's explicit gradients than for implicit ones (about 0.1%).
  expect(near.differing / near.total).toBeLessThan(0.001);
  expect(far.differing / far.total).toBeLessThan(0.002);
  expect(near4.differing / near4.total).toBeLessThan(0.001);
  expect(far4.differing / far4.total).toBeLessThan(0.002);
  expect(errors).toEqual([]);
});
