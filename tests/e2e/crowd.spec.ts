import { expect, test } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';

/** Stage 5 G: what more and more mobs in view cost a frame, a tick and memory. Runs on desktop and on the phone profile. */
test('crowds: frames, draw calls and memory with 0, 50 and 150 mobs in view', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await createWorld(page, { seed: 'crowd', mode: 'creative' });
  await waitIdle(page);
  await page.evaluate(() => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get('local')!, id = window.__blockbound!.registry.blockId('blockbound:oak_planks');
    s.mobs.spawning = false;
    for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
    s.setDayTime(14000); // or the undead burn
    const x0 = Math.floor(g.physics.x), z0 = Math.floor(g.physics.z);
    for (let x = x0 - 16; x <= x0 + 16; x++) for (let z = z0 - 34; z <= z0 + 2; z++) g.world.setBlock(x, 139, z, id);
    s.teleport(p, x0 + 0.5, 140, z0 + 0.5);
    g.yaw = 0; g.pitch = -0.15;
  });
  await waitIdle(page);
  const rows: { mobs: number; median: number; p95: number; tick: number; calls: number; heapMB: number }[] = [];
  for (const n of [0, 50, 150]) {
    await page.evaluate((n) => {
      const s = window.__blockbound!.game!.server, p = s.players.get('local')!;
      const mix = ['zombie', 'cow', 'sheep', 'villager', 'wolf', 'horse', 'skeleton', 'pig', 'chicken', 'slime'] as const;
      for (let i = s.mobs.mobs.size; i < n; i++) s.mobs.spawn(mix[i % mix.length], Math.floor(p.x) - 13 + (i % 14) * 2, 140, Math.floor(p.z) - 6 - Math.floor(i / 14) * 2.2).persistent = true;
    }, n);
    await page.waitForTimeout(1500);
    rows.push(await page.evaluate(async () => {
      const g = window.__blockbound!.game!, s = g.server, times: number[] = [], ticks: number[] = [];
      const tick = s.tick.bind(s);
      s.tick = () => { const a = performance.now(); tick(); ticks.push(performance.now() - a); };
      let last = performance.now();
      await new Promise<void>((res) => {
        const step = (t: number) => { times.push(t - last); last = t; if (times.length < 90) requestAnimationFrame(step); else res(); };
        requestAnimationFrame(step);
      });
      s.tick = tick;
      times.sort((a, b) => a - b); ticks.sort((a, b) => a - b);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return { mobs: (g as unknown as { mobs: { count: number } }).mobs.count, median: times[45], p95: times[85], tick: ticks[ticks.length >> 1] ?? 0, calls: window.__blockbound!.renderer.info().calls, heapMB: (mem?.usedJSHeapSize ?? 0) / 1048576 };
    }));
  }
  console.log('CROWD', info.project.name, JSON.stringify(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v * 100) / 100])))));
  // Nearly all of them: at night among wolves and zombies a few come to grief.
  expect(rows[0].mobs).toBe(0);
  expect(rows[1].mobs).toBeGreaterThan(40);
  expect(rows[2].mobs).toBeGreaterThan(110);
  expect(rows[2].tick).toBeLessThan(50); // keeps up with 20 ticks a second
  expect(rows[2].calls - rows[0].calls).toBeLessThan(150 * 4 + 40); // a draw a mob, and what it wears and holds
  expect(rows[2].heapMB).toBeLessThan(500);
  expect(errors).toEqual([]);
});
