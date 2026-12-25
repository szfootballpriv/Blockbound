import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import * as B from '../../src/world/blocks';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two players on one server, together and apart in its two worlds. */
const expect = slowExpect.configure({ timeout: 15_000 });
const NETHER = 'blockbound:the_nether', OVERWORLD = 'blockbound:overworld';
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Dana'), WebPlayer.open(app.web, 'Rui')]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

const dim = (p: WebPlayer) => p.page.evaluate(() => { const g = window.__blockbound!.game!; return g.travelling ? 'on the way' : g.world.dimension.id; });

test('through a portal together, apart, and together again', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  // (Always the same world: where the portal over there finds room only 16 blocks off, the way back is more than 128 off up here, and leads through a new one, as in Java.)
  const info = await a.ask<ServerInfo>('createServer', { name: 'Gates', visibility: 'public', rules: { mode: 'survival', difficulty: 'peaceful' }, seed: 'gates' });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), over = room.server, dims = room.dimensions, hell = dims.get(NETHER)!.server;
  const body = (p: WebPlayer) => [...dims.players()].find((x) => x.name === p.name)!;
  over.mobs.spawning = hell.mobs.spawning = false;
  const X = Math.floor(body(a).x), Z = Math.floor(body(a).z), Y = 150;
  for (let dx = -4; dx <= 5; dx++) for (let dz = -4; dz <= 5; dz++) over.world.setBlock(X + dx, Y - 1, Z + dz, B.STONE);
  for (let i = -1; i < 3; i++) for (let j = -1; j < 4; j++) if (i < 0 || i > 1 || j < 0 || j > 2) over.world.setBlock(X + i, Y + j, Z, B.OBSIDIAN);
  over.teleport(body(a), X + 1, Y, Z + 3); over.teleport(body(b), X + 3, Y, Z + 3);
  over.world.setBlock(X, Y, Z, B.FIRE_AGES[0]);
  for (const p of [a, b]) await expect.poll(() => p.block(X, Y + 1, Z)).toBe('blockbound:nether_portal');

  // Both at once: one portal over there, and each sees the other.
  over.teleport(body(a), X + 0.6, Y, Z + 0.5); over.teleport(body(b), X + 1.4, Y, Z + 0.5);
  for (const p of [a, b]) await expect.poll(() => dim(p), { timeout: 60_000 }).toBe(NETHER);
  expect([...hell.portals.list].length).toBe(1);
  const [q] = [...hell.portals.list];
  await expect.poll(async () => !!(await a.sees('Rui')) && !!(await b.sees('Dana'))).toBe(true);

  // What one builds there the other sees.
  const side = q.axis === 'x' ? [0, 1] : [1, 0];
  hell.world.setBlock(q.x + side[0], q.y - 1, q.z + side[1], B.GOLD_BLOCK);
  for (const p of [a, b]) await expect.poll(() => p.block(q.x + side[0], q.y - 1, q.z + side[1])).toBe('blockbound:gold_block');
  await a.shot('portal-together');

  // One goes back: they no longer see each other, but still talk.
  hell.teleport(body(a), q.x + 0.5 + side[0] * 1.2, q.y, q.z + 0.5 + side[1] * 1.2);
  await a.page.waitForTimeout(1500);
  hell.teleport(body(a), q.x + (q.axis === 'x' ? 1 : 0.5), q.y, q.z + (q.axis === 'x' ? 0.5 : 1));
  await expect.poll(() => dim(a), { timeout: 60_000 }).toBe(OVERWORLD);
  expect(await dim(b)).toBe(NETHER);
  await expect.poll(async () => (await b.sees('Dana')) ?? (await a.sees('Rui'))).toBeNull();
  expect(Math.hypot(body(a).x - X - 1, body(a).z - Z - 0.5)).toBeLessThan(1.5);
  over.world.setBlock(X, Y - 1, Z + 1, B.GOLD_BLOCK);
  await expect.poll(() => a.block(X, Y - 1, Z + 1)).toBe('blockbound:gold_block');
  expect(await b.block(X, Y - 1, Z + 1)).not.toBe('blockbound:gold_block');

  // Coming back to the server finds each in the world they left.
  await b.page.reload();
  await b.press('[data-screen=main] [data-action=multiplayer]'); await b.joinByCode(info.id); await b.playing();
  expect(await dim(b)).toBe(NETHER);
  expect((await b.me()).stats.health).toBe(20);
  expect([...a.errors, ...b.errors]).toEqual([]);
});
