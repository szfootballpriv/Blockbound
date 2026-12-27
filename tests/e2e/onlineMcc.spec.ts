import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import type { BattleBox } from '../../src/mcc/games/battleBox';
import { woolOf } from '../../src/mcc/games/battleBox';
import { onlineApp, WebPlayer, type OnlineApp } from './online';

/** Two people, a computer and a phone, each with a browser of their own, in a server of minigames: one opens a match, the other comes in from the list, kits, glass, wool, results, lobby. */
const expect = slowExpect.configure({ timeout: 20_000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
test.beforeAll(async () => { test.setTimeout(120_000); app = await onlineApp(); [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ada'), WebPlayer.open(app.web, 'Ben', true)]); });
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

const phase = (p: WebPlayer, x: string) => p.page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, x, { timeout: 60_000 });

test('Battle Box for two over the net', async () => {
  test.setTimeout(240_000);
  await Promise.all([a.signUp(), b.signUp()]);
  const info = await a.ask<ServerInfo>('createServer', { name: 'Games night', visibility: 'public', rules: { mode: 'mcc' } });
  for (const p of [a, b]) await p.joinByCode(info.id);
  await Promise.all([a.playing(), b.playing()]);
  for (const p of [a, b]) await expect(p.page.getByTestId('mcc-lobby')).toContainText('2 players here');
  await a.shot('mcc-lobby');
  const room = app.room(info.id), hub = room.mcc!;

  // One opens a match from the menu, the other finds it in the list there.
  await a.page.keyboard.press('KeyE');
  await a.press('[data-game=battle_box]');
  for (let i = 0; i < 5 && (await a.page.textContent('[data-key=mode] b')) !== '2 v 2'; i++) await a.press('[data-key=mode]');
  await a.press('[data-screen=mcc-setup] [data-action=play]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('1 of 4 players');
  await b.press('.btn-inventory');
  await b.press('[data-testid=mcc-matches] [data-do=join]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('2 of 4 players');
  expect((await a.ask('mcc', { do: 'begin' })).why).toBeNull();
  await Promise.all([phase(a, 'count'), phase(b, 'count')]);
  const m = hub.matches[0] as BattleBox, seat = (p: WebPlayer) => m.inIt.find((s) => s.name === p.name)!, body = (p: WebPlayer) => room.server.players.get(seat(p).id)!;
  expect([m.people, m.inIt.length]).toEqual([2, 4]);
  await b.press('[data-testid=mcc-kits] [data-kit=gadgeteer]');
  await expect(b.page.locator('[data-testid=mcc-kits] .mine')).toContainText('Gadgeteer');
  await Promise.all([a.playing(), b.playing()]);
  await b.shot('mcc-room-phone');
  await Promise.all([phase(a, 'play'), phase(b, 'play')]);
  for (const c of hub.botsOf(m)) c.tick = () => undefined;

  // For ten seconds the middle is shut; then both are told, once.
  await expect.poll(() => m.open, { timeout: 25_000 }).toBe(true);
  const told = (p: WebPlayer, text: string) => p.page.evaluate((t) => (window.__blockbound as any).mccHud.show.shown.filter((o: any) => o.text.includes(t)).length, text);
  for (const p of [a, b]) await expect.poll(() => told(p, 'The middle is open')).toBe(1);

  // Wool one of them puts down with a click is there at once on their own screen, and then on the server and the other one's.
  const [qx, qy, qz] = m.square[4], wool = `blockbound:${{ red: 'red', blue: 'blue' }[seat(a).team as 'red']}_wool`;
  room.server.world.setBlock(qx, qy, qz, 0);
  room.server.teleport(body(a), qx + 0.5, qy + 1.01, qz + 2.4, 0, -0.75);
  room.server.teleport(body(b), qx + 0.5, qy + 1.01, qz - 2.6, Math.PI, -0.5);
  await expect.poll(async () => { const me = await a.me(); return Math.hypot(me.x - qx - 0.5, me.z - qz - 2.4); }).toBeLessThan(1);
  await a.page.keyboard.press('Digit3');
  await a.look(0, -48);
  await a.page.waitForTimeout(400);
  await a.page.mouse.click(480, 300, { button: 'right' }); await a.page.waitForTimeout(300);
  for (let i = 0; i < 6 && (await a.block(qx, qy, qz)) !== wool; i++) { await a.page.mouse.click(480, 300, { button: 'right', delay: 60 }); await a.page.waitForTimeout(250); }
  expect(await a.block(qx, qy, qz)).toBe(wool);
  await expect.poll(() => b.block(qx, qy, qz)).toBe(wool);
  expect(room.server.world.getBlock(qx, qy, qz)).toBe(woolOf(seat(a).team));
  await a.shot('mcc-wool'); await b.shot('mcc-wool-phone');

  // All nine: the round ends for both, and after enough of them the match.
  while (m.phase !== 'done') {
    await expect.poll(() => { if (m.phase === 'count' && m.timer > 70) m.timer = 70; return m.phase; }, { timeout: 40_000 }).toMatch(/play|done/);
    if (m.phase !== 'play') break;
    for (const c of hub.botsOf(m)) c.tick = () => undefined;
    for (const q of m.square) room.server.world.setBlock(q[0], q[1], q[2], woolOf(seat(a).team));
    await expect.poll(() => m.phase).not.toBe('play');
  }
  await Promise.all([phase(a, 'done'), phase(b, 'done')]);
  // The same said to both, each thing once.
  const list = (p: WebPlayer) => p.page.evaluate(() => (window.__blockbound as any).mccHud.show.shown.map((o: any) => `${o.what} ${o.text}`) as string[]);
  const both = await Promise.all([list(a), list(b)]);
  for (const l of both) for (const t of ['title Battle Box', 'go Go!']) expect(l.filter((x) => x.startsWith(t)).length, l.join('\n')).toBe(t.startsWith('go') ? m.round : 1);
  for (const l of both) expect(l.filter((x) => x.includes('wins the round') || x.startsWith('won ') || x.startsWith('lost ')).length, l.join('\n')).toBeGreaterThanOrEqual(m.round);
  await expect(a.page.getByTestId('mcc-result')).toHaveText('Victory!', { timeout: 30_000 });
  await expect(b.page.getByTestId('mcc-result')).toBeVisible();
  await a.shot('mcc-result'); await b.shot('mcc-result-phone');
  await a.press('[data-screen=mcc-result] [data-action=lobby]');
  await expect(a.page.getByTestId('mcc-lobby')).toContainText('MCC Lobby');
  const st = await a.ask('mccStats', {});
  expect(st.games.battle_box).toMatchObject({ played: 1, wins: 1 });
  expect([...a.errors, ...b.errors]).toEqual([]);
});
