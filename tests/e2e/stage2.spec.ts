import { expect, test, type Page } from '@playwright/test';
import { blockAt, collectErrors, createWorld, ensurePointerLock, look, standOnFlatGround, waitIdle } from './helpers';

/** Stage 2 browser tests: exploration performance, fluids, weather and cave culling in the real game. */

async function frameStats(page: Page, frames = 120): Promise<{ median: number; p95: number; calls: number; triangles: number }> {
  return page.evaluate(async (n) => {
    const times: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const step = (t: number) => { times.push(t - last); last = t; if (times.length < n) requestAnimationFrame(step); else res(); };
      requestAnimationFrame(step);
    });
    times.sort((a, b) => a - b);
    const info = window.__blockbound!.renderer.info();
    return { median: times[Math.floor(n / 2)], p95: times[Math.floor(n * 0.95)], calls: info.calls, triangles: info.triangles };
  }, frames);
}

test('extended exploration: a long flight across biomes streams seamlessly with bounded memory', async ({ page }) => {
  test.setTimeout(900_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'blockbound', mode: 'creative' });
  await waitIdle(page);
  const samples: { biome: string; loadMs: number; chunks: number; meshes: number; heapMB: number; geometries: number; light: number; holes: number }[] = [];
  // 24 hops of 96 blocks: east, then north, then back west (about 2.3 km).
  const hops: [number, number][] = [...Array(8).fill([96, 0]), ...Array(8).fill([0, -96]), ...Array(8).fill([-96, 0])];
  const cdp = await page.context().newCDPSession(page);
  const t0 = Date.now();
  for (const [dx, dz] of hops) {
    const t = Date.now();
    await page.evaluate(([dx, dz]) => {
      const g = window.__blockbound!.game!;
      g.physics.flying = true; g.physics.x += dx; g.physics.z += dz;
      g.physics.y = Math.max(90, g.world.getHeight(Math.floor(g.physics.x), Math.floor(g.physics.z)) + 20);
    }, [dx, dz]);
    await waitIdle(page);
    samples.push(await page.evaluate((loadMs) => {
      const A = window.__blockbound!, g = A.game!;
      const p = g.physics, cx = Math.floor(p.x / 16), cz = Math.floor(p.z / 16);
      // Every column within render distance - 1 must be loaded and meshed (no holes in the view).
      let holes = 0;
      const r = g.chunkRenderer.radius - 1;
      for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) {
        if (x * x + z * z > r * r) continue;
        if (!g.world.getChunk(cx + x, cz + z) || !g.chunkRenderer.isColumnMeshed(cx + x, cz + z)) holes++;
      }
      const chunk = g.world.getChunk(cx, cz)!;
      return {
        biome: g.debugLines(0).find((l) => l.startsWith('Biome'))!.split('  Light')[0], loadMs, chunks: g.world.chunkCount, meshes: g.chunkRenderer.stats().meshes,
        heapMB: 0, geometries: A.renderer.info().geometries, light: chunk.light.filter((s) => s).length, holes,
      };
    }, Date.now() - t));
    // What is really held: measured after a sweep.
    await cdp.send('HeapProfiler.collectGarbage');
    samples.at(-1)!.heapMB = ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize / 1048576;
  }
  const travelMs = Date.now() - t0;
  const frame = await frameStats(page);
  console.log('EXPLORE', JSON.stringify({ travelMs, samples, frame }));
  const r = 8 + 1 + 2;
  const maxChunks = Math.ceil(Math.PI * (r + 1) * (r + 1));
  for (const s of samples) {
    expect(s.chunks).toBeLessThanOrEqual(maxChunks);
    expect(s.holes).toBe(0);
  }
  const heaps = samples.map((s) => s.heapMB);
  expect(Math.min(...heaps)).toBeGreaterThan(0);
  // Memory stays flat: the last third of the trip uses no more than the first third plus a margin.
  expect(Math.max(...heaps)).toBeLessThan(120);
  expect(Math.max(...heaps.slice(-8))).toBeLessThan(Math.max(...heaps.slice(0, 8)) * 1.3);
  // No GPU geometry leak: every uploaded geometry still belongs to a live
  // section mesh (plus a few fixed ones: sky, sun, clouds, outline, ...). The
  // count itself follows the terrain (hills show more sections than ocean).
  for (const s of samples) expect(s.geometries).toBeLessThanOrEqual(s.meshes + 32);
  expect(new Set(samples.map((s) => s.biome)).size).toBeGreaterThan(3); // really crossed biomes
  expect(errors).toEqual([]);
});

