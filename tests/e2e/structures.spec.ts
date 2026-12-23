import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle } from './helpers';
import { NETHER, blockAt, face, state } from './hands';
import { Touch } from './touch';

/** Into a fortress and a bastion of a real world, on a computer and on a phone: the spawner turns and brings blazes, a chest opens on its loot, and all of it is there again after a reload. */
type Pos = [number, number, number];
const to = async (page: Page, at: Pos) => {
  await page.evaluate(([id, at]) => {
    const g = window.__blockbound!.game!, p = [...g.dimensions!.players()].find((q) => q.id === g.playerId)!, [x, y, z] = at as Pos, here = g.world.dimension.id === id;
    if (here) g.dimensions!.get(id as never)!.server.teleport(p, x, y, z);
    else g.dimensions!.travel(p, { to: id as never, x, y, z, reach: 1, arrive: (s) => { s.mobs.spawning = false; return { x, y, z }; } });
  }, [NETHER, at] as const);
  await page.waitForFunction((id) => { const g = window.__blockbound!.game!; return g.world.dimension.id === id && !g.travelling; }, NETHER, { timeout: 90_000 });
};
const server = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, who = [...s.mobs.mobs.values()].filter((m) => !m.dead);
  return { types: who.map((m) => m.type), own: who.filter((m) => m.persistent && m.type.startsWith('piglin')).length, angry: who.filter((m) => m.target === g.playerId).length, spawners: [...s.blockEntities.spawners.values()].map((b) => ({ x: b.x, y: b.y, z: b.z, mob: b.mob })), drawn: g.mobs.spawners };
});
const chest = (page: Page, [x, y, z]: Pos) => page.evaluate(([x, y, z]) => { const g = window.__blockbound!.game!; return g.dimensions!.get(g.world.dimension.id)!.server.blockEntities.chestAt(x, y, z)?.items.map((s) => (s ? `${s.item} ${s.count}` : null)) ?? null; }, [x, y, z]);

test('a fortress spawner and a bastion chest', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  const press = async (sel: string) => { const l = page.locator(sel).first(); await (mobile ? l.tap() : l.click()); };
  const touch = mobile ? new Touch(await page.context().newCDPSession(page)) : null;
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3 })));
  await createWorld(page, { name: 'Ruins', seed: '777' });
  await waitIdle(page);

  // The throne of a fortress: blazes come from the spawner while somebody is near.
  const cage: Pos = [-95, 70, 265];
  await to(page, [-94.5, 70, 267.5]);
  expect((await blockAt(page, ...cage))).toBe('spawner');
  await face(page, [-94.5, 70, 268], -94.5, 70.5, 265.5);
  await expect.poll(async () => (await server(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(0);
  expect((await server(page)).spawners).toContainEqual({ x: -95, y: 70, z: 265, mob: 'blaze' });
  await expect.poll(async () => (await server(page)).types.filter((t) => t === 'blaze').length, { timeout: 45_000 }).toBeGreaterThan(0);
  await shot('spawner');
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server, p = s.players.get(g.playerId)!; for (const m of [...s.mobs.mobs.values()]) if (m.type === 'blaze') s.mobs.remove(m); s.blockEntities.spawners.get('-95,70,265')!.delay = 800; p.stats.health = 20; p.stats.fire = 0; });

  // The hoard of a bastion, opened by hand; its owners mind.
  const at: Pos = [4, 37, 669];
  await to(page, [4.5, 37, 671.5]);
  await expect.poll(() => chest(page, at), { timeout: 30_000 }).not.toBeNull();
  await expect.poll(async () => (await server(page)).types.filter((t) => t === 'piglin_brute').length, { timeout: 30_000 }).toBe(3);
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; for (const m of s.mobs.mobs.values()) m.noAi = true; const p = s.players.get(g.playerId)!; p.stats.health = 20; p.stats.fire = 0; });
  // The treasure hall's own spawner goes on making magma cubes, which would knock the player about while the chest is opened.
  await page.evaluate(() => { const g = window.__blockbound!.game!, s = g.dimensions!.get(g.world.dimension.id)!.server; for (const b of s.blockEntities.spawners.values()) b.delay = 30000; for (const m of [...s.mobs.mobs.values()]) if (m.type === 'magma_cube') s.mobs.remove(m); });
  const owners = (await server(page)).types;
  expect(owners.filter((t) => t === 'piglin').length).toBeGreaterThanOrEqual(5);
  const inside = (await chest(page, at))!, some = inside.filter(Boolean) as string[];
  expect(some.some((s) => s.startsWith('blockbound:netherite_upgrade_smithing_template'))).toBe(true);
  expect(some.length).toBeGreaterThan(5);
  await face(page, [4.5, 37, 671.3], 4.5, 37.6, 669.9);
  await shot('hoard');
  if (touch) { const { width, height } = page.viewportSize()!; await touch.tap(1, width * 0.6, height * 0.5, 60); }
  else { await page.evaluate(() => document.querySelector('canvas')!.requestPointerLock?.()); await page.waitForTimeout(300); await page.mouse.click(640, 360, { button: 'right' }); }
  await expect(page.locator('[data-testid=chest]')).toBeVisible();
  await expect(page.locator('[data-testid=chest] img')).toHaveCount(some.length);
  await shot('chest');
  await expect.poll(async () => (await server(page)).angry).toBeGreaterThan(0);
  const first = inside.findIndex(Boolean), slot = page.locator('[data-testid=chest] .inv-slot').nth(first);
  if (mobile) { await slot.tap(); await page.locator('[data-main] .inv-slot').first().tap(); } else await slot.click({ modifiers: ['Shift'] });
  await expect.poll(async () => (await state(page)).slots.some((s) => s && `${s.item} ${s.count}` === inside[first])).toBe(true);
  const rest = await chest(page, at);
  expect(rest).toEqual(inside.map((s, i) => (i === first ? null : s)));
  await press('[data-close]');

  // Saved and opened again: nothing is filled twice, and nobody is there twice.
  // (Others may walk in from the wild meanwhile: only the bastion's own, who never go away by themselves, are counted.)
  const before = (await server(page)).own;
  await page.evaluate(() => (window.__blockbound!.game! as unknown as { save(): Promise<void> }).save());
  await page.reload();
  await press('[data-action=singleplayer]'); await press('.world-entry'); await press('[data-action=play]');
  await page.waitForFunction((id) => { const g = window.__blockbound?.game; return g?.state === 'playing' && g.world.dimension.id === id; }, NETHER, { timeout: 90_000 });
  await expect.poll(() => chest(page, at), { timeout: 20_000 }).toEqual(rest);
  await expect.poll(async () => (await server(page)).own).toBe(before);
  expect(errors).toEqual([]);
});
