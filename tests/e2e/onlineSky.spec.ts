import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { SkyBattle } from '../../src/mcc/games/skyBattle';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, in one Sky Battle over the net: a bridge the other one sees, a knock into the void both are told of, the winner. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });
const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('Sky Battle for two over the net', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Sky night', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  const room = app.room(info.id), hub = room.mcc!;
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=sky_battle]');
  for (let i = 0; i < 8 && (await a.page.textContent('[data-key=rounds] b')) !== '1'; i++) await a.press('[data-key=rounds]');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 8 players');
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 8 players');
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'count'), phase(b, 'count')]);
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  const m = hub.matches[0] as SkyBattle, seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!;
  expect(m.inIt.length).toBe(8);
  for (const c of hub.botsOf(m)) c.tick = () => undefined;

  // Both on one island. One of them builds: there at once on their own screen, then on the server's and the other one's.
  const q = m.marks('start')[0], [x, y, z] = [Math.floor(q.x), Math.floor(q.y) + 12, Math.floor(q.z)], block = `blockbound:${body(a).inventory.slots[1]!.item.slice(11)}`;
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) room.server.world.setBlock(x + dx, y - 1, z + dz, room.server.world.getBlock(x, Math.floor(q.y) - 1, z) || 1);
  room.server.teleport(body(a), x + 0.5, y, z + 2.5, 0, -0.9);
  room.server.teleport(body(b), x + 0.5, y, z - 2.5, Math.PI, -0.4);
  await expect.poll(async () => { const me = await a.me(); return Math.hypot(me.x - x - 0.5, me.z - z - 2.5); }).toBeLessThan(1);
  await a.page.keyboard.press('Digit2');
  await a.look(0, -50);
  await a.page.waitForTimeout(500);
  for (let i = 0; i < 6 && ![await a.block(x, y, z), await a.block(x, y, z + 1)].includes(block); i++) { await a.page.mouse.click(480, 300, { button: 'right', delay: 60 }); await a.page.waitForTimeout(300); }
  const at = (await a.block(x, y, z + 1)) === block ? z + 1 : z;
  expect(await a.block(x, y, at)).toBe(block);
  await expect.poll(() => b.block(x, y, at)).toBe(block);
  await a.shot('sky-a'); await b.shot('sky-b');

  // Ada hits Ben, Ben goes over the edge: both screens say so, once, with the right names.
  room.server.strike(body(b), 1, 'player', body(a) as never);
  room.server.teleport(body(b), body(b).x, m.plan.kill - 3, body(b).z);
  await expect.poll(() => seat(b).up).toBe(false);
  const told = (p: WebPlayer) => p.page.evaluate(() => (window.__blockbound as any).mccHud.show.shown.map((o: any) => o.text as string).filter((t: string) => /knocked out/i.test(t)));
  await expect.poll(async () => (await told(a)).filter((t: string) => t.includes('Ben')).length).toBe(1);
  // Who is put out themselves gets the great sign instead, and that once as well.
  const signs = () => b.page.evaluate(() => (window.__blockbound as any).mccHud.show.shown.filter((o: any) => /^Eliminated/.test(o.text)).length as number);
  await expect.poll(signs).toBe(1);
  await expect(b.page.getByTestId('mcc-watch')).toContainText('You are out');
  expect(seat(a).kills).toBe(1);
  await a.page.waitForTimeout(400);
  await a.shot('sky-knocked');

  // The bots too: Ada is the last one.
  for (const s of m.inIt.filter((o) => o.bot && o.up)) { const t = m.body(s)!; room.server.teleport(t, t.x, m.plan.kill - 3, t.z); }
  await expect.poll(() => ['over', 'done'].includes(m.phase)).toBe(true);
  for (let i = 0; i < 200 && m.phase !== 'done'; i++) { if (m.phase === 'over' && (m as never as { timer: number }).timer > 20) (m as never as { timer: number }).timer = 20; await a.page.waitForTimeout(100); }
  for (const p of [a, b]) await expect(p.page.getByTestId('mcc-result')).toBeVisible({ timeout: 30_000 });
  await expect(a.page.locator('[data-screen=mcc-result]')).toContainText('Ada');
  await a.shot('sky-result'); await b.shot('sky-result-phone');
});