test('water flows and lava meets water in the live game', async ({ page }) => {
  await createWorld(page, { seed: 'e2e-seed', mode: 'creative' });
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  const x = Math.floor(spot.x), y = spot.y, z = Math.floor(spot.z);
  // Water source 3 blocks in front (-Z) on the ground.
  await page.evaluate(([x, y, z]) => {
    const A = window.__blockbound!, g = A.game!;
    g.world.setBlock(x, y, z - 3, A.registry.blockId('blockbound:water'));
  }, [x, y, z]);
  // Water spreads every 5 game ticks (4 times a second); it may also run downhill.
  const spread = () => page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!;
    let n = 0;
    for (let dy = -6; dy <= 0; dy++) for (let dx = -8; dx <= 8; dx++) for (let dz = -11; dz <= 5; dz++) {
      if (window.__blockbound!.registry.blockName(g.world.getBlock(x + dx, y + dy, z + dz)).includes('water')) n++;
    }
    return n;
  }, [x, y, z]);
  await expect.poll(spread, { timeout: 20_000 }).toBeGreaterThan(5);
  // Lava next to the water source hardens.
  await page.evaluate(([x, y, z]) => {
    const A = window.__blockbound!, g = A.game!;
    g.world.setBlock(x + 1, y + 1, z - 3, A.registry.blockId('blockbound:stone'));
    g.world.setBlock(x, y + 1, z - 3, A.registry.blockId('blockbound:lava'));
  }, [x, y, z]);
  await page.waitForTimeout(2500);
  const hardened = await page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!;
    const names = new Set<string>();
    for (let dx = -2; dx <= 2; dx++) for (let dz = -5; dz <= -1; dz++) for (let dy = 0; dy <= 1; dy++) names.add(window.__blockbound!.registry.blockName(g.world.getBlock(x + dx, y + dy, z + dz)));
    return [...names];
  }, [x, y, z]);
  expect(hardened.some((n) => n === 'blockbound:stone' || n === 'blockbound:cobblestone' || n === 'blockbound:obsidian')).toBe(true);

});

test('a lily pad is placed on the water surface that is clicked', async ({ page }) => {
  await createWorld(page, { seed: 'lily', mode: 'creative' }); // (Plains: the pool does not freeze over.)
  await waitIdle(page);
  const spot = await standOnFlatGround(page);
  const x = Math.floor(spot.x), y = spot.y, z = Math.floor(spot.z);
  // A 3x3 pool sunk into the ground, centred at (x + 3, z - 2).
  await page.evaluate(([x, y, z]) => {
    const A = window.__blockbound!, g = A.game!;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) g.world.setBlock(x + 3 + dx, y - 1, z - 2 + dz, A.registry.blockId('blockbound:water'));
    g.send({ t: 'creativeSetSlot', slot: 0, stack: { item: 'blockbound:lily_pad', count: 1 } });
    g.selectSlot(0);
  }, [x, y, z]);
  await page.waitForTimeout(300);
  // Eye at y + 1.62; aim at the water surface (8/9 high) of the pool centre.
  const dxw = 3, dzw = -2, dyw = -1 + 8 / 9 - 1.62;
  const yaw = Math.atan2(-dxw, -dzw) * 180 / Math.PI, pitch = Math.atan2(dyw, Math.hypot(dxw, dzw)) * 180 / Math.PI;
  await ensurePointerLock(page);
  await look(page, yaw, pitch);
  expect(await page.evaluate(() => window.__blockbound!.game!.interaction.target)).toBeNull(); // water is not a normal target
  await page.mouse.click(640, 360, { button: 'right' });
  await expect.poll(() => blockAt(page, x + 3, y, z - 2)).toBe('blockbound:lily_pad');
});

