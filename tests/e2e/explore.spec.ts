import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { S, blockAt, face, pack, state } from './hands';
import { Touch } from './touch';

/** Stage 10 in a real world, on a computer and on a phone: a village with people in it, a dungeon below y 0 whose chest is filled once, a trial and its vault, and maps. */
type Pos = [number, number, number];
const server = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, who = [...g.server.mobs.mobs.values()].filter((m) => !m.dead);
  return { types: who.map((m) => m.type), drawn: g.mobs.spawners };
});
const count = async (page: Page, type: string) => (await server(page)).types.filter((t) => t === type).length;
const chest = (page: Page, [x, y, z]: Pos) => page.evaluate(([x, y, z]) => window.__blockbound!.game!.server.blockEntities.chestAt(x, y, z)?.items.map((s) => (s ? `${s.item} ${s.count}` : null)) ?? null, [x, y, z]);
const go = async (page: Page, x: number, y: number, z: number) => {
  await page.evaluate(([x, y, z]) => { const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!; p.flying = g.physics.flying = true; g.server.teleport(p, x, y, z); }, [x, y, z]);
  await page.waitForTimeout(500);
  await waitIdle(page);
};
/** Everything the server's world has of a block, near a place. */
const near = (page: Page, [x, y, z]: Pos, r: number, name: string) => page.evaluate(([x, y, z, r, name]) => {
  const b = window.__blockbound!, w = b.game!.server.world, out: Pos[] = [];
  for (let j = y - r; j <= y + r; j++) for (let k = z - r; k <= z + r; k++) for (let i = x - r; i <= x + r; i++) if (b.registry.blockName(w.getBlock(i, j, k)) === `blockbound:${name}`) out.push([i, j, k]);
  return out;
}, [x, y, z, r, name] as [number, number, number, number, string]);

