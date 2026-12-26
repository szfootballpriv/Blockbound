import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { GameServer } from '../../src/server/GameServer';
import { blockIdByName } from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players, each with a browser of their own, in the End of one server: one dragon for both, a box both look into, and wings the other sees. */
const expect = slowExpect.configure({ timeout: 25_000 });
const END = 'blockbound:the_end', GLIDING = 128;
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ines'), WebPlayer.open(app.web, 'Tom')]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('one dragon, one box and wings, seen by both', async () => {
  test.setTimeout(300_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Ending', visibility: 'public', rules: { mode: 'survival', difficulty: 'normal' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), dims = room.dimensions, end = dims.get(END)!.server, body = (p: WebPlayer) => [...dims.players()].find((x) => x.name === p.name)!;
  room.server.mobs.spawning = end.mobs.spawning = false;
  const there = (p: WebPlayer) => p.page.evaluate(() => { const g = window.__blockbound!.game!; return g.travelling ? '' : g.world.dimension.id; });
  dims.travel(body(a), { to: END, x: 100.5, y: 50, z: 0.5, reach: 1, arrive: () => ({ x: 100.5, y: 49, z: 0.5 }) });
  await expect.poll(() => there(a), { timeout: 90_000 }).toBe(END);
  await expect(a.page.locator('[data-testid=boss-bar]')).toBeVisible();
  const d = end.end!.fight.dragon!;
  d.noAi = true;
  end.mobs.hurt(d, 40, { cause: 'player', player: { id: body(a).id, x: 0, z: 0 }, part: 'head' });
  const width = (p: WebPlayer) => p.page.evaluate(() => { const o = document.querySelector('[data-testid=boss-bar]')!; return o.classList.contains('hidden') ? -1 : Number(o.getAttribute('aria-valuenow')); });
  await expect.poll(() => width(a)).toBeLessThan(100);
  // Tom comes later, and finds the fight as it is.
  dims.travel(body(b), { to: END, x: 100.5, y: 50, z: 0.5, reach: 1, arrive: () => ({ x: 101.5, y: 49, z: 1.5 }) });
  await expect.poll(() => there(b), { timeout: 90_000 }).toBe(END);
  await expect.poll(() => width(b)).toBe(await width(a));
  await expect.poll(async () => (await b.mobs()).filter((m) => m.type === 'end_crystal' || m.type === 'ender_dragon').length).toBeGreaterThanOrEqual(1);

  // A box: both look into it, both take the same thing, and there is one of it.
  const c = boxAt(end, 100, 49, 2), item = 'blockbound:diamond', all = () => [a, b].reduce((n, p) => n + body(p).inventory.slots.reduce((k, s) => k + (s?.item === item ? s.count : 0), 0), 0) + c().items.reduce((k, s) => k + (s?.item === item ? s.count : 0), 0);
  c().items[0] = { item, count: 5 };
  for (const p of [a, b]) await expect.poll(() => p.block(100, 49, 2)).toMatch(/shulker_box/);
  for (const p of [a, b]) await p.page.evaluate(() => (window.__blockbound!.game!.link as any).send({ t: 'placeBlock', x: 100, y: 49, z: 2, face: 2 }));
  for (const p of [a, b]) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(1);
  await a.shot('end-box');
  await Promise.all([a, b].map((p) => p.page.locator('[data-testid=chest] .inv-slot').first().click({ modifiers: ['Shift'] })));
  await expect.poll(() => c().items[0]).toBeNull();
  for (const p of [a, b]) await expect.poll(() => p.page.locator('[data-testid=chest] img').count()).toBe(0);
  expect(all()).toBe(5);
  for (const p of [a, b]) await p.page.keyboard.press('Escape');

  // Ines puts wings on and goes off a height; Tom sees her on them, and nobody is put back.
  const q = body(a);
  q.inventory.armor[1] = { item: 'blockbound:elytra', count: 1 }; q.inventory.setSlot(0, { item: 'blockbound:firework_rocket', count: 9 }); q.sent.invDirty = true;
  await expect.poll(() => a.page.evaluate(() => window.__blockbound!.game!.inventory.armor?.[1]?.item)).toBe('blockbound:elytra');
  await a.look(90, 5);
  end.teleport(q, 100.5, 110, 0.5);
  await a.page.waitForTimeout(700);
  await a.page.keyboard.press('Space', { delay: 80 });
  await expect.poll(() => q.gliding).toBe(true);
  await expect.poll(async () => (await b.sees('Ines'))!.flags & GLIDING).toBe(GLIDING);
  const back = q.teleportId;
  await a.page.evaluate(() => { const g = window.__blockbound!.game!; let i = 0; g.send({ t: 'selectSlot', slot: 0 }); (window as any).turn = setInterval(() => { g.yaw += 0.04; g.pitch = 0.1; i++; }, 50); });
  await a.page.waitForTimeout(6000);
  await a.page.evaluate(() => clearInterval((window as any).turn));
  expect(q.teleportId).toBe(back);
  await b.shot('end-wings');
  const s = (await b.sees('Ines'))!;
  expect(Math.hypot(s.x - q.x, s.y - q.y, s.z - q.z)).toBeLessThan(8);
  expect([...a.errors, ...b.errors]).toEqual([]);
});

/** A shulker box put there, and what the server keeps in it. */
function boxAt(end: GameServer, x: number, y: number, z: number) {
  end.world.setBlock(x, y, z, blockIdByName('blockbound:shulker_box'));
  return () => end.blockEntities.chestAt(x, y, z)!;
}