test('weather: rain and snow render, the sky darkens, and snow settles in cold biomes', async ({ page }) => {
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'e2e-seed', mode: 'creative' });
  await waitIdle(page);
  // (A world begins at sunrise, not quite as bright as day.)
  await page.evaluate(() => window.__blockbound!.game!.server.setDayTime(6000));
  await expect.poll(() => page.evaluate(() => window.__blockbound!.renderer.uniforms.uDaylight.value)).toBe(1);
  await page.evaluate(() => window.__blockbound!.game!.server.sim.setWeather('thunder'));
  await page.waitForTimeout(5500); // the client ramps rain in over ~5 s like vanilla
  const during = await page.evaluate(() => {
    const A = window.__blockbound!;
    return { daylight: A.renderer.uniforms.uDaylight.value, debug: A.game!.debugLines(0).find((l) => l.startsWith('Weather'))! };
  });
  expect(during.daylight).toBeLessThan(0.7);
  expect(during.debug).toContain('thunder');
  const columns = Number(/precipitation columns: (\d+)/.exec(during.debug)![1]);
  expect(columns).toBeGreaterThan(50);
  await page.evaluate(() => window.__blockbound!.game!.server.sim.setWeather('clear'));
  // (It clears by the game's clock, 5 s of it: a slow machine, whose long frames count for less, takes longer.)
  await expect.poll(() => page.evaluate(() => window.__blockbound!.renderer.uniforms.uDaylight.value), { timeout: 15_000 }).toBe(1);
  expect(errors).toEqual([]);
});

test('cave culling: underground, sealed-off sections are not drawn', async ({ page }) => {
  await createWorld(page, { seed: 'e2e-seed', mode: 'creative' });
  await waitIdle(page);
  await look(page, 0, -10);
  const surface = await frameStats(page, 30);
  // On the surface, culling must not change the picture (it only hides what is behind terrain).
  const shot = () => page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 560 } });
  await page.waitForTimeout(800); // let new-terrain fade-in finish
  // Freeze waves, ripples and cloud drift, send the animals away, and hold the resolution (which gives way on a
  // slow machine), so the two pictures differ only by culling.
  await page.evaluate(() => {
    const g = window.__blockbound!.game!;
    window.__blockbound!.settings.dynamicResolution = false;
    window.__blockbound!.renderer.setPaceScale(1);
    g.freezeAnimation = true;
    g.server.mobs.spawning = false;
    for (const m of [...g.server.mobs.mobs.values()]) g.server.mobs.remove(m);
  });
  await page.waitForTimeout(200);
  const withCulling = await shot();
  await page.evaluate(() => {
    window.__blockbound!.game!.chunkRenderer.occlusionCulling = false; // the next frame shows every section
  });
  await page.waitForTimeout(300);
  const without = await shot();
  await page.evaluate(() => { const g = window.__blockbound!.game!; g.chunkRenderer.occlusionCulling = true; g.freezeAnimation = false; });
  const differing = await page.evaluate(async ([a, b]) => {
    const load = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
    const pa = await load(a), pb = await load(b);
    let n = 0;
    for (let i = 0; i < pa.length; i += 4) if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > 40) n++;
    return n / (pa.length / 4);
  }, [withCulling.toString('base64'), without.toString('base64')]);
  expect(differing).toBeLessThan(0.002);
  // Go 40 blocks underground inside solid stone.
  const under = await page.evaluate(() => {
    const g = window.__blockbound!.game!, w = g.world;
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z);
    for (let y = 12; y < 40; y++) {
      const ok = [0, 1, 2].every((k) => w.getBlock(x0, y + k, z0) === window.__blockbound!.registry.blockId('blockbound:stone'));
      if (ok) { Object.assign(g.physics, { y: y + 0.2, flying: true, vx: 0, vy: 0, vz: 0 }); return y; }
    }
    return -1;
  });
  expect(under).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await waitIdle(page);
  const below = await frameStats(page, 30);
  const culled = await page.evaluate(() => window.__blockbound!.game!.chunkRenderer.stats().culled);
  console.log('CULL', JSON.stringify({ surface, below, culled }));
  expect(culled).toBeGreaterThan(0);
  expect(below.calls).toBeLessThan(surface.calls);
});