test('a village, a dungeon, a trial and maps', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: `${process.env.SHOTS ?? test.info().outputDir}/explore-${test.info().project.name}-${n}.png` });
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null;
  /** What the right mouse button does, or a tap. */
  const use = async () => {
    if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); return; }
    await page.evaluate(() => document.querySelector('canvas')!.requestPointerLock?.()); await page.waitForTimeout(300); await page.mouse.click(640, 360, { button: 'right' });
  };
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })));
  await createWorld(page, { name: 'Explorer', seed: '1234', mode: 'creative' });
  await waitIdle(page);
  await page.evaluate(() => { const s = window.__blockbound!.game!.server; s.mobs.spawning = false; s.commands.cheats = true; });

  // The village: people with beds, their guard, and a bell.
  // (Places in the land of generator version 6: tools/visits.tool.ts.)
  await go(page, 72.5, 132, 996.5);
  await face(page, [72.5, 132, 1002.5], 72.5, 112, 972.5);
  await expect.poll(() => count(page, 'villager'), { timeout: 30_000 }).toBeGreaterThanOrEqual(4);
  expect(await count(page, 'iron_golem')).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => [...(window.__blockbound!.game!.mobs as any).mobs.values()].filter((m: any) => m.type === 'villager').length)).toBeGreaterThanOrEqual(4);
  await shot('village');

  // A dungeon deep down: its spawner turns, and brings what sits in it.
  const cage: Pos = [-25, -53, -21], box: Pos = [-23, -53, -23];
  await go(page, -22.5, -53, -20.5);
  expect(await blockAt(page, ...cage)).toBe('spawner');
  expect(await blockAt(page, ...box)).toMatch(/chest/);
  await expect.poll(async () => (await server(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(0);
  await face(page, [-22.5, -53, -19.5], -24.5, -52.5, -20.5);
  await expect.poll(() => count(page, 'zombie'), { timeout: 60_000 }).toBeGreaterThan(0);
  await shot('dungeon');
  await page.evaluate(() => { const s = window.__blockbound!.game!.server; for (const b of s.blockEntities.spawners.values()) b.delay = 30000; for (const m of [...s.mobs.mobs.values()]) if (m.type === 'zombie') s.mobs.remove(m); });
  await face(page, [-22.5, -53, -20.5], -22.5, -52.6, -22.5);
  await use();
  await expect(page.locator('[data-testid=chest]')).toBeVisible();
  const inside = (await chest(page, box))!, first = inside.findIndex(Boolean);
  expect(first).toBeGreaterThanOrEqual(0);
  await expect(page.locator('[data-testid=chest] img')).toHaveCount(inside.filter(Boolean).length);
  await shot('chest');
  const slot = page.locator('[data-testid=chest] .inv-slot').nth(first);
  if (mobile) { await slot.tap(); await page.locator('[data-main] .inv-slot').first().tap(); } else await slot.click({ modifiers: ['Shift'] });
  const rest = inside.map((s, i) => (i === first ? null : s));
  await expect.poll(() => chest(page, box)).toEqual(rest);
  const close = page.locator('[data-close]').first(); await (mobile ? close.tap() : close.click());

  // A trial: whoever comes near is noticed, and those it brings are beaten.
  const trial: Pos = [-263, -21, -297], vault: Pos = [-263, -21, -314];
  await go(page, trial[0] + 2.5, trial[1] + 1, trial[2] + 0.5);
  await page.evaluate(() => { const s = window.__blockbound!.game!.server, g = window.__blockbound!.game!; s.commands.typed(s, s.players.get(g.playerId)!, 'gamemode survival'); });
  await page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!, s = g.server, w = s.world, p = s.players.get(g.playerId)!;
    p.flying = g.physics.flying = false;
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]]) for (let dy = 2; dy >= -2; dy--) if (!w.getBlock(x + dx, y + dy, z + dz) && !w.getBlock(x + dx, y + dy + 1, z + dz) && w.getBlock(x + dx, y + dy - 1, z + dz)) { s.teleport(p, x + dx + 0.5, y + dy, z + dz + 0.5); return; }
    throw new Error('no place to stand');
  }, trial);
  await waitIdle(page);
  const about = async () => (await server(page)).types.length;
  await expect.poll(async () => { await page.evaluate(() => { const g = window.__blockbound!.game!, p = g.server.players.get(g.playerId)!; p.stats.health = 20; }); return about(); }, { timeout: 30_000 }).toBeGreaterThan(0);
  const stood = await state(page);
  await face(page, [stood.x, stood.y, stood.z], trial[0] + 0.5, trial[1] + 0.5, trial[2] + 0.5);
  await shot('trial');
  // (All of them beaten and the reward given out, it rests for half an hour.)
  await expect.poll(() => page.evaluate(([x, y, z]) => {
    const g = window.__blockbound!.game!, s = g.server, p = s.players.get(g.playerId)!, d = s.blockEntities.keptAt(x, y, z)!.data;
    p.stats.health = 20;
    for (const m of [...s.mobs.mobs.values()]) if (!m.dead && Math.hypot(m.x - p.x, m.z - p.z) < 40) s.mobs.hurt(m, 1000, { cause: 'player', player: { id: p.id, x: p.x, z: p.z } } as never);
    return d.kind === 'trial' ? d.until : -1;
  }, trial), { timeout: 90_000, intervals: [400] }).toBeGreaterThan(30_000);

  // Its vault opens for a key, for each player once.
  const by = (await page.evaluate(([x, y, z]) => { const w = window.__blockbound!.game!.server.world; for (const [dx, dz] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) if (!w.getBlock(x + dx, y, z + dz) && !w.getBlock(x + dx / 2, y, z + dz / 2) && !w.getBlock(x + dx, y + 1, z + dz)) return [x + dx + 0.5, y, z + dz + 0.5]; return null; }, vault))! as Pos;
  // (The floor in front of it may be a step lower.)
  if (by && await page.evaluate(([x, y, z]) => !window.__blockbound!.game!.server.world.getBlock(Math.floor(x), y - 1, Math.floor(z)), by)) by[1]--;
  expect(by).not.toBeNull();
  await pack(page, [S('trial_key', 2)]);
  await page.evaluate(() => window.__blockbound!.game!.selectSlot(0));
  await face(page, by, vault[0] + 0.5, vault[1] + 0.5, vault[2] + 0.5);
  await page.waitForTimeout(1500);
  await shot('vault');
  await use();
  const left = async () => (await state(page)).slots.find((s) => s?.item === 'blockbound:trial_key')?.count ?? 0;
  await expect.poll(left).toBe(1);
  await page.waitForTimeout(5000);
  await shot('vault-open');
  await use();
  await page.waitForTimeout(800);
  expect(await left()).toBe(1);

  // Maps: one of the land about, and one that leads somewhere.
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.server; s.commands.typed(s, s.players.get(g.playerId)!, 'gamemode creative'); });
  await go(page, 8.5, 150, 8.5);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.server, p = s.players.get(g.playerId)!, i = p.inventory; i.slots.fill(null); i.slots[0] = s.maps.start('blockbound:overworld', p.x, p.z); i.slots[1] = s.maps.chart('plains_village', p.x, p.z); p.sent.invDirty = true; });
  const map = (i: number) => page.evaluate((i) => { const g = window.__blockbound!.game!, m = g.inventory.slots[i]?.map, k = m && g.maps.info(m.id); return k ? { full: k.px.reduce((n, c) => n + (c ? 1 : 0), 0), marks: k.marks.map((o) => o.k) } : null; }, i);
  await expect.poll(async () => (await map(0))?.full ?? 0, { timeout: 30_000 }).toBeGreaterThan(1500);
  expect((await map(0))!.marks).toContain('you');
  await page.evaluate(() => { const b = window.__blockbound!; b.input.takeLook(); b.game!.pitch = -0.9; });
  await page.waitForTimeout(800);
  await shot('map');
  await page.evaluate(() => window.__blockbound!.game!.selectSlot(1));
  await expect.poll(async () => (await map(1))?.marks.some((k) => k !== 'you') ?? false, { timeout: 30_000 }).toBe(true);
  await page.waitForTimeout(800);
  await shot('chart');

  // Saved and opened again: the chest is as it was left, and the map as it was drawn.
  const drawn = (await map(0))!.full;
  await go(page, -22.5, -53, -20.5);
  await page.evaluate(() => (window.__blockbound!.game! as unknown as { save(): Promise<void> }).save());
  await page.reload();
  for (const sel of ['[data-action=singleplayer]', '.world-entry', '[data-action=play]']) { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); }
  await page.waitForFunction(() => window.__blockbound?.game?.state === 'playing', null, { timeout: 90_000 });
  await expect.poll(() => chest(page, box), { timeout: 20_000 }).toEqual(rest);
  await page.evaluate(() => window.__blockbound!.game!.selectSlot(0));
  await expect.poll(async () => (await map(0))?.full ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(drawn);
  expect((await near(page, cage, 3, 'spawner'))).toEqual([cage]);
  expect(errors).toEqual([]);
});
