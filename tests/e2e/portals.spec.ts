import { expect, test, type Page } from '@playwright/test';
import { collectErrors, createWorld, waitIdle, waitPlaying } from './helpers';
import { Touch } from './touch';

/** A portal in single-player, on a computer and on a phone: built, lit by hand, walked into, and back through closing the page. */
const NETHER = 'blockbound:the_nether', OVERWORLD = 'blockbound:overworld';

const there = (page: Page, id: string) => page.waitForFunction((id) => { const g = window.__blockbound!.game!; return g.world.dimension.id === id && !g.travelling; }, id, { timeout: 90_000 });
const seen = (page: Page) => page.evaluate(() => {
  const g = window.__blockbound!.game!, p = g.physics, name = (x: number, y: number, z: number) => window.__blockbound!.registry.blockName(g.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  return { dim: g.world.dimension.id, x: p.x, y: p.y, z: p.z, feet: name(p.x, p.y + 0.1, p.z), head: name(p.x, p.y + 1.6, p.z), below: name(p.x, p.y - 0.5, p.z), health: g.stats.health, view: g.portalView, portals: [...g.server.portals.list] };
});
/** Put the player somewhere here. */
const stand = (page: Page, x: number, y: number, z: number, yaw = 0, pitch = 0) => page.evaluate(([x, y, z, yaw, pitch]) => {
  const g = window.__blockbound!.game!, s = g.server;
  s.teleport(s.players.get(g.playerId)!, x, y, z);
  window.__blockbound!.input.takeLook();
  g.yaw = (yaw * Math.PI) / 180; g.pitch = (pitch * Math.PI) / 180;
}, [x, y, z, yaw, pitch]);

/** Nobody comes to shoot at whoever is waiting in the portal: ghasts do, in the Nether, and this is about the way there and back. */
const quiet = (page: Page) => page.evaluate(() => { for (const { server } of (window.__blockbound!.game! as any).dimensions.realms.values()) { server.mobs.spawning = false; for (const m of [...server.mobs.mobs.values()]) server.mobs.remove(m); } });

test('a portal: lit by hand, through it, back, and saved', async ({ page }) => {
  test.setTimeout(300_000);
  const mobile = test.info().project.name === 'mobile', errors = collectErrors(page), shot = (n: string) => page.screenshot({ path: test.info().outputPath(`${n}.png`) });
  await page.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 4 })));
  await createWorld(page, { name: 'Gate', seed: 'gate' });
  await waitIdle(page);
  // A stone floor in the air with a frame on it, and flint and steel in hand.
  const at = await page.evaluate(() => {
    const b = window.__blockbound!, g = b.game!, s = g.server, w = s.world, id = b.registry.blockId, X = Math.floor(g.physics.x), Z = Math.floor(g.physics.z), Y = 130;
    s.mobs.spawning = false;
    for (let dx = -5; dx <= 6; dx++) for (let dz = -3; dz <= 7; dz++) w.setBlock(X + dx, Y - 1, Z + dz, id('blockbound:stone_bricks'));
    for (let i = -1; i < 3; i++) for (let j = -1; j < 4; j++) if (i < 0 || i > 1 || j < 0 || j > 2) w.setBlock(X + i, Y + j, Z, id('blockbound:obsidian'));
    const p = s.players.get(g.playerId)!;
    p.inventory.setSlot(p.inventory.selected, { item: 'blockbound:flint_and_steel', count: 1 });
    s.markInv(p);
    return { X, Y, Z };
  });
  const { X, Y, Z } = at;
  await stand(page, X + 1, Y, Z + 3.5, 0, -28);
  await waitIdle(page);
  await expect.poll(() => page.evaluate(() => { const t = window.__blockbound!.game!.interaction.target; return t ? window.__blockbound!.registry.blockName(t.block) : null; })).toBe('blockbound:obsidian');
  if (mobile) {
    const { width, height } = page.viewportSize()!;
    await new Touch(await page.context().newCDPSession(page)).tap(1, width * 0.6, height * 0.5, 60);
  } else {
    await page.mouse.click(640, 360);
    await page.waitForTimeout(300);
    await page.mouse.click(640, 360, { button: 'right' });
  }
  await expect.poll(async () => (await seen(page)).portals).toEqual([{ x: X, y: Y, z: Z, axis: 'x', w: 2, h: 3 }]);
  await shot('lit');

  // Standing in it: the view goes, and after four seconds the player.
  await stand(page, X + 1, Y, Z + 0.5);
  await page.waitForFunction(() => window.__blockbound!.game!.portalView > 0.6, null, { timeout: 30_000 });
  await expect(page.locator('.portal-view')).toBeVisible();
  await shot('inside');
  await page.waitForFunction((id) => window.__blockbound!.game!.world.dimension.id === id, NETHER, { timeout: 60_000 });
  await shot('on-the-way');
  await quiet(page);
  await there(page, NETHER);
  const a = await seen(page);
  expect(a.portals.length).toBe(1);
  expect(Math.hypot(a.x - X / 8, a.z - Z / 8)).toBeLessThan(26);
  expect([a.feet, a.head]).toEqual(['blockbound:nether_portal', 'blockbound:nether_portal']);
  expect(a.below).toBe('blockbound:obsidian');
  expect(a.health).toBe(20);
  await waitIdle(page).catch(() => undefined); // lava goes on flowing
  expect((await seen(page)).dim).toBe(NETHER); // still standing in it: left alone
  expect((await seen(page)).view).toBe(0);
  const q = a.portals[0], step = q.axis === 'x' ? [0, 1.4] : [1.4, 0];
  await stand(page, q.x + (q.axis === 'x' ? 1 : 0.5) + step[0], q.y, q.z + (q.axis === 'x' ? 0.5 : 1) + step[1], q.axis === 'x' ? 0 : 90);
  await page.waitForTimeout(1500);
  await shot('nether');

  // Closed and opened over there: the portal is known, and leads home.
  await page.evaluate(() => window.__blockbound!.quitToTitle());
  await page.waitForSelector('[data-screen=main]');
  await page.reload();
  const press = (s: string) => (mobile ? page.locator(s).first().tap() : page.locator(s).first().click());
  await press('[data-action=singleplayer]');
  await press('.world-entry');
  await press('[data-action=play]');
  await waitPlaying(page);
  await quiet(page);
  const b = await seen(page);
  expect(b.dim).toBe(NETHER);
  expect(b.portals).toEqual(a.portals);
  await page.waitForTimeout(1000);
  await stand(page, q.x + (q.axis === 'x' ? 1 : 0.5), q.y, q.z + (q.axis === 'x' ? 0.5 : 1));
  await there(page, OVERWORLD);
  const c = await seen(page);
  expect(c.portals).toEqual([{ x: X, y: Y, z: Z, axis: 'x', w: 2, h: 3 }]);
  expect(Math.hypot(c.x - X - 1, c.y - Y, c.z - Z - 0.5)).toBeLessThan(0.9);
  expect(errors).toEqual([]);
});
